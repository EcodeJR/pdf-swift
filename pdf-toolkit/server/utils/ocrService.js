const { createWorker, createScheduler } = require('tesseract.js');
const fs = require('fs').promises;
const path = require('path');
const os = require('os');
const sharp = require('sharp');
const { PDFDocument } = require('pdf-lib');
const {renderPdfPages}=require('./pythonService');
let scheduler, initializing;
const initializeWorkers = async () => {
  if (initializing) return initializing;
  initializing = (async () => {
    scheduler = createScheduler();
    try {
      for(let i=0;i<2;i++) scheduler.addWorker(await createWorker('eng',1,{langPath:path.join(__dirname,'..'),gzip:false,cacheMethod:'none'}));
    } catch(error) { await scheduler.terminate(); scheduler=null; initializing=null; throw error; }
  })();
  return initializing;
};
const extractTextFromImage = async (imagePath, options={}) => {
  if(options.lang && options.lang !== 'eng') throw new Error('English OCR is currently supported');
  await initializeWorkers();
  if(scheduler.getQueueLen()>20) throw new Error('OCR is busy. Please retry shortly.');
  const { data } = await scheduler.addJob('recognize',imagePath,{}, {blocks:true});
  const lines = (data.blocks || []).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[]));
  return {text:data.text,confidence:data.confidence,lines,words:lines.flatMap(l=>l.words||[])};
};
const extractTextFromPdf = async (pdfPath,options={}) => {
  const doc = await PDFDocument.load(await fs.readFile(pdfPath));
  const count = doc.getPageCount();
  if(count>require('../config/capabilities').maxPages) throw new Error('Document exceeds page limit');
  const work = await fs.mkdtemp(path.join(os.tmpdir(),'pdfswift-ocr-'));
  try {
    const pages=[];
    for(let i=0;i<count;i++) {
      const prefix=path.join(work,'page');
      await renderPdfPages(pdfPath,[i+1],work,'png',2400);
      const image=path.join(work,'page-'+(i+1)+'.png');
      const meta=await sharp(image).metadata();
      const result=await extractTextFromImage(image,options);
      pages.push({page:i+1,...result,imageWidth:meta.width,imageHeight:meta.height});
      if(options.onProgress) await options.onProgress(Math.round((i+1)/count*100));
      await fs.unlink(image);
    }
    return {pageCount:count,pages,fullText:pages.map(p=>p.text).join('\n\n')};
  } finally {await fs.rm(work,{recursive:true,force:true});}
};
const createSearchablePdf = async (pdfPath,outputPath,options={}) => {
  const result=await extractTextFromPdf(pdfPath,options);
  const doc=await PDFDocument.load(await fs.readFile(pdfPath));
  const font=await require('./editorExport').getFont(doc);
  for(const item of result.pages) {
    const page=doc.getPage(item.page-1);
    if(page.getRotation().angle!==0) throw new Error('Please rotate scanned pages upright before creating a searchable PDF');
    for(const word of item.words) {
      const {x0,y0,x1,y1}=word.bbox;
      require('./editorExport').validateGlyphs(font,word.text);
      const size=Math.max(1,(y1-y0)*page.getHeight()/item.imageHeight*.85);
      page.drawText(word.text,{x:x0*page.getWidth()/item.imageWidth,y:page.getHeight()-y1*page.getHeight()/item.imageHeight,size,font,opacity:0});
    }
  }
  await fs.writeFile(outputPath,await doc.save());
  return {success:true,outputPath,pageCount:result.pageCount};
};
const preprocessImage = (input,output) => sharp(input).grayscale().normalize().sharpen().toFile(output).then(()=>output);
const terminateWorkers = async () => {if(scheduler) await scheduler.terminate(); scheduler=null;initializing=null;};
module.exports={initializeWorkers,extractTextFromImage,extractTextFromPdf,createSearchablePdf,preprocessImage,terminateWorkers};
