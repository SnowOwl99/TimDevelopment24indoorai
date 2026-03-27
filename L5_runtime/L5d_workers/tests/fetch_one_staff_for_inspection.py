"""
Fetch one staff record from L4b Nostradamus endpoint and print as JSON.
Use this to inspect card_fields (e.g. 27=VOG, 29/33=BHV, 30=Sleutelhouder, 32=Sociale Hygiene).
Run from repo root or L5d_workers: python tests/fetch_one_staff_for_inspection.py
"""

import json
import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).resolve().parent.parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

def main():
    from worker.config import load_config
    from worker.core.s2s_auth import get_s2s_auth
    import httpx

    config = load_config()
    s2s = get_s2s_auth()
    if not s2s:
        print("INTERNAL_S2S_SECRET not set; cannot call L4b.", file=sys.stderr)
        sys.exit(1)

    url = f"{config.l4b_data_access_url.rstrip('/')}/nostradamus/staff"
    headers = s2s.get_auth_headers()
    headers["Accept"] = "application/json"

    r = httpx.get(url, headers=headers, timeout=60.0)
    r.raise_for_status()
    data = r.json()

    # L4b returns { "data": [...], "element": "staff", "count": N } or a list
    records = data.get("data", data) if isinstance(data, dict) else data
    if not isinstance(records, list):
        print("Unexpected response shape:", type(data), file=sys.stderr)
        sys.exit(1)
    if not records:
        print("No staff records returned.", file=sys.stderr)
        sys.exit(1)

    # Optional: filter by accountant number (e.g. python ... 77) or office name (e.g. python ... Gouda)
    one = records[0]
    if len(sys.argv) > 1:
        want = sys.argv[1].strip()
        for r in records:
            if str(r.get("card_accountant_number") or "").strip() == want:
                one = r
                print(f"Found employee with card_accountant_number={want!r}")
                break
            if want.lower() in (str(r.get("office_name") or "").lower(), str(r.get("card_office") or "")):
                one = r
                print(f"Found employee in office matching {want!r}")
                break
        else:
            # try matching any key containing the search term
            for r in records:
                if want in str(r.get("card_accountant_number") or ""):
                    one = r
                    print(f"Using first match card_accountant_number={r.get('card_accountant_number')!r} for search {want!r}")
                    break

    # Personeelskaart: 27=VOG, 29=BHV (Ja/Nee), 30=Sleutelhouder, 32=Sociale Hygiene; 33/34=Vervaldatum BHV (date)
    cf = one.get("card_fields")
    if isinstance(cf, str):
        try:
            cf = json.loads(cf)
        except Exception:
            cf = None
    print("First employee (top-level keys):", list(one.keys()))
    if cf is not None and isinstance(cf, dict):
        want_ids = (27, 29, 30, 32)
        present = [str(i) for i in want_ids if str(i) in cf]
        missing = [str(i) for i in want_ids if str(i) not in cf]
        print("\ncard_fields (27=VOG, 29=BHV Ja/Nee, 30=Sleutelhouder, 32=Sociale Hygiene):")
        print(f"  Present: {present or 'none'}; missing: {missing or 'none'}")
        for kid in sorted(cf.keys(), key=lambda k: (int(k) if str(k).isdigit() else 999, k)):
            print(f"  {kid}: {cf[kid]!r}")
    else:
        print("\ncard_fields: missing or not a dict (API may return [] for some employees)")
    print("\nFull first record (JSON):")
    print(json.dumps(one, indent=2, default=str, ensure_ascii=False))

if __name__ == "__main__":
    main()
