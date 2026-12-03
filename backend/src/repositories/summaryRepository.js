const db = require('../db');

function findEntriesByChild(childId, from, to) {
  return db
    .prepare(
      `SELECT e.id, e.child_id, e.author_id, u.name AS author_name, u.role AS author_role,
              e.entry_date, e.content, e.edited, e.updated_at
       FROM entries e
       JOIN users u ON u.id = e.author_id
       WHERE e.child_id = ? AND e.entry_date BETWEEN ? AND ?
       ORDER BY e.entry_date, e.id`
    )
    .all(childId, from, to);
}

function findById(id) {
  return db
    .prepare(
      `SELECT id, child_id, requested_by, reader_role, week_start, text, source_records, feedback, created_at
       FROM ai_summaries
       WHERE id = ?`
    )
    .get(id);
}

function create({ childId, requestedBy, readerRole, weekStart, text, sourceRecords }) {
  const result = db
    .prepare(
      `INSERT INTO ai_summaries (child_id, requested_by, reader_role, week_start, text, source_records)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(childId, requestedBy, readerRole, weekStart, text, JSON.stringify(sourceRecords));
  return findById(Number(result.lastInsertRowid));
}

function updateFeedback(id, feedback) {
  db.prepare('UPDATE ai_summaries SET feedback = ? WHERE id = ?').run(feedback, id);
  return findById(id);
}

module.exports = { findEntriesByChild, findById, create, updateFeedback };
