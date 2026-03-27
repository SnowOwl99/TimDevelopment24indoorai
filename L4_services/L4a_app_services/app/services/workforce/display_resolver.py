"""
Resolve internal workforce IDs to display names for the frontend (de-hashing).

Per SAD: IDs are kept internal/hashed in L4 for data protection; the frontend
receives human-readable display names. Resolution happens in L4a using the App DB
(workforce.Offices, workforce.Employees) so responses to L3/L2 already contain
office_name and employee_display_name; the frontend does not need to look up by ID.
"""

from typing import Dict, List

from sqlalchemy.orm import Session

from app.models.database.workforce import Office, Employee


def resolve_office_names(
    db: Session, office_ids: List[str]
) -> Dict[str, str]:
    """
    Resolve internal office UUIDs to display names.
    Returns dict mapping office_id (str UUID) -> name. Never returns the raw UUID
    as a display name; unresolved IDs are omitted so the API can send null and
    the frontend shows a generic label (e.g. "Office").
    """
    if not office_ids:
        return {}
    seen = set()
    unique_ids = []
    for oid in office_ids:
        if not oid or oid in seen:
            continue
        seen.add(oid)
        unique_ids.append(oid)
    if not unique_ids:
        return {}
    try:
        from uuid import UUID
        uuids = []
        for oid in unique_ids:
            try:
                uuids.append(UUID(oid))
            except (ValueError, TypeError):
                continue
        if not uuids:
            return {}
    except ImportError:
        uuids = unique_ids
    offices = db.query(Office).filter(Office.office_id.in_(uuids)).all()
    result = {}
    for o in offices:
        # Normalize to lowercase so lookup matches L4b (pyodbc returns GUIDs uppercase)
        oid_str = str(o.office_id).lower()
        name = (o.name or "").strip()
        if name:
            result[oid_str] = name
    # Do not add result[oid] = oid for missing offices; leave unresolved so API returns null
    return result


def resolve_employee_display_names(
    db: Session, employee_ids: List[str]
) -> Dict[str, str]:
    """
    Resolve internal employee UUIDs to display labels.
    App DB is privacy-preserving (no names); we use AccountantNumber (personnel number)
    or fallback to "Employee".
    Returns dict mapping employee_id (str UUID) -> display string.
    """
    if not employee_ids:
        return {}
    seen = set()
    unique_ids = []
    for eid in employee_ids:
        if not eid or eid in seen:
            continue
        seen.add(eid)
        unique_ids.append(eid)
    if not unique_ids:
        return {}
    try:
        from uuid import UUID
        uuids = []
        for eid in unique_ids:
            try:
                uuids.append(UUID(eid))
            except (ValueError, TypeError):
                continue
        if not uuids:
            return {eid: "Employee" for eid in unique_ids}
    except ImportError:
        uuids = unique_ids
    employees = db.query(Employee).filter(Employee.employee_id.in_(uuids)).all()
    result = {}
    for e in employees:
        # Normalize to lowercase so lookup matches L4b (pyodbc returns GUIDs uppercase)
        eid_str = str(e.employee_id).lower()
        # Prefer employee number (personnel/accountant number) for display; fallback to "Employee"
        result[eid_str] = (e.accountant_number or "").strip() or "Employee"
    for eid in unique_ids:
        if eid and eid.lower() not in result:
            result[eid.lower()] = "Employee"
    return result
