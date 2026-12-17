const express = require('express');
const router = express.Router();
const { localUpload } = require('../middleware/upload');
const { optionalAuth } = require('../middleware/auth');
const { enhancedRateLimiter, checkUserConversionLimit } = require('../middleware/rateLimiter');
const capabilities = require('../config/capabilities');
const { requestLimiter } = require('../middleware/rateLimiter');
const {
  pdfToWord,
  pdfToExcel,
  pdfToJpg,
  wordToPdf,
  excelToPdf,
  jpgToPdf,
  compressPdf,
  mergePdf,
  splitPdf,
  editPdf,
  protectPdf,
  watermarkPdf,
  unlockPdf,
  downloadFile,
  downloadCloudFile,
  renderPages
} = require('../controllers/conversionController');

// Apply optional auth to all conversion routes
router.use(optionalAuth);
router.use(require('../utils/operations').toolAvailability(req => {
  const tool = req.path.slice(1);
  if (['render-pages', 'flow-import', 'editor-source'].includes(tool)) return 'edit-pdf';
  return require('../utils/operations').toolKeys.includes(tool) ? tool : null;
}));

// Download routes - NO RATE LIMITING (downloads should always work after successful conversion)
router.get('/download/:filename', downloadFile);
router.get('/download/cloud/:fileId', downloadCloudFile);

// Smart rate limiter: Use Redis if available, fallback to database
// Only applies to POST (conversion) routes below this middleware
const conversionRateLimiter = enhancedRateLimiter();
router.get('/capabilities', (req, res) => res.json(capabilities));

// Conversion routes (rate-limited)
router.post('/pdf-to-word', conversionRateLimiter, localUpload.single('file'), pdfToWord);
router.post('/pdf-to-excel', conversionRateLimiter, localUpload.single('file'), pdfToExcel);
router.post('/pdf-to-jpg', conversionRateLimiter, localUpload.single('file'), pdfToJpg);
router.post('/word-to-pdf', conversionRateLimiter, localUpload.single('file'), wordToPdf);
router.post('/excel-to-pdf', conversionRateLimiter, localUpload.single('file'), excelToPdf);
router.post('/jpg-to-pdf', conversionRateLimiter, localUpload.array('files', 20), jpgToPdf);
router.post('/compress-pdf', conversionRateLimiter, localUpload.single('file'), compressPdf);
router.post('/merge-pdf', conversionRateLimiter, localUpload.array('files', 20), mergePdf);
router.post('/split-pdf', conversionRateLimiter, localUpload.single('file'), splitPdf);
router.post('/edit-pdf', conversionRateLimiter, localUpload.single('file'), editPdf);
router.post('/protect-pdf', conversionRateLimiter, localUpload.single('file'), protectPdf);
router.post('/watermark-pdf', conversionRateLimiter, localUpload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'watermarkImage', maxCount: 1 }
]), watermarkPdf);
router.post('/unlock-pdf', conversionRateLimiter, localUpload.single('file'), unlockPdf);
router.post('/render-pages', requestLimiter, localUpload.single('file'), renderPages);
router.post('/flow-import', requestLimiter, localUpload.single('file'), require('../controllers/conversionController').importFlow);
router.post('/editor-source', requestLimiter, localUpload.single('file'), require('../controllers/conversionController').editorSource);

module.exports = router;
