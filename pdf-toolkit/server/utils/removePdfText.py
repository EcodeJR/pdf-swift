"""Remove changed native text while preserving images and vector backgrounds.

Regions arrive in PDF user space. PyMuPDF uses unrotated top-left page space.
This is text replacement, not a general-purpose document sanitization API.
"""
import json
import sys
import fitz

def remove_text(source, destination, regions):
    with fitz.open(source) as document:
        affected = set()
        for region in regions:
            page = document[region["page"]]
            rect = fitz.Rect(region["rect"]) * page.transformation_matrix
            page.add_redact_annot(rect, fill=False, cross_out=False)
            affected.add(region["page"])
        for index in affected:
            document[index].apply_redactions(images=0, graphics=0, text=0)
        document.save(destination, garbage=4, deflate=True)


if __name__ == "__main__":
    with open(sys.argv[3], encoding="utf-8") as instructions:
        remove_text(sys.argv[1], sys.argv[2], json.load(instructions))
