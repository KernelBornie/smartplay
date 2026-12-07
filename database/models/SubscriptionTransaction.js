const mongoose = require('mongoose');

const subscriptionTransactionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userEmail: { type: String, default: '' },
  username: { type: String, default: '' },
  plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan' },
  planName: { type: String, required: true },
  billingCycle: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
  amount: { type: Number, required: true, default: 0 },
  currency: { type: String, default: 'zmw' },
  status: { type: String, enum: ['paid', 'refunded', 'failed'], default: 'paid' },
  stripeSessionId: { type: String, default: '', index: true },
  stripeInvoiceId: { type: String, default: '', index: true },
  stripeSubscriptionId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('SubscriptionTransaction', subscriptionTransactionSchema);
