import json
import sys
import fitz

with fitz.open(sys.argv[1]) as document:
    print(json.dumps({"pages": len(document), "text": "\n".join(page.get_text() for page in document)}))
