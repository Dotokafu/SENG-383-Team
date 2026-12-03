process.env.DB_PATH = ':memory:';
process.env.AI_MODE = 'mock';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const db = require('../src/db');
const { seed } = require('../src/seed');
const { JWT_SECRET } = require('../src/config');
const app = require('../src/app');
const aiService = require('../src/services/aiService');
const summaryService = require('../src/services/summaryService');

const EMAILS = {
  parent1: 'parent1@example.com',
  parent2: 'parent2@example.com',
  teacher: 'teacher1@example.com',
  psychologist: 'psychologist1@example.com',
  doctor: 'doctor1@example.com',
  unlinked: 'specialist-unlinked@example.com',
  child1: 'child1@example.com',
  child2: 'child2@example.com',
};

const users = {};
const children = {};

function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET);
}

function call(method, path, who, body) {
  const req = request(app)[method](path);
  if (who) req.set('Authorization', `Bearer ${tokenFor(users[who])}`);
  return body !== undefined ? req.send(body) : req;
}

const generateSummary = (who, child, body) =>
  call('post', `/api/children/${children[child]}/summaries`, who, body);

const sendFeedback = (who, summaryId, body) =>
  call('post', `/api/summaries/${summaryId}/feedback`, who, body);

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

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => {
  db.close();
});

describe('summaryService.buildPrompt (FR-M8-02, FR-M8-05)', () => {
  test('builds separate prompts for parent vs specialist and includes mandatory guardrail', () => {
    const baseInput = {
      childName: 'Deniz Demir',
      weekStart: '2026-10-26',
      weekEnd: '2026-11-01',
      events: [{ id: 1, title: 'Math tutoring', event_date: '2026-10-26', start_time: '16:00' }],
      tasks: [{ id: 2, title: 'Read 10 pages aloud', area: 'language', status: 'done', due_date: '2026-10-27' }],
      entries: [{ id: 3, entry_date: '2026-10-27', author_role: 'specialist', content: 'Focused well.' }],
    };

    const parentPrompt = summaryService.buildPrompt({ ...baseInput, role: 'parent' });
    const specialistPrompt = summaryService.buildPrompt({ ...baseInput, role: 'specialist' });

    expect(parentPrompt.systemPrompt).not.toBe(specialistPrompt.systemPrompt);
    expect(parentPrompt.systemPrompt.toLowerCase()).toContain('non-clinical');
    expect(specialistPrompt.systemPrompt.toLowerCase()).toContain('analytical');

    for (const p of [parentPrompt, specialistPrompt]) {
      expect(p.systemPrompt).toContain(summaryService.MANDATORY_GUARDRAIL);
      expect(p.systemPrompt.toLowerCase()).toContain('do not make decisions');
      expect(p.systemPrompt.toLowerCase()).toContain('diagnosis or treatment');
      expect(p.userPrompt).toContain('Deniz Demir');
      expect(p.userPrompt).toContain('2026-10-26 to 2026-11-01');
      expect(p.userPrompt).toContain('Math tutoring');
      expect(p.userPrompt).toContain('Read 10 pages aloud');
      expect(p.userPrompt).toContain('Focused well.');
    }
  });
});

describe('POST /api/children/:childId/summaries (FR-M8-01..07)', () => {
  test('rejects unauthenticated requests with 401', async () => {
    const res = await generateSummary(null, 'deniz', { week: '2026-10-26' });
    expect(res.status).toBe(401);
  });

  test('rejects child role with 403', async () => {
    const res = await generateSummary('child1', 'deniz', { week: '2026-10-26' });
    expect(res.status).toBe(403);
  });

  test('rejects unrelated parent and unlinked specialist with 403', async () => {
    const r1 = await generateSummary('parent2', 'deniz', { week: '2026-10-26' });
    expect(r1.status).toBe(403);

    const r2 = await generateSummary('unlinked', 'deniz', { week: '2026-10-26' });
    expect(r2.status).toBe(403);
  });

  test('returns 400 with field: "week" when week is missing or invalid', async () => {
    for (const body of [{}, { week: '' }, { week: '2026-02-29' }, { week: '26-10-2026' }]) {
      const res = await generateSummary('parent1', 'deniz', body);
      expect(res.status).toBe(400);
      expect(res.body.field).toBe('week');
    }
  });

  test('parent generates and persists a weekly summary with sourceRecords scoped to the 7-day week', async () => {
    const spy = jest.spyOn(aiService, 'generateText');

    const res = await generateSummary('parent1', 'deniz', { week: '2026-10-26' });

    expect(res.status).toBe(201);
    expect(res.body.aiGenerated).toBe(true);
    expect(res.body.role).toBe('parent');
    expect(res.body.week).toBe('2026-10-26');
    expect(typeof res.body.text).toBe('string');
    expect(res.body.text.length).toBeGreaterThan(20);
    expect(res.body.sourceRecords).toHaveLength(14); // 5 events + 6 tasks + 3 entries in 2026-10-26..2026-11-01
    expect(res.body.sourceRecords.filter((r) => r.type === 'event')).toHaveLength(5);
    expect(res.body.sourceRecords.filter((r) => r.type === 'task')).toHaveLength(6);
    expect(res.body.sourceRecords.filter((r) => r.type === 'entry')).toHaveLength(3);

    expect(spy).toHaveBeenCalledTimes(1);
    const callArg = spy.mock.calls[0][0];
    expect(callArg.systemPrompt).toContain(summaryService.MANDATORY_GUARDRAIL);

    const row = db.prepare('SELECT * FROM ai_summaries WHERE id = ?').get(res.body.id);
    expect(row).toBeDefined();
    expect(row.child_id).toBe(children.deniz);
    expect(row.requested_by).toBe(users.parent1.id);
    expect(row.reader_role).toBe('parent');
    expect(row.week_start).toBe('2026-10-26');
    expect(JSON.parse(row.source_records)).toHaveLength(14);
  });

  test('linked specialist generates a specialist-toned summary distinct from parent prompt', async () => {
    const spy = jest.spyOn(aiService, 'generateText');

    const res = await generateSummary('teacher', 'deniz', { week: '2026-10-26' });

    expect(res.status).toBe(201);
    expect(res.body.aiGenerated).toBe(true);
    expect(res.body.role).toBe('specialist');
    expect(res.body.week).toBe('2026-10-26');
    expect(res.body.text).toContain('Specialist weekly summary');

    const callArg = spy.mock.calls[0][0];
    expect(callArg.systemPrompt.toLowerCase()).toContain('specialist');
    expect(callArg.systemPrompt).toContain(summaryService.MANDATORY_GUARDRAIL);
  });

  test('returns 502 Bad Gateway when the AI call fails without crashing', async () => {
    jest.spyOn(aiService, 'generateText').mockRejectedValue(new Error('Upstream timeout'));

    const res = await generateSummary('parent1', 'deniz', { week: '2026-10-26' });

    expect(res.status).toBe(502);
    expect(res.body.error).toBeDefined();
  });
});

describe('POST /api/summaries/:summaryId/feedback', () => {
  let parentSummaryId;

  beforeAll(async () => {
    const res = await generateSummary('parent1', 'deniz', { week: '2026-11-02' });
    parentSummaryId = res.body.id;
  });

  test('returns 404 when summary does not exist', async () => {
    const res = await sendFeedback('parent1', 999999, { feedback: 'helpful' });
    expect(res.status).toBe(404);
  });

  test('returns 403 when a different user submits feedback', async () => {
    const res = await sendFeedback('teacher', parentSummaryId, { feedback: 'helpful' });
    expect(res.status).toBe(403);
  });

  test('returns 400 with field: "feedback" when feedback value is invalid', async () => {
    for (const body of [{}, { feedback: 'great' }, { feedback: null }]) {
      const res = await sendFeedback('parent1', parentSummaryId, body);
      expect(res.status).toBe(400);
      expect(res.body.field).toBe('feedback');
    }
  });

  test('requester can submit "helpful" and "incorrect" feedback and persist it', async () => {
    const res1 = await sendFeedback('parent1', parentSummaryId, { feedback: 'helpful' });
    expect(res1.status).toBe(200);
    expect(res1.body.feedback).toBe('helpful');

    let row = db.prepare('SELECT feedback FROM ai_summaries WHERE id = ?').get(parentSummaryId);
    expect(row.feedback).toBe('helpful');

    const res2 = await sendFeedback('parent1', parentSummaryId, { feedback: 'incorrect' });
    expect(res2.status).toBe(200);
    expect(res2.body.feedback).toBe('incorrect');

    row = db.prepare('SELECT feedback FROM ai_summaries WHERE id = ?').get(parentSummaryId);
    expect(row.feedback).toBe('incorrect');
  });
});
