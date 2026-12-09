const express = require('express');
const statsService = require('../services/statsService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireChildAccess } = require('../middleware/childAccess');

const router = express.Router();

// GET /api/children/:childId/stats/weekly?week=YYYY-MM-DD
// Only the parent and linked specialists may read the statistics (FR-M7-04).
router.get(
  '/children/:childId/stats/weekly',
  requireAuth,
  requireRole('parent', 'specialist'),
  requireChildAccess(),
  (req, res, next) => {
    try {
      res.json({ stats: statsService.getWeeklyStats(req.childId, req.query.week) });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
