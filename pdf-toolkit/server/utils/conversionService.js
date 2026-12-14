const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const User = require('../models/User');
const operations = { 'pdf-to-word':'pdfToWord', 'pdf-to-excel':'pdfToExcel', 'pdf-to-jpg':'pdfToJpg',
  'word-to-pdf':'wordToPdf', 'excel-to-pdf':'excelToPdf', 'jpg-to-pdf':'jpgToPdf', 'compress-pdf':'compressPdf',
  'split-pdf':'splitPdf', 'edit-pdf':'editPdf', 'protect-pdf':'protectPdf', 'unlock-pdf':'unlockPdf', 'watermark-pdf':'watermarkPdf' };
const executeConversion = async data => {
  const name = operations[data.conversionType];
  if (!name) throw new Error('Unsupported conversion');
  const filename = crypto.randomUUID() + path.extname(data.fileName);
  const workPath = path.join(__dirname, '../uploads', filename);
  await fs.copyFile(data.filePath, workPath);
  try {
    const file = { path:workPath, filename, originalname:data.fileName, size:data.fileSize, fieldname:'file' };
    const req = { file, files:data.conversionType === 'jpg-to-pdf' ? [file] : data.conversionType === 'watermark-pdf' ? {file:[file]} : undefined,
      body:{...data.options, storageType:data.storageType}, user:data.userId ? await User.findById(data.userId) : null,
      ip:data.ip || 'worker', connection:{} };
    if (data.userId && !req.user) throw new Error('Account no longer exists');
    return await new Promise((resolve,reject) => {
      const res = { statusCode:200, status(code){this.statusCode=code;return this;}, json(body){
        if(this.statusCode>=400) reject(Object.assign(new Error(body.message || 'Conversion failed'),{status:this.statusCode})); else resolve(body);
      } };
      Promise.resolve(require('../controllers/conversionController')[name](req,res)).catch(reject);
    });
  } finally { await fs.unlink(workPath).catch(()=>{}); }
};
module.exports = { executeConversion, operations };
