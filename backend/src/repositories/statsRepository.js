const db = require('../db');

// Number of assigned and done tasks per development area for the tasks of
// one child that are due between two dates (both days included).
function countTasksByArea(childId, from, to) {
  return db
    .prepare(
      `SELECT area,
              COUNT(*) AS assigned,
              SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done
       FROM tasks
       WHERE child_id = ? AND due_date BETWEEN ? AND ?
       GROUP BY area`
    )
    .all(childId, from, to);
}

module.exports = { countTasksByArea };
