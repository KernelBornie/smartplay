const mongoose = require('mongoose');

const appSettingSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'global' },
  siteName: { type: String, default: 'SmartPlay' },
  announcementBanner: { type: String, default: '' },
  allowRegistration: { type: Boolean, default: true },
  allowUploads: { type: Boolean, default: true },
  autoApproveSongs: { type: Boolean, default: false },
  maintenanceMode: { type: Boolean, default: false },
  streamRate: { type: Number, default: 0.004 },
  downloadRate: { type: Number, default: 0.5 },
  maxUploadSizeMB: { type: Number, default: 50 },
  deletedSongIds: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AppSetting', appSettingSchema);
