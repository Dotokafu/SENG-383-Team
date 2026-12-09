// Use a temporary in-memory database and a temporary upload folder,
// so the tests never touch steptrack.db or the real uploads/ folder.
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = ':memory:';
const UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'steptrack-uploads-'));
process.env.UPLOAD_DIR = UPLOAD_DIR;

const request = require('supertest');
const jwt = require('jsonwebtoken');
const db = require('../src/db');
const { seed } = require('../src/seed');
const { JWT_SECRET } = require('../src/config');
const app = require('../src/app');

const EMAILS = {
  parent1: 'parent1@example.com', // parent of Deniz
  parent2: 'parent2@example.com', // parent of Ela
  teacher: 'teacher1@example.com', // linked to Deniz and Ela
  psychologist: 'psychologist1@example.com', // linked to Deniz only
  doctor: 'doctor1@example.com', // linked to Ela only
  unlinked: 'specialist-unlinked@example.com',
  child1: 'child1@example.com', // Deniz
};

const users = {};
const children = {};

// Small files that really start like a PDF / PNG / JPEG / GIF / WebP.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(16)]);

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET);
}

function authed(req, who) {
  if (who) req.set('Authorization', `Bearer ${tokenFor(users[who])}`);
  return req;
}

const listDocs = (who, child) => authed(request(app).get(`/api/children/${children[child]}/documents`), who);
const download = (who, child, docId) =>
  authed(request(app).get(`/api/children/${children[child]}/documents/${docId}/download`), who)
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

function upload(who, child, buffer, filename = 'report.pdf', contentType = 'application/pdf') {
  const req = authed(request(app).post(`/api/children/${children[child]}/documents`), who);
  if (buffer) req.attach('file', buffer, { filename, contentType });
  return req;
}

const docCount = (childKey) =>
  db.prepare('SELECT COUNT(*) AS n FROM documents WHERE child_id = ?').get(children[childKey]).n;
const filesOnDisk = () => fs.readdirSync(UPLOAD_DIR);

beforeAll(() => {
  seed(db);
  const userRow = db.prepare('SELECT id, role FROM users WHERE email = ?');
  for (const [name, email] of Object.entries(EMAILS)) {
    users[name] = userRow.get(email);
  }
  const childRow = db.prepare('SELECT id FROM children WHERE name = ?');
  children.deniz = childRow.get('Deniz Demir').id;
  children.ela = childRow.get('Ela Kaya').id;
});

// Every test starts without documents, in an empty upload folder.
beforeEach(() => {
  seed(db);
  for (const file of filesOnDisk()) fs.rmSync(path.join(UPLOAD_DIR, file), { force: true });
});

afterAll(() => {
  db.close();
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
});

describe('POST /api/children/:childId/documents (FR-M6-01)', () => {
  test.each([
    ['PDF', PDF, 'report.pdf', 'application/pdf'],
    ['PNG', PNG, 'photo.png', 'image/png'],
    ['JPEG', JPEG, 'photo.jpg', 'image/jpeg'],
    ['GIF', GIF, 'drawing.gif', 'image/gif'],
    ['WebP', WEBP, 'photo.webp', 'image/webp'],
  ])('the parent can upload a %s file', async (label, buffer, filename, contentType) => {
    const res = await upload('parent1', 'deniz', buffer, filename, contentType);

    expect(res.status).toBe(201);
    expect(res.body.document).toMatchObject({
      childId: children.deniz,
      name: filename,
      type: contentType,
      sizeBytes: buffer.length,
      uploadedBy: { id: users.parent1.id, name: expect.any(String) },
    });
    expect(res.body.document.uploadedAt).toEqual(expect.any(String));
    expect(docCount('deniz')).toBe(1);
    expect(filesOnDisk()).toHaveLength(1);
  });

  test('a linked specialist can upload a file', async () => {
    const res = await upload('psychologist', 'deniz', PDF);

    expect(res.status).toBe(201);
    expect(res.body.document.uploadedBy.id).toBe(users.psychologist.id);
  });

  test('the file is stored under a generated name, not under the name of the user', async () => {
    const res = await upload('parent1', 'deniz', PDF, '../../evil name.pdf');

    expect(res.status).toBe(201);
    expect(res.body.document.name).toBe('evil name.pdf');
    const [stored] = filesOnDisk();
    expect(stored).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(fs.readFileSync(path.join(UPLOAD_DIR, stored))).toEqual(PDF);
  });

  test('a name with Turkish letters is kept as it was written', async () => {
    const res = await upload('parent1', 'deniz', PDF, 'Çocuk raporu-ğüşıöç.pdf');

    expect(res.status).toBe(201);
    expect(res.body.document.name).toBe('Çocuk raporu-ğüşıöç.pdf');
  });

  test('the stored name and the folder are never sent to the client', async () => {
    const res = await upload('parent1', 'deniz', PDF);

    expect(Object.keys(res.body.document).sort()).toEqual(
      ['childId', 'id', 'name', 'sizeBytes', 'type', 'uploadedAt', 'uploadedBy']
    );
  });
});

describe('Rejected uploads (FR-M6-02)', () => {
  test.each([
    ['a text file', Buffer.from('just some text'), 'notes.txt', 'text/plain'],
    ['a program', Buffer.from('MZ\x90\x00'), 'setup.exe', 'application/octet-stream'],
    ['an SVG image', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.svg', 'image/svg+xml'],
    ['a Word document', Buffer.from('PK\x03\x04'), 'a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ])('%s is rejected with a message', async (label, buffer, filename, contentType) => {
    const res = await upload('parent1', 'deniz', buffer, filename, contentType);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Only PDF and image files (PNG, JPEG, GIF, WebP) can be uploaded',
      field: 'file',
    });
    expect(docCount('deniz')).toBe(0);
    expect(filesOnDisk()).toEqual([]);
  });

  test('a file that only claims to be a PDF is rejected', async () => {
    const res = await upload('parent1', 'deniz', Buffer.from('this is not a pdf'), 'fake.pdf', 'application/pdf');

    expect(res.status).toBe(400);
    expect(res.body.field).toBe('file');
    expect(docCount('deniz')).toBe(0);
    expect(filesOnDisk()).toEqual([]);
  });

  test('a file of exactly 5 MB is accepted', async () => {
    const buffer = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 - PDF.length)]);
    expect(buffer.length).toBe(5 * 1024 * 1024);

    const res = await upload('parent1', 'deniz', buffer);

    expect(res.status).toBe(201);
    expect(res.body.document.sizeBytes).toBe(5 * 1024 * 1024);
  });

  test('a file larger than 5 MB is rejected with a message', async () => {
    const buffer = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 - PDF.length + 1)]);

    const res = await upload('parent1', 'deniz', buffer);

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'The file is too large. The maximum size is 5 MB', field: 'file' });
    expect(docCount('deniz')).toBe(0);
    expect(filesOnDisk()).toEqual([]);
  });

  test('a request without a file is rejected', async () => {
    const res = await upload('parent1', 'deniz', null);

    expect(res.status).toBe(400);
    expect(res.body.field).toBe('file');
    expect(docCount('deniz')).toBe(0);
  });
});

describe('GET /api/children/:childId/documents (FR-M6-03)', () => {
  test('an empty list for a child without documents', async () => {
    const res = await listDocs('parent1', 'deniz');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ documents: [] });
  });

  test('the parent and every linked specialist see name, type, uploader and date', async () => {
    await upload('parent1', 'deniz', PDF, 'first.pdf');
    await upload('teacher', 'deniz', PNG, 'second.png', 'image/png');

    for (const who of ['parent1', 'teacher', 'psychologist']) {
      const res = await listDocs(who, 'deniz');

      expect(res.status).toBe(200);
      expect(res.body.documents).toHaveLength(2);
      expect(res.body.documents.map((d) => d.name).sort()).toEqual(['first.pdf', 'second.png']);
      const second = res.body.documents.find((d) => d.name === 'second.png');
      expect(second.type).toBe('image/png');
      expect(second.uploadedBy.id).toBe(users.teacher.id);
      expect(second.uploadedAt).toEqual(expect.any(String));
    }
  });

  test('the newest document comes first', async () => {
    await upload('parent1', 'deniz', PDF, 'older.pdf');
    await upload('parent1', 'deniz', PDF, 'newer.pdf');

    const res = await listDocs('parent1', 'deniz');

    expect(res.body.documents.map((d) => d.name)).toEqual(['newer.pdf', 'older.pdf']);
  });

  test('documents of another child are not in the list', async () => {
    await upload('doctor', 'ela', PDF, 'ela-only.pdf');

    const res = await listDocs('parent1', 'deniz');

    expect(res.body.documents).toEqual([]);
  });
});

describe('GET /api/children/:childId/documents/:docId/download (FR-M6-04)', () => {
  test('the parent and the linked specialists get the same bytes back', async () => {
    const { body } = await upload('parent1', 'deniz', PNG, 'photo.png', 'image/png');
    const id = body.document.id;

    for (const who of ['parent1', 'teacher', 'psychologist']) {
      const res = await download(who, 'deniz', id);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(PNG);
      expect(res.headers['content-type']).toMatch(/^image\/png/);
      expect(res.headers['content-disposition']).toMatch(/^attachment/);
      expect(res.headers['content-disposition']).toContain('photo.png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  test('a name with Turkish letters is sent in a header that browsers understand', async () => {
    const { body } = await upload('parent1', 'deniz', PDF, 'Çocuk raporu.pdf');

    const res = await download('parent1', 'deniz', body.document.id);

    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''%C3%87ocuk%20raporu.pdf");
  });

  test('a document is not found under another child, even for a person who may see both', async () => {
    const { body } = await upload('doctor', 'ela', PDF);

    // The teacher is linked to both children, but the document belongs to Ela.
    const res = await download('teacher', 'deniz', body.document.id);

    expect(res.status).toBe(404);
  });

  test('an unknown document gets 404', async () => {
    const res = await download('parent1', 'deniz', 9999);

    expect(res.status).toBe(404);
    expect(res.body.toString()).toContain('Document not found');
  });

  test('a document id that is not a number gets 400', async () => {
    const res = await authed(request(app).get(`/api/children/${children.deniz}/documents/abc/download`), 'parent1');

    expect(res.status).toBe(400);
  });

  test('a document whose file has gone missing gets 404 instead of a crash', async () => {
    const { body } = await upload('parent1', 'deniz', PDF);
    for (const file of filesOnDisk()) fs.rmSync(path.join(UPLOAD_DIR, file));

    const res = await download('parent1', 'deniz', body.document.id);

    expect(res.status).toBe(404);
  });
});

describe('The child never sees or serves documents (FR-M6-05)', () => {
  test('the child gets 403 on list, upload and download', async () => {
    const { body } = await upload('parent1', 'deniz', PDF);

    expect((await listDocs('child1', 'deniz')).status).toBe(403);
    expect((await download('child1', 'deniz', body.document.id)).status).toBe(403);

    const before = docCount('deniz');
    const res = await upload('child1', 'deniz', PDF, 'mine.pdf');
    expect(res.status).toBe(403);
    expect(docCount('deniz')).toBe(before);
    expect(filesOnDisk()).toHaveLength(1);
  });
});

describe('Access control', () => {
  test('requests without a token get 401', async () => {
    const { body } = await upload('parent1', 'deniz', PDF);

    expect((await listDocs(null, 'deniz')).status).toBe(401);
    expect((await upload(null, 'deniz', PDF)).status).toBe(401);
    expect((await download(null, 'deniz', body.document.id)).status).toBe(401);
  });

  test.each([
    ['the parent of another child', 'parent2'],
    ['a specialist who is not linked to the child', 'unlinked'],
    ['a specialist linked only to another child', 'doctor'],
  ])('%s gets 403 everywhere and changes nothing', async (label, who) => {
    const { body } = await upload('parent1', 'deniz', PDF);

    expect((await listDocs(who, 'deniz')).status).toBe(403);
    expect((await download(who, 'deniz', body.document.id)).status).toBe(403);

    const res = await upload(who, 'deniz', PDF, 'intruder.pdf');
    expect(res.status).toBe(403);
    expect(docCount('deniz')).toBe(1);
    expect(filesOnDisk()).toHaveLength(1);
  });

  test('a specialist loses access as soon as the parent unlinks them', async () => {
    const { body } = await upload('psychologist', 'deniz', PDF);
    expect((await download('psychologist', 'deniz', body.document.id)).status).toBe(200);

    db.prepare('DELETE FROM specialist_links WHERE child_id = ? AND specialist_id = ?').run(
      children.deniz,
      users.psychologist.id
    );

    expect((await listDocs('psychologist', 'deniz')).status).toBe(403);
    expect((await download('psychologist', 'deniz', body.document.id)).status).toBe(403);
    // The parent can still see what the specialist uploaded.
    expect((await listDocs('parent1', 'deniz')).body.documents).toHaveLength(1);
  });
});
