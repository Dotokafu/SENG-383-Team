const statsRepository = require('../repositories/statsRepository');
const { AREAS } = require('./taskService');
const { HttpError } = require('../errors');

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

// The weeks of StepTrack start on Monday. Any day of a week selects that week.
function mondayOf(value) {
  const date = new Date(`${value}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return toDateString(date);
}

function addDays(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateString(date);
}

// Local date of the server as YYYY-MM-DD (toISOString would use UTC).
function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Completion rate in percent, rounded to a whole number.
// A week without tasks has no rate (null) instead of a division by zero (FR-M7-03).
function toStat(assigned, done) {
  return {
    assigned,
    done,
    rate: assigned === 0 ? null : Math.round((done / assigned) * 100),
  };
}

// Weekly task completion rate of a child (FR-M7-01 and FR-M7-02): the tasks
// that are due in the week, in total and for every development area.
function getWeeklyStats(childId, week) {
  if (week !== undefined && !isValidDate(week)) {
    throw new HttpError(400, 'week must be a date written as YYYY-MM-DD', 'week');
  }

  const weekStart = mondayOf(week === undefined ? today() : week);
  const weekEnd = addDays(weekStart, 6);

  const rows = statsRepository.countTasksByArea(childId, weekStart, weekEnd);
  const byArea = AREAS.map((area) => {
    const row = rows.find((r) => r.area === area);
    return { area, ...toStat(row ? row.assigned : 0, row ? row.done : 0) };
  });

  const assigned = byArea.reduce((sum, a) => sum + a.assigned, 0);
  const done = byArea.reduce((sum, a) => sum + a.done, 0);

  return { weekStart, weekEnd, hasTasks: assigned > 0, total: toStat(assigned, done), byArea };
}

module.exports = { getWeeklyStats };
