"""Inspect the largest DI extracted texts to understand what's inflating size."""
from sqlalchemy import create_engine, text

url = (
    "mssql+pyodbc://dev_local:Dv18902azkYY!@24-sql01.database.windows.net:1433/DB_App"
    "?driver=ODBC+Driver+18+for+SQL+Server&Encrypt=yes&TrustServerCertificate=no&ConnectionTimeout=30"
)
engine = create_engine(url)

with engine.connect() as conn:
    # Get the largest extracted text
    row = conn.execute(text("""
        SELECT TOP 1
            a.AnalysisId,
            a.DiExtractedText,
            a.RawOutputJson,
            att.OriginalFileName
        FROM invoices.Analyses a
        JOIN invoices.Attachments att ON att.AttachmentId = a.AttachmentId
        WHERE a.DiExtractedText IS NOT NULL
        ORDER BY LEN(a.DiExtractedText) DESC
    """)).fetchone()

    print(f"AnalysisId: {row[0]}")
    print(f"Filename: {row[3]}")
    full_text = row[1]
    raw_json = row[2]
    print(f"DiExtractedText length: {len(full_text)} chars")
    print(f"RawOutputJson length: {len(raw_json)} chars")

    # Show first 2000 chars of extracted text
    print("\n=== FIRST 2000 CHARS OF DiExtractedText ===")
    print(full_text[:2000])
    print("\n=== LAST 1000 CHARS ===")
    print(full_text[-1000:])

    # Count blank lines, whitespace ratio
    lines = full_text.split("\n")
    blank_lines = sum(1 for l in lines if not l.strip())
    total_lines = len(lines)
    whitespace_chars = sum(1 for c in full_text if c in (" ", "\t", "\n", "\r"))
    print(f"\n=== STATS ===")
    print(f"Total lines: {total_lines}")
    print(f"Blank lines: {blank_lines} ({100*blank_lines/max(total_lines,1):.0f}%)")
    print(f"Whitespace chars: {whitespace_chars} ({100*whitespace_chars/len(full_text):.0f}%)")

    # What does a compact version look like?
    import re
    compact = re.sub(r"\n{3,}", "\n\n", full_text)  # collapse 3+ newlines to 2
    compact = re.sub(r"[ \t]+", " ", compact)  # collapse horizontal whitespace
    compact = "\n".join(l.strip() for l in compact.split("\n"))  # strip line whitespace
    print(f"\nAfter whitespace compaction: {len(compact)} chars ({100*len(compact)/len(full_text):.0f}% of original)")

    # Check RawOutputJson structure — how much is table cell data vs metadata?
    import json
    raw = json.loads(raw_json)
    pages_size = len(json.dumps(raw.get("pages", [])))
    tables_size = len(json.dumps(raw.get("tables", [])))
    print(f"\nRawOutputJson breakdown:")
    print(f"  pages metadata: {pages_size} chars")
    print(f"  tables data:    {tables_size} chars")
    print(f"  page_count:     {raw.get('page_count')}")
    if raw.get("tables"):
        total_cells = sum(len(t.get("cells", [])) for t in raw["tables"])
        print(f"  total table cells: {total_cells}")
