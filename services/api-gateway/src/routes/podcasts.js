const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { isDBConnected } = require('@smartplay/shared');
const Song = require('../../../../database/models/Song');
const AppSetting = require('../../../../database/models/AppSetting');
const mockStore = require('../../../../database/mockStore');

const DEFAULT_CATEGORIES = [
  'Music & Culture',
  'Tech & Coding',
  'Talk & Stories',
  'Faith & Wellness',
  'News & Business',
  'Comedy & Entertainment'
];

// GET /api/podcasts — list approved podcast episodes & grouped shows
router.get('/', async (req, res, next) => {
  try {
    const { category, search, show } = req.query;
    let episodes = [];

    if (!isDBConnected()) {
      episodes = mockStore.getSongs()
        .filter((s) => s.status === 'approved' && s.mediaType === 'podcast')
        .slice()
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      const settings = await AppSetting.findOne({ key: 'global' }).select('deletedSongIds').lean().catch(() => null);
      const deletedObjIds = Array.from(new Set([
        ...(Array.isArray(settings?.deletedSongIds) ? settings.deletedSongIds.map(String) : []),
        ...(Array.isArray(req?.signedDeletedIds) ? req.signedDeletedIds.map(String) : [])
      ]))
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      const query = { status: 'approved', mediaType: 'podcast' };
      if (deletedObjIds.length > 0) query._id = { $nin: deletedObjIds };
      episodes = await Song.find(query)
        .populate('artist', 'username')
        .sort({ createdAt: -1 })
        .lean();
    }

    if (category && category !== 'all') {
      const catLower = String(category).toLowerCase();
      episodes = episodes.filter((ep) => (ep.category || 'Music & Culture').toLowerCase() === catLower);
    }

    if (show) {
      const showLower = String(show).toLowerCase();
      episodes = episodes.filter((ep) => (ep.showName || ep.album || '').toLowerCase() === showLower);
    }

    if (search) {
      const regex = new RegExp(String(search).trim(), 'i');
      episodes = episodes.filter(
        (ep) =>
          regex.test(ep.title || '') ||
          regex.test(ep.artistName || '') ||
          regex.test(ep.showName || '') ||
          regex.test(ep.description || '') ||
          regex.test(ep.category || '')
      );
    }

    const showMap = new Map();
    episodes.forEach((ep) => {
      const name = ep.showName || ep.album || `${ep.artistName || 'SmartPlay'} Show`;
      const existing = showMap.get(name);
      if (!existing) {
        showMap.set(name, {
          showName: name,
          hostName: ep.artistName || 'Unknown Host',
          category: ep.category || 'Music & Culture',
          coverImage: ep.coverImage || '',
          description: ep.description || '',
          episodeCount: 1,
          totalPlays: ep.plays || 0,
          latestEpisode: ep
        });
      } else {
        existing.episodeCount += 1;
        existing.totalPlays += ep.plays || 0;
        if (!existing.coverImage && ep.coverImage) existing.coverImage = ep.coverImage;
      }
    });

    res.json({
      success: true,
      data: {
        episodes,
        shows: Array.from(showMap.values()),
        categories: DEFAULT_CATEGORIES
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
