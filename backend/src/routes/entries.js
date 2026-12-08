const express = require('express');
const entryService = require('../services/entryService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireChildAccess } = require('../middleware/childAccess');

const router = express.Router();

// FR-M5-03 and FR-M5-04: the parent and the linked specialists read the entries,
// the child always gets 403.
router.get(
  '/children/:childId/entries',
  requireAuth,
  requireRole('parent', 'specialist'),
  requireChildAccess(),
  (req, res) => {
    res.json({ entries: entryService.listEntries(req.childId) });
  }
);

// FR-M5-01: only a linked specialist adds an entry.
router.post(
  '/children/:childId/entries',
  requireAuth,
  requireRole('specialist'),
  requireChildAccess(),
  (req, res) => {
    const entry = entryService.createEntry(req.childId, req.user.id, req.body);
    res.status(201).json({ entry });
  }
);

// FR-M5-02: only the author edits (checked in the service).
router.put(
  '/children/:childId/entries/:entryId',
  requireAuth,
  requireRole('specialist'),
  requireChildAccess(),
  (req, res) => {
    const entry = entryService.updateEntry(
      req.childId,
      Number(req.params.entryId),
      req.user.id,
      req.body
    );
    res.json({ entry });
  }
);

module.exports = router;