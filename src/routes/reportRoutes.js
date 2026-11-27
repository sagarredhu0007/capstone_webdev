const express = require('express');
const reportController = require('../controllers/reportController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/overview', authorizeRoles('admin', 'faculty'), reportController.getDashboardOverview);
router.get(
  '/low-attendance',
  authorizeRoles('admin', 'faculty'),
  reportController.getLowAttendanceReport
);
router.get(
  '/enrollment-summary',
  authorizeRoles('admin', 'faculty'),
  reportController.getEnrollmentSummaryReport
);
router.get(
  '/attendance-summary',
  authorizeRoles('admin', 'faculty'),
  reportController.getSubjectAttendanceSummary
);
router.get(
  '/attendance/export-csv',
  authorizeRoles('admin', 'faculty'),
  reportController.exportAttendanceCsv
);

module.exports = router;
