#!/usr/bin/env python3
"""Inspect saved BDW getaudits/getlabresults JSON and print structure + one sample."""
import json
from pathlib import Path

base = Path(__file__).resolve().parent.parent

def summarize(obj, name, max_str=200):
    if isinstance(obj, dict):
        print(f"\n=== {name} (top-level keys) ===")
        print(list(obj.keys()))
        for k in ["totalnumberofaudits", "numberofaudits", "more", "continueat",
                  "totalnumberoflabresults", "numberoflabresults"]:
            if k in obj:
                print(f"  {k}: {obj[k]!r}")
        return obj
    return None

def sample_record(records, key, truncate_nested=None, max_len=4000):
    if not records:
        return
    rec = records[0].copy()
    if truncate_nested and isinstance(rec.get(truncate_nested), list) and rec[truncate_nested]:
        rec[truncate_nested] = rec[truncate_nested][:1]
    print(f"\n=== One {key} record (sample) ===")
    s = json.dumps(rec, indent=2, ensure_ascii=False)
    print(s[:max_len] + "..." if len(s) > max_len else s)

def main():
    max_str = 4000
    # Audits
    audits_path = base / "bdw_getaudits_sample.json"
    if audits_path.exists():
        with open(audits_path, "r", encoding="utf-8") as f:
            audits_data = json.load(f)
        summarize(audits_data, "GETAUDITS response")
        audits = audits_data.get("audits", [])
        if audits:
            sample_record(audits, "audit", truncate_nested="questions", max_len=max_str)
            q = audits[0].get("questions") or []
            if q:
                print("\n=== One audit 'questions' item (nested) ===")
                print(json.dumps(q[0], indent=2, ensure_ascii=False)[:2000])
    # Lab results
    lab_path = base / "bdw_getlabresults_sample.json"
    if lab_path.exists():
        try:
            with open(lab_path, "r", encoding="utf-8", errors="replace") as f:
                lab_data = json.load(f)
        except Exception:
            lab_data = None
        if lab_data:
            summarize(lab_data, "GETLABRESULTS response")
            labresults = lab_data.get("labresults", [])
            if labresults:
                rec = labresults[0].copy()
                if rec.get("samples"):
                    rec["samples"] = rec["samples"][:1]
                    if rec["samples"] and rec["samples"][0].get("analyses"):
                        rec["samples"][0]["analyses"] = rec["samples"][0]["analyses"][:1]
                print("\n=== One labresult record (samples/analyses truncated to 1) ===")
                s = json.dumps(rec, indent=2, ensure_ascii=False)
                print(s[:max_str] + "..." if len(s) > max_str else s)

if __name__ == "__main__":
    main()
