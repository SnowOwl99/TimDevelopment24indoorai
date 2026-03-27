"""
Fetch 10 staff records from L4b and report card_fields per record.
Use to verify if Nostradamus returns custom fields (27=VOG, 29=BHV, 30=Sleutelhouder, 32=Sociale Hygiene)
consistently or only for some employees (would indicate Nostradamus glitch).

Requires L4b to pass skipCustomParams=0 when calling Nostradamus staff API.

Run from L5d_workers:
  python tests/fetch_10_staff_card_fields_report.py                 # first 10 overall
  python tests/fetch_10_staff_card_fields_report.py --limit 10     # API returns full list (limit not honored)
  python tests/fetch_10_staff_card_fields_report.py --office-id 9  # scope request to office_id=9 (if API supports)
  python tests/fetch_10_staff_card_fields_report.py Arnhem         # filter after receive (office name contains Arnhem)
"""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode

_worker_dir = Path(__file__).resolve().parent.parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

COMPLIANCE_IDS = (27, 29, 30, 32)  # VOG, BHV Ja/Nee, Sleutelhouder, Sociale Hygiene


def main():
    from worker.config import load_config
    from worker.core.s2s_auth import get_s2s_auth
    import httpx

    config = load_config()
    s2s = get_s2s_auth()
    if not s2s:
        print("INTERNAL_S2S_SECRET not set; cannot call L4b.", file=sys.stderr)
        sys.exit(1)

    # Parse --limit N, --office-id X, and office filter by name (positional).
    limit_param = None
    office_id_param = None
    skip_next = False
    office_args = []
    argv = sys.argv[1:]
    for i, a in enumerate(argv):
        if skip_next:
            skip_next = False
            continue
        if a == "--limit":
            if i + 1 < len(argv):
                try:
                    limit_param = int(argv[i + 1])
                    skip_next = True
                except (ValueError, IndexError):
                    pass
            continue
        if a == "--office-id":
            if i + 1 < len(argv):
                office_id_param = argv[i + 1].strip()
                skip_next = True
            continue
        if not a.startswith("--"):
            office_args.append(a)
    office_filter = office_args[0].strip() if office_args else None

    base_url = f"{config.l4b_data_access_url.rstrip('/')}/nostradamus/staff"
    params = {}
    if limit_param is not None:
        params["limit"] = str(limit_param)
    if office_id_param is not None:
        params["office_id"] = office_id_param
    url = f"{base_url}?{urlencode(params)}" if params else base_url
    headers = s2s.get_auth_headers()
    headers["Accept"] = "application/json"

    print("Call:")
    print(f"  GET {url}")
    if limit_param is not None:
        print(f"  (limit={limit_param} passed to Nostradamus; API may ignore it.)")
    if office_id_param is not None:
        print(f"  (office_id={office_id_param!r} passed to Nostradamus; if supported, response is scoped to that office.)")
    print("  (skipCustomParams=0 for custom fields.)")
    print()

    r = httpx.get(url, headers=headers, timeout=120.0)
    r.raise_for_status()
    data = r.json()

    records = data.get("data", data) if isinstance(data, dict) else data
    if not isinstance(records, list):
        print("Unexpected response shape:", type(data), file=sys.stderr)
        sys.exit(1)

    # Optional office filter (already parsed above)
    if office_filter:
        subset = [
            r for r in records
            if office_filter.lower() in (str(r.get("office_name") or "").lower())
            or office_filter.lower() in (str(r.get("card_office") or "").lower())
        ]
        if not subset:
            print(f"No staff found for office matching {office_filter!r}. Total staff: {len(records)}.", file=sys.stderr)
            sys.exit(1)
        records = subset
        print(f"Filtered to office matching {office_filter!r}: {len(records)} staff")
    else:
        print(f"Total staff returned: {len(records)} (API may honor limit= or return full list)")

    n = min(10, len(records))
    print(f"Checking first {n} employees for card_fields (27=VOG, 29=BHV, 30=Sleutelhouder, 32=Sociale Hygiene)")
    print()

    with_dict = 0
    with_empty_or_list = 0
    missing = 0

    for i, rec in enumerate(records[:n]):
        num = rec.get("card_accountant_number") or rec.get("card_id") or "?"
        name = rec.get("card_name") or rec.get("staff_name") or "?"
        office = rec.get("office_name") or rec.get("card_office") or "?"
        cf = rec.get("card_fields")

        if cf is None:
            kind = "missing"
            missing += 1
            present = []
        elif isinstance(cf, dict):
            kind = "dict"
            with_dict += 1
            present = [str(j) for j in COMPLIANCE_IDS if str(j) in cf]
        elif isinstance(cf, list):
            kind = "list (empty or array)"
            with_empty_or_list += 1
            present = []
        else:
            kind = f"other ({type(cf).__name__})"
            with_empty_or_list += 1
            present = []

        ids_str = ", ".join(present) if present else "none"
        print(f"  {i+1}. #{num} {name} (office {office}): card_fields={kind}  -> IDs present: {ids_str}")

    print()
    print("Summary:")
    print(f"  card_fields is dict with keys: {with_dict}/{n}")
    print(f"  card_fields missing / list / other: {with_empty_or_list + missing}/{n}")
    if with_dict < n and with_dict > 0:
        print("  -> Inconsistent: some have custom fields, some don't (possible Nostradamus API glitch or skipCustomParams).")
    elif with_dict == 0:
        print("  -> No employee has card_fields as object. Ensure L4b passes skipCustomParams=0 to Nostradamus staff API.")
    elif with_dict == n:
        print("  -> All checked employees have card_fields as object.")

if __name__ == "__main__":
    main()
