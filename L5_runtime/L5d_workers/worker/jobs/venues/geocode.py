"""
Venue geocoding job.

Reads venues that have no Latitude/Longitude, resolves their addresses,
forward-geocodes via L4b (OpenCage), and writes coordinates back to
um.Venues.  Idempotent: only touches rows where Latitude IS NULL.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import text

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)

GEOCODE_DELAY_SECONDS = 1.1
MIN_CONFIDENCE = 3


class VenueGeocodeJob(BaseJob):
    """Geocode venues that are missing coordinates."""

    def __init__(
        self,
        l4b_data_access_url: str,
        l4a_app_services_url: str | None = None,
    ) -> None:
        super().__init__(l4b_data_access_url)

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        ungeooded = self._fetch_ungeooded_venues()
        if not ungeooded:
            return {"success": True, "geocoded": 0, "skipped": 0, "message": "All venues already geocoded"}

        self._emit_phase(job_run_id, f"Found {len(ungeooded)} venue(s) to geocode")

        address_map = self._fetch_venue_addresses()

        geocoded = 0
        skipped = 0

        for venue in ungeooded:
            vid = str(venue["venue_id"]).upper()
            name = venue["name"]
            cc = venue["country_code"]

            query_str = address_map.get(vid)
            if not query_str:
                logger.info("No configured address for venue %s (%s) — skipping", vid, name)
                skipped += 1
                continue

            result = self._geocode_via_l4b(query_str, cc)
            if not result or result.get("confidence") is not None and result["confidence"] < MIN_CONFIDENCE:
                logger.info(
                    "Skipping venue %s: no result or low confidence (%s)",
                    vid,
                    result.get("confidence") if result else "none",
                )
                skipped += 1
                continue

            self._write_coordinates(vid, result["latitude"], result["longitude"])
            geocoded += 1
            logger.info(
                "Geocoded %s → (%.5f, %.5f) conf=%s addr=%s",
                name,
                result["latitude"],
                result["longitude"],
                result.get("confidence"),
                result.get("formatted_address", ""),
            )

            time.sleep(GEOCODE_DELAY_SECONDS)

        self._emit_phase(job_run_id, f"Done: {geocoded} geocoded, {skipped} skipped")
        return {"success": True, "geocoded": geocoded, "skipped": skipped}

    def _fetch_ungeooded_venues(self) -> List[Dict[str, Any]]:
        db = get_db_session()
        try:
            rows = db.execute(
                text("""
                    SELECT
                        CAST(VenueId AS VARCHAR(36)) AS venue_id,
                        Name AS name,
                        CountryCode AS country_code
                    FROM um.Venues
                    WHERE Latitude IS NULL AND IsActive = 1
                """),
            ).mappings().all()
            return [dict(r) for r in rows]
        finally:
            db.close()

    def _fetch_venue_addresses(self) -> Dict[str, str]:
        """
        Resolve venue addresses directly from the DB by joining
        um.Venues → um.VenueMappings(entity_routing_config) → invoices.EntityRoutingConfig.
        """
        db = get_db_session()
        try:
            rows = db.execute(
                text("""
                    SELECT
                        CAST(v.VenueId AS VARCHAR(36)) AS venue_id,
                        erc.Address                     AS address
                    FROM um.Venues v
                    JOIN um.VenueMappings vm
                        ON vm.VenueId = v.VenueId
                        AND vm.SourceSystem = 'entity_routing_config'
                    JOIN invoices.EntityRoutingConfig erc
                        ON LOWER(TRIM(CAST(erc.EntityConfigId AS VARCHAR(36))))
                         = LOWER(TRIM(vm.SourceVenueId))
                    WHERE v.IsActive = 1
                      AND erc.Address IS NOT NULL
                      AND LEN(TRIM(erc.Address)) > 0
                """),
            ).all()
            result = {str(r[0]).upper(): r[1] for r in rows}
            logger.info("Resolved %d venue address(es) from EntityRoutingConfig", len(result))
            return result
        except Exception:
            logger.warning("Failed to resolve venue addresses from DB", exc_info=True)
            return {}
        finally:
            db.close()

    def _geocode_via_l4b(
        self,
        query: str,
        country_code: str | None,
    ) -> Optional[Dict[str, Any]]:
        body: Dict[str, Any] = {"query": query}
        if country_code:
            body["country_code"] = country_code.strip().upper()
        try:
            result = self.post_to_l4b("/geocode/forward", json_body=body)
            if result.get("latitude") is None:
                return None
            return result
        except Exception:
            logger.warning("L4b geocode failed for %r", query, exc_info=True)
            return None

    @staticmethod
    def _write_coordinates(venue_id: str, lat: float, lon: float) -> None:
        db = get_db_session()
        try:
            db.execute(
                text("""
                    UPDATE um.Venues
                    SET Latitude = :lat, Longitude = :lon
                    WHERE VenueId = :vid
                """),
                {"lat": lat, "lon": lon, "vid": venue_id},
            )
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()
