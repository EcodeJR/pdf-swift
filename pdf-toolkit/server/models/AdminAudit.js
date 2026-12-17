const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  actorEmail: { type: String, required: true },
  action: { type: String, required: true },
  targetId: String,
  reason: { type: String, required: true, maxlength: 500 },
  before: mongoose.Schema.Types.Mixed,
  after: mongoose.Schema.Types.Mixed,
  outcome: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
}, { timestamps: true });
schema.index({ createdAt: -1 });
module.exports = mongoose.model('AdminAudit', schema);
