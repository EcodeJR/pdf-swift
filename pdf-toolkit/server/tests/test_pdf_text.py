import os
import sys
import tempfile
import unittest
import fitz

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "utils"))
from removePdfText import remove_text


class NativeTextReplacement(unittest.TestCase):
    def test_removes_only_selected_text_and_preserves_vector_background(self):
        with tempfile.TemporaryDirectory() as work:
            source, output = [os.path.join(work, name) for name in ("source.pdf", "output.pdf")]
            with fitz.open() as doc:
                page = doc.new_page(width=600, height=800)
                page.draw_rect(fitz.Rect(20, 20, 580, 780), color=None, fill=(0.8, 0.9, 1))
                page.insert_text((50, 100), "REMOVE THIS", fontsize=12)
                page.insert_text((50, 140), "KEEP THIS", fontsize=12)
                selected = page.search_for("REMOVE THIS")[0] * ~page.transformation_matrix
                regions = [{"page": 0, "rect": list(selected)}]
                doc.save(source)
            remove_text(source, output, regions)
            with fitz.open(output) as doc:
                self.assertNotIn("REMOVE THIS", doc[0].get_text())
                self.assertIn("KEEP THIS", doc[0].get_text())
                self.assertEqual(len(doc[0].get_drawings()), 1)
                self.assertEqual(doc[0].get_pixmap().pixel(30, 30), (204, 229, 255))

    def test_rotated_cropped_document_preserves_rotation_and_other_text(self):
        with tempfile.TemporaryDirectory() as work:
            source, output = [os.path.join(work, name) for name in ("source.pdf", "output.pdf")]
            with fitz.open() as doc:
                page = doc.new_page(width=600, height=800)
                page.insert_text((60, 100), "REMOVE THIS", fontsize=12)
                page.insert_text((60, 140), "KEEP THIS", fontsize=12)
                page.set_cropbox(fitz.Rect(20, 20, 580, 780))
                page.set_rotation(90)
                selected = page.search_for("REMOVE THIS")[0] * ~page.transformation_matrix
                regions = [{"page": 0, "rect": list(selected)}]
                doc.save(source)
            remove_text(source, output, regions)
            with fitz.open(output) as doc:
                self.assertNotIn("REMOVE THIS", doc[0].get_text())
                self.assertIn("KEEP THIS", doc[0].get_text())
                self.assertEqual(doc[0].rotation, 90)


if __name__ == "__main__":
    unittest.main()
