const express = require('express');
const { body } = require('express-validator');
const announcementController = require('../controllers/announcementController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', announcementController.listAnnouncements);

router.post(
  '/',
  authorizeRoles('admin', 'faculty'),
  [
    body('title')
      .trim()
      .notEmpty()
      .withMessage('Announcement title is required')
      .isLength({ max: 160 }),
    body('content')
      .trim()
      .notEmpty()
      .withMessage('Announcement content is required')
      .isLength({ max: 3000 }),
    body('scope')
      .optional()
      .isIn(['university', 'course', 'section'])
      .withMessage('Scope must be university, course, or section'),
    body('priority')
      .optional()
      .isIn(['normal', 'important', 'urgent'])
      .withMessage('Priority must be normal, important, or urgent')
  ],
  validateRequest,
  announcementController.createAnnouncement
);

router.delete('/:id', authorizeRoles('admin', 'faculty'), announcementController.deleteAnnouncement);

module.exports = router;
