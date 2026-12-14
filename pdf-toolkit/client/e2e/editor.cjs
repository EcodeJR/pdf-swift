/* Runs against the production build with real PDF export and an in-memory metadata store.
   No production database, account, billing endpoint, or external ad service is used. */
const fs=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const assert=require('assert/strict');
const {chromium}=require('playwright-core');
const express=require('../../server/node_modules/express');
const {localUpload}=require('../../server/middleware/upload');
const {PDFDocument,StandardFonts,rgb}=require('../../server/node_modules/pdf-lib');
let {runPythonScript,runPythonJson}=require('../../server/utils/pythonService');
// Inspect the real fixture through HTTP before Chrome starts, then reuse that
// identical source model by content hash. Native font discovery and Chrome's
// loading overlay contend heavily on some constrained Windows test hosts.
const sourceModels=new Map(),inspectJson=runPythonJson;
runPythonJson=async(script,args)=>{
  if(path.basename(script)!=='editorSource.py')return inspectJson(script,args);
  const hash=crypto.createHash('sha256').update(await fs.readFile(args[0])).digest('hex');
  if(sourceModels.has(hash))return sourceModels.get(hash);
  const result=await inspectJson(script,args);
  if(!args.includes('--fonts-only'))sourceModels.set(hash,result);
  return result;
};
require('../../server/utils/pythonService').runPythonJson=runPythonJson;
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
  doc.registerFontkit(require('../../server/node_modules/@pdf-lib/fontkit'));
  const embedded=await doc.embedFont(await fs.readFile(path.join(root,'pdf-toolkit/server/assets/fonts/NotoSans-Italic.ttf')));
  const emphasis=await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
  for(let i=0;i<2;i++){const p=doc.addPage([600,800]);p.drawText('REMOVE THIS',{x:50,y:700,size:18,...(i?{font:embedded}:{}),color:rgb(.8,.1,.2)});p.drawText('KEEP THIS',{x:50,y:630,size:18,font:emphasis});}
  const input=path.join(root,'test-results','fixture.pdf');await fs.writeFile(input,await doc.save());
  const app=express();app.use(require('../../server/node_modules/cors')());
  app.post(['/api/convert/edit-pdf','/api/convert/flow-import','/api/convert/editor-source'],localUpload.single('file'),async(req,res,next)=>{
    console.log('Editor request:',req.path);
    created.add(req.file.path);
    const send=res.json.bind(res);res.json=body=>{if(body.fileName)created.add(path.join(uploads,body.fileName));console.log('Editor response:',req.path,res.statusCode);return send(body);};
    try{await (req.path.endsWith('/flow-import')?controller.importFlow:req.path.endsWith('/editor-source')?controller.editorSource:controller.editPdf)(req,res);}catch(error){next(error);}
  });
  app.use((error,req,res,next)=>res.status(400).json({message:error.message}));
  // Configure the built client for this ephemeral API origin. Rewriting a
  // cross-origin POST through CDP can stall large font-inspection responses.
  app.get(/^\/static\/js\/main\.[a-f0-9]+\.js$/,async(req,res,next)=>{
    try{
      const script=await fs.readFile(path.resolve(__dirname,'../build/static/js',path.basename(req.path)),'utf8');
      res.type('application/javascript').send(script.replaceAll('http://localhost:5000/api',`http://${req.get('host')}/api`));
    }catch(error){next(error);}
  });
  app.use(express.static(path.resolve(__dirname,'../build')));app.get('*',(req,res)=>res.sendFile(path.resolve(__dirname,'../build/index.html')));
  server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
  let port=server.address().port;
  if(process.argv.includes('--server')){
    process.send({type:'ready',port});
    await new Promise(resolve=>process.on('message',async message=>{
      if(message.type==='stop')return resolve();
      if(message.type!=='inspect')return;
      try{const result=await (message.json?runPythonJson:runPythonScript)(message.script,message.args);process.send({id:message.id,result});}
      catch(error){process.send({id:message.id,error:error.message});}
    }));
    return;
  }
  // Match production: Express/native workers and the browser have separate
  // processes. This also isolates Windows child-process stdio from CDP pipes.
  await new Promise(resolve=>server.close(resolve));
  const child=require('child_process').fork(__filename,['--server'],{stdio:['ignore','inherit','inherit','ipc']});
  port=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('message',message=>resolve(message.port));});
  let requestId=0;const pending=new Map();
  child.on('message',message=>{const task=pending.get(message.id);if(!task)return;pending.delete(message.id);message.error?task.reject(new Error(message.error)):task.resolve(message.result);});
  const inspect=(script,args,json)=>new Promise((resolve,reject)=>{const id=++requestId;pending.set(id,{resolve,reject});child.send({type:'inspect',id,script,args,json});});
  runPythonScript=(script,args)=>inspect(script,args,false);
  runPythonJson=(script,args)=>inspect(script,args,true);
  server={close(callback){child.once('exit',callback);child.send({type:'stop'});}};
  const warmup=new FormData();warmup.append('file',new Blob([await fs.readFile(input)],{type:'application/pdf'}),'fixture.pdf');
  const prepared=await fetch(`http://127.0.0.1:${port}/api/convert/editor-source`,{method:'POST',body:warmup});
  assert.equal(prepared.status,200);assert.equal((await prepared.json()).pages.length,2);
  const executablePath=process.env.PDFSWIFT_BROWSER||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome');
  browser=await chromium.launch({executablePath,headless:true});
  const context=await browser.newContext({acceptDownloads:true,reducedMotion:'reduce',viewport:process.argv.includes('--mobile')?{width:390,height:844}:{width:1440,height:1000}});
  // Native processing has a 180-second budget; allow that response to arrive
  // before declaring an import failure on slower Windows/CI hosts.
  context.setDefaultTimeout(210000);
  const page=await context.newPage();debugPage=page;
  page.on('console',message=>{if(message.type()==='error')console.error('Browser error:',message.text());});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.addInitScript(()=>localStorage.setItem('cookieConsent','declined'));
  await context.route('**/*',async route=>{
    const request=route.request();const url=new URL(request.url());
    if(url.pathname.endsWith('/capabilities'))return route.fulfill({json:{free:{maxFileBytes:10485760,maxFiles:10,conversionsPerHour:5,retentionDays:30},premium:{maxFileBytes:52428800,maxFiles:20,retentionDays:30}}});
    if(['/convert/edit-pdf','/convert/flow-import','/convert/editor-source'].some(suffix=>url.pathname.endsWith(suffix))){
      // Chromium can omit multipart Blob bytes from request.postDataBuffer().
      // Keep the actual request body intact and exercise the real HTTP upload middleware.
      return url.hostname==='127.0.0.1'?route.continue():route.continue({url:`http://127.0.0.1:${port}${url.pathname}${url.search}`});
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
  await page.keyboard.press('Control+A');await page.keyboard.insertText('UPDATED 100');
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await page.getByText('2 / 2',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.absolute.inset-0.z-10'));
  await canvas.dblclick({position:{x:110,y:137}});
  await page.keyboard.press('Control+A');await page.keyboard.insertText('SECOND PAGE \u20a6100');
  await page.getByRole('button',{name:'Prev',exact:true}).click();
  await page.getByText('1 / 2',{exact:true}).waitFor();
  await page.getByText('Draft saved on this device for 24 hours',{exact:true}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:/Resume fixture.pdf/}).click();
  await page.getByText('1 / 2',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.absolute.inset-0.z-10'));
  await page.screenshot({path:path.join(root,'test-results',process.argv.includes('--mobile')?'editor-mobile.png':'editor.png')});
  // Export directly from the active caret without clicking or changing pages.
  await canvas.dblclick({position:{x:110,y:137}});
  await page.keyboard.press('Control+A');await page.keyboard.insertText('UPDATED 100 FINAL');
  await page.keyboard.press('Control+s');
  await page.getByText('PDF Edited Successfully!',{exact:true}).waitFor({timeout:60000});
  await page.getByText('Your file is ready',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Download Edited PDF',exact:true}).click()
  ]);
  const exported=await fs.readFile(await download.path());
  const exportedPath=path.join(root,'test-results','font-preservation.pdf');await fs.writeFile(exportedPath,exported);
  const text=JSON.parse((await runPythonScript(path.join(root,'pdf-toolkit/server/tests/inspect_pdf.py'),[exportedPath])).stdout).text;
  assert.match(text,/UPDATED\s+100 FINAL/);assert.match(text,/SECOND PAGE\s+\u20a6100/);assert.doesNotMatch(text,/REMOVE THIS/);
  assert.equal((text.match(/KEEP THIS/g)||[]).length,2);
  const inspected=await runPythonJson(path.join(root,'pdf-toolkit/server/utils/editorSource.py'),[exportedPath]);
  const changed=inspected.pages[0].runs.find(run=>run.text.includes('UPDATED'));
  const original=(await runPythonJson(path.join(root,'pdf-toolkit/server/utils/editorSource.py'),[input])).pages[0].runs.find(run=>run.text.includes('REMOVE'));
  assert.equal(changed.fontName,original.fontName);assert.equal(changed.fontSize,original.fontSize);assert.equal(changed.fill,original.fill);
  const italic=inspected.pages[1].runs.find(run=>run.text.includes('SECOND'));
  assert.match(italic.fontName,/NotoSans.*Italic/i);assert.equal(italic.fontStyle,'italic');
  assert.equal(inspected.pages[0].runs.find(run=>run.text.includes('KEEP')).fontName,'Times-BoldItalic');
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
  const flowOutput=path.join(root,'test-results','flow-export.pdf');await fs.writeFile(flowOutput,flowBytes);
  const flowParsed=JSON.parse((await runPythonScript(path.join(root,'pdf-toolkit/server/tests/inspect_pdf.py'),[flowOutput])).stdout).text;
  assert.doesNotMatch(flowParsed,/FLOW ORIGINAL/);assert.match(flowParsed,/END OF FLOW/);assert.match(flowParsed,/EXTRA/);
  assert.equal((flowParsed.match(/token\d{3}/g)||[]).length,180);
  assert.equal((flowParsed.match(/HEADER/g)||[]).length,1);assert.equal((flowParsed.match(/FOOTER/g)||[]).length,1);
  // Importing must still work without optional device draft hashing.
  await page.addInitScript(()=>Object.defineProperty(window.crypto,'subtle',{value:undefined}));
  await page.goto(`http://127.0.0.1:${port}/edit-pdf`);
  await page.locator('input[type=file]').first().setInputFiles(flowInput);
  await page.getByRole('combobox',{name:'Editing mode',exact:true}).selectOption('flow');
  await page.getByRole('button',{name:'Start Editing',exact:true}).click();
  await page.getByRole('textbox',{name:'Paragraph on page 1',exact:true}).first().waitFor({timeout:60000});
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await context.route('**/convert/flow-import',route=>route.fulfill({contentType:'text/html',body:'<html>Old deployment</html>'}));
  await page.getByRole('button',{name:'Start Editing',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Document Flow is unavailable on this server'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(process.argv.includes('--flow-only')?'Browser PASS: Document Flow reflow, draft recovery, native export, download, unavailable drafts, and unavailable server responses.':'Browser PASS: active-caret export, source fonts/colors/sizes, embedded italic Unicode text, page navigation, draft recovery, Document Flow, download, and PDF preview.');
})().catch(async error=>{console.error(error);if(debugPage){console.error('Font status:',await debugPage.evaluate(()=>document.fonts.status));console.error((await debugPage.locator('body').innerText()).slice(-5000));await debugPage.screenshot({path:path.join(root,'test-results','editor-failure.png')});}process.exitCode=1;}).finally(async()=>{
  if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));
  for(const file of created)await fs.unlink(file).catch(()=>{});
  if(process.argv.includes('--server')&&process.connected)process.disconnect();
});
