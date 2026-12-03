const express = require('express');
const summaryService = require('../services/summaryService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireChildAccess } = require('../middleware/childAccess');
const { HttpError } = require('../errors');

const router = express.Router();

function handleError(err, res, next) {
  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.field) body.field = err.field;
    return res.status(err.status).json(body);
  }
  next(err);
}

router.post(
  '/children/:childId/summaries',
  requireAuth,
  requireRole('parent', 'specialist'),
  requireChildAccess(),
  async (req, res, next) => {
    try {
      const summary = await summaryService.generateSummary(req.childId, req.user, req.body);
      res.status(201).json(summary);
    } catch (err) {
      handleError(err, res, next);
    }
  }
);

router.post('/summaries/:summaryId/feedback', requireAuth, (req, res, next) => {
  try {
    const summary = summaryService.submitFeedback(req.params.summaryId, req.user.id, req.body);
    res.json(summary);
  } catch (err) {
    handleError(err, res, next);
  }
});

module.exports = router;
