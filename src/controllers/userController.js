const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const Section = require('../models/Section');
const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/users/me
 * Returns authenticated user's profile along with unread notifications count
 */
const getMyProfile = asyncHandler(async (req, res) => {
  const unreadNotifications = await Notification.countDocuments({
    recipient: req.user._id,
    isRead: false
  });

  res.status(200).json({
    success: true,
    data: {
      user: req.user,
      unreadNotifications
    }
  });
});

/**
 * PATCH /api/users/me
 * Allows a user to update only permitted personal profile fields (never role, email, or rollNumber)
 */
const updateMyProfile = asyncHandler(async (req, res) => {
  const permittedFields = ['name', 'phone'];
  const updates = {};

  for (const key of permittedFields) {
    if (req.body[key] !== undefined) {
      updates[key] = req.body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide at least one permitted field to update (name, phone).');
  }

  const updatedUser = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true
  });

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully.',
    data: { user: updatedUser }
  });
});

/**
 * GET /api/users/notifications
 * Retrieves recent notifications for the logged-in user
 */
const getMyNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ recipient: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30);

  res.status(200).json({
    success: true,
    count: notifications.length,
    data: notifications
  });
});

/**
 * PATCH /api/users/notifications/:id/read
 */
const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { isRead: true },
    { new: true }
  );

  if (!notification) {
    throw new ApiError(404, 'Notification not found.');
  }

  res.status(200).json({
    success: true,
    data: notification
  });
});

/**
 * GET /api/users
 * Admin-only (Faculty can also list students for academic workflows): Paginated & filterable user directory
 */
const listUsers = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 15, 1), 100);
  const skip = (page - 1) * limit;

  const filter = {};

  // Faculty may only query student records; Admin can filter across all roles
  if (req.user.role === 'faculty') {
    filter.role = 'student';
  } else if (req.query.role) {
    filter.role = req.query.role;
  }

  if (req.query.department) {
    filter.department = new RegExp(`^${req.query.department}$`, 'i');
  }

  if (req.query.semester) {
    filter.semester = Number(req.query.semester);
  }

  if (req.query.search) {
    const regex = new RegExp(req.query.search.trim(), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { rollNumber: regex }, { employeeId: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    pagination: {
      page,
      limit,
      totalRecords: total,
      totalPages: Math.ceil(total / limit) || 1
    },
    data: users
  });
});

/**
 * POST /api/users
 * Administrator-controlled creation of Faculty, Student, or Admin accounts
 */
const createUserByAdmin = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    role,
    department,
    rollNumber,
    semester,
    batchYear,
    employeeId,
    designation,
    phone
  } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'User with this email already exists.');
  }

  if (role === 'student' && !rollNumber) {
    throw new ApiError(400, 'rollNumber is required when creating a student record.');
  }

  if (role === 'faculty' && !employeeId) {
    throw new ApiError(400, 'employeeId is required when creating a faculty record.');
  }

  const user = await User.create({
    name,
    email,
    password,
    role,
    department,
    rollNumber: role === 'student' ? rollNumber : undefined,
    semester: role === 'student' ? semester || 1 : undefined,
    batchYear: role === 'student' ? batchYear || new Date().getFullYear() : undefined,
    employeeId: role === 'faculty' ? employeeId : undefined,
    designation: role === 'faculty' ? designation || 'Assistant Professor' : undefined,
    phone
  });

  res.status(201).json({
    success: true,
    message: `${role.charAt(0).toUpperCase() + role.slice(1)} account created successfully.`,
    data: user
  });
});

/**
 * GET /api/users/:id
 */
const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }
  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * PATCH /api/users/:id
 * Admin updates user details or active status
 */
const updateUserByAdmin = asyncHandler(async (req, res) => {
  const disallowed = ['password', 'refreshTokens'];
  const updates = { ...req.body };
  disallowed.forEach((f) => delete updates[f]);

  const user = await User.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true
  });

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  res.status(200).json({
    success: true,
    message: 'User record updated.',
    data: user
  });
});

/**
 * DELETE /api/users/:id
 * Admin deletes a user after checking active dependencies
 */
const deleteUserByAdmin = asyncHandler(async (req, res) => {
  if (String(req.user._id) === String(req.params.id)) {
    throw new ApiError(400, 'Administrators cannot delete their own active account.');
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (user.role === 'faculty') {
    const activeSections = await Section.countDocuments({ faculty: user._id, isActive: true });
    if (activeSections > 0) {
      throw new ApiError(
        400,
        `Cannot delete faculty member while assigned to ${activeSections} active section(s). Reassign sections first.`
      );
    }
  }

  await Enrollment.deleteMany({ student: user._id });
  await user.deleteOne();

  res.status(200).json({
    success: true,
    message: `User '${user.name}' removed successfully.`
  });
});

module.exports = {
  getMyProfile,
  updateMyProfile,
  getMyNotifications,
  markNotificationRead,
  listUsers,
  createUserByAdmin,
  getUserById,
  updateUserByAdmin,
  deleteUserByAdmin
};
