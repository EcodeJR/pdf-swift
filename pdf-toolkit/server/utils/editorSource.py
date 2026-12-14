"""Read editable runs and reusable fonts without changing the source PDF."""
import base64
import contextlib
import json
import re
import sys
import fitz


def font_name(name):
    return re.sub(r"[^a-zA-Z0-9]", "", re.sub(r"^[A-Z]{6}\+", "", name)).lower()


def read_source(document, include_pages=True):
    fitz.TOOLS.set_small_glyph_heights(True)
    fonts, pages = {}, []
    for page in document:
        lookup = {}
        for xref, ext, kind, name, *_ in page.get_fonts(full=True):
            key = f"PDFSwiftFont{xref}"
            if key not in fonts:
                extracted_name, extension, _, data = document.extract_font(xref)
                # Raw Type1 / CFF and Type3 fonts cannot be used as browser webfonts.
                reusable = bool(data) and extension in ("ttf", "otf")
                standard = name if not data and name in fitz.Base14_fontnames else None
                fonts[key] = {"name": name, "standard": standard,
                              "data": base64.b64encode(data).decode("ascii") if reusable else None,
                              "available": reusable or bool(standard)}
            lookup[font_name(name)] = key
            lookup[font_name(fonts[key]["name"])] = key
            try:
                if fonts[key]['data']:
                    lookup[font_name(fitz.Font(fontbuffer=base64.b64decode(fonts[key]['data'])).name)] = key
            except Exception:
                pass
        runs = []
        for block in page.get_text("dict", flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)["blocks"]:
            for line in block.get("lines", []):
                for span in line["spans"]:
                    if not span["text"].strip():
                        continue
                    key = lookup.get(font_name(span["font"]))
                    if key:
                        fonts[key]['fontWeight'] = 'bold' if span['flags'] & 16 else 'normal'
                        fonts[key]['fontStyle'] = 'italic' if span['flags'] & 2 else 'normal'
                    runs.append({"text": span["text"], "origin": list(span["origin"]),
                                 "bbox": list(span["bbox"]), "fontFamily": key,
                                 "fontName": span["font"], "fontSize": span["size"],
                                 "fontWeight": "bold" if span["flags"] & 16 else "normal",
                                 "fontStyle": "italic" if span["flags"] & 2 else "normal",
                                 "fill": f"#{span['color']:06x}", "direction": list(line["dir"]),
                                 "ascender": span.get("ascender", .8), "descender": span.get("descender", -.2)})
        if include_pages:
            pages.append({"runs": runs, "transformationMatrix": list(page.transformation_matrix)})
    return {"fonts": fonts, "pages": pages}


if __name__ == "__main__":
    try:
        with contextlib.redirect_stdout(sys.stderr), fitz.open(sys.argv[1]) as document:
            result = read_source(document, "--fonts-only" not in sys.argv)
        if '--output' in sys.argv:
            with open(sys.argv[sys.argv.index('--output')+1], 'w', encoding='utf-8') as output:
                json.dump(result, output)
        else:
            print(json.dumps(result))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
