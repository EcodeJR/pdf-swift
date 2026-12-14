import os
import sys
import tempfile
import unittest
import base64
import fitz

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "utils"))
from importFlowPdf import import_flow


class FlowImport(unittest.TestCase):
    def test_import_keeps_headers_footers_and_artwork_out_of_body_story(self):
        with tempfile.TemporaryDirectory() as work:
            path = os.path.join(work, "source.pdf")
            with fitz.open() as doc:
                page = doc.new_page(width=300, height=400)
                page.insert_text((40, 20), "HEADER", fontsize=10)
                page.insert_text((40, 380), "FOOTER", fontsize=10)
                page.insert_text((40, 90), "Body paragraph.", fontsize=12)
                page.draw_rect(fitz.Rect(50, 150, 250, 190), fill=(.2, .3, .8))
                doc.save(path)
            result = import_flow(path)
            self.assertEqual([p["text"] for p in result["paragraphs"]], ["Body paragraph."])
            page = result["pages"][0]
            self.assertTrue(page["obstacles"])
            self.assertTrue(page["originalRegions"])
            png = base64.b64decode(page["backgroundDataUrl"].split(",")[1])
            self.assertTrue(png.startswith(b"\x89PNG"))

    def test_scans_and_pending_redactions_fail_explicitly(self):
        with tempfile.TemporaryDirectory() as work:
            path = os.path.join(work, "source.pdf")
            with fitz.open() as doc:
                doc.new_page()
                doc.save(path)
            with self.assertRaisesRegex(ValueError, "No editable"):
                import_flow(path)
            with fitz.open(path) as doc:
                doc[0].add_redact_annot(fitz.Rect(20, 20, 80, 80))
                doc.save(path + ".redacted.pdf")
            with self.assertRaisesRegex(ValueError, "pending redactions"):
                import_flow(path + ".redacted.pdf")


if __name__ == "__main__":
    unittest.main()
