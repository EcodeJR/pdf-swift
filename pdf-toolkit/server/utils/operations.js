const Operations = require('../models/Operations');
const { httpError } = require('./adminPolicy');
const toolKeys = ['pdf-to-word', 'pdf-to-excel', 'pdf-to-jpg', 'word-to-pdf', 'excel-to-pdf', 'jpg-to-pdf', 'compress-pdf', 'merge-pdf', 'split-pdf', 'edit-pdf', 'protect-pdf', 'watermark-pdf', 'unlock-pdf', 'ocr'];
const defaults = { revision: 0, maintenance: false, maintenanceMessage: 'Document processing is temporarily unavailable. Please try again shortly.', registrationEnabled: true, announcement: '', disabledTools: [] };
let cached, expires = 0;
const clearOperationsCache = () => { cached = null; expires = 0; };
const getOperations = async () => {
  if (cached && expires > Date.now()) return cached;
  cached = { ...defaults, ...await Operations.findById('site').lean() };
  expires = Date.now() + 5000;
  return cached;
};
const assertToolAvailable = async tool => {
  const settings = await getOperations();
  if (settings.maintenance) throw httpError(503, settings.maintenanceMessage);
  if (settings.disabledTools.includes(tool)) throw httpError(503, 'This tool is temporarily unavailable. Please try again later.');
};
const toolAvailability = resolveTool => async (req, res, next) => {
  if (req.method !== 'POST') return next();
  try { const tool = resolveTool(req); if (tool) await assertToolAvailable(tool); next(); }
  catch (error) { res.status(error.status || 503).json({ message: error.status ? error.message : 'Processing availability could not be checked. Please retry.' }); }
};
module.exports = { toolKeys, defaults, getOperations, clearOperationsCache, assertToolAvailable, toolAvailability };
