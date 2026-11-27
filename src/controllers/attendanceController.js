const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Section = require('../models/Section');
const Enrollment = require('../models/Enrollment');
const campusEvents = require('../events/campusEvents');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Helper: Computes attended count & attendance % for a student in a course
 * ('present' and 'late' count as attended; 'excused' is excluded from denominator or counted gracefully)
 */
const computeStudentCourseStats = async (studentId, courseId) => {
  const records = await Attendance.find({ student: studentId, course: courseId }).select('status');
  const totalSessions = records.length;
  const classesAttended = records.filter((r) =>
    ['present', 'late', 'excused'].includes(r.status)
  ).length;
  const percentage =
    totalSessions === 0 ? 100 : Number(((classesAttended / totalSessions) * 100).toFixed(2));
  return { totalSessions, classesAttended, currentPercentage: percentage };
};

/**
 * POST /api/attendance/mark
 * Authorized Faculty (or Admin) marks attendance for a section on a sessionDate
 */
const markAttendance = asyncHandler(async (req, res) => {
  const { sectionId, sessionDate, sessionNumber = 1, topicCovered, records } = req.body;

  const section = await Section.findById(sectionId).populate('course');
  if (!section || !section.isActive) {
    throw new ApiError(404, 'Active section not found.');
  }

  // Business Rule: Faculty must not mark attendance for a course/section not assigned to them
  if (
    req.user.role === 'faculty' &&
    String(section.faculty) !== String(req.user._id)
  ) {
    throw new ApiError(
      403,
      `Forbidden: You are not the assigned faculty instructor for ${section.course.code} (${section.name}).`
    );
  }

  // Verify every student in `records` is actively enrolled in this section
  const activeEnrollments = await Enrollment.find({
    section: section._id,
    status: 'active'
  }).select('student');

  const enrolledSet = new Set(activeEnrollments.map((e) => String(e.student)));
  for (const item of records) {
    if (!enrolledSet.has(String(item.studentId))) {
      throw new ApiError(
        400,
        `Student ID '${item.studentId}' is not actively enrolled in section ${section.name}.`
      );
    }
  }

  // Check if attendance for any of these students already exists for this date + sessionNumber
  const studentIds = records.map((r) => r.studentId);
  const duplicates = await Attendance.findOne({
    course: section.course._id,
    sessionDate,
    sessionNumber,
    student: { $in: studentIds }
  });

  if (duplicates) {
    throw new ApiError(
      409,
      `Attendance has already been recorded for ${section.course.code} (${section.name}) on ${sessionDate} (Session #${sessionNumber}). Use PATCH /api/attendance/:id to correct individual entries with an audit reason.`
    );
  }

  const docsToInsert = records.map((item) => ({
    course: section.course._id,
    section: section._id,
    student: item.studentId,
    sessionDate,
    sessionNumber,
    topicCovered: topicCovered || '',
    status: item.status,
    remarks: item.remarks || '',
    markedBy: req.user._id
  }));

  const inserted = await Attendance.insertMany(docsToInsert);

  // Compute updated percentages for EventEmitter low-attendance checks & live Socket.IO alerts
  const eventPayloadRecords = await Promise.all(
    inserted.map(async (doc) => {
      const stats = await computeStudentCourseStats(doc.student, section.course._id);
      return {
        student: doc.student,
        status: doc.status,
        ...stats
      };
    })
  );

  campusEvents.emit('attendance:marked', {
    records: eventPayloadRecords,
    course: section.course,
    section,
    sessionDate
  });

  res.status(201).json({
    success: true,
    message: `Attendance marked for ${inserted.length} student(s) on ${sessionDate}.`,
    count: inserted.length,
    data: inserted
  });
});

/**
 * PATCH /api/attendance/:id
 * Allows authorized Faculty (within edit window) or Admin to correct an attendance entry,
 * appending an immutable entry to `auditTrail`.
 */
const correctAttendance = asyncHandler(async (req, res) => {
  const { status, reason, remarks } = req.body;

  const record = await Attendance.findById(req.params.id)
    .populate('course', 'code title minAttendancePercent')
    .populate('section', 'name faculty');

  if (!record) {
    throw new ApiError(404, 'Attendance record not found.');
  }

  // Verify faculty ownership
  if (
    req.user.role === 'faculty' &&
    String(record.section.faculty) !== String(req.user._id)
  ) {
    throw new ApiError(
      403,
      'Forbidden: You can only modify attendance records for sections assigned to you.'
    );
  }

  // Enforce edit window rule for faculty (Admin can override anytime)
  const editWindowHours = Number(process.env.ATTENDANCE_EDIT_WINDOW_HOURS) || 48;
  if (req.user.role === 'faculty') {
    const hoursElapsed = (Date.now() - new Date(record.createdAt).getTime()) / (1000 * 60 * 60);
    if (hoursElapsed > editWindowHours) {
      throw new ApiError(
        403,
        `Attendance correction window (${editWindowHours} hours) has expired. Contact an Administrator.`
      );
    }
  }

  if (record.status === status && remarks === undefined) {
    throw new ApiError(400, `Attendance status is already '${status}'.`);
  }

  const previousStatus = record.status;
  record.auditTrail.push({
    previousStatus,
    newStatus: status,
    changedBy: req.user._id,
    reason,
    changedAt: new Date()
  });

  record.status = status;
  if (remarks !== undefined) {
    record.remarks = remarks;
  }

  await record.save();

  const stats = await computeStudentCourseStats(record.student, record.course._id);
  campusEvents.emit('attendance:marked', {
    records: [
      {
        student: record.student,
        status: record.status,
        ...stats
      }
    ],
    course: record.course,
    section: record.section,
    sessionDate: record.sessionDate
  });

  res.status(200).json({
    success: true,
    message: 'Attendance corrected and audit trail updated.',
    data: record
  });
});

/**
 * GET /api/attendance/my
 * Student views their own attendance records & subject-wise percentages (supports courseId/date filters)
 */
const getMyAttendance = asyncHandler(async (req, res) => {
  const targetStudentId =
    req.user.role === 'student' ? req.user._id : req.query.studentId || req.user._id;

  // Enforce student privacy rule: A student must never view another student's attendance
  if (
    req.user.role === 'student' &&
    req.query.studentId &&
    String(req.query.studentId) !== String(req.user._id)
  ) {
    throw new ApiError(403, "Students are not permitted to view another student's private attendance.");
  }

  const filter = { student: new mongoose.Types.ObjectId(targetStudentId) };
  if (req.query.courseId) {
    filter.course = new mongoose.Types.ObjectId(req.query.courseId);
  }
  if (req.query.fromDate || req.query.toDate) {
    filter.sessionDate = {};
    if (req.query.fromDate) filter.sessionDate.$gte = req.query.fromDate;
    if (req.query.toDate) filter.sessionDate.$lte = req.query.toDate;
  }

  // Aggregation pipeline for subject-wise summary of this student
  const subjectSummaries = await Attendance.aggregate([
    { $match: { student: new mongoose.Types.ObjectId(targetStudentId) } },
    {
      $group: {
        _id: '$course',
        totalClasses: { $sum: 1 },
        classesAttended: {
          $sum: {
            $cond: [{ $in: ['$status', ['present', 'late', 'excused']] }, 1, 0]
          }
        },
        presentCount: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
        absentCount: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        lateCount: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } }
      }
    },
    {
      $lookup: {
        from: 'courses',
        localField: '_id',
        foreignField: '_id',
        as: 'courseInfo'
      }
    },
    { $unwind: '$courseInfo' },
    {
      $project: {
        _id: 0,
        courseId: '$courseInfo._id',
        courseCode: '$courseInfo.code',
        courseTitle: '$courseInfo.title',
        minRequiredPercent: '$courseInfo.minAttendancePercent',
        totalClasses: 1,
        classesAttended: 1,
        presentCount: 1,
        absentCount: 1,
        lateCount: 1,
        attendancePercentage: {
          $round: [
            {
              $cond: [
                { $eq: ['$totalClasses', 0] },
                100,
                { $multiply: [{ $divide: ['$classesAttended', '$totalClasses'] }, 100] }
              ]
            },
            2
          ]
        }
      }
    },
    {
      $addFields: {
        isShortage: { $lt: ['$attendancePercentage', '$minRequiredPercent'] }
      }
    },
    { $sort: { courseCode: 1 } }
  ]);

  const history = await Attendance.find(filter)
    .populate('course', 'code title')
    .populate('section', 'name')
    .populate('markedBy', 'name')
    .sort({ sessionDate: -1, sessionNumber: -1 })
    .limit(100);

  res.status(200).json({
    success: true,
    data: {
      subjectSummaries,
      recentRecords: history
    }
  });
});

/**
 * GET /api/attendance/section/:sectionId
 * Faculty (assigned) or Admin views attendance sheet for a section (optionally filtered by sessionDate)
 */
const getSectionAttendance = asyncHandler(async (req, res) => {
  const section = await Section.findById(req.params.sectionId).populate('course', 'code title');
  if (!section) {
    throw new ApiError(404, 'Section not found.');
  }

  if (
    req.user.role === 'faculty' &&
    String(section.faculty) !== String(req.user._id)
  ) {
    throw new ApiError(403, 'You may only inspect attendance sheets for sections assigned to you.');
  }

  const query = { section: section._id };
  if (req.query.sessionDate) {
    query.sessionDate = req.query.sessionDate;
  }

  const records = await Attendance.find(query)
    .populate('student', 'name email rollNumber semester')
    .populate('markedBy', 'name email')
    .populate('auditTrail.changedBy', 'name role')
    .sort({ sessionDate: -1, 'student.rollNumber': 1 });

  res.status(200).json({
    success: true,
    section: {
      id: section._id,
      name: section.name,
      course: section.course
    },
    count: records.length,
    data: records
  });
});

module.exports = {
  markAttendance,
  correctAttendance,
  getMyAttendance,
  getSectionAttendance
};
