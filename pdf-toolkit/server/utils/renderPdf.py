import json
import os
import sys
import fitz

with fitz.open(sys.argv[1]) as document:
    pages = json.loads(sys.argv[2])
    output_dir, image_format = sys.argv[3:5]
    max_dimension = min(3000, max(100, int(sys.argv[5])))
    if len(pages) > 500 or image_format not in ("png", "jpg"):
        raise ValueError("Invalid render request")
    for number in pages:
        page = document[int(number) - 1]
        factor = min(3, max_dimension / max(page.rect.width, page.rect.height))
        image = page.get_pixmap(matrix=fitz.Matrix(factor, factor), alpha=False)
        image.save(os.path.join(output_dir, f"page-{number}.{image_format}"))
