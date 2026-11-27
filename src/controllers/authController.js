const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { generateAccessToken, generateRefreshToken } = require('../utils/tokenUtils');

/**
 * POST /api/auth/register
 * Public registration for student accounts (or admin-created accounts if role specified by admin)
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, department, rollNumber, semester, batchYear, phone } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with this email address already exists.');
  }

  if (rollNumber) {
    const dupRoll = await User.findOne({ rollNumber: rollNumber.toUpperCase() });
    if (dupRoll) {
      throw new ApiError(409, `Student roll number '${rollNumber}' is already registered.`);
    }
  }

  // Public self-registration always creates a 'student' role to prevent privilege escalation
  const user = await User.create({
    name,
    email,
    password,
    role: 'student',
    department,
    rollNumber,
    semester: semester || 1,
    batchYear: batchYear || new Date().getFullYear(),
    phone
  });

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  await User.findByIdAndUpdate(user._id, {
    $push: { refreshTokens: refreshToken },
    lastLoginAt: new Date()
  });

  res.status(201).json({
    success: true,
    message: 'Student account registered successfully.',
    data: {
      user,
      accessToken,
      refreshToken
    }
  });
});

/**
 * POST /api/auth/login
 * Authenticates Admin, Faculty, or Student and issues JWT Access + Refresh tokens
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password +refreshTokens');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Account has been suspended. Please contact university administration.');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  // Keep up to 5 active device refresh tokens per user
  const updatedTokens = [...(user.refreshTokens || []).slice(-4), refreshToken];
  user.refreshTokens = updatedTokens;
  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    message: 'Login successful.',
    data: {
      user: user.toJSON(),
      accessToken,
      refreshToken
    }
  });
});

/**
 * POST /api/auth/refresh
 * Rotates refresh token and issues a fresh access token
 */
const refreshAccessToken = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    throw new ApiError(400, 'Refresh token is required.');
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch (err) {
    throw new ApiError(401, 'Invalid or expired refresh token. Please sign in again.');
  }

  const user = await User.findById(decoded.id).select('+refreshTokens');
  if (!user || !user.refreshTokens.includes(refreshToken)) {
    throw new ApiError(401, 'Refresh token has been revoked or invalidated.');
  }

  // Rotate refresh token
  const newAccessToken = generateAccessToken(user);
  const newRefreshToken = generateRefreshToken(user);

  user.refreshTokens = user.refreshTokens
    .filter((rt) => rt !== refreshToken)
    .concat(newRefreshToken);
  await user.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    message: 'Access token refreshed successfully.',
    data: {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken
    }
  });
});

/**
 * POST /api/auth/logout
 * Invalidates current refresh token (or all refresh tokens if none specified)
 */
const logout = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  const user = await User.findById(req.user._id).select('+refreshTokens');

  if (user) {
    if (refreshToken) {
      user.refreshTokens = user.refreshTokens.filter((rt) => rt !== refreshToken);
    } else {
      user.refreshTokens = [];
    }
    await user.save({ validateBeforeSave: false });
  }

  res.status(200).json({
    success: true,
    message: 'Logged out successfully and session token invalidated.'
  });
});

module.exports = {
  register,
  login,
  refreshAccessToken,
  logout
};
