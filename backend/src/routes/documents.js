const express = require('express');
const documentService = require('../services/documentService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireChildAccess } = require('../middleware/childAccess');
const { uploadSingleFile } = require('../middleware/uploadMiddleware');

const router = express.Router();

// FR-M6-05: only the parent and the linked specialists reach these routes, the child always gets 403.
// The access check runs before the upload is read, so a refused request never sends its file in.
const parentOrSpecialist = [requireAuth, requireRole('parent', 'specialist'), requireChildAccess()];

// FR-M6-03
router.get('/children/:childId/documents', ...parentOrSpecialist, (req, res) => {
  res.json({ documents: documentService.listDocuments(req.childId) });
});

// FR-M6-01, FR-M6-02
router.post('/children/:childId/documents', ...parentOrSpecialist, uploadSingleFile, (req, res) => {
  const document = documentService.createDocument(req.childId, req.user.id, req.file);
  res.status(201).json({ document });
});

// FR-M6-04
router.get('/children/:childId/documents/:docId/download', ...parentOrSpecialist, (req, res) => {
  const { filePath, name, type } = documentService.getDownload(req.childId, Number(req.params.docId));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(type);
  // "attachment" makes the browser save the file and never run or show it inside our page.
  res.download(filePath, name);
});

module.exports = router;
