const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema({
  action: { type: String, required: true },
  category: { type: String, enum: ['songs', 'users', 'settings', 'system'], default: 'system' },
  targetType: { type: String, default: 'system' },
  targetId: { type: String, default: '' },
  targetTitle: { type: String, default: '' },
  actorId: { type: String, default: '' },
  actorEmail: { type: String, default: '' },
  actorName: { type: String, default: 'Admin' },
  details: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
