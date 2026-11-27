const express = require('express');
const { body } = require('express-validator');
const courseController = require('../controllers/courseController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', courseController.listCourses);
router.get('/:id', courseController.getCourseById);

router.post(
  '/',
  authorizeRoles('admin'),
  [
    body('code').trim().notEmpty().withMessage('Course code is required'),
    body('title').trim().notEmpty().withMessage('Course title is required'),
    body('department').trim().notEmpty().withMessage('Department is required'),
    body('credits')
      .isInt({ min: 1, max: 6 })
      .withMessage('Credits must be an integer between 1 and 6'),
    body('semester')
      .isInt({ min: 1, max: 10 })
      .withMessage('Semester must be an integer between 1 and 10'),
    body('minAttendancePercent').optional().isFloat({ min: 50, max: 100 })
  ],
  validateRequest,
  courseController.createCourse
);

router.patch('/:id', authorizeRoles('admin', 'faculty'), courseController.updateCourse);
router.delete('/:id', authorizeRoles('admin'), courseController.deleteCourse);

module.exports = router;
