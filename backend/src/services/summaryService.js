const summaryRepository = require('../repositories/summaryRepository');
const eventRepository = require('../repositories/eventRepository');
const taskRepository = require('../repositories/taskRepository');
const childRepository = require('../repositories/childRepository');
const aiService = require('./aiService');
const { isValidDate, addSixDays } = require('../utils/dates');
const { HttpError } = require('../errors');

const MANDATORY_GUARDRAIL =
  'Do not make decisions, and do not suggest a diagnosis or treatment.';

const VALID_FEEDBACK = new Set(['helpful', 'incorrect']);

function formatList(items, formatter, emptyLabel) {
  if (!items.length) return `- ${emptyLabel}`;
  return items.map(formatter).join('\n');
}

function buildPrompt({ role, childName, weekStart, weekEnd, events, tasks, entries }) {
  const roleInstruction =
    role === 'specialist'
      ? 'You are preparing a concise, professional, analytical weekly summary for a specialist reviewing scheduled activities, task completion, and observation notes.'
      : 'You are preparing a warm, supportive, clear weekly progress summary in plain, non-clinical language for a parent.';

  const systemPrompt = `${roleInstruction} ${MANDATORY_GUARDRAIL}`;

  const eventsBlock = formatList(
    events,
    (e) =>
      `- [${e.event_date}${e.start_time ? ` ${e.start_time}` : ''}] ${e.title}`,
    'No scheduled events recorded.'
  );

  const tasksBlock = formatList(
    tasks,
    (t) => `- [${t.due_date}] (${t.area}, ${t.status}) ${t.title}`,
    'No tasks recorded.'
  );

  const entriesBlock = formatList(
    entries,
    (en) => `- [${en.entry_date}] (${en.author_role}) ${en.content}`,
    'No observation entries recorded.'
  );

  const userPrompt = [
    `Child: ${childName}`,
    `Week: ${weekStart} to ${weekEnd}`,
    '',
    'Events:',
    eventsBlock,
    '',
    'Tasks:',
    tasksBlock,
    '',
    'Observation Entries:',
    entriesBlock,
  ].join('\n');

  return { systemPrompt, userPrompt };
}

function buildSourceRecords(events, tasks, entries) {
  return [
    ...events.map((e) => ({
      type: 'event',
      id: e.id,
      title: e.title,
      date: e.event_date,
    })),
    ...tasks.map((t) => ({
      type: 'task',
      id: t.id,
      title: t.title,
      status: t.status,
      date: t.due_date,
    })),
    ...entries.map((en) => ({
      type: 'entry',
      id: en.id,
      date: en.entry_date,
    })),
  ];
}

function formatSummary(row) {
  let sourceRecords = [];
  try {
    sourceRecords = JSON.parse(row.source_records);
  } catch {
    sourceRecords = [];
  }

  return {
    id: row.id,
    childId: row.child_id,
    requestedBy: row.requested_by,
    role: row.reader_role,
    week: row.week_start,
    text: row.text,
    aiGenerated: true,
    sourceRecords,
    feedback: row.feedback ?? null,
    createdAt: row.created_at,
  };
}

async function generateSummary(childId, user, body) {
  const week = body && body.week;
  if (!isValidDate(week)) {
    throw new HttpError(400, 'week must be a valid YYYY-MM-DD date', 'week');
  }

  const child = childRepository.findById(childId);
  if (!child) {
    throw new HttpError(404, 'Child not found');
  }

  const weekEnd = addSixDays(week);
  const events = eventRepository.findByChild(childId, week, weekEnd);
  const tasks = taskRepository.findByChild(childId, week, weekEnd);
  const entries = summaryRepository.findEntriesByChild(childId, week, weekEnd);

  const sourceRecords = buildSourceRecords(events, tasks, entries);
  const { systemPrompt, userPrompt } = buildPrompt({
    role: user.role,
    childName: child.name,
    weekStart: week,
    weekEnd,
    events,
    tasks,
    entries,
  });

  const completedTasks = tasks.filter((t) => t.status === 'done').length;

  let text;
  try {
    text = await aiService.generateText({
      systemPrompt,
      userPrompt,
      role: user.role,
      week,
      childName: child.name,
      counts: {
        events: events.length,
        tasks: tasks.length,
        completedTasks,
        entries: entries.length,
      },
    });
  } catch (err) {
    throw new HttpError(502, 'AI summary service failed to generate summary');
  }

  const saved = summaryRepository.create({
    childId,
    requestedBy: user.id,
    readerRole: user.role,
    weekStart: week,
    text,
    sourceRecords,
  });

  return formatSummary(saved);
}

function submitFeedback(summaryId, userId, body) {
  const id = Number(summaryId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Invalid summary id');
  }

  const summary = summaryRepository.findById(id);
  if (!summary) {
    throw new HttpError(404, 'Summary not found');
  }

  if (summary.requested_by !== userId) {
    throw new HttpError(403, 'Only the summary requester can submit feedback');
  }

  const feedback = body && body.feedback;
  if (!VALID_FEEDBACK.has(feedback)) {
    throw new HttpError(400, 'feedback must be "helpful" or "incorrect"', 'feedback');
  }

  const updated = summaryRepository.updateFeedback(id, feedback);
  return formatSummary(updated);
}

module.exports = {
  MANDATORY_GUARDRAIL,
  buildPrompt,
  generateSummary,
  submitFeedback,
};
