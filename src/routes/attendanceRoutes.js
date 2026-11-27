const express = require('express');
const { body } = require('express-validator');
const attendanceController = require('../controllers/attendanceController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

// Student (or Admin/Faculty with studentId) subject-wise summary & records
router.get('/my', attendanceController.getMyAttendance);

// Faculty / Admin section sheet view
router.get(
  '/section/:sectionId',
  authorizeRoles('admin', 'faculty'),
  attendanceController.getSectionAttendance
);

// Mark class session attendance
router.post(
  '/mark',
  authorizeRoles('admin', 'faculty'),
  [
    body('sectionId').isMongoId().withMessage('Valid sectionId is required'),
    body('sessionDate')
      .matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage('sessionDate must be formatted as YYYY-MM-DD'),
    body('sessionNumber').optional().isInt({ min: 1, max: 6 }),
    body('records')
      .isArray({ min: 1 })
      .withMessage('records must be a non-empty array of student attendance statuses'),
    body('records.*.studentId').isMongoId().withMessage('Each record requires a valid studentId'),
    body('records.*.status')
      .isIn(['present', 'absent', 'late', 'excused'])
      .withMessage('Status must be present, absent, late, or excused')
  ],
  validateRequest,
  attendanceController.markAttendance
);

// Correct an existing attendance entry with mandatory audit reason
router.patch(
  '/:id',
  authorizeRoles('admin', 'faculty'),
  [
    body('status')
      .isIn(['present', 'absent', 'late', 'excused'])
      .withMessage('Status must be present, absent, late, or excused'),
    body('reason')
      .trim()
      .isLength({ min: 4, max: 250 })
      .withMessage('A clear audit reason (min 4 characters) is required when modifying attendance')
  ],
  validateRequest,
  attendanceController.correctAttendance
);

module.exports = router;
