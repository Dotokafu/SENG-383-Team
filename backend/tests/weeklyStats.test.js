// Use a temporary in-memory database so the tests never touch steptrack.db.
process.env.DB_PATH = ':memory:';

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

// 2026-12-07 is a Monday, so the week is 2026-12-07 to 2026-12-13.
const WEEK = '2026-12-07';

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET);
}

function getStats(who, child, query = '') {
  const req = request(app).get(`/api/children/${children[child]}/stats/weekly${query}`);
  if (who) req.set('Authorization', `Bearer ${tokenFor(users[who])}`);
  return req;
}

function addTask(child, area, dueDate, status = 'open') {
  db.prepare(
    `INSERT INTO tasks (child_id, assigned_by, title, area, due_date, status)
     VALUES (?, ?, 'Task', ?, ?, ?)`
  ).run(children[child], users.parent1.id, area, dueDate, status);
}

beforeAll(() => {
  seed(db);
  const userRow = db.prepare('SELECT id, role FROM users WHERE email = ?');
  for (const [name, email] of Object.entries(EMAILS)) users[name] = userRow.get(email);
  const childRow = db.prepare('SELECT id FROM children WHERE name = ?');
  children.deniz = childRow.get('Deniz Demir').id;
  children.ela = childRow.get('Ela Kaya').id;
});

// Every test starts with the demo data and no extra tasks.
beforeEach(() => {
  seed(db);
  db.prepare('DELETE FROM tasks').run();
});

afterAll(() => db.close());

describe('GET /api/children/:childId/stats/weekly', () => {
  test('counts assigned and done tasks of the week in total (FR-M7-01)', async () => {
    addTask('deniz', 'language', '2026-12-07', 'done');
    addTask('deniz', 'language', '2026-12-09', 'done');
    addTask('deniz', 'motor', '2026-12-10');
    addTask('deniz', 'social', '2026-12-13');

    const res = await getStats('parent1', 'deniz', `?week=${WEEK}`);

    expect(res.status).toBe(200);
    expect(res.body.stats).toMatchObject({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      hasTasks: true,
      total: { assigned: 4, done: 2, rate: 50 },
    });
  });

  test('gives the rate for every development area (FR-M7-02)', async () => {
    addTask('deniz', 'language', '2026-12-07', 'done');
    addTask('deniz', 'language', '2026-12-08', 'done');
    addTask('deniz', 'language', '2026-12-09');
    addTask('deniz', 'motor', '2026-12-10');

    const { stats } = (await getStats('parent1', 'deniz', `?week=${WEEK}`)).body;

    expect(stats.byArea.map((a) => a.area)).toEqual([
      'language', 'motor', 'social', 'emotional', 'cognitive', 'self_care',
    ]);
    expect(stats.byArea[0]).toEqual({ area: 'language', assigned: 3, done: 2, rate: 67 });
    expect(stats.byArea[1]).toEqual({ area: 'motor', assigned: 1, done: 0, rate: 0 });
    // An area without tasks has no rate instead of 0 percent.
    expect(stats.byArea[2]).toEqual({ area: 'social', assigned: 0, done: 0, rate: null });
  });

  test('a week without tasks shows 0 tasks and no error (FR-M7-03)', async () => {
    addTask('deniz', 'language', '2026-12-21', 'done'); // another week

    const res = await getStats('parent1', 'deniz', `?week=${WEEK}`);

    expect(res.status).toBe(200);
    expect(res.body.stats.hasTasks).toBe(false);
    expect(res.body.stats.total).toEqual({ assigned: 0, done: 0, rate: null });
    expect(res.body.stats.byArea.every((a) => a.assigned === 0 && a.rate === null)).toBe(true);
  });

  test('only tasks due inside the week are counted, both border days included', async () => {
    addTask('deniz', 'motor', '2026-12-06'); // Sunday before
    addTask('deniz', 'motor', '2026-12-07'); // Monday
    addTask('deniz', 'motor', '2026-12-13'); // Sunday
    addTask('deniz', 'motor', '2026-12-14'); // Monday after

    const { stats } = (await getStats('parent1', 'deniz', `?week=${WEEK}`)).body;

    expect(stats.total.assigned).toBe(2);
  });

  test('any day of a week selects the week that starts on Monday', async () => {
    addTask('deniz', 'motor', '2026-12-07');

    for (const day of ['2026-12-07', '2026-12-10', '2026-12-13']) {
      const { stats } = (await getStats('parent1', 'deniz', `?week=${day}`)).body;
      expect(stats.weekStart).toBe('2026-12-07');
      expect(stats.total.assigned).toBe(1);
    }
  });

  test('the week defaults to the current week', async () => {
    const res = await getStats('parent1', 'deniz');

    expect(res.status).toBe(200);
    expect(res.body.stats.weekStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${res.body.stats.weekStart}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  test('tasks of another child are not counted', async () => {
    addTask('ela', 'motor', '2026-12-08', 'done');

    const { stats } = (await getStats('parent1', 'deniz', `?week=${WEEK}`)).body;

    expect(stats.hasTasks).toBe(false);
  });

  test.each([['abc'], ['2026-13-40'], ['2026-12-7'], ['']])(
    'the invalid week "%s" is rejected',
    async (week) => {
      const res = await getStats('parent1', 'deniz', `?week=${week}`);

      expect(res.status).toBe(400);
      expect(res.body.field).toBe('week');
    }
  );
});

describe('Who may read the statistics (FR-M7-04)', () => {
  test('the parent and linked specialists can read them', async () => {
    for (const who of ['parent1', 'teacher', 'psychologist']) {
      expect((await getStats(who, 'deniz', `?week=${WEEK}`)).status).toBe(200);
    }
  });

  test('the child gets 403', async () => {
    expect((await getStats('child1', 'deniz', `?week=${WEEK}`)).status).toBe(403);
  });

  test.each([
    ['the parent of another child', 'parent2'],
    ['a specialist who is not linked to the child', 'unlinked'],
    ['a specialist linked only to another child', 'doctor'],
  ])('%s gets 403', async (label, who) => {
    expect((await getStats(who, 'deniz', `?week=${WEEK}`)).status).toBe(403);
  });

  test('a request without a token gets 401', async () => {
    expect((await getStats(null, 'deniz', `?week=${WEEK}`)).status).toBe(401);
  });
});