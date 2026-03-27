"""Workforce schema models (read-only for L4a)."""
from sqlalchemy import Column, String
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER

from app.db.base import Base


class Office(Base):
    """Office model (workforce.Offices) - read-only for venue mapping dropdown."""

    __tablename__ = "Offices"
    __table_args__ = {"schema": "workforce"}

    office_id = Column("OfficeId", UNIQUEIDENTIFIER, primary_key=True)
    name = Column("Name", String(200), nullable=False)
    accountant_id = Column("AccountantId", String(100), nullable=True)  # Nostradamus external ID (numeric)
    source_key = Column("SourceKey", String(100), nullable=False)
    source_system = Column("SourceSystem", String(50), nullable=False, default="nostradamus")


class Employee(Base):
    """Minimal employee model (workforce.Employees) for display-name resolution only.
    App DB is privacy-preserving (no FirstName/LastName); we use AccountantNumber as display label.
    """

    __tablename__ = "Employees"
    __table_args__ = {"schema": "workforce"}

    employee_id = Column("EmployeeId", UNIQUEIDENTIFIER, primary_key=True)
    accountant_number = Column("AccountantNumber", String(100), nullable=True)  # Personnel number for display

