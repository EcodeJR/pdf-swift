const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
test('queued text watermarks use the controller file shape and preserve retry input',async()=>{
  const root=path.resolve(__dirname,'../uploads');await fs.mkdir(root,{recursive:true});
  const original=path.join(root,crypto.randomUUID()+'.pdf');await fs.writeFile(original,'test-only-input');
  let attemptPath;
  const mockedController={watermarkPdf:async(req,res)=>{
    attemptPath=req.file.path;
    assert.equal(req.files.file.length,1);assert.equal(req.files.file[0],req.file);assert.equal(req.body.text,'CONFIDENTIAL');
    assert.notEqual(req.file.path,original);assert.equal(await fs.readFile(req.file.path,'utf8'),'test-only-input');
    res.json({fileName:'result.pdf'});
  }};
  const context={module:{exports:{}},__dirname:path.resolve(__dirname,'../utils'),require:name=>name==='../controllers/conversionController'?mockedController:name==='../models/User'?{}:require(name)};
  vm.runInNewContext(await fs.readFile(path.resolve(__dirname,'../utils/conversionService.js'),'utf8'),context);
  try{
    const result=await context.module.exports.executeConversion({conversionType:'watermark-pdf',filePath:original,fileName:'source.pdf',fileSize:15,options:{type:'text',text:'CONFIDENTIAL'}});
    assert.equal(result.fileName,'result.pdf');
    // Controller completion can resolve before the worker's final cleanup microtask.
    await new Promise(resolve=>setImmediate(resolve));
    await assert.rejects(fs.access(attemptPath),{code:'ENOENT'});
    assert.equal(await fs.readFile(original,'utf8'),'test-only-input');
  }finally{await fs.unlink(original).catch(()=>{});if(attemptPath)await fs.unlink(attemptPath).catch(()=>{});}
});
