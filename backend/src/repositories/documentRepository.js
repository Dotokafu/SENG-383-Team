const db = require('../db');

const SELECT = `
  SELECT d.id, d.child_id, d.uploaded_by, u.name AS uploader_name,
         d.original_name, d.stored_name, d.mime_type, d.size_bytes, d.uploaded_at
  FROM documents d
  JOIN users u ON u.id = d.uploaded_by`;

// Newest first.
function findByChild(childId) {
  return db.prepare(`${SELECT} WHERE d.child_id = ? ORDER BY d.uploaded_at DESC, d.id DESC`).all(childId);
}

function findById(id) {
  return db.prepare(`${SELECT} WHERE d.id = ?`).get(id);
}

function create({ childId, uploadedBy, originalName, storedName, mimeType, sizeBytes }) {
  const info = db
    .prepare(
      `INSERT INTO documents (child_id, uploaded_by, original_name, stored_name, mime_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(childId, uploadedBy, originalName, storedName, mimeType, sizeBytes);
  return findById(Number(info.lastInsertRowid));
}

module.exports = { findByChild, findById, create };
