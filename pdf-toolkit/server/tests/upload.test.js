const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const sharp=require('sharp');
const {PDFDocument}=require('pdf-lib');
const fs=require('node:fs/promises');
const {localUpload}=require('../middleware/upload');

test('multipart uploads validate actual bytes, operation and cloud ownership', async()=>{
  const app=express();
  for(const route of ['/ocr','/edit-pdf'])app.post(route,localUpload.single('file'),async(req,res)=>{await fs.unlink(req.file.path);res.json({ok:true});});
  app.use((error,req,res,next)=>res.status(400).json({message:error.message}));
  const server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
  const base=`http://127.0.0.1:${server.address().port}`;
  const submit=async(route,bytes,type,fields={})=>{
    const form=new FormData();for(const [key,value] of Object.entries(fields))form.append(key,value);
    form.append('file',new Blob([bytes],{type}),'input');return fetch(base+route,{method:'POST',body:form});
  };
  try{
    const doc=await PDFDocument.create();doc.addPage();const pdf=await doc.save();
    assert.equal((await submit('/edit-pdf',pdf,'application/pdf')).status,200);
    assert.equal((await submit('/edit-pdf',Buffer.from('fake PDF'),'application/pdf')).status,400);
    assert.equal((await submit('/edit-pdf',pdf,'application/pdf',{storageType:'cloud'})).status,400);
    const image=await sharp({create:{width:20,height:20,channels:3,background:'#fff'}}).png().toBuffer();
    assert.equal((await submit('/ocr',image,'image/png',{ocrType:'extract-text-image'})).status,200);
    assert.equal((await submit('/ocr',image,'image/png',{ocrType:'extract-text-pdf'})).status,400);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
