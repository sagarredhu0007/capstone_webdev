const Course = require('../models/Course');
const Section = require('../models/Section');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/courses
 * Supports pagination, department/semester filtering, and search
 */
const listCourses = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.department) {
    filter.department = new RegExp(`^${req.query.department}$`, 'i');
  }
  if (req.query.semester) {
    filter.semester = Number(req.query.semester);
  }
  if (req.query.isActive !== undefined) {
    filter.isActive = req.query.isActive === 'true';
  }
  if (req.query.search) {
    const regex = new RegExp(req.query.search.trim(), 'i');
    filter.$or = [{ code: regex }, { title: regex }, { description: regex }];
  }

  const [courses, total] = await Promise.all([
    Course.find(filter)
      .populate('createdBy', 'name email')
      .sort({ semester: 1, code: 1 })
      .skip(skip)
      .limit(limit),
    Course.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    pagination: {
      page,
      limit,
      totalRecords: total,
      totalPages: Math.ceil(total / limit) || 1
    },
    data: courses
  });
});

/**
 * GET /api/courses/:id
 * Returns course details plus active sections with assigned faculty
 */
const getCourseById = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id).populate('createdBy', 'name email');
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const sections = await Section.find({ course: course._id })
    .populate('faculty', 'name email employeeId designation department')
    .sort({ name: 1 });

  res.status(200).json({
    success: true,
    data: {
      course,
      sections
    }
  });
});

/**
 * POST /api/courses
 * Admin creates a new academic course
 */
const createCourse = asyncHandler(async (req, res) => {
  const { code, title, description, department, credits, semester, minAttendancePercent } = req.body;

  const existing = await Course.findOne({ code: code.toUpperCase().trim() });
  if (existing) {
    throw new ApiError(409, `Course with code '${code.toUpperCase()}' already exists.`);
  }

  const course = await Course.create({
    code,
    title,
    description,
    department,
    credits,
    semester,
    minAttendancePercent: minAttendancePercent || Number(process.env.DEFAULT_ATTENDANCE_THRESHOLD) || 75,
    createdBy: req.user._id
  });

  res.status(201).json({
    success: true,
    message: 'Course created successfully.',
    data: course
  });
});

/**
 * PATCH /api/courses/:id
 * Admin (or assigned faculty updating description only) updates course metadata
 */
const updateCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  if (req.user.role === 'faculty') {
    // Verify faculty teaches a section of this course and allow only syllabus description edits
    const teachesCourse = await Section.exists({ course: course._id, faculty: req.user._id });
    if (!teachesCourse) {
      throw new ApiError(403, 'You can only update course details for courses assigned to you.');
    }
    if (req.body.description === undefined) {
      throw new ApiError(403, 'Faculty members may only update the course description field.');
    }
    course.description = req.body.description;
    await course.save();
  } else {
    Object.assign(course, req.body);
    await course.save();
  }

  res.status(200).json({
    success: true,
    message: 'Course updated successfully.',
    data: course
  });
});

/**
 * DELETE /api/courses/:id
 * Admin deletes a course if no active enrollments exist
 */
const deleteCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const activeEnrollments = await Enrollment.countDocuments({
    course: course._id,
    status: 'active'
  });

  if (activeEnrollments > 0) {
    throw new ApiError(
      400,
      `Cannot delete course '${course.code}' because ${activeEnrollments} student(s) are currently enrolled.`
    );
  }

  await Section.deleteMany({ course: course._id });
  await course.deleteOne();

  res.status(200).json({
    success: true,
    message: `Course '${course.code}' and its empty sections were deleted.`
  });
});

module.exports = {
  listCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse
};
