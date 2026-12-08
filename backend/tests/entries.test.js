// Use a temporary in-memory database so the tests never touch steptrack.db.
process.env.DB_PATH = ':memory:';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const db = require('../src/db');
const { seed } = require('../src/seed');
const { JWT_SECRET } = require('../src/config');
const app = require('../src/app');

const EMAILS = {
  parent1: 'parent1@example.com',
  parent2: 'parent2@example.com',
  teacher: 'teacher1@example.com',
  psychologist: 'psychologist1@example.com',
  doctor: 'doctor1@example.com',
  unlinked: 'specialist-unlinked@example.com',
  child1: 'child1@example.com',
};

const users = {};
const children = {};
const ids = {};

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET);
}

function call(method, path, who, body) {
  const req = request(app)[method](path);
  if (who) req.set('Authorization', `Bearer ${tokenFor(users[who])}`);
  return body ? req.send(body) : req;
}
const listEntries = (who, child) => call('get', `/api/children/${children[child]}/entries`, who);
const addEntry = (who, child, body) => call('post', `/api/children/${children[child]}/entries`, who, body);
const editEntry = (who, child, entryId, body) =>
  call('put', `/api/children/${children[child]}/entries/${entryId}`, who, body);

const validEntry = { entryDate: '2026-12-08', content: 'Joined the group activity.' };

const entryRow = (id) =>
  db.prepare('SELECT content, entry_date, edited FROM entries WHERE id = ?').get(id);
const entryCount = (childKey) =>
  db.prepare('SELECT COUNT(*) AS n FROM entries WHERE child_id = ?').get(children[childKey]).n;

beforeAll(() => {
  seed(db);

  const userRow = db.prepare('SELECT id, role FROM users WHERE email = ?');
  for (const [name, email] of Object.entries(EMAILS)) {
    users[name] = userRow.get(email);
  }

  const childRow = db.prepare('SELECT id FROM children WHERE name = ?');
  children.deniz = childRow.get('Deniz Demir').id;
  children.ela = childRow.get('Ela Kaya').id;

  const entryOf = (childId, authorId) =>
    db.prepare('SELECT id FROM entries WHERE child_id = ? AND author_id = ? ORDER BY id').get(childId, authorId).id;
  ids.teacherEntry = entryOf(children.deniz, users.teacher.id); // never edited in the seed data
  ids.psychologistEntry = entryOf(children.deniz, users.psychologist.id); // marked as edited in the seed data
  ids.elaEntry = db.prepare('SELECT id FROM entries WHERE child_id = ? LIMIT 1').get(children.ela).id;
});

// Every test starts from the same demo data (the ids stay the same after a reseed).
beforeEach(() => {
  seed(db);
});

afterAll(() => {
  db.close();
});

describe('GET /api/children/:childId/entries (FR-M5-03, FR-M5-04)', () => {
  test('a parent sees all entries of their child, newest first', async () => {
    const res = await listEntries('parent1', 'deniz');

    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(3);
    expect(Object.keys(res.body.entries[0]).sort()).toEqual(
      ['author', 'childId', 'content', 'edited', 'entryDate', 'id', 'updatedAt']
    );
    const dates = res.body.entries.map((e) => e.entryDate);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  test('shows which entries were edited', async () => {
    const res = await listEntries('parent1', 'deniz');
    const byId = Object.fromEntries(res.body.entries.map((e) => [e.id, e]));

    expect(byId[ids.psychologistEntry].edited).toBe(true);
    expect(byId[ids.psychologistEntry].updatedAt).not.toBeNull();
    expect(byId[ids.teacherEntry].edited).toBe(false);
    expect(byId[ids.teacherEntry].updatedAt).toBeNull();
  });

  test('a linked specialist sees the entries of every author', async () => {
    const res = await listEntries('psychologist', 'deniz');

    expect(res.status).toBe(200);
    const authors = new Set(res.body.entries.map((e) => e.author.name));
    expect(authors).toContain('Zeynep Arslan');
    expect(authors).toContain('Can Yildiz');
  });

  test('the child cannot see the entries, not even their own (FR-M5-04)', async () => {
    const res = await listEntries('child1', 'deniz');

    expect(res.status).toBe(403);
    expect(res.body.entries).toBeUndefined();
  });

  test.each([
    ['parent2', "another child's parent"],
    ['unlinked', 'an unlinked specialist'],
    ['doctor', 'a specialist linked to another child'],
  ])('answers 403 for %s (%s)', async (who) => {
    const res = await listEntries(who, 'deniz');

    expect(res.status).toBe(403);
    expect(res.body.entries).toBeUndefined();
  });

  test('answers 401 without a token', async () => {
    const res = await listEntries(null, 'deniz');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/children/:childId/entries (FR-M5-01)', () => {
  test('a linked specialist adds an entry and is recorded as the author', async () => {
    const res = await addEntry('teacher', 'deniz', validEntry);

    expect(res.status).toBe(201);
    expect(res.body.entry).toMatchObject({
      childId: children.deniz,
      entryDate: '2026-12-08',
      content: 'Joined the group activity.',
      edited: false,
      updatedAt: null,
      author: { id: users.teacher.id, name: 'Zeynep Arslan' },
    });
  });

  test('the parent and the other specialists see the new entry', async () => {
    const created = await addEntry('teacher', 'deniz', validEntry);
    const id = created.body.entry.id;

    const parent = await listEntries('parent1', 'deniz');
    const psychologist = await listEntries('psychologist', 'deniz');

    expect(parent.body.entries.map((e) => e.id)).toContain(id);
    expect(psychologist.body.entries.map((e) => e.id)).toContain(id);
  });

  test('the content is trimmed', async () => {
    const res = await addEntry('teacher', 'deniz', { ...validEntry, content: '  Calm today  ' });

    expect(res.status).toBe(201);
    expect(res.body.entry.content).toBe('Calm today');
  });

  test.each([
    ['parent1', 'a parent'],
    ['child1', 'the child'],
    ['unlinked', 'an unlinked specialist'],
    ['doctor', 'a specialist linked to another child'],
  ])('answers 403 for %s (%s) and saves nothing', async (who) => {
    const before = entryCount('deniz');
    const res = await addEntry(who, 'deniz', validEntry);

    expect(res.status).toBe(403);
    expect(entryCount('deniz')).toBe(before);
  });

  test('answers 401 without a token', async () => {
    const res = await addEntry(null, 'deniz', validEntry);
    expect(res.status).toBe(401);
  });

  test.each([
    ['content is missing', { entryDate: '2026-12-08' }, 'content'],
    ['content is blank', { ...validEntry, content: '   ' }, 'content'],
    ['content is not text', { ...validEntry, content: 42 }, 'content'],
    ['date is missing', { content: 'Calm today' }, 'entryDate'],
    ['date is not a date', { ...validEntry, entryDate: 'tomorrow' }, 'entryDate'],
    ['date does not exist', { ...validEntry, entryDate: '2026-02-30' }, 'entryDate'],
  ])('rejects the entry when the %s, and names the field', async (_name, body, field) => {
    const before = entryCount('deniz');
    const res = await addEntry('teacher', 'deniz', body);

    expect(res.status).toBe(400);
    expect(res.body.field).toBe(field);
    expect(entryCount('deniz')).toBe(before);
  });

  test('an empty request body gets 400, not a crash', async () => {
    const res = await call('post', `/api/children/${children.deniz}/entries`, 'teacher');
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/children/:childId/entries/:entryId (FR-M5-02)', () => {
  test('the author edits an entry and it is marked as edited', async () => {
    const res = await editEntry('teacher', 'deniz', ids.teacherEntry, { content: 'Needed no reminder today.' });

    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      id: ids.teacherEntry,
      content: 'Needed no reminder today.',
      edited: true,
      updatedAt: expect.any(String),
    });
    expect(res.body.entry.entryDate).toBe('2026-10-27'); // the date was not sent, so it stays
  });

  test('changing only the date also marks the entry as edited', async () => {
    const res = await editEntry('teacher', 'deniz', ids.teacherEntry, { entryDate: '2026-10-26' });

    expect(res.status).toBe(200);
    expect(res.body.entry.entryDate).toBe('2026-10-26');
    expect(res.body.entry.edited).toBe(true);
  });

  test('saving the same content again does not mark the entry as edited', async () => {
    const { content } = entryRow(ids.teacherEntry);
    const res = await editEntry('teacher', 'deniz', ids.teacherEntry, { content: `  ${content}  ` });

    expect(res.status).toBe(200);
    expect(res.body.entry.edited).toBe(false);
    expect(entryRow(ids.teacherEntry).edited).toBe(0);
  });

  test('a linked specialist who is not the author cannot edit (403)', async () => {
    const before = entryRow(ids.teacherEntry);
    const res = await editEntry('psychologist', 'deniz', ids.teacherEntry, { content: 'Changed' });

    expect(res.status).toBe(403);
    expect(entryRow(ids.teacherEntry)).toEqual(before);
  });

  test.each([
    ['parent1', 'a parent'],
    ['child1', 'the child'],
    ['unlinked', 'an unlinked specialist'],
    ['doctor', 'a specialist linked to another child'],
  ])('answers 403 for %s (%s) and changes nothing', async (who) => {
    const before = entryRow(ids.teacherEntry);
    const res = await editEntry(who, 'deniz', ids.teacherEntry, { content: 'Changed' });

    expect(res.status).toBe(403);
    expect(entryRow(ids.teacherEntry)).toEqual(before);
  });

  test("an entry of another child cannot be edited through this child's URL (404)", async () => {
    const before = entryRow(ids.elaEntry);
    const res = await editEntry('teacher', 'deniz', ids.elaEntry, { content: 'Changed' });

    expect(res.status).toBe(404);
    expect(entryRow(ids.elaEntry)).toEqual(before);
  });

  test('an unknown entry gets 404 and an id that is not a number gets 400', async () => {
    const unknown = await editEntry('teacher', 'deniz', 99999, { content: 'Changed' });
    const bad = await editEntry('teacher', 'deniz', 'abc', { content: 'Changed' });

    expect(unknown.status).toBe(404);
    expect(bad.status).toBe(400);
  });

  test.each([
    ['content is blank', { content: '   ' }, 'content'],
    ['date is not a date', { entryDate: '2026-13-01' }, 'entryDate'],
  ])('rejects the change when the %s, and names the field', async (_name, body, field) => {
    const before = entryRow(ids.teacherEntry);
    const res = await editEntry('teacher', 'deniz', ids.teacherEntry, body);

    expect(res.status).toBe(400);
    expect(res.body.field).toBe(field);
    expect(entryRow(ids.teacherEntry)).toEqual(before);
  });

  test('answers 401 without a token', async () => {
    const res = await editEntry(null, 'deniz', ids.teacherEntry, { content: 'Changed' });
    expect(res.status).toBe(401);
  });
});