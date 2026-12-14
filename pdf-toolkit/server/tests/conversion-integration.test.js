const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs').promises;
const path=require('path');
const crypto=require('crypto');
const {PDFDocument,StandardFonts}=require('pdf-lib');
const Conversion=require('../models/Conversion');
process.env.JWT_SECRET='conversion-tests-only-not-a-production-secret';
const controller=require('../controllers/conversionController');
const root=path.resolve(__dirname,'../uploads');
const fixture=async pages=>{
  await fs.mkdir(root,{recursive:true});
  const filename='test-'+crypto.randomUUID()+'.pdf';const filePath=path.join(root,filename);
  const doc=await PDFDocument.create();
  for(let i=0;i<pages;i++){const page=doc.addPage([600,800]);page.drawText('REMOVE THIS',{x:50,y:700,size:18});page.drawText('KEEP THIS',{x:50,y:650,size:18});}
  await fs.writeFile(filePath,await doc.save());
  return {path:filePath,filename,originalname:'fixture.pdf',size:(await fs.stat(filePath)).size,mimetype:'application/pdf'};
};
const call=async(fn,req)=>{
  let result;
  const res={statusCode:200,status(code){this.statusCode=code;return this;},json(body){result=body;return this;}};
  await fn(req,res);return {status:res.statusCode,...result};
};
test('password protection and unlocking preserve searchable page content',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);const paths=new Set([file.path]);
  try{
    const protectedPdf=await call(controller.protectPdf,{file,ip:'127.0.0.1',body:{password:'test-password'}});
    assert.equal(protectedPdf.status,200,JSON.stringify(protectedPdf));
    const protectedPath=path.join(root,protectedPdf.fileName);paths.add(protectedPath);
    await assert.rejects(PDFDocument.load(await fs.readFile(protectedPath)),/encrypted/i);
    // Each attempt receives a separate copy because controller cleanup owns its upload.
    const attempt=async password=>{const filename=crypto.randomUUID()+'.pdf';const location=path.join(root,filename);paths.add(location);paths.add(location.replace(/\.pdf$/,'-unlocked.pdf'));await fs.copyFile(protectedPath,location);return call(controller.unlockPdf,{file:{...file,path:location,filename},ip:'127.0.0.1',body:{password}});};
    assert.equal((await attempt('incorrect')).status,400);
    const unlocked=await attempt('test-password');assert.equal(unlocked.status,200,JSON.stringify(unlocked));
    const output=path.join(root,unlocked.fileName);paths.add(output);
    const loaded=await PDFDocument.load(await fs.readFile(output));assert.equal(loaded.getPageCount(),1);
    const {stdout}=await require('../utils/pythonService').runPythonScript(path.join(__dirname,'inspect_pdf.py'),[output]);
    const {text}=JSON.parse(stdout);
    assert.match(text,/KEEP THIS/);assert.match(text,/REMOVE THIS/);
  }finally{for(const location of paths)await fs.unlink(location).catch(()=>{});}
});

test('native office conversion produces real PDFs from DOCX and XLSX',async t=>{
  const binary=process.env.LIBREOFFICE_PATH || (process.platform==='win32'?'C:\\Program Files\\LibreOffice\\program\\soffice.exe':'/usr/bin/soffice');
  try{await fs.access(binary);}catch{t.skip('LibreOffice is not installed in this test environment');return;}
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);const paths=new Set([file.path]);
  try{
    const word=await call(controller.pdfToWord,{file,ip:'127.0.0.1',body:{}});assert.equal(word.status,200,JSON.stringify(word));
    const docxPath=path.join(root,word.fileName);paths.add(docxPath);
    const result=await call(controller.wordToPdf,{file:{...file,path:docxPath,filename:word.fileName,originalname:'fixture.docx'},ip:'127.0.0.1',body:{}});
    assert.equal(result.status,200,JSON.stringify(result));const output=path.join(root,result.fileName);paths.add(output);
    assert.equal((await PDFDocument.load(await fs.readFile(output))).getPageCount(),1);
    const name=crypto.randomUUID()+'.xlsx';const sheetPath=path.join(root,name);paths.add(sheetPath);
    const XLSX=require('xlsx');const workbook=XLSX.utils.book_new();XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['Product','Price'],['Bolt',100]]),'Items');
    await fs.writeFile(sheetPath,XLSX.write(workbook,{type:'buffer',bookType:'xlsx'}));
    const excel=await call(controller.excelToPdf,{file:{path:sheetPath,filename:name,originalname:'items.xlsx'},ip:'127.0.0.1',body:{}});
    assert.equal(excel.status,200,JSON.stringify(excel));const excelPath=path.join(root,excel.fileName);paths.add(excelPath);
    assert.match((await require('pdf-parse/lib/pdf-parse')(await fs.readFile(excelPath))).text,/Bolt/);
  }finally{for(const location of paths)await fs.unlink(location).catch(()=>{});}
});
test('actual editor removes old native text and exports searchable Unicode replacements',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);let result;
  try{
    result=await call(controller.editPdf,{file,ip:'127.0.0.1',body:{canvasData:JSON.stringify({pages:[{pageNumber:1,renderScale:1,objects:[{
      source:'pdf',type:'textbox',text:'UPDATED \u20a6100',originalText:'REMOVE THIS',modified:true,left:50,top:82,width:180,height:24,fontSize:18,
      originalRegions:[{left:49,top:79,width:165,height:26}],
    }]}]})}});
    assert.equal(result.status,200,JSON.stringify(result));
    assert.match(result.downloadUrl,/token=/);
    const parsed=await require('pdf-parse/lib/pdf-parse')(await fs.readFile(path.join(root,result.fileName)));
    assert.doesNotMatch(parsed.text,/REMOVE THIS/);assert.match(parsed.text,/UPDATED \u20a6100/);assert.match(parsed.text,/KEEP THIS/);
  }finally{await fs.unlink(file.path).catch(()=>{});if(result?.fileName)await fs.unlink(path.join(root,result.fileName)).catch(()=>{});}
});
test('actual image conversion publishes every page under a unique managed name',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(2);let result;
  try{
    result=await call(controller.pdfToJpg,{file,ip:'127.0.0.1',body:{}});
    assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.allImages.length,2);
    for(const url of result.allImages){const name=decodeURIComponent(new URL(url,'http://local').pathname.split('/').pop());const bytes=await fs.readFile(path.join(root,name));assert.deepEqual([...bytes.subarray(0,3)],[255,216,255]);}
  }finally{
    await fs.unlink(file.path).catch(()=>{});
    for(const url of result?.allImages||[]){const name=decodeURIComponent(new URL(url,'http://local').pathname.split('/').pop());await fs.unlink(path.join(root,name)).catch(()=>{});}
  }
});

test('PDF-to-Word executes the configured converter and produces a real DOCX',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);let result;
  try{
    result=await call(controller.pdfToWord,{file,ip:'127.0.0.1',body:{}});
    assert.equal(result.status,200,JSON.stringify(result));
    const bytes=await fs.readFile(path.join(root,result.fileName));
    assert.deepEqual([...bytes.subarray(0,2)],[80,75]);assert.ok(bytes.length>1000);
  }finally{await fs.unlink(file.path).catch(()=>{});if(result?.fileName)await fs.unlink(path.join(root,result.fileName)).catch(()=>{});}
});

test('PDF table conversion produces spreadsheet cells instead of a simulated success',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);const doc=await PDFDocument.create();const page=doc.addPage([600,800]);
  for(const y of [700,670,640,610])page.drawLine({start:{x:50,y},end:{x:350,y}});
  for(const x of [50,200,350])page.drawLine({start:{x,y:610},end:{x,y:700}});
  for(const [text,x,y]of [['Item',60,680],['Amount',210,680],['Bolt',60,650],['100',210,650],['Nut',60,620],['200',210,620]])page.drawText(text,{x,y,size:12});
  await fs.writeFile(file.path,await doc.save());let result;
  try{
    result=await call(controller.pdfToExcel,{file,ip:'127.0.0.1',body:{}});
    assert.equal(result.status,200,JSON.stringify(result));
    const workbook=require('xlsx').read(await fs.readFile(path.join(root,result.fileName)));
    const cells=require('xlsx').utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1});
    assert.ok(cells.some(row=>row.includes('Bolt')&&row.includes('100')));
  }finally{await fs.unlink(file.path).catch(()=>{});if(result?.fileName)await fs.unlink(path.join(root,result.fileName)).catch(()=>{});}
});

test('Document Flow imports native body geometry and exports real added PDF pages',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(1);const copyName=crypto.randomUUID()+'.pdf';const copyPath=path.join(root,copyName);let output;
  try{
    await fs.copyFile(file.path,copyPath);
    const imported=await call(controller.importFlow,{file:{...file,path:copyPath,filename:copyName},body:{}});
    assert.equal(imported.status,200,JSON.stringify(imported));assert.equal(imported.pages.length,1);
    assert.ok(imported.paragraphs.some(p=>p.text.includes('REMOVE THIS')));
    output=await call(controller.editPdf,{file,ip:'127.0.0.1',body:{canvasData:JSON.stringify({layoutMode:'flow',addedPages:[{width:600,height:800}],pages:[
      {...imported.pages[0],objects:[{source:'pdf',type:'textbox',deleted:true,modified:true,originalRegions:imported.pages[0].originalRegions},
        {source:'new',type:'textbox',text:'FLOW FIRST',left:36,top:36,width:500,fontSize:14}]},
      {pageNumber:2,renderScale:1,objects:[{source:'new',type:'textbox',text:'FLOW SECOND',left:36,top:36,width:500,fontSize:14}]}
    ]})}});
    assert.equal(output.status,200,JSON.stringify(output));
    const outputPath=path.join(root,output.fileName);
    assert.equal((await PDFDocument.load(await fs.readFile(outputPath))).getPageCount(),2);
    const {stdout}=await require('../utils/pythonService').runPythonScript(path.join(__dirname,'inspect_pdf.py'),[outputPath]);
    const {text}=JSON.parse(stdout);
    assert.match(text,/FLOW FIRST/);assert.match(text,/FLOW SECOND/);assert.doesNotMatch(text,/REMOVE THIS|KEEP THIS/);
  }finally{for(const location of [file.path,copyPath,output?.fileName&&path.join(root,output.fileName)].filter(Boolean))await fs.unlink(location).catch(()=>{});}
});

test('Document Flow removes empty trailing source pages after moving their body text',async t=>{
  t.mock.method(Conversion,'create',async data=>({...data,_id:crypto.randomUUID()}));
  const file=await fixture(2);let output;
  try{
    const pages=[1,2].map(pageNumber=>({pageNumber,renderScale:1,objects:[{source:'pdf',type:'textbox',deleted:true,modified:true,
      originalRegions:[{left:40,top:70,width:250,height:110}]},...(pageNumber===1?[{source:'new',type:'textbox',text:'REFLOWED BODY',left:36,top:36,width:500,fontSize:14}]:[])]}));
    output=await call(controller.editPdf,{file,ip:'127.0.0.1',body:{canvasData:JSON.stringify({layoutMode:'flow',outputPageCount:1,pages})}});
    assert.equal(output.status,200,JSON.stringify(output));
    assert.equal((await PDFDocument.load(await fs.readFile(path.join(root,output.fileName)))).getPageCount(),1);
  }finally{await fs.unlink(file.path).catch(()=>{});if(output?.fileName)await fs.unlink(path.join(root,output.fileName)).catch(()=>{});}
});
