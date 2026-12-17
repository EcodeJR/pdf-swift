"""Import body paragraphs and render backgrounds with body text removed for flow mode."""
import base64
import contextlib
import json
import sys
import fitz
from editorSource import read_source, font_name


def import_flow(source):
    with fitz.open(source) as document:
        if len(document) > 100:
            raise ValueError(f"This document has {len(document)} pages. Document Flow supports up to 100 source pages. Use the page editor for larger documents.")
        source_info = read_source(document)
        pages, paragraphs = [], []
        for index, page in enumerate(document):
            if page.rotation:
                raise ValueError("Use the page editor for rotated pages.")
            if any(annotation.type[0] == fitz.PDF_ANNOT_REDACT for annotation in page.annots()):
                raise ValueError("Apply or remove pending redactions before using Document Flow.")
            width, height = page.rect.width, page.rect.height
            margin = min(36, width / 8, height / 8)
            body = fitz.Rect(margin, margin, width - margin, height - margin)
            regions, obstacles, blocks = [], [], []
            anchored = False
            # Image bytes are already rendered below; do not duplicate them in JSON.
            content = page.get_text("dict", sort=True, flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)
            for block in content["blocks"]:
                if block["type"] != 0:
                    continue
                rect = fitz.Rect(block["bbox"])
                if not body.contains(rect):
                    anchored = True
                    # Text near a margin remains anchored, like headers and footers.
                    if rect.intersects(body):
                        obstacles.append(list(rect))
                    continue
                lines = block.get("lines", [])
                if any(abs(line.get("dir", (1, 0))[1]) > .01 for line in lines):
                    raise ValueError("Use the page editor for vertical or rotated text.")
                spans = [span for line in lines for span in line["spans"] if span["text"].strip()]
                if not spans:
                    continue
                text = " ".join("".join(span["text"] for span in line["spans"]).strip() for line in lines).strip()
                first = spans[0]
                if not 6 <= first['size'] <= 72:
                    raise ValueError('Use the page editor to preserve font sizes outside the Document Flow range (6-72 points).')
                matching = next((run for run in source_info['pages'][index]['runs'] if run['text'] == first['text'] and abs(run['origin'][1]-first['origin'][1]) < .1), None)
                family = matching['fontFamily'] if matching else None
                if not family or not source_info['fonts'][family]['available']:
                    raise ValueError('The original font cannot be reused in Document Flow. Use the page editor to preserve this document.')
                if any(font_name(span['font']) != font_name(first['font']) or abs(span['size']-first['size']) > .1 or span['color'] != first['color'] or span['flags'] != first['flags'] for span in spans):
                    raise ValueError('This paragraph contains mixed formatting. Use the page editor to preserve each text style.')
                blocks.append((rect, first["size"]))
                paragraphs.append({"id": f"paragraph-{len(paragraphs)}", "text": text,
                    "fontFamily": family, "fontSize": max(6, min(72, first["size"])), "fontWeight": "bold" if first["flags"] & 16 else "normal",
                    "fontStyle": "italic" if first["flags"] & 2 else "normal", "fill": f"#{first['color']:06x}",
                    "lineHeight": max(1.1, min(2.5, (lines[1]['spans'][0]['origin'][1]-lines[0]['spans'][0]['origin'][1])/first['size'])) if len(lines)>1 else 1.4, "textAlign": "left"})
                for line in lines:
                    region = fitz.Rect(line["bbox"])
                    regions.append({"left": region.x0, "top": region.y0, "width": region.width, "height": region.height})
            # Reject columns and detected tables instead of silently changing reading order.
            for a, (rect, size) in enumerate(blocks):
                for other, other_size in blocks[a + 1:]:
                    overlap = min(rect.y1, other.y1) - max(rect.y0, other.y0)
                    separated = rect.x1 + 12 < other.x0 or other.x1 + 12 < rect.x0
                    if separated and overlap > min(size, other_size) * 1.5:
                        raise ValueError("Use the page editor for documents with columns.")
            if page.find_tables().tables:
                raise ValueError("Use the page editor for documents with tables.")
            images = page.get_image_info()
            drawings = page.get_drawings()
            anchored = anchored or bool(images) or bool(drawings) or any(True for _ in page.annots()) or bool(page.get_links())
            for image in images:
                rect = fitz.Rect(image["bbox"])
                if regions and rect.get_area() > width * height * .8:
                    raise ValueError("Use the page editor for scans or full-page image backgrounds.")
                if rect.intersects(body):
                    obstacles.append(list(rect))
            for drawing in drawings:
                rect = drawing["rect"]
                if rect.intersects(body) and rect.get_area() < width * height * .8:
                    obstacles.append(list(rect))
            for region in regions:
                rect = fitz.Rect(region["left"], region["top"], region["left"] + region["width"], region["top"] + region["height"])
                page.add_redact_annot(rect, fill=False, cross_out=False)
            # Preserve artwork: only remove the imported text, not images or vector paths.
            if regions:
                page.apply_redactions(images=0, graphics=0, text=0)
            # Body-only pages are white after text removal. Avoid rasterizing and
            # transferring a full background for every page in long documents.
            background = None
            if anchored:
                pixmap = page.get_pixmap(matrix=fitz.Matrix(min(1.5, 1600 / max(width, height)), min(1.5, 1600 / max(width, height))), alpha=False)
                background = "data:image/png;base64," + base64.b64encode(pixmap.tobytes("png")).decode("ascii")
            pages.append({"pageNumber": index + 1, "pageWidth": width, "pageHeight": height,
                "renderScale": 1, "viewportTransform": list(page.transformation_matrix), "margin": margin,
                "keepPage": anchored,
                "originalRegions": regions, "obstacles": obstacles,
                "backgroundDataUrl": background})
        if not paragraphs:
            raise ValueError("No editable body text was found. Use OCR or the page editor for scans.")
        if sum(len(p["text"]) for p in paragraphs) > 500000:
            raise ValueError("Document Flow currently supports up to 500,000 characters.")
        result = {"pages": pages, "paragraphs": paragraphs, "fonts": source_info['fonts']}
        if len(json.dumps(result)) > 32 * 1024 * 1024:
            raise ValueError("This document has too much artwork for Document Flow. Use the page editor.")
        return result


if __name__ == "__main__":
    try:
        with contextlib.redirect_stdout(sys.stderr):
            result = import_flow(sys.argv[1])
        response = {"success": True, **result}
    except ValueError as error:
        response = {"success": False, "message": str(error)}
    except Exception as error:
        print(str(error), file=sys.stderr)
        response = {"success": False, "message": "This PDF could not be read by Document Flow. Try the page editor, or save a fresh copy of the PDF and reopen it."}
    if '--output' in sys.argv:
        with open(sys.argv[sys.argv.index('--output')+1], 'w', encoding='utf-8') as output:
            json.dump(response, output)
    else:
        print(json.dumps(response))
