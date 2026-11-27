const express = require('express');
const { body } = require('express-validator');
const sectionController = require('../controllers/sectionController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', sectionController.listSections);
router.get('/:id', sectionController.getSectionById);

router.post(
  '/',
  authorizeRoles('admin'),
  [
    body('name').trim().notEmpty().withMessage('Section name is required (e.g., SEC-A)'),
    body('courseId').isMongoId().withMessage('Valid courseId is required'),
    body('facultyId').isMongoId().withMessage('Valid facultyId is required'),
    body('academicTerm').optional().trim().notEmpty(),
    body('maxCapacity').optional().isInt({ min: 5, max: 300 })
  ],
  validateRequest,
  sectionController.createSection
);

router.patch('/:id', authorizeRoles('admin'), sectionController.updateSection);
router.delete('/:id', authorizeRoles('admin'), sectionController.deleteSection);

module.exports = router;
