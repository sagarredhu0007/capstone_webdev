const express = require('express');
const { body } = require('express-validator');
const enrollmentController = require('../controllers/enrollmentController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/my-courses', authorizeRoles('student'), enrollmentController.getMyEnrollments);
router.get('/', authorizeRoles('admin', 'faculty'), enrollmentController.listEnrollments);

router.post(
  '/',
  authorizeRoles('admin', 'student'),
  [
    body('sectionId').isMongoId().withMessage('Valid sectionId is required'),
    body('studentId').optional().isMongoId().withMessage('studentId must be a valid Mongo ID')
  ],
  validateRequest,
  enrollmentController.enrollStudent
);

router.delete('/:id', authorizeRoles('admin', 'student'), enrollmentController.dropEnrollment);

module.exports = router;
