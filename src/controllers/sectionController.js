const Section = require('../models/Section');
const Course = require('../models/Course');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/sections
 * Lists sections; faculty can filter myAssigned=true to view only sections they teach
 */
const listSections = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.query.courseId) {
    filter.course = req.query.courseId;
  }
  if (req.query.academicTerm) {
    filter.academicTerm = req.query.academicTerm;
  }
  if (req.query.facultyId) {
    filter.faculty = req.query.facultyId;
  }
  if (req.user.role === 'faculty' && req.query.myAssigned === 'true') {
    filter.faculty = req.user._id;
  }

  const sections = await Section.find(filter)
    .populate('course', 'code title credits department semester minAttendancePercent')
    .populate('faculty', 'name email employeeId designation department')
    .sort({ academicTerm: -1, name: 1 });

  // Attach live enrolled count to each section
  const enriched = await Promise.all(
    sections.map(async (sec) => {
      const enrolledCount = await Enrollment.countDocuments({
        section: sec._id,
        status: 'active'
      });
      return {
        ...sec.toObject(),
        enrolledCount
      };
    })
  );

  res.status(200).json({
    success: true,
    count: enriched.length,
    data: enriched
  });
});

/**
 * GET /api/sections/:id
 * Returns section details + enrolled student roster (for Admin or assigned Faculty)
 */
const getSectionById = asyncHandler(async (req, res) => {
  const section = await Section.findById(req.params.id)
    .populate('course', 'code title credits department semester minAttendancePercent')
    .populate('faculty', 'name email employeeId designation department');

  if (!section) {
    throw new ApiError(404, 'Section not found.');
  }

  let students = [];
  if (
    req.user.role === 'admin' ||
    (req.user.role === 'faculty' && String(section.faculty._id) === String(req.user._id))
  ) {
    const enrollments = await Enrollment.find({ section: section._id, status: 'active' })
      .populate('student', 'name email rollNumber department semester')
      .sort({ createdAt: 1 });
    students = enrollments.map((e) => e.student);
  }

  res.status(200).json({
    success: true,
    data: {
      section,
      enrolledCount: students.length,
      students
    }
  });
});

/**
 * POST /api/sections
 * Admin creates a section and assigns a validated Faculty member
 */
const createSection = asyncHandler(async (req, res) => {
  const { name, courseId, facultyId, academicTerm, maxCapacity, room, schedule } = req.body;

  const course = await Course.findById(courseId);
  if (!course || !course.isActive) {
    throw new ApiError(404, 'Valid active course not found for the given courseId.');
  }

  const faculty = await User.findById(facultyId);
  if (!faculty || faculty.role !== 'faculty' || !faculty.isActive) {
    throw new ApiError(400, 'facultyId must reference an active user with the faculty role.');
  }

  const section = await Section.create({
    name,
    course: course._id,
    faculty: faculty._id,
    academicTerm: academicTerm || 'Odd-2026',
    maxCapacity: maxCapacity || 60,
    room: room || 'LH-101',
    schedule: schedule || []
  });

  const populated = await section.populate([
    { path: 'course', select: 'code title department semester' },
    { path: 'faculty', select: 'name email employeeId designation' }
  ]);

  res.status(201).json({
    success: true,
    message: 'Section created and faculty assigned successfully.',
    data: populated
  });
});

/**
 * PATCH /api/sections/:id
 * Admin updates section details or reassigns faculty
 */
const updateSection = asyncHandler(async (req, res) => {
  const section = await Section.findById(req.params.id);
  if (!section) {
    throw new ApiError(404, 'Section not found.');
  }

  if (req.body.facultyId) {
    const faculty = await User.findById(req.body.facultyId);
    if (!faculty || faculty.role !== 'faculty' || !faculty.isActive) {
      throw new ApiError(400, 'Provided facultyId must belong to an active faculty member.');
    }
    section.faculty = faculty._id;
  }

  const updatable = ['name', 'academicTerm', 'maxCapacity', 'room', 'schedule', 'isActive'];
  updatable.forEach((field) => {
    if (req.body[field] !== undefined) {
      section[field] = req.body[field];
    }
  });

  await section.save();
  await section.populate([
    { path: 'course', select: 'code title department semester' },
    { path: 'faculty', select: 'name email employeeId designation' }
  ]);

  res.status(200).json({
    success: true,
    message: 'Section updated successfully.',
    data: section
  });
});

/**
 * DELETE /api/sections/:id
 */
const deleteSection = asyncHandler(async (req, res) => {
  const section = await Section.findById(req.params.id);
  if (!section) {
    throw new ApiError(404, 'Section not found.');
  }

  const enrolled = await Enrollment.countDocuments({ section: section._id, status: 'active' });
  if (enrolled > 0) {
    throw new ApiError(
      400,
      `Cannot delete section '${section.name}' while ${enrolled} student(s) are actively enrolled.`
    );
  }

  await section.deleteOne();
  res.status(200).json({
    success: true,
    message: 'Section deleted successfully.'
  });
});

module.exports = {
  listSections,
  getSectionById,
  createSection,
  updateSection,
  deleteSection
};
