const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs').promises;
const path=require('path');
const os=require('os');
const sharp=require('sharp');
const {PDFDocument}=require('pdf-lib');
const {extractTextFromPdf,terminateWorkers}=require('../utils/ocrService');
test('scanned PDF OCR renders real pages and returns recognized text and positions',async()=>{
  const work=await fs.mkdtemp(path.join(os.tmpdir(),'pdfswift-ocr-test-'));
  try{
    const image=await sharp(Buffer.from('<svg width="1000" height="180"><rect width="100%" height="100%" fill="white"/><text x="40" y="115" font-family="Arial" font-size="65" fill="black">HELLO PDF SWIFT</text></svg>')).png().toBuffer();
    const doc=await PDFDocument.create();const page=doc.addPage([1000,180]);const png=await doc.embedPng(image);page.drawImage(png,{x:0,y:0,width:1000,height:180});
    const file=path.join(work,'scan.pdf');await fs.writeFile(file,await doc.save());
    const result=await extractTextFromPdf(file);
    assert.match(result.fullText,/HELLO PDF SWIFT/);assert.equal(result.pageCount,1);
    assert.ok(result.pages[0].words.length>=3);assert.ok(result.pages[0].words[0].bbox.x1>result.pages[0].words[0].bbox.x0);
  }finally{await terminateWorkers();await fs.rm(work,{recursive:true,force:true});}
});
