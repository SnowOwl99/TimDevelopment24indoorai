"""
Sync job for spendcloud.Relations table.

Uses bulk staging + MERGE so the job finishes in under a minute (~7K rows).
Avoids per-row upsert taking 17+ min and Service Bus message lock expiry.
"""

import logging
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import SpendCloudSyncJobBase

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 100  # ~14 params per row -> 1400 < 2100


class RelationsSyncJob(SpendCloudSyncJobBase):
    """Sync SpendCloud creditor/vendor relations. ~7K rows — bulk staging + MERGE."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="spendcloud.Relations",
            l4b_endpoint="/spend-cloud/relations",
            bulk_upsert_chunk_size=10000,
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        src_id = record.get("_id_")
        if src_id is None:
            return {}
        return {
            "source_key": str(src_id),
            "source_id": int(src_id),
            "number": record.get("_number_"),
            "name": record.get("_name_") or f"Relation-{src_id}",
            "search_code": record.get("_searchcode_"),
            "vat_number": record.get("_vat_number_"),
            "coc_number": record.get("_coc_number_"),
            "address": record.get("_address_"),
            "postal_code": record.get("_postal_code_"),
            "city": record.get("_city_"),
            "email_address": record.get("_emailaddress_"),
            "phone_number": record.get("_phonenumber_"),
            "active": 0 if record.get("_deleted_") else int(bool(record.get("_active_", True))),
            "deleted": int(bool(record.get("_deleted_", False))),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        # Deduplicate by (SourceSystem, SourceKey): source can return same _id_ multiple times; MERGE requires unique keys in staging.
        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "Relations chunk had %d duplicate source_key(s); using last occurrence per key (deduped to %d)",
                len(records) - len(by_key),
                len(by_key),
            )
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE spendcloud.RelationsStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            values_parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                values_parts.append(
                    "(:si{i}, :num{i}, :name{i}, :sc{i}, :vat{i}, :coc{i}, :addr{i}, :pc{i}, "
                    ":city{i}, :email{i}, :phone{i}, :act{i}, :del{i}, :ss{i}, :sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"num{i}": r.get("number"),
                    f"name{i}": r["name"],
                    f"sc{i}": r.get("search_code"),
                    f"vat{i}": r.get("vat_number"),
                    f"coc{i}": r.get("coc_number"),
                    f"addr{i}": r.get("address"),
                    f"pc{i}": r.get("postal_code"),
                    f"city{i}": r.get("city"),
                    f"email{i}": r.get("email_address"),
                    f"phone{i}": r.get("phone_number"),
                    f"act{i}": r.get("active", 1),
                    f"del{i}": r.get("deleted", 0),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(
                text(f"""
                INSERT INTO spendcloud.RelationsStaging
                    (SourceId, Number, Name, SearchCode, VatNumber, CocNumber,
                     Address, PostalCode, City, EmailAddress, PhoneNumber,
                     Active, Deleted, SourceSystem, SourceKey)
                VALUES {", ".join(values_parts)}
                """),
                params,
            )

        result = db.execute(text("""
            MERGE spendcloud.Relations AS tgt
            USING spendcloud.RelationsStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId = src.SourceId,
                tgt.Number = src.Number,
                tgt.Name = src.Name,
                tgt.SearchCode = src.SearchCode,
                tgt.VatNumber = src.VatNumber,
                tgt.CocNumber = src.CocNumber,
                tgt.Address = src.Address,
                tgt.PostalCode = src.PostalCode,
                tgt.City = src.City,
                tgt.EmailAddress = src.EmailAddress,
                tgt.PhoneNumber = src.PhoneNumber,
                tgt.Active = src.Active,
                tgt.Deleted = src.Deleted,
                tgt.LastSyncedAt = SYSUTCDATETIME(),
                tgt.UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId, Number, Name, SearchCode, VatNumber, CocNumber,
                 Address, PostalCode, City, EmailAddress, PhoneNumber,
                 Active, Deleted, SourceSystem, SourceKey,
                 LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES
                (src.SourceId, src.Number, src.Name, src.SearchCode, src.VatNumber, src.CocNumber,
                 src.Address, src.PostalCode, src.City, src.EmailAddress, src.PhoneNumber,
                 src.Active, src.Deleted, src.SourceSystem, src.SourceKey,
                 SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            action = row[0]
            if action == "INSERT":
                inserted += 1
            elif action == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE spendcloud.RelationsStaging"))

        logger.info("Relations MERGE: %d inserted, %d updated", inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }
