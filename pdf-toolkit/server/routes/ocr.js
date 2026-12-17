const router=require('express').Router();
const fs=require('fs').promises;
const {optionalAuth}=require('../middleware/auth');
const {localUpload}=require('../middleware/upload');
const {enhancedRateLimiter,requestLimiter}=require('../middleware/rateLimiter');
const {reserveOcr}=require('../middleware/ocrQuota');
const {extractTextFromImage,extractTextFromPdf}=require('../utils/ocrService');
router.use(optionalAuth,requestLimiter);
router.use(require('../utils/operations').toolAvailability(() => 'ocr'));
const extract = pdf => async(req,res)=>{
  try{
    const result=await (pdf?extractTextFromPdf:extractTextFromImage)(req.file.path,{lang:req.body.language||'eng'});
    res.json({success:true,...result,wordCount:(result.text||result.fullText||'').trim().split(/\s+/).filter(Boolean).length});
  }catch{res.status(422).json({message:'OCR could not process this document. English OCR and upright, readable scans are supported.'});}
  finally{await fs.unlink(req.file.path).catch(()=>{});}
};
router.post('/extract-text',enhancedRateLimiter(),localUpload.single('file'),reserveOcr,extract(false));
router.post('/extract-pdf',enhancedRateLimiter(),localUpload.single('file'),reserveOcr,extract(true));
module.exports=router;
