"""Maps employee request and onboarding form data to Loket API payloads."""

import logging
from calendar import monthrange
from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.database.hr import (
    EmployeeRequest,
    EmployeeTypeFunctionMapping,
    SalaryMapping,
)

logger = logging.getLogger(__name__)

# Fallback department/distributionUnit per LOKET_FIELD_MAPPING_RULES.md (Algemeen)
_DEFAULT_DEPARTMENT = {
    "key": "9ebd69be-efe9-45ac-b4ad-81a9ac930391",
    "code": 0,
    "description": "Algemeen",
}
_DEFAULT_DISTRIBUTION_UNIT = {
    "key": "577526f7-d0c3-4729-b071-7897b470680a",
    "code": 0,
    "description": "Algemeen",
}

# Country key for Netherlands (residentOf mapping)
_COUNTRY_NL = 530
_COUNTRY_BE = 65
_COUNTRY_SURINAME = 730
_COUNTRY_ARUBA = 1007


_FIELD_ALIASES: dict[str, str] = {
    "firstName": "roepnaam",
    "initials": "voorletters",
    "prefix": "voorvoegsel",
    "lastName": "achternaam",
    "dateOfBirth": "geboortedatum",
    "birthDate": "geboortedatum",
    "nationality": "nationaliteit",
    "gender": "geslacht",
    "civilStatus": "burgerlijkeStaat",
    "maritalStatus": "burgerlijkeStaat",
    "lastNameUsage": "gebruikAchternaam",
    "title": "titulatuur",
    "country": "land",
    "postalCode": "postcode",
    "zipCode": "postcode",
    "houseNumber": "huisnummer",
    "houseNumberAddition": "toevoeging",
    "street": "straat",
    "city": "woonplaats",
    "phoneNumber": "priveTelefoonnr",
    "mobilePhone": "priveMobiel",
    "mobilePhoneNumber": "priveMobiel",
    "payrollTaxDeduction": "loonheffingskorting",
    "hoursPerWeek": "uren_per_week",
    "bsn": "bsn",
    "iban": "iban",
}


def _normalize_form_keys(form_data: dict) -> dict:
    """Normalize English camelCase/snake_case form keys to the Dutch keys expected by the mapper."""
    out: dict = {}
    for key, value in form_data.items():
        canonical = _FIELD_ALIASES.get(key, key)
        if canonical not in out:
            out[canonical] = value
    return out


class LoketMapperService:
    """Maps HR data to Loket concept employee payloads."""

    @staticmethod
    def calculate_salary(
        employee_type_id: str, age: int, db: Session
    ) -> Optional[SalaryMapping]:
        """Look up salary from hr.SalaryMappings by employee_type_id and age bracket."""
        mapping = (
            db.query(SalaryMapping)
            .filter(
                SalaryMapping.employee_type_id == employee_type_id,
                SalaryMapping.age_from <= age,
                SalaryMapping.age_to >= age,
                SalaryMapping.is_active == True,
            )
            .first()
        )
        return mapping

    @staticmethod
    def resolve_function_key(
        employee_type_id: str, venue_id: str, db: Session
    ) -> Optional[str]:
        """Look up Loket function key from hr.EmployeeTypeFunctionMappings."""
        mapping = (
            db.query(EmployeeTypeFunctionMapping)
            .filter(
                EmployeeTypeFunctionMapping.employee_type_id == employee_type_id,
                EmployeeTypeFunctionMapping.venue_id == venue_id,
            )
            .first()
        )
        return mapping.loket_function_key if mapping else None

    @staticmethod
    def build_preboarding_payload(
        request: EmployeeRequest,
        salary_mapping: SalaryMapping,
        function_key: str,
    ) -> dict[str, Any]:
        """Build Loket concept employee creation payload from request data."""
        emp_type = (request.employment_type or "").lower()
        hours = float(request.hours_per_week or 0)
        start = request.start_date

        # Basisloon = base + holiday money + holiday pay
        base = float(salary_mapping.base_salary or 0)
        holiday_money = float(salary_mapping.holiday_money or 0)
        holiday_pay = float(salary_mapping.holiday_pay or 0)
        basisloon = base + holiday_money + holiday_pay

        # commissionUntilDate = start + 7 months
        commission_until = None
        if start:
            year, month, day = start.year, start.month + 7, start.day
            while month > 12:
                month -= 12
                year += 1
            max_day = monthrange(year, month)[1]
            day = min(day, max_day)
            commission_until = f"{year:04d}-{month:02d}-{day:02d}"

        payload: dict[str, Any] = {
            "employeeData": {
                "personalDetails": {
                    "firstName": request.employee_first_name,
                    "initials": (request.employee_first_name[:1] + "." if request.employee_first_name else ""),
                    "prefix": "",
                    "lastName": request.employee_last_name,
                    "howToFormatLastName": {"key": 1},
                    "title": {"key": 1},
                    "gender": {"key": 1},
                },
            },
            "employmentData": {
                "commissionFromDate": start.isoformat() if start else None,
                "commissionUntilDate": commission_until,
                "employmentDurationType": {"key": 2},
                "incomeRelationshipNumber": 1,
                "isOnCallEmployment": emp_type == "zero_hours",
                "writtenEmploymentContract": True,
                "typeOfEmployee": {"key": 1},
                "employmentContractType": {"key": 1},
                "hasOnCallAppearanceObligation": True,
                "cancellationPeriodTimeUnit": {"key": 4},
                "isAnonymousEmployee": False,
                "isGemoedsbezwaardNationalInsurance": False,
                "isGemoedsbezwaardEmployeeInsurance": False,
                "signalSalaryScaleAdjustment": False,
                "participation55plusRegulationUWV": False,
                "exemptionInsuranceObligation": {"key": 0},
            },
            "workingHoursData": {
                "calculateWorkingHours": False,
                "deviatingHoursPerWeek": hours if emp_type == "parttime" else 0.0,
                "regularWorkPattern": emp_type in ("parttime", "fulltime"),
                "shift": {
                    "shiftNumber": 1,
                    "fullTimeHoursPerWeek": 40.0,
                    "bonusPercentage": 0.0,
                },
            },
            "wageData": {
                "grossWage": _calc_gross_wage(emp_type, basisloon, hours),
                "grossWageType": {"key": 2 if emp_type == "zero_hours" else 1},
                "applyPayGrade": False,
            },
            "organizationalEntityData": {
                "function": {"key": function_key},
                "department": _DEFAULT_DEPARTMENT,
                "distributionUnit": _DEFAULT_DISTRIBUTION_UNIT,
            },
            "socialSecurityData": {
                "isInsuredForSicknessBenefitsAct": True,
                "isInsuredForUnemploymentInsuranceAct": True,
                "isInsuredForOccupationalDisabilityInsuranceAct": True,
                "healthCareInsuranceActType": {"key": 1},
            },
            "fiscalData": {
                "applyPayrollTaxDeduction": True,
                "applyDeviatingPayrollTaxPercentageOn": {"key": 0},
                "deviatingCalculationRulePayrollTax": {"key": 1},
                "annualSalary": _calc_annual_salary(emp_type, basisloon, hours),
            },
        }

        if emp_type in ("parttime", "fulltime"):
            hpd = 8.0 if emp_type == "fulltime" else (hours / 5.0 if hours else 0)
            payload["workingHoursData"]["workPattern"] = {
                "oddWeeks": {
                    "monday": hpd, "tuesday": hpd, "wednesday": hpd,
                    "thursday": hpd, "friday": hpd, "saturday": 0, "sunday": 0,
                },
                "evenWeeks": {
                    "monday": hpd, "tuesday": hpd, "wednesday": hpd,
                    "thursday": hpd, "friday": hpd, "saturday": 0, "sunday": 0,
                },
            }

        return payload

    @staticmethod
    def map_form_to_loket_update(
        form_data: dict[str, Any], employment_type: str
    ) -> dict[str, Any]:
        """Map onboarding form submission to Loket concept employee update payload."""
        form_data = _normalize_form_keys(form_data)
        emp_type = (employment_type or "").lower()
        hours = float(form_data.get("uren_per_week") or 0)

        payload: dict[str, Any] = {
            "employeeData": {
                "personalDetails": {},
                "address": {},
                "contactInformation": {},
                "identityDocument": {},
            },
            "employmentData": {
                "employmentDurationType": {"key": 2},
                "incomeRelationshipNumber": 1,
                "writtenEmploymentContract": True,
                "typeOfEmployee": {"key": 1},
                "employmentContractType": {"key": 1},
                "hasOnCallAppearanceObligation": True,
                "cancellationPeriodTimeUnit": {"key": 4},
                "isAnonymousEmployee": False,
                "isGemoedsbezwaardNationalInsurance": False,
                "isGemoedsbezwaardEmployeeInsurance": False,
                "signalSalaryScaleAdjustment": False,
                "participation55plusRegulationUWV": False,
                "exemptionInsuranceObligation": {"key": 0},
            },
            "workingHoursData": {
                "calculateWorkingHours": False,
                "deviatingHoursPerWeek": hours if emp_type == "parttime" else 0.0,
                "regularWorkPattern": emp_type in ("parttime", "fulltime"),
                "shift": {
                    "shiftNumber": 1,
                    "fullTimeHoursPerWeek": 40.0,
                    "bonusPercentage": 0.0,
                },
            },
            "organizationalEntityData": {
                "department": _DEFAULT_DEPARTMENT,
                "distributionUnit": _DEFAULT_DISTRIBUTION_UNIT,
            },
            "fiscalData": {
                "applyDeviatingPayrollTaxPercentageOn": {"key": 0},
                "deviatingCalculationRulePayrollTax": {"key": 1},
            },
        }

        # Personal
        _map_personal(form_data, payload["employeeData"]["personalDetails"])
        # Address
        _map_address(form_data, payload["employeeData"]["address"])
        # Contact
        _map_contact(form_data, payload["employeeData"]["contactInformation"])
        # Fiscal
        _map_fiscal(form_data, payload["fiscalData"], payload["employeeData"]["address"])

        if emp_type in ("parttime", "fulltime"):
            hpd = 8.0 if emp_type == "fulltime" else (hours / 5.0 if hours else 0)
            payload["workingHoursData"]["workPattern"] = {
                "oddWeeks": {
                    "monday": hpd, "tuesday": hpd, "wednesday": hpd,
                    "thursday": hpd, "friday": hpd, "saturday": 0, "sunday": 0,
                },
                "evenWeeks": {
                    "monday": hpd, "tuesday": hpd, "wednesday": hpd,
                    "thursday": hpd, "friday": hpd, "saturday": 0, "sunday": 0,
                },
            }

        return payload

    @staticmethod
    def build_extension_payload(
        request: EmployeeRequest,
        current_employment_data: dict[str, Any],
    ) -> dict[str, Any]:
        """Build concept employee payload for extension with updated commissionUntilDate."""
        base = LoketMapperService.build_preboarding_payload(
            request,
            _salary_from_employment(current_employment_data),
            _function_from_employment(current_employment_data),
        )
        if request.end_date:
            base["employmentData"] = base.get("employmentData", {})
            base["employmentData"]["commissionUntilDate"] = request.end_date.isoformat()
        return base

    @staticmethod
    def build_change_payload(
        request: EmployeeRequest,
        change_type: str,
        current_data: dict[str, Any],
    ) -> dict[str, Any]:
        """Build concept employee or update payload for contract change."""
        salary_mapping = _salary_from_employment(current_data)
        function_key = _function_from_employment(current_data)
        if change_type in ("hours", "salary", "function", "employment_type"):
            payload = LoketMapperService.build_preboarding_payload(
                request, salary_mapping, function_key
            )
            if change_type == "hours" and request.hours_per_week is not None:
                payload["workingHoursData"] = payload.get("workingHoursData", {})
                payload["workingHoursData"]["deviatingHoursPerWeek"] = float(
                    request.hours_per_week
                )
            if change_type == "employment_type" and request.employment_type:
                payload["employmentData"] = payload.get("employmentData", {})
                payload["employmentData"]["isOnCallEmployment"] = (
                    request.employment_type.lower() == "zero_hours"
                )
            return payload
        return {"employeeData": {"personalDetails": {}, "address": {}}}


def _salary_from_employment(emp: dict) -> "SalaryMapping":
    """Extract salary mapping from employment data for mapper compatibility."""
    from types import SimpleNamespace
    wage = emp.get("grossWage") or emp.get("grossWageAmount") or 0
    return SimpleNamespace(
        base_salary=float(wage) * 0.9 if wage else 0,
        holiday_money=0,
        holiday_pay=0,
    )


def _function_from_employment(emp: dict) -> str:
    """Extract function key from employment data."""
    return str(emp.get("functionKey") or emp.get("function", {}).get("key") or "default")


def _calc_gross_wage(emp_type: str, basisloon: float, hours: float) -> float:
    """Calculate gross wage for Loket."""
    if emp_type == "zero_hours":
        return round(basisloon, 2)
    h = 40.0 if emp_type == "fulltime" else (hours if hours else 0)
    if h <= 0:
        return 0.0
    return round((basisloon * h * 52) / 12, 2)


def _calc_annual_salary(emp_type: str, basisloon: float, hours: float) -> float:
    """Calculate annual salary for Loket fiscal data."""
    if emp_type == "zero_hours":
        return 8000.0
    h = 40.0 if emp_type == "fulltime" else (hours if hours else 0)
    if h <= 0:
        return 8000.0
    return round(((basisloon * h * 52) / 12) * 12.96, 2)


def _map_personal(form: dict, out: dict) -> None:
    """Map personal details from form to Loket structure."""
    if form.get("roepnaam") is not None:
        out["firstName"] = form["roepnaam"]
    if form.get("voorletters") is not None:
        out["initials"] = form["voorletters"]
    if form.get("voorvoegsel") is not None:
        out["prefix"] = form["voorvoegsel"]
    if form.get("achternaam") is not None:
        out["lastName"] = form["achternaam"]
    if form.get("geboortedatum"):
        val = form["geboortedatum"]
        if isinstance(val, str):
            try:
                dt = datetime.strptime(val, "%Y-%m-%d")
                out["dateOfBirth"] = dt.strftime("%Y-%m-%d")
            except ValueError:
                out["dateOfBirth"] = val
        else:
            out["dateOfBirth"] = val
    if form.get("nationaliteit"):
        try:
            out["nationality"] = {"key": int(form["nationaliteit"])}
        except (ValueError, TypeError):
            pass
    if form.get("geslacht"):
        try:
            out["gender"] = {"key": int(form["geslacht"])}
        except (ValueError, TypeError):
            pass
    if form.get("burgerlijkeStaat"):
        try:
            out["civilStatus"] = {"key": int(form["burgerlijkeStaat"])}
        except (ValueError, TypeError):
            pass
    if form.get("gebruikAchternaam"):
        v = str(form["gebruikAchternaam"]).lower()
        out["howToFormatLastName"] = {"key": 2 if v in ("partner", "2") else 1}
    if form.get("titulatuur"):
        try:
            out["title"] = {"key": int(form["titulatuur"])}
        except (ValueError, TypeError):
            pass


def _map_address(form: dict, out: dict) -> None:
    """Map address from form to Loket structure."""
    if form.get("land"):
        try:
            out["country"] = {"key": int(form["land"])}
        except (ValueError, TypeError):
            pass
    if form.get("postcode") is not None:
        out["postalCode"] = form["postcode"]
    if form.get("huisnummer") is not None:
        try:
            out["houseNumber"] = int(form["huisnummer"])
        except (ValueError, TypeError):
            pass
    if form.get("toevoeging") is not None:
        out["houseNumberAddition"] = form["toevoeging"]
    if form.get("straat") is not None:
        out["street"] = form["straat"]
    if form.get("woonplaats") is not None:
        out["city"] = form["woonplaats"]


def _map_contact(form: dict, out: dict) -> None:
    """Map contact from form to Loket structure."""
    if form.get("priveTelefoonnr") is not None:
        out["phoneNumber"] = form["priveTelefoonnr"]
    if form.get("priveMobiel") is not None:
        out["mobilePhoneNumber"] = form["priveMobiel"]


def _map_fiscal(form: dict, fiscal_out: dict, address: dict) -> None:
    """Map fiscal data from form to Loket structure."""
    if form.get("loonheffingskorting") is not None:
        v = form["loonheffingskorting"]
        if isinstance(v, bool):
            fiscal_out["applyPayrollTaxDeduction"] = v
        elif isinstance(v, str):
            fiscal_out["applyPayrollTaxDeduction"] = v.lower() in (
                "yes", "ja", "true", "1"
            )
        else:
            fiscal_out["applyPayrollTaxDeduction"] = bool(v)

    country_key = address.get("country", {}).get("key") if address.get("country") else None
    if country_key is not None:
        if country_key == _COUNTRY_NL:
            fiscal_out["residentOf"] = {"key": 1}
        elif country_key == _COUNTRY_BE:
            fiscal_out["residentOf"] = {"key": 4}
        elif country_key in (_COUNTRY_SURINAME, _COUNTRY_ARUBA):
            fiscal_out["residentOf"] = {"key": 5}
        else:
            fiscal_out["residentOf"] = {"key": 2 if _is_eu_eea(country_key) else 3}


def _is_eu_eea(key: int) -> bool:
    """Check if country key is EU/EEA/Switzerland/BES (residentOf key 2)."""
    eu_eea = {
        585, 110, 1035, 165, 775, 170, 1023, 220, 225, 185, 255, 300, 305,
        345, 1036, 1037, 455, 480, 620, 635, 640, 685, 1071, 710, 860,
        310, 450, 570, 865, 1092,
    }
    return key in eu_eea
