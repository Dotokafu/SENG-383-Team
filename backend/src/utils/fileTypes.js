// The file types a document may have (FR-M6-01, FR-M6-02): PDF and images.
// The browser tells us the type, but anybody can lie about it, so the first bytes
// of the file are checked as well.
const ALLOWED_TYPES = {
  'application/pdf': {
    extension: '.pdf',
    matches: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  'image/png': {
    extension: '.png',
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  'image/jpeg': {
    extension: '.jpg',
    matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/gif': {
    extension: '.gif',
    matches: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')),
  },
  'image/webp': {
    extension: '.webp',
    matches: (b) =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
};

const TYPE_ERROR = 'Only PDF and image files (PNG, JPEG, GIF, WebP) can be uploaded';

function isAllowedMime(mimeType) {
  return Object.prototype.hasOwnProperty.call(ALLOWED_TYPES, mimeType);
}

// True when the content of the file really looks like the type that was announced.
function matchesSignature(mimeType, buffer) {
  return isAllowedMime(mimeType) && ALLOWED_TYPES[mimeType].matches(buffer);
}

function extensionFor(mimeType) {
  return ALLOWED_TYPES[mimeType].extension;
}

module.exports = { TYPE_ERROR, isAllowedMime, matchesSignature, extensionFor };
