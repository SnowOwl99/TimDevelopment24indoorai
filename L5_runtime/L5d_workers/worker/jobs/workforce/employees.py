"""
Sync job for workforce.Employees table.

This is a complex sync job that:
1. Fetches employee data from Nostradamus
2. Transforms data (privacy-preserving: removes PII, hashes IDs)
3. Calculates age from DateOfBirth
4. Upserts to workforce.Employees
5. Generates EmployeeHash entries

Uses bulk staging + MERGE (ADR-0008) when bulk_upsert_chunk_size > 0.
"""

import hashlib
import logging
from collections import defaultdict
from datetime import date
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)

_EMPLOYEES_STAGING_INSERT_BATCH = 80  # 24 cols -> 2100/24


class EmployeesSyncJob(WorkforceSyncJobBase):
    """Sync job for employees/staff data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Employees",
            l4b_endpoint="/nostradamus/staff",
            bulk_upsert_chunk_size=3000,
        )
        self._skip_reasons: Dict[str, int] = defaultdict(int)

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load offices, departments, teams, functions for bulk lookup (ADR-0008)."""
        office_rows = db.execute(text("SELECT AccountantId, OfficeId FROM workforce.Offices")).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in office_rows}
        dept_rows = db.execute(text(
            "SELECT OfficeId, SourceKey, DepartmentId FROM workforce.Departments WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_department_id = {(r[0], str(r[1])): r[2] for r in dept_rows}
        team_rows = db.execute(text(
            "SELECT DepartmentId, SourceKey, TeamId FROM workforce.Teams WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_team_id = {(r[0], str(r[1])): r[2] for r in team_rows}
        func_rows = db.execute(text(
            "SELECT OfficeId, SourceKey, FunctionId FROM workforce.Functions WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_function_id = {(r[0], str(r[1])): r[2] for r in func_rows}
        logger.debug(
            "Employees: preloaded %d offices, %d depts, %d teams, %d functions",
            len(self._ref_office_id_by_accountant), len(self._ref_department_id),
            len(self._ref_team_id), len(self._ref_function_id),
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_dept = getattr(self, "_ref_department_id", {})
        ref_team = getattr(self, "_ref_team_id", {})
        ref_func = getattr(self, "_ref_function_id", {})
        skip = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_guid = ref_office.get(str(r["office_id"]))
            if office_guid is None:
                if skip is not None:
                    skip["office_not_found"] += 1
                continue
            dept_sk = str(r.get("department_id") or "")
            team_sk = str(r.get("team_id") or "")
            func_sk = str(r.get("function_id") or "")
            department_id = ref_dept.get((office_guid, dept_sk)) if dept_sk else None
            team_id = ref_team.get((department_id, team_sk)) if department_id and team_sk else None
            function_id = ref_func.get((office_guid, func_sk)) if func_sk else None
            start_date = r.get("start_date")
            if start_date is None:
                start_date = date.today()
            contract_hours = self._normalize_contract_hours(r.get("contract_hours"))
            end_date = r.get("end_date")
            if end_date and isinstance(end_date, date) and start_date and end_date < start_date:
                end_date = None
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": str(r["source_key"]),
                "office_id": office_guid,
                "department_id": department_id,
                "team_id": team_id,
                "function_id": function_id,
                "accountant_number": r.get("accountant_number"),
                "date_of_birth": r.get("date_of_birth"),
                "gender": r.get("gender"),
                "address_city": r.get("address_city"),
                "address_country": r.get("address_country") or "Nederland",
                "contract_type": r.get("contract_type"),
                "contract_profile": r.get("contract_profile"),
                "employment_type": r.get("employment_type", "nul uren"),
                "salary_rate": r.get("salary_rate"),
                "start_date": start_date,
                "end_date": end_date,
                "contract_hours": contract_hours,
                "hourly_salary": r.get("hourly_salary"),
                "status": r.get("status", "active"),
                "vog": r.get("vog"),
                "bhv": r.get("bhv"),
                "sociale_hygiene": r.get("sociale_hygiene"),
                "sleutelhouder": r.get("sleutelhouder"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        # Start-of-run truncate so a previous failed run never leaves stale staging data (ADR-0008).
        db.execute(text("TRUNCATE TABLE workforce.EmployeesStaging"))
        db.execute(text("TRUNCATE TABLE workforce.EmployeeHashStaging"))

        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        n_before_dedupe = len(staging_rows)
        # One row per (SourceSystem, SourceKey): if the source returns the same employee twice (e.g. profile
        # updated in the fetch window), keep the last occurrence so the latest data wins.
        seen = {}
        for row in staging_rows:
            seen[(row["source_system"], row["source_key"])] = row
        staging_rows = list(seen.values())

        skipped = len(records) - len(staging_rows)  # includes filtered-out and duplicates
        skip_reasons = dict(self._skip_reasons)
        if n_before_dedupe > len(staging_rows):
            skip_reasons["duplicate"] = skip_reasons.get("duplicate", 0) + (n_before_dedupe - len(staging_rows))
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        for start in range(0, len(staging_rows), _EMPLOYEES_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _EMPLOYEES_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(
                    f"(:s{b},:k{b},:o{b},:d{b},:t{b},:f{b},:an{b},:dob{b},:g{b},:ac{b},:aco{b},:ct{b},:cp{b},:et{b},:sr{b},:sd{b},:ed{b},:ch{b},:hs{b},:st{b},:v{b},:bh{b},:sh{b},:sl{b})"
                )
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"d{b}"] = row["department_id"]
                params[f"t{b}"] = row["team_id"]
                params[f"f{b}"] = row["function_id"]
                params[f"an{b}"] = row["accountant_number"]
                params[f"dob{b}"] = row["date_of_birth"]
                params[f"g{b}"] = row["gender"]
                params[f"ac{b}"] = row["address_city"]
                params[f"aco{b}"] = row["address_country"]
                params[f"ct{b}"] = row["contract_type"]
                params[f"cp{b}"] = row["contract_profile"]
                params[f"et{b}"] = row["employment_type"]
                params[f"sr{b}"] = row["salary_rate"]
                params[f"sd{b}"] = row["start_date"]
                params[f"ed{b}"] = row["end_date"]
                params[f"ch{b}"] = row["contract_hours"]
                params[f"hs{b}"] = row["hourly_salary"]
                params[f"st{b}"] = row["status"]
                params[f"v{b}"] = row["vog"]
                params[f"bh{b}"] = row["bhv"]
                params[f"sh{b}"] = row["sociale_hygiene"]
                params[f"sl{b}"] = row["sleutelhouder"]
            db.execute(text(
                "INSERT INTO workforce.EmployeesStaging (SourceSystem, SourceKey, OfficeId, DepartmentId, TeamId, FunctionId, "
                "AccountantNumber, DateOfBirth, Gender, AddressCity, AddressCountry, ContractType, ContractProfile, EmploymentType, "
                "SalaryRate, StartDate, EndDate, ContractHours, HourlySalary, Status, Vog, Bhv, SocialeHygiene, Sleutelhouder) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        # MERGE from deduplicated source so duplicate (SourceSystem, SourceKey) in staging never cause "UPDATE or DELETE same row more than once".
        # OUTPUT $action returns one row per affected row ('INSERT' or 'UPDATE') so we can report real counts.
        merge_result = db.execute(text("""
            MERGE workforce.Employees AS target
            USING (
                SELECT SourceSystem, SourceKey, OfficeId, DepartmentId, TeamId, FunctionId, AccountantNumber, DateOfBirth, Gender, AddressCity, AddressCountry, ContractType, ContractProfile, EmploymentType, SalaryRate, StartDate, EndDate, ContractHours, HourlySalary, Status, Vog, Bhv, SocialeHygiene, Sleutelhouder
                FROM (
                    SELECT *, ROW_NUMBER() OVER (PARTITION BY SourceSystem, SourceKey ORDER BY (SELECT NULL)) AS rn
                    FROM workforce.EmployeesStaging
                ) sub
                WHERE rn = 1
            ) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, DepartmentId = source.DepartmentId, TeamId = source.TeamId, FunctionId = source.FunctionId,
                AccountantNumber = source.AccountantNumber, DateOfBirth = source.DateOfBirth, Gender = source.Gender,
                AddressCity = source.AddressCity, AddressCountry = source.AddressCountry, ContractType = source.ContractType,
                ContractProfile = source.ContractProfile, EmploymentType = source.EmploymentType, SalaryRate = source.SalaryRate,
                StartDate = source.StartDate, EndDate = source.EndDate, ContractHours = source.ContractHours, HourlySalary = source.HourlySalary,
                Status = source.Status, Vog = source.Vog, Bhv = source.Bhv, SocialeHygiene = source.SocialeHygiene, Sleutelhouder = source.Sleutelhouder,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (
                OfficeId, DepartmentId, TeamId, FunctionId, AccountantNumber, DateOfBirth, Gender,
                AddressCity, AddressCountry, ContractType, ContractProfile, EmploymentType, SalaryRate,
                StartDate, EndDate, ContractHours, HourlySalary, Status, Vog, Bhv, SocialeHygiene, Sleutelhouder,
                SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
            )
            VALUES (
                source.OfficeId, source.DepartmentId, source.TeamId, source.FunctionId, source.AccountantNumber, source.DateOfBirth, source.Gender,
                source.AddressCity, source.AddressCountry, source.ContractType, source.ContractProfile, source.EmploymentType, source.SalaryRate,
                source.StartDate, source.EndDate, source.ContractHours, source.HourlySalary, source.Status,
                source.Vog, source.Bhv, source.SocialeHygiene, source.Sleutelhouder,
                source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
            )
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.EmployeesStaging"))

        # Update EmployeeHash for all employees we just merged (same as row-by-row path)
        source_keys = [row["source_key"] for row in staging_rows]
        try:
            from worker.cpp.hash import generate_employee_hash
        except ImportError:
            generate_employee_hash = None
        for i in range(0, len(source_keys), 500):
            chunk_keys = source_keys[i : i + 500]
            placeholders = ", ".join(f"(:k{j})" for j in range(len(chunk_keys)))
            params = {f"k{j}": k for j, k in enumerate(chunk_keys)}
            params["sys"] = self.source_system
            rows = db.execute(text(
                f"SELECT EmployeeId FROM workforce.Employees WHERE SourceSystem = :sys AND SourceKey IN ({placeholders})"
            ), params).fetchall()
            if not rows:
                continue
            hash_rows = []
            for (employee_id,) in rows:
                if generate_employee_hash:
                    h = generate_employee_hash(str(employee_id))
                else:
                    h = hashlib.sha256(f"employee:{employee_id}".encode()).hexdigest()
                hash_rows.append((employee_id, h))
            for h_start in range(0, len(hash_rows), 200):
                h_batch = hash_rows[h_start : h_start + 200]
                h_placeholders = ", ".join(f"(:e{n},:h{n})" for n in range(len(h_batch)))
                h_params = {}
                for n, (eid, h) in enumerate(h_batch):
                    h_params[f"e{n}"] = eid
                    h_params[f"h{n}"] = h
                db.execute(text(
                    "INSERT INTO workforce.EmployeeHashStaging (EmployeeId, Hash) VALUES " + h_placeholders
                ), h_params)
                db.execute(text("""
                    MERGE workforce.EmployeeHash AS target
                    USING workforce.EmployeeHashStaging AS source ON target.EmployeeId = source.EmployeeId
                    WHEN MATCHED THEN UPDATE SET Hash = source.Hash
                    WHEN NOT MATCHED THEN INSERT (EmployeeId, Hash, CreatedAt) VALUES (source.EmployeeId, source.Hash, SYSUTCDATETIME());
                """))
                db.execute(text("TRUNCATE TABLE workforce.EmployeeHashStaging"))
        return {
            "records_synced": len(staging_rows),
            "records_inserted": action_counts["INSERT"],
            "records_updated": action_counts["UPDATE"],
            "records_skipped": skipped,
            "skip_reasons": skip_reasons,
        }
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform employee record from L4b format (privacy-preserving)."""
        # Calculate age from DateOfBirth if available
        age = None
        date_of_birth = (
            record.get("date_of_birth") 
            or record.get("DateOfBirth") 
            or record.get("card_date_of_birth")
        )
        if date_of_birth:
            try:
                if isinstance(date_of_birth, str):
                    dob = date.fromisoformat(date_of_birth[:10])
                else:
                    dob = date_of_birth
                today = date.today()
                age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
            except Exception as e:
                logger.warning(f"Could not calculate age from {date_of_birth}: {e}")
        
        # Parse start_date - required field, use today as default if missing
        start_date_raw = (
            record.get("start_date") 
            or record.get("StartDate") 
            or record.get("card_start")
        )
        
        start_date = None
        if start_date_raw:
            try:
                if isinstance(start_date_raw, str):
                    # Handle empty strings
                    if start_date_raw.strip():
                        start_date = date.fromisoformat(start_date_raw[:10])
                    else:
                        start_date = None
                elif isinstance(start_date_raw, date):
                    start_date = start_date_raw
                else:
                    start_date = None
            except Exception as e:
                logger.warning(f"Could not parse start_date from {start_date_raw}: {e}")
                start_date = None
        
        # StartDate is NOT NULL, so provide a default if still None
        if start_date is None:
            start_date = date.today()
            logger.debug(f"Missing or invalid start_date for employee {record.get('card_id') or record.get('id')}, using today ({start_date}) as default")
        
        # Parse end_date - optional field
        end_date_raw = (
            record.get("end_date") 
            or record.get("EndDate") 
            or record.get("card_end")
        )
        end_date = None
        if end_date_raw:
            # Convert empty strings to None
            if isinstance(end_date_raw, str) and end_date_raw.strip() == '':
                end_date = None
            else:
                try:
                    if isinstance(end_date_raw, str):
                        end_date = date.fromisoformat(end_date_raw[:10])
                    elif isinstance(end_date_raw, date):
                        end_date = end_date_raw
                except Exception as e:
                    logger.warning(f"Could not parse end_date from {end_date_raw}: {e}")
                    end_date = None
        
        # Validate end_date >= start_date if both are provided
        if end_date and start_date and end_date < start_date:
            logger.warning(
                f"EndDate ({end_date}) is before StartDate ({start_date}) for employee {source_key}. "
                f"Setting EndDate to None."
            )
            end_date = None
        
        # Calculate status based on end_date
        # If end_date exists and is <= today, employee is inactive
        # Otherwise, employee is active
        today = date.today()
        if end_date and end_date <= today:
            status = "inactive"
        else:
            status = "active"
        
        # Normalize contract_hours (needed for employment_type derivation)
        contract_hours_normalized = self._normalize_contract_hours(
            record.get("contract_hours") or record.get("ContractHours") or record.get("card_contract_hours")
        )
        
        # Extract required fields first for validation
        # IMPORTANT: Use card_office as the home office (employees can work at multiple offices,
        # but card_office is their primary/home office)
        office_id = record.get("card_office") or record.get("office_id") or record.get("filiaal_id")
        source_key = record.get("id") or record.get("card_id")
        
        # Validate required fields
        if not office_id:
            logger.debug(
                f"Skipping employee record with missing office_id: "
                f"source_key={source_key}"
            )
            return {}
        
        if not source_key:
            logger.debug(
                f"Skipping employee record with missing source_key (id/card_id)"
            )
            return {}
        
        return {
            "office_id": office_id,
            "department_id": record.get("department_id") or record.get("afdeling_id") or record.get("card_department"),
            "team_id": record.get("team_id") or record.get("card_team"),
            "function_id": record.get("function_id") or record.get("functie_id") or record.get("card_function"),
            "accountant_number": record.get("accountant_number") or record.get("card_accountant_number") or record.get("card_clock_number"),
            "date_of_birth": date_of_birth,
            "age": age,
            "gender": record.get("gender") or record.get("Gender") or record.get("card_gender"),
            "address_city": record.get("address_city") or record.get("AddressCity") or record.get("card_address_city"),
            "address_country": record.get("address_country") or record.get("AddressCountry") or record.get("card_address_country") or "Nederland",
            "contract_type": record.get("contract_type") or record.get("card_contract_profile"),
            "contract_profile": record.get("contract_profile_id") or record.get("card_contract_profile"),
            "salary_rate": record.get("salary_rate") or record.get("card_salary_rate"),
            "start_date": start_date,
            "end_date": end_date,
            "contract_hours": contract_hours_normalized,
            "employment_type": self._derive_employment_type(contract_hours_normalized),
            "hourly_salary": record.get("hourly_salary") or record.get("HourlySalary") or record.get("card_hourly_salary"),
            "status": status,  # Calculated from end_date (inactive if end_date <= today, else active)
            "vog": self._extract_compliance_field(record, "vog", field_id=27, top_level_keys=("Vog", "vog", "VOG", "card_vog")),
            "bhv": self._extract_compliance_field(record, "bhv", field_id=29, top_level_keys=("Bhv", "bhv", "BHV", "card_bhv")),  # Personeelskaart: BHV Ja/Nee = field 29; 33/34 = Vervaldatum BHV (date, add later)
            "sociale_hygiene": self._extract_compliance_field(record, "sociale_hygiene", field_id=32, top_level_keys=("SocialeHygiene", "sociale_hygiene", "Sociale Hygiëne", "card_sociale_hygiene")),
            "sleutelhouder": self._extract_compliance_field(record, "sleutelhouder", field_id=30, top_level_keys=("Sleutelhouder", "sleutelhouder", "card_sleutelhouder")),
            "source_key": source_key,
        }
    
    def _derive_employment_type(self, contract_hours: float | None) -> str:
        """
        Derive employment type from contract hours.
        
        Rules:
        - ContractHours >= 40: 'full-time'
        - ContractHours > 0 and < 40: 'part-time'
        - ContractHours is NULL or 0: 'nul uren' (0 hour employees)
        """
        if contract_hours is None or contract_hours == 0:
            return "nul uren"
        
        if contract_hours >= 40:
            return "full-time"
        elif contract_hours > 0:
            return "part-time"
        else:
            return "nul uren"
    
    def _extract_from_card_fields(self, record: Dict[str, Any], field_name: str, field_id: int = None) -> str | None:
        """
        Extract value from card_fields JSON object.
        
        Personeelskaart field IDs: 27=VOG, 29=BHV (Ja/Nee), 30=Sleutelhouder, 32=Sociale Hygiene; 33/34=Vervaldatum BHV (date).
        Values are typically "0"/"1" or Ja/Nee for boolean fields.
        
        Values are typically strings "0" or "1" for boolean fields, or date strings for date fields.
        """
        card_fields = record.get("card_fields")
        if not card_fields:
            return None
        
        # card_fields might be a JSON string or already a dict
        if isinstance(card_fields, str):
            try:
                import json
                card_fields = json.loads(card_fields)
            except (json.JSONDecodeError, TypeError):
                return None
        
        if not isinstance(card_fields, dict):
            return None
        
        # Try to find by field_id first (more reliable)
        if field_id is not None:
            field_key = str(field_id)
            if field_key in card_fields:
                value = card_fields[field_key]
                # Convert to string and normalize
                # For boolean fields: "1" or 1 = yes, "0" or 0 = no
                if value in ("1", 1, True, "Ja", "ja"):
                    return "Ja"
                elif value in ("0", 0, False, "Nee", "nee"):
                    return "No"
                elif value in ("", None):
                    return None
                elif isinstance(value, str) and value.strip():
                    # For date fields or other string values, return as-is
                    return value.strip()
                return None
        
        # Fallback: try to find by field name (case-insensitive)
        field_name_lower = field_name.lower()
        for key, value in card_fields.items():
            if isinstance(key, str) and field_name_lower in key.lower():
                if value in ("1", 1, True, "Ja", "ja"):
                    return "Ja"
                elif value in ("0", 0, False, "Nee", "nee"):
                    return "No"
                elif value in ("", None):
                    return None
                elif isinstance(value, str) and value.strip():
                    return value.strip()
                return None
        
        return None
    
    def _normalize_ja_nee(self, value: Any) -> str | None:
        """Normalize a Ja/Nee-style value to 'Ja' or 'No'. Returns None if empty or unrecognized."""
        if value is None:
            return None
        if value in ("1", 1, True, "Ja", "ja", "yes", "Yes"):
            return "Ja"
        if value in ("0", 0, False, "Nee", "nee", "no", "No"):
            return "No"
        if isinstance(value, str) and value.strip():
            v = value.strip()
            if v.lower() in ("ja", "yes", "1"):
                return "Ja"
            if v.lower() in ("nee", "no", "0"):
                return "No"
        return None
    
    def _extract_compliance_field(
        self,
        record: Dict[str, Any],
        field_name: str,
        field_id: int | None = None,
        field_ids_extra: tuple[int, ...] = (),
        top_level_keys: tuple[str, ...] = (),
    ) -> str | None:
        """
        Extract VOG/BHV/Sociale Hygiene/Sleutelhouder from record.
        Tries card_fields first (by field_id, then field_ids_extra), then by name, then top-level keys.
        Nostradamus Personeelskaart: 27=VOG, 29/33=BHV, 30=Sleutelhouder, 32=Sociale Hygiene.
        """
        # 1) card_fields by primary field_id (e.g. 27 for VOG)
        value = self._extract_from_card_fields(record, field_name, field_id=field_id)
        if value is not None:
            return value
        # 2) card_fields by extra field_ids (e.g. BHV can be 29 or 33)
        for fid in field_ids_extra:
            value = self._extract_from_card_fields(record, field_name, field_id=fid)
            if value is not None:
                return value
        # 3) Top-level keys (API might flatten Eigen informatie onto the record)
        for key in top_level_keys:
            raw = record.get(key)
            value = self._normalize_ja_nee(raw)
            if value is not None:
                return value
        return None
    
    def _normalize_contract_hours(self, value: Any) -> float | None:
        """
        Normalize contract_hours value:
        - Convert empty strings to None
        - Convert '0' string to None (violates CHECK constraint)
        - Convert numeric 0 to None
        - Convert valid numbers to float
        """
        if value is None:
            return None
        
        # Convert empty strings to None
        if isinstance(value, str) and value.strip() == '':
            return None
        
        # Convert '0' string to None (violates CHECK constraint CK_Employees_ContractHoursPositive)
        if isinstance(value, str) and value.strip() == '0':
            return None
        
        # Convert numeric 0 to None
        try:
            num_value = float(value)
            if num_value == 0:
                return None
            if num_value < 0:
                logger.warning(f"ContractHours is negative ({num_value}), setting to None")
                return None
            return num_value
        except (ValueError, TypeError):
            logger.warning(f"Could not convert ContractHours '{value}' to number, setting to None")
            return None
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> bool:
        """Upsert employee record and generate hash."""
        # Lookup foreign key IDs
        # Match office by AccountantId (numeric ID) instead of SourceKey (hashed)
        lookup_sql = text("""
            SELECT 
                o.OfficeId,
                d.DepartmentId,
                t.TeamId,
                f.FunctionId
            FROM workforce.Offices o
            LEFT JOIN workforce.Departments d ON d.OfficeId = o.OfficeId 
                AND d.SourceSystem = :source_system 
                AND d.SourceKey = :dept_source_key
            LEFT JOIN workforce.Teams t ON t.DepartmentId = d.DepartmentId 
                AND t.SourceSystem = :source_system 
                AND t.SourceKey = :team_source_key
            LEFT JOIN workforce.Functions f ON f.OfficeId = o.OfficeId 
                AND f.SourceSystem = :source_system 
                AND f.SourceKey = :func_source_key
            WHERE o.AccountantId = :office_accountant_id
        """)
        
        # Use card_office as the home office (employees can work at multiple offices,
        # but card_office is their primary/home office)
        # Use card_office as the home office AccountantId (employees can work at multiple offices,
        # but card_office is their primary/home office)
        office_accountant_id = str(record["office_id"])  # This is card_office (home office AccountantId)
        dept_source_key = str(record.get("department_id", ""))
        team_source_key = str(record.get("team_id", ""))
        func_source_key = str(record.get("function_id", ""))
        
        lookup_result = db.execute(lookup_sql, {
            "office_accountant_id": office_accountant_id,
            "source_system": self.source_system,
            "dept_source_key": dept_source_key,
            "team_source_key": team_source_key,
            "func_source_key": func_source_key,
        }).first()
        
        if not lookup_result:
            # Check if office exists
            check_office_sql = text("""
                SELECT AccountantId, Name FROM workforce.Offices
                WHERE AccountantId = :office_accountant_id
            """)
            office_exists = db.execute(check_office_sql, {
                "office_accountant_id": office_accountant_id,
            }).first()
            
            if not office_exists:
                logger.warning(
                    f"Office not found for employee (source_key={source_key}, office_id/AccountantId={office_accountant_id}). "
                    f"Run workforce.sync.offices first. Skipping employee."
                )
            else:
                logger.warning(
                    f"Employee lookup failed (source_key={source_key}, office_id/AccountantId={office_accountant_id}, "
                    f"dept_id={dept_source_key or 'N/A'}, team_id={team_source_key or 'N/A'}, func_id={func_source_key or 'N/A'}). "
                    f"Office exists but optional relationships (department/team/function) may be missing. Skipping employee."
                )
            return False  # Return False to indicate record was skipped
        
        office_id, department_id, team_id, function_id = lookup_result
        
        # Ensure start_date is never None (required field)
        start_date = record.get("start_date")
        if start_date is None:
            start_date = date.today()
            logger.warning(f"start_date was None for employee {source_key}, defaulting to {start_date}")
        
        # Normalize contract_hours (convert '0' and empty strings to None)
        contract_hours = self._normalize_contract_hours(record.get("contract_hours"))
        
        # Normalize end_date (ensure it's None if empty string, and validate >= start_date)
        end_date = record.get("end_date")
        if end_date is not None:
            # If end_date is an empty string, convert to None
            if isinstance(end_date, str) and end_date.strip() == '':
                end_date = None
            # Validate end_date >= start_date
            elif isinstance(end_date, date) and end_date < start_date:
                logger.warning(
                    f"EndDate ({end_date}) is before StartDate ({start_date}) for employee {source_key}. "
                    f"Setting EndDate to None."
                )
                end_date = None
        
        # Upsert employee (OUTPUT $action so we can log insert vs update counts)
        sql = text("""
            MERGE workforce.Employees AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    DepartmentId = :department_id,
                    TeamId = :team_id,
                    FunctionId = :function_id,
                    AccountantNumber = :accountant_number,
                    DateOfBirth = :date_of_birth,
                    Gender = :gender,
                    AddressCity = :address_city,
                    AddressCountry = :address_country,
                    ContractType = :contract_type,
                    ContractProfile = :contract_profile,
                    EmploymentType = :employment_type,
                    SalaryRate = :salary_rate,
                    StartDate = :start_date,
                    EndDate = :end_date,
                    ContractHours = :contract_hours,
                    HourlySalary = :hourly_salary,
                    Status = :status,
                    Vog = :vog,
                    Bhv = :bhv,
                    SocialeHygiene = :sociale_hygiene,
                    Sleutelhouder = :sleutelhouder,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, DepartmentId, TeamId, FunctionId,
                    AccountantNumber, DateOfBirth, Gender,
                    AddressCity, AddressCountry,
                    ContractType, ContractProfile, EmploymentType, SalaryRate,
                    StartDate, EndDate, ContractHours, HourlySalary, Status,
                    Vog, Bhv, SocialeHygiene, Sleutelhouder,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :department_id, :team_id, :function_id,
                    :accountant_number, :date_of_birth, :gender,
                    :address_city, :address_country,
                    :contract_type, :contract_profile, :employment_type, :salary_rate,
                    :start_date, :end_date, :contract_hours, :hourly_salary, :status,
                    :vog, :bhv, :sociale_hygiene, :sleutelhouder,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                )
            OUTPUT $action AS MergeAction;
        """)

        result = db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "department_id": department_id,
            "team_id": team_id,
            "function_id": function_id,
            "accountant_number": record.get("accountant_number"),
            "date_of_birth": record.get("date_of_birth"),
            "gender": record.get("gender"),
            "address_city": record.get("address_city"),
            "address_country": record.get("address_country"),
            "contract_type": record.get("contract_type"),
            "contract_profile": record.get("contract_profile"),
            "employment_type": record.get("employment_type"),
            "salary_rate": record.get("salary_rate"),
            "start_date": start_date,
            "end_date": end_date,
            "contract_hours": contract_hours,
            "hourly_salary": record.get("hourly_salary"),
            "status": record.get("status", "active"),
            "vog": record.get("vog"),
            "bhv": record.get("bhv"),
            "sociale_hygiene": record.get("sociale_hygiene"),
            "sleutelhouder": record.get("sleutelhouder"),
        })
        row = result.fetchone()
        merge_action = (row[0] if row else "").strip().upper() if row else ""
        # Return "insert" or "update" for base class to count; SQL Server $action is 'INSERT' or 'UPDATE'
        action = "insert" if merge_action == "INSERT" else "update" if merge_action == "UPDATE" else True

        # Generate EmployeeHash entry (for privacy-preserving analytics)
        # Get the EmployeeId we just inserted/updated
        employee_sql = text("""
            SELECT EmployeeId FROM workforce.Employees
            WHERE SourceSystem = :source_system AND SourceKey = :source_key
        """)
        
        employee_result = db.execute(employee_sql, {
            "source_system": self.source_system,
            "source_key": source_key,
        }).first()
        
        if employee_result:
            employee_id = employee_result[0]
            # Generate hash (using C++ extension for performance if available)
            try:
                from worker.cpp.hash import generate_employee_hash
                employee_hash = generate_employee_hash(str(employee_id))
            except ImportError:
                # Fallback to Python implementation
                import hashlib
                employee_hash = hashlib.sha256(f"employee:{employee_id}".encode()).hexdigest()
            
            # Upsert hash
            # Note: EmployeeHash table has Hash column (not HashValue) and no UpdatedAt column
            hash_sql = text("""
                MERGE workforce.EmployeeHash AS target
                USING (SELECT :employee_id AS EmployeeId) AS source
                ON target.EmployeeId = source.EmployeeId
                WHEN NOT MATCHED THEN
                    INSERT (EmployeeId, Hash, CreatedAt)
                    VALUES (:employee_id, :hash_value, SYSUTCDATETIME())
                WHEN MATCHED THEN
                    UPDATE SET Hash = :hash_value;
            """)
            
            db.execute(hash_sql, {
                "employee_id": employee_id,
                "hash_value": employee_hash,
            })

        return action

