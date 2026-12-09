const multer = require('multer');
const { HttpError } = require('../errors');
const { TYPE_ERROR, isAllowedMime } = require('../utils/fileTypes');

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB (FR-M6-02)

// The file is kept in memory until the service has checked it, so a rejected file
// never reaches the disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter(req, file, cb) {
    if (!isAllowedMime(file.mimetype)) {
      return cb(new HttpError(400, TYPE_ERROR, 'file'));
    }
    cb(null, true);
  },
});

// Reads one file from the form field "file" and turns multer errors into our { error, field } answers.
function uploadSingleFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new HttpError(413, 'The file is too large. The maximum size is 5 MB', 'file'));
    }
    if (err instanceof multer.MulterError) {
      return next(new HttpError(400, 'The upload could not be read. Send one file in the field "file"', 'file'));
    }
    next(err);
  });
}

module.exports = { uploadSingleFile, MAX_FILE_SIZE };
