const db = require('../db');

const SELECT = `
  SELECT e.id, e.child_id, e.author_id, u.name AS author_name,
         e.entry_date, e.content, e.edited, e.updated_at
  FROM entries e
  JOIN users u ON u.id = e.author_id`;

// Newest first.
function findByChild(childId) {
  return db
    .prepare(`${SELECT} WHERE e.child_id = ? ORDER BY e.entry_date DESC, e.id DESC`)
    .all(childId);
}

function findById(id) {
  return db.prepare(`${SELECT} WHERE e.id = ?`).get(id);
}

function create({ childId, authorId, entryDate, content }) {
  const info = db
    .prepare('INSERT INTO entries (child_id, author_id, entry_date, content) VALUES (?, ?, ?, ?)')
    .run(childId, authorId, entryDate, content);
  return findById(Number(info.lastInsertRowid));
}

// Saving a change marks the entry as edited (FR-M5-02).
function update(id, { entryDate, content }) {
  db.prepare(
    'UPDATE entries SET entry_date = ?, content = ?, edited = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).run(entryDate, content, id);
  return findById(id);
}

module.exports = { findByChild, findById, create, update };