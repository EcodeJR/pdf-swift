const multer=require('multer');
const path=require('path');
const fs=require('fs');
const crypto=require('crypto');
const capabilities=require('../config/capabilities');
const {validateUpload}=require('./validateUpload');
const uploadsDir=path.resolve(__dirname,'../uploads');fs.mkdirSync(uploadsDir,{recursive:true});
const storage=multer.diskStorage({destination:uploadsDir,filename:(req,file,cb)=>{
  const ext=path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g,'');
  cb(null,crypto.randomUUID()+ext);
}});
const allowed=new Set(['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/jpeg','image/jpg','image/png']);
const fileFilter=(req,file,cb)=>allowed.has(file.mimetype)?cb(null,true):cb(Object.assign(new Error('Unsupported file type'),{statusCode:400}));
const getFileSize=req=>(req.user?.isPremium?capabilities.premium:capabilities.free).maxFileBytes;
const localUpload=Object.fromEntries(['single','array','fields'].map(method=>[method,(...args)=>(req,res,next)=>{
  const plan=req.user?.isPremium?capabilities.premium:capabilities.free;
  multer({storage,limits:{fileSize:plan.maxFileBytes,fieldSize:16*1024*1024,fields:30,files:plan.maxFiles},fileFilter})[method](...args)(req,res,error=>error?next(error):validateUpload(req,res,next));
}]));
module.exports={localUpload,getFileSize};
