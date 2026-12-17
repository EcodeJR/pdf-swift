const mongoose = require('mongoose');
module.exports = mongoose.model('Operations', new mongoose.Schema({
  _id: { type: String, default: 'site' },
  revision: { type: Number, default: 0 },
  maintenance: { type: Boolean, default: false },
  maintenanceMessage: { type: String, default: 'Document processing is temporarily unavailable. Please try again shortly.', maxlength: 300 },
  registrationEnabled: { type: Boolean, default: true },
  announcement: { type: String, default: '', maxlength: 300 },
  disabledTools: { type: [String], default: [] },
}, { timestamps: true }));
