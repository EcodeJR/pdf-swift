const mongoose = require('mongoose');
module.exports = mongoose.model('PaymentEvent', new mongoose.Schema({
  transactionId: { type: String, unique: true, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  txRef: { type: String, required: true },
  amount: Number, currency: String, periodEnd: Date,
}, { timestamps: true }));
