import os
import sys
import tempfile
import unittest
import base64
import fitz

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "utils"))
from importFlowPdf import import_flow
from editorSource import read_source


class FlowImport(unittest.TestCase):
    def test_import_accepts_100_pages_without_rasterizing_plain_text_backgrounds(self):
        with tempfile.TemporaryDirectory() as work:
            path = os.path.join(work, 'long.pdf')
            with fitz.open() as doc:
                for number in range(100):
                    page = doc.new_page()
                    page.insert_text((40, 90), f'Body page {number + 1}.', fontsize=12)
                doc.save(path)
            result = import_flow(path)
            self.assertEqual(len(result['pages']), 100)
            self.assertEqual([p['text'] for p in result['paragraphs']],
                             [f'Body page {number + 1}.' for number in range(100)])
            self.assertTrue(all(p['backgroundDataUrl'] is None for p in result['pages']))
            self.assertTrue(all(p['originalRegions'] for p in result['pages']))
            with fitz.open(path) as doc:
                doc.new_page()
                doc.save(path + '.larger.pdf')
            with self.assertRaisesRegex(ValueError, '101 pages.*100 source pages'):
                import_flow(path + '.larger.pdf')

    def test_source_keeps_mixed_fonts_colors_and_original_embedded_font_bytes(self):
        with fitz.open() as doc:
            page=doc.new_page()
            page.insert_text((40,90),'Regular',fontname='tiro',fontsize=12,color=(1,0,0))
            page.insert_text((100,90),'Bold italic',fontname='tibi',fontsize=12)
            font_path=os.path.join(os.path.dirname(__file__),'..','assets','fonts','NotoSans-Italic.ttf')
            page.insert_font(fontname='Original',fontfile=font_path)
            page.insert_text((40,120),'Embedded font',fontname='Original',fontsize=15)
            result=read_source(doc)
            runs=result['pages'][0]['runs']
            self.assertEqual(runs[0]['fill'],'#ff0000')
            self.assertEqual(runs[1]['fontStyle'],'italic')
            self.assertEqual(runs[1]['fontWeight'],'bold')
            self.assertNotEqual(runs[0]['fontFamily'],runs[1]['fontFamily'])
            original=result['fonts'][runs[2]['fontFamily']]
            self.assertTrue(original['available'])
            with open(font_path,'rb') as font_file:
                self.assertEqual(base64.b64decode(original['data']),font_file.read())

    def test_flow_rejects_mixed_formatting_instead_of_flattening_it(self):
        with tempfile.TemporaryDirectory() as work:
            path=os.path.join(work,'mixed.pdf')
            with fitz.open() as doc:
                page=doc.new_page()
                page.insert_text((40,90),'Regular ',fontname='tiro',fontsize=12)
                page.insert_text((85,90),'italic',fontname='tiit',fontsize=12)
                doc.save(path)
            with self.assertRaisesRegex(ValueError,'mixed formatting'):
                import_flow(path)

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
