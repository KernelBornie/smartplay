const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { constants, AppError } = require('@smartplay/shared');
const { UPLOAD_LIMITS } = constants;

const uploadsDir = process.env.VERCEL
  ? '/tmp/smartplay-uploads'
  : path.resolve(__dirname, '../../../../uploads');
const coversDir = process.env.VERCEL
  ? '/tmp/smartplay-uploads/covers'
  : path.resolve(__dirname, '../../../../uploads/covers');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dest = file.fieldname === 'cover' ? coversDir : uploadsDir;
    try {
      if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
      }
    } catch {}
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  if (file.fieldname === 'cover') {
    const allowed = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
    if (allowed.includes(ext) || (file.mimetype && file.mimetype.startsWith('image/'))) {
      cb(null, true);
    } else {
      cb(new AppError(`Image format .${ext} not allowed`, 415, 'INVALID_IMAGE'), false);
    }
  } else {
    const isMediaMime = Boolean(
      file.mimetype && (file.mimetype.startsWith('audio/') || file.mimetype.startsWith('video/'))
    );
    if (UPLOAD_LIMITS.ALLOWED_FORMATS.includes(ext) || isMediaMime) {
      cb(null, true);
    } else {
      cb(new AppError(`Media format .${ext} not allowed`, 415, 'INVALID_FORMAT'), false);
    }
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 200 * 1024 * 1024,
    fieldSize: 20 * 1024 * 1024
  }
});

const uploadBoth = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'cover', maxCount: 1 }
]);

module.exports = uploadBoth;