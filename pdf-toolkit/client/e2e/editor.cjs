/* Runs against the production build with real PDF export and an in-memory metadata store.
   No production database, account, billing endpoint, or external ad service is used. */
const fs=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const assert=require('assert/strict');
const {chromium}=require('playwright-core');
const express=require('../../server/node_modules/express');
const {localUpload}=require('../../server/middleware/upload');
const {PDFDocument}=require('../../server/node_modules/pdf-lib');
const Conversion=require('../../server/models/Conversion');
const controller=require('../../server/controllers/conversionController');
process.env.JWT_SECRET='browser-tests-only-secret-not-used-in-production';
Conversion.create=async data=>({...data,_id:crypto.randomUUID()});
const root=path.resolve(__dirname,'../../../');
const uploads=path.resolve(__dirname,'../../server/uploads');
const created=new Set();
const errors=[];
let browser,server,debugPage;
(async()=>{
  await fs.mkdir(path.join(root,'test-results'),{recursive:true});
  await fs.mkdir(uploads,{recursive:true});
  const doc=await PDFDocument.create();
  for(let i=0;i<2;i++){const p=doc.addPage([600,800]);p.drawText('REMOVE THIS',{x:50,y:700,size:18});p.drawText('KEEP THIS',{x:50,y:630,size:18});}
  const input=path.join(root,'test-results','fixture.pdf');await fs.writeFile(input,await doc.save());
  const app=express();app.use(require('../../server/node_modules/cors')());
  app.post(['/api/convert/edit-pdf','/api/convert/flow-import'],localUpload.single('file'),async(req,res,next)=>{
    created.add(req.file.path);
    const send=res.json.bind(res);res.json=body=>{if(body.fileName)created.add(path.join(uploads,body.fileName));return send(body);};
    try{await (req.path.endsWith('/flow-import')?controller.importFlow:controller.editPdf)(req,res);}catch(error){next(error);}
  });
  app.use((error,req,res,next)=>res.status(400).json({message:error.message}));
  app.use(express.static(path.resolve(__dirname,'../build')));app.get('*',(req,res)=>res.sendFile(path.resolve(__dirname,'../build/index.html')));
  server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
  const port=server.address().port;
  const executablePath=process.env.PDFSWIFT_BROWSER||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome');
  browser=await chromium.launch({executablePath,headless:true});
  const context=await browser.newContext({acceptDownloads:true,viewport:process.argv.includes('--mobile')?{width:390,height:844}:{width:1440,height:1000}});
  context.setDefaultTimeout(90000);
  const page=await context.newPage();debugPage=page;
  page.on('console',message=>{if(message.type()==='error')console.error('Browser error:',message.text());});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.addInitScript(()=>localStorage.setItem('cookieConsent','declined'));
  await context.route('**/*',async route=>{
    const request=route.request();const url=new URL(request.url());
    if(url.pathname.endsWith('/capabilities'))return route.fulfill({json:{free:{maxFileBytes:10485760,maxFiles:10,conversionsPerHour:5,retentionDays:30},premium:{maxFileBytes:52428800,maxFiles:20,retentionDays:30}}});
    if(['/convert/edit-pdf','/convert/flow-import'].some(suffix=>url.pathname.endsWith(suffix))){
      // Chromium can omit multipart Blob bytes from request.postDataBuffer().
      // Keep the actual request body intact and exercise the real HTTP upload middleware.
      return route.continue({url:`http://127.0.0.1:${port}${url.pathname}${url.search}`});
    }
    if(url.pathname.includes('/convert/download/')){
      const filename=decodeURIComponent(url.pathname.split('/').pop());
      assert.equal(path.basename(filename),filename);
      return route.fulfill({contentType:'application/pdf',body:await fs.readFile(path.join(uploads,filename))});
    }
    if(url.hostname!=='127.0.0.1')return route.abort();
    return route.continue();
  });
  if(!process.argv.includes('--flow-only')){
  await page.goto(`http://127.0.0.1:${port}/edit-pdf`);
  await page.locator('input[type=file]').first().setInputFiles(input);
  await page.getByRole('button',{name:'Start Editing',exact:true}).click();
  await page.getByText('1 / 2',{exact:true}).waitFor();
  await page.getByText('Preparing PDF...',{exact:true}).waitFor({state:'hidden'});
  const canvas=page.locator('canvas.upper-canvas');
  await canvas.waitFor();
  await page.waitForFunction(()=>!document.querySelector('.absolute.inset-0.z-10'));
  await canvas.dblclick({position:{x:110,y:137}});
  await page.locator('textarea[data-fabric="textarea"]').waitFor({state:'attached'});
  await page.keyboard.press('Control+A');await page.keyboard.insertText('UPDATED \u20a6100');
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await page.getByText('2 / 2',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.absolute.inset-0.z-10'));
  await canvas.dblclick({position:{x:110,y:137}});
  await page.keyboard.press('Control+A');await page.keyboard.insertText('SECOND PAGE');
  await page.getByRole('button',{name:'Prev',exact:true}).click();
  await page.getByText('1 / 2',{exact:true}).waitFor();
  await page.getByText('Draft saved on this device for 24 hours',{exact:true}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:/Resume fixture.pdf/}).click();
  await page.getByText('1 / 2',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.absolute.inset-0.z-10'));
  await page.screenshot({path:path.join(root,'test-results',process.argv.includes('--mobile')?'editor-mobile.png':'editor.png')});
  await page.getByRole('button',{name:'Save & Download',exact:true}).click();
  await page.getByText('PDF Edited Successfully!',{exact:true}).waitFor({timeout:60000});
  await page.getByText('Your file is ready',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Download Edited PDF',exact:true}).click()
  ]);
  const exported=await fs.readFile(await download.path());
  const text=(await require('../../server/node_modules/pdf-parse/lib/pdf-parse')(exported)).text;
  assert.match(text,/UPDATED\s+\u20a6100/);assert.match(text,/SECOND PAGE/);assert.doesNotMatch(text,/REMOVE THIS/);
  assert.equal((text.match(/KEEP THIS/g)||[]).length,2);
  await page.getByRole('button',{name:'Preview exported PDF',exact:true}).click();
  await page.getByText('PDF Preview',{exact:true}).waitFor();
  await page.locator('.react-pdf__Page__canvas').waitFor({state:'visible'});
  }
  // A separate source document exercises the Word-style reflow path end to end.
  const flowDocument=await PDFDocument.create();const flowPage=flowDocument.addPage([300,400]);
  flowPage.drawText('HEADER',{x:40,y:380,size:10});flowPage.drawText('FOOTER',{x:40,y:12,size:10});
  flowPage.drawText('FLOW ORIGINAL',{x:40,y:300,size:12});
  flowPage.drawRectangle({x:50,y:150,width:200,height:40,color:require('../../server/node_modules/pdf-lib').rgb(.2,.3,.8)});
  const flowInput=path.join(root,'test-results','flow-fixture.pdf');await fs.writeFile(flowInput,await flowDocument.save());
  await page.goto(`http://127.0.0.1:${port}/edit-pdf`);
  await page.locator('input[type=file]').first().setInputFiles(flowInput);
  await page.getByRole('combobox',{name:'Editing mode',exact:true}).selectOption('flow');
  await page.getByRole('button',{name:'Start Editing',exact:true}).click();
  await page.getByRole('textbox',{name:'Paragraph on page 1',exact:true}).first().waitFor({timeout:60000});
  const flowText=Array.from({length:180},(_,i)=>`token${String(i).padStart(3,'0')}`).join(' ')+' END OF FLOW';
  await page.getByRole('textbox',{name:'Paragraph on page 1',exact:true}).first().fill(flowText);
  await page.waitForFunction(()=>document.querySelectorAll('[data-flow-page]').length>=3);
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')?.startsWith('Paragraph on page ') && document.activeElement.selectionStart===document.activeElement.value.length);
  await page.keyboard.insertText(' EXTRA');
  await page.getByText('Edit whole paragraph',{exact:true}).click();
  await page.getByRole('textbox',{name:'Whole paragraph text',exact:true}).fill('SHORT BODY');
  await page.waitForFunction(()=>document.querySelectorAll('[data-flow-page]').length===1);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-flow-page]').length>=3);
  await page.getByText('Draft saved on this device for 24 hours',{exact:true}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:/Resume flow-fixture.pdf/}).click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-flow-page]').length>=3,{},{timeout:60000});
  const flowCount=await page.locator('[data-flow-page]').count();
  await page.screenshot({path:path.join(root,'test-results',process.argv.includes('--mobile')?'document-flow-mobile.png':'document-flow.png')});
  await page.getByRole('button',{name:'Save & Download',exact:true}).click();
  await page.getByText('PDF Edited Successfully!',{exact:true}).waitFor({timeout:60000});
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const [flowDownload]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download Edited PDF',exact:true}).click()]);
  const flowBytes=await fs.readFile(await flowDownload.path());
  assert.equal((await PDFDocument.load(flowBytes)).getPageCount(),flowCount);
  const flowParsed=(await require('../../server/node_modules/pdf-parse/lib/pdf-parse')(flowBytes)).text;
  assert.doesNotMatch(flowParsed,/FLOW ORIGINAL/);assert.match(flowParsed,/END OF FLOW/);assert.match(flowParsed,/EXTRA/);
  assert.equal((flowParsed.match(/token\d{3}/g)||[]).length,180);
  assert.equal((flowParsed.match(/HEADER/g)||[]).length,1);assert.equal((flowParsed.match(/FOOTER/g)||[]).length,1);
  assert.deepEqual(errors,[]);
  console.log('Browser PASS: real typing, page navigation, recovery after refresh, native export, download, and exported PDF preview.');
})().catch(async error=>{console.error(error);if(debugPage){console.error((await debugPage.locator('body').innerText()).slice(-5000));await debugPage.screenshot({path:path.join(root,'test-results','editor-failure.png')});}process.exitCode=1;}).finally(async()=>{
  if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));
  for(const file of created)await fs.unlink(file).catch(()=>{});
});
