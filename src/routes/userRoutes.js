const express = require('express');
const { body } = require('express-validator');
const userController = require('../controllers/userController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

// Self-service profile & notifications endpoints
router.get('/me', userController.getMyProfile);
router.patch(
  '/me',
  [
    body('name').optional().trim().isLength({ min: 2, max: 80 }),
    body('phone').optional().trim().isLength({ min: 7, max: 20 })
  ],
  validateRequest,
  userController.updateMyProfile
);
router.get('/notifications', userController.getMyNotifications);
router.patch('/notifications/:id/read', userController.markNotificationRead);

// Directory & administrative user management
router.get('/', authorizeRoles('admin', 'faculty'), userController.listUsers);

router.post(
  '/',
  authorizeRoles('admin'),
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').trim().isEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be >= 6 characters'),
    body('role')
      .isIn(['admin', 'faculty', 'student'])
      .withMessage('Role must be admin, faculty, or student'),
    body('department').trim().notEmpty().withMessage('Department is required')
  ],
  validateRequest,
  userController.createUserByAdmin
);

router.get('/:id', authorizeRoles('admin', 'faculty'), userController.getUserById);
router.patch('/:id', authorizeRoles('admin'), userController.updateUserByAdmin);
router.delete('/:id', authorizeRoles('admin'), userController.deleteUserByAdmin);

module.exports = router;
