const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs').promises;
const path=require('path');
const vm=require('vm');
const crypto=require('crypto');
const modulePath=path.resolve(__dirname,'../utils/storageService.js');
const root=path.resolve(__dirname,'../uploads');
const load=async(overrides={})=>{
  const module={exports:{}};
  const real=require('module').createRequire(modulePath);
  const factory=vm.runInThisContext('(function(require,module,exports,__dirname){'+await fs.readFile(modulePath,'utf8')+'\n})');
  factory(name=>overrides[name]||real(name),module,module.exports,path.dirname(modulePath));
  return module.exports;
};
test('private storage rejects traversal before accessing the filesystem',async()=>{
  const {safePath}=await load();
  for(const name of ['../secret','..\\secret','C:\\secret','/secret','a/b'])assert.throws(()=>safePath(name),/Invalid file/);
});
test('cloud persistence uploads bytes, stores the owner, and returns the cloud URL',async()=>{
  await fs.mkdir(root,{recursive:true});const name='test-'+crypto.randomUUID()+'.pdf';const file=path.join(root,name);
  await fs.writeFile(file,'fixture');let record;
  const service=await load({'../models/Conversion':{create:async data=>(record={...data,_id:'record'})},'../models/User':{updateOne:async()=>{}},
    './gridfsHelper':{uploadToGridFS:async()=>({fileId:'cloud-id'}),deleteFromGridFS:async()=>{}}});
  try{
    const result=await service.finalizeOutput({user:{_id:'owner'},body:{storageType:'cloud'},file:{originalname:'source.pdf'}},'edit-pdf',{fileName:name});
    assert.equal(result.downloadUrl,'/api/convert/download/cloud/cloud-id');assert.equal(record.userId,'owner');
    assert.equal(record.artifacts[0].gridFsFileId,'cloud-id');assert.ok(record.expiresAt>Date.now());
    await assert.rejects(()=>fs.access(file));
  }finally{await fs.unlink(file).catch(()=>{});}
});
test('partial cloud uploads are rolled back when metadata cannot be saved',async()=>{
  await fs.mkdir(root,{recursive:true});const name='test-'+crypto.randomUUID()+'.pdf';const file=path.join(root,name);
  await fs.writeFile(file,'fixture');const deleted=[];
  const service=await load({'../models/Conversion':{create:async()=>{throw new Error('database unavailable');}},
    './gridfsHelper':{uploadToGridFS:async()=>({fileId:'partial'}),deleteFromGridFS:async id=>deleted.push(id)}});
  await assert.rejects(()=>service.finalizeOutput({user:{_id:'owner'},body:{storageType:'cloud'}},'edit-pdf',{fileName:name}),/database unavailable/);
  assert.deepEqual(deleted,['partial']);await assert.rejects(()=>fs.access(file));
});
test('file deletion removes local bytes and associated GridFS artifacts',async()=>{
  const name='test-'+crypto.randomUUID()+'.pdf';const file=path.join(root,name);await fs.writeFile(file,'fixture');const deleted=[];
  const service=await load({'./gridfsHelper':{deleteFromGridFS:async id=>deleted.push(id)}});
  await service.removeBytes({artifacts:[{filename:name,gridFsFileId:'cloud-id'}]});
  assert.deepEqual(deleted,['cloud-id']);await assert.rejects(()=>fs.access(file));
});
