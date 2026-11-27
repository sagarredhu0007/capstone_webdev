const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const Section = require('../models/Section');
const User = require('../models/User');
const campusEvents = require('../events/campusEvents');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/enrollments
 * Admin enrolls any student, or a Student self-enrolls in an open section
 */
const enrollStudent = asyncHandler(async (req, res) => {
  const { sectionId } = req.body;
  const targetStudentId = req.user.role === 'student' ? req.user._id : req.body.studentId;

  if (!targetStudentId) {
    throw new ApiError(400, 'studentId is required when enrolling via administrator account.');
  }

  const student = await User.findById(targetStudentId);
  if (!student || student.role !== 'student' || !student.isActive) {
    throw new ApiError(400, 'Target user must be an active student.');
  }

  const section = await Section.findById(sectionId).populate('course');
  if (!section || !section.isActive) {
    throw new ApiError(404, 'Active section not found.');
  }

  const course = section.course;
  if (!course || !course.isActive) {
    throw new ApiError(400, 'Cannot enroll in an inactive course.');
  }

  // Prevent duplicate enrollment in the same course (across any section)
  const existing = await Enrollment.findOne({
    student: student._id,
    course: course._id
  });

  if (existing) {
    if (existing.status === 'active') {
      throw new ApiError(
        409,
        `Student '${student.name}' is already enrolled in course ${course.code}.`
      );
    }
    // Reactivate dropped enrollment if capacity permits
    const activeCount = await Enrollment.countDocuments({ section: section._id, status: 'active' });
    if (activeCount >= section.maxCapacity) {
      throw new ApiError(400, `Section ${section.name} has reached maximum capacity (${section.maxCapacity}).`);
    }
    existing.section = section._id;
    existing.status = 'active';
    existing.enrolledBy = req.user._id;
    existing.enrolledAt = new Date();
    await existing.save();

    campusEvents.emit('enrollment:created', {
      studentId: student._id,
      course,
      section
    });

    return res.status(200).json({
      success: true,
      message: 'Enrollment reactivated successfully.',
      data: existing
    });
  }

  // Check section capacity
  const activeCount = await Enrollment.countDocuments({
    section: section._id,
    status: 'active'
  });
  if (activeCount >= section.maxCapacity) {
    throw new ApiError(
      400,
      `Section '${section.name}' is full (${section.maxCapacity}/${section.maxCapacity} seats occupied).`
    );
  }

  const enrollment = await Enrollment.create({
    student: student._id,
    course: course._id,
    section: section._id,
    enrolledBy: req.user._id
  });

  await enrollment.populate([
    { path: 'student', select: 'name email rollNumber department semester' },
    { path: 'course', select: 'code title credits department semester' },
    { path: 'section', select: 'name academicTerm room schedule' }
  ]);

  // Emit internal domain event
  campusEvents.emit('enrollment:created', {
    studentId: student._id,
    course,
    section
  });

  res.status(201).json({
    success: true,
    message: `Student enrolled in ${course.code} (${section.name}) successfully.`,
    data: enrollment
  });
});

/**
 * GET /api/enrollments/my-courses
 * Student views their own enrolled courses, section schedules, and assigned faculty
 */
const getMyEnrollments = asyncHandler(async (req, res) => {
  const enrollments = await Enrollment.find({
    student: req.user._id,
    status: 'active'
  })
    .populate('course', 'code title description credits department semester minAttendancePercent')
    .populate({
      path: 'section',
      select: 'name academicTerm room schedule faculty',
      populate: {
        path: 'faculty',
        select: 'name email designation department'
      }
    })
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: enrollments.length,
    data: enrollments
  });
});

/**
 * GET /api/enrollments
 * Admin or Faculty lists enrollments filtered by courseId, sectionId, or studentId
 */
const listEnrollments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.courseId) filter.course = req.query.courseId;
  if (req.query.sectionId) filter.section = req.query.sectionId;
  if (req.query.studentId) filter.student = req.query.studentId;
  if (req.query.status) filter.status = req.query.status;

  // If faculty, restrict to sections taught by them
  if (req.user.role === 'faculty') {
    const mySections = await Section.find({ faculty: req.user._id }).select('_id');
    const allowedIds = mySections.map((s) => String(s._id));
    if (filter.section && !allowedIds.includes(String(filter.section))) {
      throw new ApiError(403, 'You may only view enrollments for sections assigned to you.');
    }
    if (!filter.section) {
      filter.section = { $in: allowedIds };
    }
  }

  const enrollments = await Enrollment.find(filter)
    .populate('student', 'name email rollNumber department semester')
    .populate('course', 'code title credits')
    .populate('section', 'name academicTerm room')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: enrollments.length,
    data: enrollments
  });
});

/**
 * DELETE /api/enrollments/:id
 * Drops/unenrolls a student from a course
 */
const dropEnrollment = asyncHandler(async (req, res) => {
  const enrollment = await Enrollment.findById(req.params.id);
  if (!enrollment) {
    throw new ApiError(404, 'Enrollment record not found.');
  }

  if (
    req.user.role === 'student' &&
    String(enrollment.student) !== String(req.user._id)
  ) {
    throw new ApiError(403, 'Students cannot modify another student’s enrollment.');
  }

  enrollment.status = 'dropped';
  await enrollment.save();

  res.status(200).json({
    success: true,
    message: 'Course enrollment dropped successfully.',
    data: enrollment
  });
});

module.exports = {
  enrollStudent,
  getMyEnrollments,
  listEnrollments,
  dropEnrollment
};
