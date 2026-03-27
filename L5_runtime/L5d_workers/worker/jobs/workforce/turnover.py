"""
Sync job for workforce.Turnover table.
"""

import logging
from collections import defaultdict
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


_STAGING_INSERT_BATCH = 200  # SQL Server ~2100 param limit


class TurnoverSyncJob(WorkforceSyncJobBase):
    """Sync job for detailed article-level turnover data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Turnover",
            l4b_endpoint="/nostradamus/turnover",
            bulk_upsert_chunk_size=3000,
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        skip_reasons = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                if skip_reasons is not None:
                    skip_reasons["office_not_found"] += 1
                continue
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "article_id": r.get("article_id"),
                "article_name": r.get("article_name"),
                "date": r["date"],
                "articles_value": r.get("articles_value"),
                "articles_sold": r.get("articles_sold"),
                "articles_turnover": r.get("articles_turnover"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.TurnoverStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        cols = ("SourceSystem", "SourceKey", "OfficeId", "ArticleId", "ArticleName", "Date", "ArticlesValue", "ArticlesSold", "ArticlesTurnover")
        for start in range(0, len(staging_rows), _STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(f"(:s{b}, :k{b}, :o{b}, :a{b}, :an{b}, :d{b}, :av{b}, :as{b}, :at{b})")
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"a{b}"] = row["article_id"]
                params[f"an{b}"] = row["article_name"]
                params[f"d{b}"] = row["date"]
                params[f"av{b}"] = row["articles_value"]
                params[f"as{b}"] = row["articles_sold"]
                params[f"at{b}"] = row["articles_turnover"]
            db.execute(text(
                "INSERT INTO workforce.TurnoverStaging (SourceSystem, SourceKey, OfficeId, ArticleId, ArticleName, Date, ArticlesValue, ArticlesSold, ArticlesTurnover) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        merge_result = db.execute(text("""
            MERGE workforce.Turnover AS target
            USING workforce.TurnoverStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, ArticleId = source.ArticleId, ArticleName = source.ArticleName,
                Date = source.Date, ArticlesValue = source.ArticlesValue, ArticlesSold = source.ArticlesSold,
                ArticlesTurnover = source.ArticlesTurnover, LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (OfficeId, ArticleId, ArticleName, Date, ArticlesValue, ArticlesSold, ArticlesTurnover, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (source.OfficeId, source.ArticleId, source.ArticleName, source.Date, source.ArticlesValue, source.ArticlesSold, source.ArticlesTurnover, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.TurnoverStaging"))
        return {"records_synced": len(staging_rows), "records_inserted": action_counts["INSERT"], "records_updated": action_counts["UPDATE"], "records_skipped": skipped, "skip_reasons": skip_reasons}

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform turnover record from L4b format."""
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "article_id": record.get("article_id") or record.get("artikel_id"),
            "article_name": record.get("article_name") or record.get("artikel_name"),
            "date": record.get("date") or record.get("turnover_date"),
            "articles_value": record.get("articles_value") or record.get("artikelen_waarde"),
            "articles_sold": record.get("articles_sold") or record.get("artikelen_verkocht"),
            "articles_turnover": record.get("articles_turnover") or record.get("artikelen_omzet"),
            "source_key": record.get("id") or f"{record.get('office_id')}:{record.get('date')}:{record.get('article_id')}",
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: office_id + date + article_id."""
        office_id = str(record.get("office_id", ""))
        date_str = str(record.get("date", ""))
        article_id = str(record.get("article_id", ""))
        return f"{office_id}:{date_str}:{article_id}"

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load office_id by AccountantId once (ADR-0008) to avoid N round-trips."""
        rows = db.execute(text("""
            SELECT AccountantId, OfficeId FROM workforce.Offices
        """)).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in rows}
        logger.debug("Turnover: preloaded %d offices", len(self._ref_office_id_by_accountant))
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert turnover record using MERGE statement."""
        office_accountant_id = str(record["office_id"])  # office_id from turnover API is the AccountantId
        office_id = getattr(self, "_ref_office_id_by_accountant", {}).get(office_accountant_id)
        
        if office_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["office_not_found"] += 1
            logger.warning(f"Office not found for turnover {source_key} (office_id/AccountantId={office_accountant_id}), skipping")
            return
        
        # Upsert turnover
        sql = text("""
            MERGE workforce.Turnover AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    ArticleId = :article_id,
                    ArticleName = :article_name,
                    Date = :date,
                    ArticlesValue = :articles_value,
                    ArticlesSold = :articles_sold,
                    ArticlesTurnover = :articles_turnover,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, ArticleId, ArticleName, Date,
                    ArticlesValue, ArticlesSold, ArticlesTurnover,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :article_id, :article_name, :date,
                    :articles_value, :articles_sold, :articles_turnover,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        
        db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "article_id": record.get("article_id"),
            "article_name": record.get("article_name"),
            "date": record["date"],
            "articles_value": record.get("articles_value"),
            "articles_sold": record.get("articles_sold"),
            "articles_turnover": record.get("articles_turnover"),
        })

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        """Run base upsert and attach skip_reasons for Job Run Details (e.g. office_not_found)."""
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info("Turnover skip reasons: %s", dict(self._skip_reasons))
        return stats