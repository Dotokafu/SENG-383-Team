// Unit tests for the calculation logic of the weekly statistics (FR-M7-01 and FR-M7-02).
// The repository and the list of areas are replaced, so no database is used.
jest.mock('../src/repositories/statsRepository', () => ({ countTasksByArea: jest.fn() }));
jest.mock('../src/services/taskService', () => ({
  AREAS: ['language', 'motor', 'social', 'emotional', 'cognitive', 'self_care'],
}));

const statsRepository = require('../src/repositories/statsRepository');
const { getWeeklyStats } = require('../src/services/statsService');
const { HttpError } = require('../src/errors');

// Rows as the repository returns them: only areas that have tasks.
function rows(...list) {
  return list.map(([area, assigned, done]) => ({ area, assigned, done }));
}

beforeEach(() => {
  statsRepository.countTasksByArea.mockReset();
  statsRepository.countTasksByArea.mockReturnValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('completion rate', () => {
  test('is done divided by assigned, in percent', () => {
    statsRepository.countTasksByArea.mockReturnValue(rows(['language', 4, 3]));

    const { total } = getWeeklyStats(1, '2026-12-07');

    expect(total).toEqual({ assigned: 4, done: 3, rate: 75 });
  });

  test.each([
    [3, 0, 0],
    [3, 1, 33],
    [3, 2, 67],
    [3, 3, 100],
    [8, 1, 13], // 12.5 is rounded up
    [1, 1, 100],
  ])('%i assigned and %i done give %i percent', (assigned, done, rate) => {
    statsRepository.countTasksByArea.mockReturnValue(rows(['motor', assigned, done]));

    expect(getWeeklyStats(1, '2026-12-07').total.rate).toBe(rate);
  });

  test('a week without tasks has no rate instead of a division by zero (FR-M7-03)', () => {
    const stats = getWeeklyStats(1, '2026-12-07');

    expect(stats.hasTasks).toBe(false);
    expect(stats.total).toEqual({ assigned: 0, done: 0, rate: null });
    expect(Number.isNaN(stats.total.rate)).toBe(false);
  });

  test('a week with tasks that are all open has a rate of 0, not null', () => {
    statsRepository.countTasksByArea.mockReturnValue(rows(['social', 2, 0]));

    const stats = getWeeklyStats(1, '2026-12-07');

    expect(stats.hasTasks).toBe(true);
    expect(stats.total.rate).toBe(0);
  });
});

describe('total and development areas', () => {
  test('the total is the sum of all areas, not an average of their rates', () => {
    statsRepository.countTasksByArea.mockReturnValue(
      rows(['language', 1, 1], ['motor', 9, 0], ['social', 2, 1])
    );

    const { total } = getWeeklyStats(1, '2026-12-07');

    // Rates are 100, 0 and 50 percent; the average would be 50, the real rate is 2 of 12.
    expect(total).toEqual({ assigned: 12, done: 2, rate: 17 });
  });

  test('every area is in the answer, in the fixed order, even without tasks (FR-M7-02)', () => {
    statsRepository.countTasksByArea.mockReturnValue(rows(['self_care', 2, 1], ['language', 1, 1]));

    const { byArea } = getWeeklyStats(1, '2026-12-07');

    expect(byArea.map((a) => a.area)).toEqual([
      'language', 'motor', 'social', 'emotional', 'cognitive', 'self_care',
    ]);
    expect(byArea[0]).toEqual({ area: 'language', assigned: 1, done: 1, rate: 100 });
    expect(byArea[1]).toEqual({ area: 'motor', assigned: 0, done: 0, rate: null });
    expect(byArea[5]).toEqual({ area: 'self_care', assigned: 2, done: 1, rate: 50 });
  });

  test('rows of an unknown area are ignored', () => {
    statsRepository.countTasksByArea.mockReturnValue(rows(['music', 5, 5], ['motor', 1, 0]));

    const stats = getWeeklyStats(1, '2026-12-07');

    expect(stats.total.assigned).toBe(1);
    expect(stats.byArea.some((a) => a.area === 'music')).toBe(false);
  });
});

describe('the week (Monday to Sunday)', () => {
  test('the repository gets the child and the first and last day of the week', () => {
    getWeeklyStats(7, '2026-12-07');

    expect(statsRepository.countTasksByArea).toHaveBeenCalledTimes(1);
    expect(statsRepository.countTasksByArea).toHaveBeenCalledWith(7, '2026-12-07', '2026-12-13');
  });

  test.each([
    ['2026-12-07', '2026-12-07', '2026-12-13'], // Monday
    ['2026-12-09', '2026-12-07', '2026-12-13'], // Wednesday
    ['2026-12-13', '2026-12-07', '2026-12-13'], // Sunday belongs to the week before Monday
    ['2026-12-14', '2026-12-14', '2026-12-20'], // next Monday starts a new week
    ['2026-01-01', '2025-12-29', '2026-01-04'], // week across the new year
    ['2028-02-29', '2028-02-28', '2028-03-05'], // leap day
  ])('%s is in the week %s to %s', (day, start, end) => {
    const stats = getWeeklyStats(1, day);

    expect(stats.weekStart).toBe(start);
    expect(stats.weekEnd).toBe(end);
    expect(statsRepository.countTasksByArea).toHaveBeenCalledWith(1, start, end);
  });

  test.each([
    [new Date(2026, 11, 9, 12, 0), '2026-12-07'], // Wednesday noon
    [new Date(2026, 11, 13, 23, 59), '2026-12-07'], // Sunday night is still the old week
    [new Date(2026, 11, 14, 0, 0), '2026-12-14'], // Monday after midnight is the new week
  ])('without a week, today %s selects the week of %s', (now, start) => {
    jest.useFakeTimers().setSystemTime(now);

    expect(getWeeklyStats(1).weekStart).toBe(start);
  });
});

describe('invalid weeks', () => {
  test.each([['abc'], ['2026-02-30'], ['2026-13-01'], ['2026-1-1'], [''], [null], [20261207]])(
    'the week %p is rejected before the database is used',
    (week) => {
      let error;
      try {
        getWeeklyStats(1, week);
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(HttpError);
      expect(error.status).toBe(400);
      expect(error.field).toBe('week');
      expect(statsRepository.countTasksByArea).not.toHaveBeenCalled();
    }
  );
});