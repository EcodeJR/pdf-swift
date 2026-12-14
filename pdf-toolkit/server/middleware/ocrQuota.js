const User = require('../models/User');
const { PDFDocument } = require('pdf-lib');
const fs = require('fs').promises;
const reserveOcr = async (req,res,next) => {
  if (!req.user || req.user.isPremium) return next();
  try {
    const month = new Date(); month.setUTCDate(1); month.setUTCHours(0,0,0,0);
    const pages = req.file.mimetype === 'application/pdf' ? (await PDFDocument.load(await fs.readFile(req.file.path))).getPageCount() : 1;
    const limit = Math.max(1, Number(process.env.FREE_OCR_PER_MONTH) || 10);
    await User.updateOne({_id:req.user._id,$or:[{ocrResetTime:{$lt:month}},{ocrResetTime:null}]},{$set:{ocrUsed:0,ocrResetTime:month}});
    const user = await User.findOneAndUpdate({_id:req.user._id,ocrUsed:{$lte:limit-pages}},{$inc:{ocrUsed:pages}},{new:true});
    if(!user) { await fs.unlink(req.file.path).catch(()=>{}); return res.status(429).json({message:'Monthly OCR page limit reached',limit}); }
    next();
  } catch { await fs.unlink(req.file.path).catch(()=>{}); res.status(503).json({message:'OCR usage checks are unavailable'}); }
};
module.exports = { reserveOcr };
