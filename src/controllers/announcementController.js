const Announcement = require('../models/Announcement');
const Course = require('../models/Course');
const Section = require('../models/Section');
const Enrollment = require('../models/Enrollment');
const campusEvents = require('../events/campusEvents');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/announcements
 * Admin can create university/course/section announcements;
 * Faculty can create course or section announcements ONLY for courses/sections they teach.
 */
const createAnnouncement = asyncHandler(async (req, res) => {
  const {
    title,
    content,
    scope = 'university',
    priority = 'normal',
    targetCourseId,
    targetSectionId,
    isPinned = false
  } = req.body;

  // Enforce role permissions on announcement scope
  if (req.user.role === 'faculty' && scope === 'university') {
    throw new ApiError(
      403,
      'Only Administrators can broadcast university-wide announcements. Faculty may publish to assigned courses or sections.'
    );
  }

  let resolvedCourseId = null;
  let resolvedSectionId = null;

  if (scope === 'course') {
    if (!targetCourseId) {
      throw new ApiError(400, 'targetCourseId is required when scope is set to course.');
    }
    const course = await Course.findById(targetCourseId);
    if (!course) {
      throw new ApiError(404, 'Target course not found.');
    }
    if (req.user.role === 'faculty') {
      const teaches = await Section.exists({ course: course._id, faculty: req.user._id });
      if (!teaches) {
        throw new ApiError(403, 'You can only publish course announcements for courses you teach.');
      }
    }
    resolvedCourseId = course._id;
  }

  if (scope === 'section') {
    if (!targetSectionId) {
      throw new ApiError(400, 'targetSectionId is required when scope is set to section.');
    }
    const section = await Section.findById(targetSectionId);
    if (!section) {
      throw new ApiError(404, 'Target section not found.');
    }
    if (req.user.role === 'faculty' && String(section.faculty) !== String(req.user._id)) {
      throw new ApiError(403, 'You can only publish section announcements for sections assigned to you.');
    }
    resolvedSectionId = section._id;
    resolvedCourseId = section.course;
  }

  const announcement = await Announcement.create({
    title,
    content,
    scope,
    priority,
    targetCourse: resolvedCourseId,
    targetSection: resolvedSectionId,
    author: req.user._id,
    isPinned: req.user.role === 'admin' ? Boolean(isPinned) : false
  });

  await announcement.populate([
    { path: 'author', select: 'name email role designation' },
    { path: 'targetCourse', select: 'code title' },
    { path: 'targetSection', select: 'name academicTerm' }
  ]);

  // Trigger decoupled EventEmitter -> broadcasts via Socket.IO & creates Notification docs
  campusEvents.emit('announcement:published', { announcement });

  res.status(201).json({
    success: true,
    message: 'Announcement published and broadcast in real time.',
    data: announcement
  });
});

/**
 * GET /api/announcements
 * Role-aware feed:
 * - Admin sees all announcements
 * - Student sees university-wide + enrolled courses/sections announcements
 * - Faculty sees university-wide + assigned courses/sections + own announcements
 */
const listAnnouncements = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const skip = (page - 1) * limit;

  let visibilityFilter = {};

  if (req.user.role === 'student') {
    const enrollments = await Enrollment.find({
      student: req.user._id,
      status: 'active'
    }).select('course section');

    const myCourses = enrollments.map((e) => e.course);
    const mySections = enrollments.map((e) => e.section);

    visibilityFilter = {
      $or: [
        { scope: 'university' },
        { scope: 'course', targetCourse: { $in: myCourses } },
        { scope: 'section', targetSection: { $in: mySections } }
      ]
    };
  } else if (req.user.role === 'faculty') {
    const assigned = await Section.find({ faculty: req.user._id }).select('_id course');
    const myCourses = assigned.map((s) => s.course);
    const mySections = assigned.map((s) => s._id);

    visibilityFilter = {
      $or: [
        { scope: 'university' },
        { author: req.user._id },
        { scope: 'course', targetCourse: { $in: myCourses } },
        { scope: 'section', targetSection: { $in: mySections } }
      ]
    };
  }

  if (req.query.scope) {
    visibilityFilter = { $and: [visibilityFilter, { scope: req.query.scope }] };
  }

  const [announcements, total] = await Promise.all([
    Announcement.find(visibilityFilter)
      .populate('author', 'name email role designation')
      .populate('targetCourse', 'code title')
      .populate('targetSection', 'name academicTerm')
      .sort({ isPinned: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Announcement.countDocuments(visibilityFilter)
  ]);

  res.status(200).json({
    success: true,
    pagination: {
      page,
      limit,
      totalRecords: total,
      totalPages: Math.ceil(total / limit) || 1
    },
    data: announcements
  });
});

/**
 * DELETE /api/announcements/:id
 * Author or Admin can delete an announcement
 */
const deleteAnnouncement = asyncHandler(async (req, res) => {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) {
    throw new ApiError(404, 'Announcement not found.');
  }

  if (
    req.user.role !== 'admin' &&
    String(announcement.author) !== String(req.user._id)
  ) {
    throw new ApiError(403, 'You can only delete announcements that you authored.');
  }

  await announcement.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Announcement deleted successfully.'
  });
});

module.exports = {
  createAnnouncement,
  listAnnouncements,
  deleteAnnouncement
};
