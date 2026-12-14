const fs = require('fs').promises;
const { PDFDocument } = require('pdf-lib');
const capabilities = require('../config/capabilities');
const uploadedFiles = req => req.file ? [req.file] : Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
const validateUpload = async (req, res, next) => {
  const files = uploadedFiles(req);
  try {
    const plan = req.user?.isPremium ? capabilities.premium : capabilities.free;
    if (!files.length) throw new Error('Please upload a file');
    if (files.length > plan.maxFiles || files.reduce((n, f) => n + f.size, 0) > plan.maxFileBytes) throw new Error('Upload exceeds your plan size or batch limit');
    if (!['temporary', 'cloud', undefined].includes(req.body.storageType)) throw new Error('Invalid storage option');
    if (req.body.storageType === 'cloud' && !req.user) throw new Error('Please sign in to use cloud storage');
    const operation = req.body.conversionType || req.body.ocrType || (req.path.endsWith('/ocr') ? 'extract-text-image' : req.path.split('/').pop());
    for (const file of files) {
      const data = await fs.readFile(file.path);
      const pdf = data.subarray(0, 1024).includes(Buffer.from('%PDF-'));
      const png = data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const jpg = data[0] === 255 && data[1] === 216 && data[2] === 255;
      const zip = data[0] === 80 && data[1] === 75;
      const word = zip && data.includes(Buffer.from('word/'));
      const excel = zip && data.includes(Buffer.from('xl/'));
      const imageExpected = file.fieldname === 'watermarkImage' || ['jpg-to-pdf', 'extract-text', 'extract-text-image'].includes(operation);
      const valid = imageExpected ? png || jpg : operation === 'word-to-pdf' ? word : operation === 'excel-to-pdf' ? excel : pdf;
      if (!valid) throw new Error('The file contents do not match the selected tool');
      if (pdf) {
        try {
          const doc = await PDFDocument.load(data);
          if (doc.getPageCount() > capabilities.maxPages) throw new Error('This document exceeds the page limit');
        } catch (error) {
          if (!/encrypted/i.test(error.message) || !['unlock-pdf', 'protect-pdf'].includes(operation)) throw error;
        }
      }
    }
    next();
  } catch (error) {
    await Promise.all(files.map(f => fs.unlink(f.path).catch(() => {})));
    res.status(400).json({ message: error.message });
  }
};
module.exports = { validateUpload, uploadedFiles };
