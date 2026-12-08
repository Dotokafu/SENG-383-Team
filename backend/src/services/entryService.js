const entryRepository = require('../repositories/entryRepository');
const { HttpError } = require('../errors');

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function toEntry(row) {
  return {
    id: row.id,
    childId: row.child_id,
    entryDate: row.entry_date,
    content: row.content,
    edited: row.edited === 1,
    updatedAt: row.updated_at,
    author: { id: row.author_id, name: row.author_name },
  };
}

function cleanContent(content) {
  if (typeof content !== 'string' || content.trim() === '') {
    throw new HttpError(400, 'Content is required', 'content');
  }
  return content.trim();
}

function checkDate(entryDate) {
  if (!isValidDate(entryDate)) {
    throw new HttpError(400, 'Entry date is required and must be written as YYYY-MM-DD', 'entryDate');
  }
}

// FR-M5-03: every entry of the child, newest first. The route decides who may ask.
function listEntries(childId) {
  return entryRepository.findByChild(childId).map(toEntry);
}

// FR-M5-01
function createEntry(childId, authorId, input) {
  const { entryDate, content } = input || {};

  checkDate(entryDate);
  const text = cleanContent(content);

  return toEntry(entryRepository.create({ childId, authorId, entryDate, content: text }));
}

// FR-M5-02: only the author edits, and the entry is marked as edited when something changed.
function updateEntry(childId, entryId, userId, input) {
  if (!Number.isInteger(entryId)) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const entry = entryRepository.findById(entryId);
  if (!entry || entry.child_id !== childId) {
    throw new HttpError(404, 'Entry not found');
  }
  if (entry.author_id !== userId) {
    throw new HttpError(403, 'Only the author can edit an entry');
  }

  const { entryDate = entry.entry_date, content = entry.content } = input || {};
  checkDate(entryDate);
  const text = cleanContent(content);

  if (text === entry.content && entryDate === entry.entry_date) {
    return toEntry(entry); // nothing changed, so it is not marked as edited
  }
  return toEntry(entryRepository.update(entryId, { entryDate, content: text }));
}

module.exports = { listEntries, createEntry, updateEntry };