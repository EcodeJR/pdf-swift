import json
import sys
import fitz

tables = []
with fitz.open(sys.argv[1]) as document:
    for number, page in enumerate(document):
        found = page.find_tables()
        if not found.tables:
            found = page.find_tables(vertical_strategy="text", horizontal_strategy="text")
        for table in found.tables:
            rows = table.extract()
            if len(rows) >= 2 and max(len(row) for row in rows) >= 2:
                tables.append({"page": number + 1, "rows": rows})
if not tables:
    raise ValueError("No tables detected. Scanned documents need OCR before table extraction.")
with open(sys.argv[2], "w", encoding="utf-8") as output:
    json.dump(tables, output, ensure_ascii=False)
