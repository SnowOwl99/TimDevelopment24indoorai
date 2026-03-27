"""Budget prognosis models (workforce.BudgetPrognosis, workforce.BudgetPrognosisSheets).

Stores budgeted hours and personnel costs per venue per day,
uploaded via Excel files as a temporary solution for data that
Nostradamus does not expose via its API.
"""
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Numeric, String
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.sql import func

from app.db.base import Base


class BudgetPrognosis(Base):
    __tablename__ = "BudgetPrognosis"
    __table_args__ = {"schema": "workforce"}

    budget_prognosis_id = Column(
        "BudgetPrognosisId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid()
    )
    office_id = Column(
        "OfficeId",
        UNIQUEIDENTIFIER,
        ForeignKey("workforce.Offices.OfficeId"),
        nullable=False,
    )
    budget_date = Column("BudgetDate", Date, nullable=False)
    budget_hours = Column("BudgetHours", Numeric(12, 4), nullable=True)
    personnel_costs = Column("PersonnelCosts", Numeric(12, 2), nullable=True)
    upload_batch_id = Column("UploadBatchId", UNIQUEIDENTIFIER, nullable=False)
    source_file_name = Column("SourceFileName", String(500), nullable=True)
    uploaded_by = Column("UploadedBy", UNIQUEIDENTIFIER, nullable=True)
    created_at = Column(
        "CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False
    )
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )


class BudgetPrognosisSheet(Base):
    """Tracks Excel sheet names seen during budget prognosis uploads."""

    __tablename__ = "BudgetPrognosisSheets"
    __table_args__ = {"schema": "workforce"}

    sheet_name = Column("SheetName", String(200), primary_key=True)
    is_matched = Column("IsMatched", Boolean, nullable=False, server_default="0")
    matched_office_id = Column("MatchedOfficeId", UNIQUEIDENTIFIER, nullable=True)
    source_file_name = Column("SourceFileName", String(500), nullable=True)
    last_seen_at = Column(
        "LastSeenAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False
    )
