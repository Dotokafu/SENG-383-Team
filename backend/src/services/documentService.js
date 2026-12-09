const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const documentRepository = require('../repositories/documentRepository');
const { HttpError } = require('../errors');
const { TYPE_ERROR, matchesSignature, extensionFor } = require('../utils/fileTypes');

// The files live in uploads/ (FR-M6-01); the folder can be moved with UPLOAD_DIR.
function uploadDir() {
  return process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
}

// The browser sends the name as latin1 bytes, so a name like "rapor-ç.pdf" has to be decoded again.
function decodeName(rawName) {
  const decoded = Buffer.from(String(rawName), 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? String(rawName) : decoded;
}

// Only the last part of the name is kept, so "../../x.pdf" becomes "x.pdf".
function cleanName(rawName) {
  const name = path.basename(decodeName(rawName).replace(/\\/g, '/')).trim();
  return name.slice(0, 200) || 'document';
}

function toDocument(row) {
  return {
    id: row.id,
    childId: row.child_id,
    name: row.original_name,
    type: row.mime_type,
    sizeBytes: row.size_bytes,
    uploadedAt: row.uploaded_at,
    uploadedBy: { id: row.uploaded_by, name: row.uploader_name },
  };
}

// FR-M6-03: the route decides who may ask (the child never may, FR-M6-05).
function listDocuments(childId) {
  return documentRepository.findByChild(childId).map(toDocument);
}

// FR-M6-01 and FR-M6-02
function createDocument(childId, userId, file) {
  if (!file) {
    throw new HttpError(400, 'A file is required', 'file');
  }
  if (!matchesSignature(file.mimetype, file.buffer)) {
    throw new HttpError(400, TYPE_ERROR, 'file');
  }

  // The stored name is made up by us, nothing from the user is used in the path.
  const storedName = `${crypto.randomUUID()}${extensionFor(file.mimetype)}`;
  fs.mkdirSync(uploadDir(), { recursive: true });
  fs.writeFileSync(path.join(uploadDir(), storedName), file.buffer);

  try {
    const row = documentRepository.create({
      childId,
      uploadedBy: userId,
      originalName: cleanName(file.originalname),
      storedName,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });
    return toDocument(row);
  } catch (err) {
    fs.rmSync(path.join(uploadDir(), storedName), { force: true });
    throw err;
  }
}

// FR-M6-04: where the file is and how it should be called when it is saved.
function getDownload(childId, docId) {
  if (!Number.isInteger(docId)) {
    throw new HttpError(400, 'Invalid document id');
  }

  const doc = documentRepository.findById(docId);
  if (!doc || doc.child_id !== childId) {
    throw new HttpError(404, 'Document not found');
  }

  const filePath = path.join(uploadDir(), doc.stored_name);
  if (!fs.existsSync(filePath)) {
    throw new HttpError(404, 'The file of this document is missing');
  }
  return { filePath, name: doc.original_name, type: doc.mime_type };
}

module.exports = { listDocuments, createDocument, getDownload };
