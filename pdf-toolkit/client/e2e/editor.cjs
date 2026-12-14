/* Runs against the production build with real PDF export and an in-memory metadata store.
   No production database, account, billing endpoint, or external ad service is used. */
const fs=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const assert=require('assert/strict');
const {chromium}=require('playwright-core');
const express=require('../../server/node_modules/express');
const Busboy=require('../../server/node_modules/busboy');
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
  const app=express();app.use(express.static(path.resolve(__dirname,'../build')));app.get('*',(req,res)=>res.sendFile(path.resolve(__dirname,'../build/index.html')));
  server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
  const port=server.address().port;
  const executablePath=process.env.PDFSWIFT_BROWSER||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome');
  browser=await chromium.launch({executablePath,headless:true});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:1000}});
  const page=await context.newPage();debugPage=page;
  page.on('console',message=>{if(message.type()==='error')console.error('Browser error:',message.text());});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.addInitScript(()=>localStorage.setItem('cookieConsent','declined'));
  await context.route('**/*',async route=>{
    const request=route.request();const url=new URL(request.url());
    if(url.pathname.endsWith('/capabilities'))return route.fulfill({json:{free:{maxFileBytes:10485760,maxFiles:10,conversionsPerHour:5,retentionDays:30},premium:{maxFileBytes:52428800,maxFiles:20,retentionDays:30}}});
    if(url.pathname.endsWith('/convert/edit-pdf')&&request.method()==='POST'){
      let file;const fields={};const pending=[];
      await new Promise((resolve,reject)=>{
        const parser=Busboy({headers:request.headers()});
        parser.on('field',(key,value)=>fields[key]=value);
        parser.on('file',(field,stream,info)=>{
          const chunks=[];stream.on('data',chunk=>chunks.push(chunk));
          stream.on('end',()=>{const filename=crypto.randomUUID()+'.pdf';const location=path.join(uploads,filename);created.add(location);file={path:location,filename,originalname:info.filename,mimetype:info.mimeType,size:Buffer.concat(chunks).length};pending.push(fs.writeFile(location,Buffer.concat(chunks)));});
        });
        parser.on('finish',resolve);parser.on('error',reject);parser.end(request.postDataBuffer());
      });
      await Promise.all(pending);
      let body;const res={statusCode:200,status(code){this.statusCode=code;return this;},json(value){body=value;return this;}};
      await controller.editPdf({file,body:fields,ip:'127.0.0.1'},res);
      if(body.fileName)created.add(path.join(uploads,body.fileName));
      return route.fulfill({status:res.statusCode,json:body});
    }
    if(url.pathname.includes('/convert/download/')){
      const filename=decodeURIComponent(url.pathname.split('/').pop());
      assert.equal(path.basename(filename),filename);
      return route.fulfill({contentType:'application/pdf',body:await fs.readFile(path.join(uploads,filename))});
    }
    if(url.hostname!=='127.0.0.1')return route.abort();
    return route.continue();
  });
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
  await page.screenshot({path:path.join(root,'test-results','editor.png')});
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
  assert.deepEqual(errors,[]);
  console.log('Browser PASS: real typing, page navigation, recovery after refresh, native export, download, and exported PDF preview.');
})().catch(async error=>{console.error(error);if(debugPage){console.error((await debugPage.locator('body').innerText()).slice(-5000));await debugPage.screenshot({path:path.join(root,'test-results','editor-failure.png')});}process.exitCode=1;}).finally(async()=>{
  if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));
  for(const file of created)await fs.unlink(file).catch(()=>{});
});
