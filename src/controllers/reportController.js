const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Enrollment = require('../models/Enrollment');
const Section = require('../models/Section');
const User = require('../models/User');
const Course = require('../models/Course');
const Announcement = require('../models/Announcement');
const { toCsv } = require('../utils/csvGenerator');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/reports/low-attendance?threshold=75&courseId=...
 * AGGREGATION PIPELINE #1:
 * Computes subject-wise attendance percentage per student and filters students below configurable threshold.
 */
const getLowAttendanceReport = asyncHandler(async (req, res) => {
  const threshold = Number(req.query.threshold) || Number(process.env.DEFAULT_ATTENDANCE_THRESHOLD) || 75;
  const matchStage = {};

  if (req.query.courseId) {
    matchStage.course = new mongoose.Types.ObjectId(req.query.courseId);
  }
  if (req.query.sectionId) {
    matchStage.section = new mongoose.Types.ObjectId(req.query.sectionId);
  }

  // Restrict Faculty to their own sections if they request reports
  if (req.user.role === 'faculty') {
    const facultySections = await Section.find({ faculty: req.user._id }).select('_id');
    const secIds = facultySections.map((s) => s._id);
    if (matchStage.section) {
      const allowed = secIds.some((id) => String(id) === String(matchStage.section));
      if (!allowed) {
        throw new ApiError(403, 'Faculty may only generate attendance reports for assigned sections.');
      }
    } else {
      matchStage.section = { $in: secIds };
    }
  }

  const shortageList = await Attendance.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: {
          student: '$student',
          course: '$course',
          section: '$section'
        },
        totalSessions: { $sum: 1 },
        attendedSessions: {
          $sum: {
            $cond: [{ $in: ['$status', ['present', 'late', 'excused']] }, 1, 0]
          }
        },
        absentSessions: {
          $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] }
        }
      }
    },
    {
      $addFields: {
        attendancePercentage: {
          $round: [
            { $multiply: [{ $divide: ['$attendedSessions', '$totalSessions'] }, 100] },
            2
          ]
        }
      }
    },
    {
      $match: {
        attendancePercentage: { $lt: threshold }
      }
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id.student',
        foreignField: '_id',
        as: 'student'
      }
    },
    { $unwind: '$student' },
    {
      $lookup: {
        from: 'courses',
        localField: '_id.course',
        foreignField: '_id',
        as: 'course'
      }
    },
    { $unwind: '$course' },
    {
      $lookup: {
        from: 'sections',
        localField: '_id.section',
        foreignField: '_id',
        as: 'section'
      }
    },
    { $unwind: '$section' },
    {
      $project: {
        _id: 0,
        studentId: '$student._id',
        studentName: '$student.name',
        rollNumber: '$student.rollNumber',
        email: '$student.email',
        department: '$student.department',
        courseCode: '$course.code',
        courseTitle: '$course.title',
        sectionName: '$section.name',
        totalSessions: 1,
        attendedSessions: 1,
        absentSessions: 1,
        attendancePercentage: 1,
        shortfallPercent: {
          $round: [{ $subtract: [threshold, '$attendancePercentage'] }, 2]
        }
      }
    },
    { $sort: { attendancePercentage: 1, rollNumber: 1 } }
  ]);

  res.status(200).json({
    success: true,
    thresholdApplied: threshold,
    count: shortageList.length,
    data: shortageList
  });
});

/**
 * GET /api/reports/enrollment-summary
 * AGGREGATION PIPELINE #2:
 * Generates course-wise and section-wise enrollment counts, capacity utilization %, and faculty workload summary.
 */
const getEnrollmentSummaryReport = asyncHandler(async (req, res) => {
  const sectionBreakdown = await Section.aggregate([
    { $match: { isActive: true } },
    {
      $lookup: {
        from: 'enrollments',
        let: { secId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$section', '$$secId'] }, { $eq: ['$status', 'active'] }]
              }
            }
          }
        ],
        as: 'activeEnrollments'
      }
    },
    {
      $lookup: {
        from: 'courses',
        localField: 'course',
        foreignField: '_id',
        as: 'courseInfo'
      }
    },
    { $unwind: '$courseInfo' },
    {
      $lookup: {
        from: 'users',
        localField: 'faculty',
        foreignField: '_id',
        as: 'facultyInfo'
      }
    },
    { $unwind: '$facultyInfo' },
    {
      $addFields: {
        enrolledStudents: { $size: '$activeEnrollments' },
        utilizationPercent: {
          $round: [
            {
              $multiply: [
                { $divide: [{ $size: '$activeEnrollments' }, '$maxCapacity'] },
                100
              ]
            },
            1
          ]
        }
      }
    },
    {
      $project: {
        _id: 0,
        sectionId: '$_id',
        sectionName: '$name',
        academicTerm: '$academicTerm',
        room: '$room',
        courseId: '$courseInfo._id',
        courseCode: '$courseInfo.code',
        courseTitle: '$courseInfo.title',
        department: '$courseInfo.department',
        facultyName: '$facultyInfo.name',
        facultyEmployeeId: '$facultyInfo.employeeId',
        enrolledStudents: 1,
        maxCapacity: 1,
        availableSeats: { $subtract: ['$maxCapacity', '$enrolledStudents'] },
        utilizationPercent: 1
      }
    },
    { $sort: { courseCode: 1, sectionName: 1 } }
  ]);

  // Roll up course-level totals via second aggregation on Enrollment
  const courseTotals = await Enrollment.aggregate([
    { $match: { status: 'active' } },
    {
      $group: {
        _id: '$course',
        totalEnrolled: { $sum: 1 },
        distinctSections: { $addToSet: '$section' }
      }
    },
    {
      $lookup: {
        from: 'courses',
        localField: '_id',
        foreignField: '_id',
        as: 'course'
      }
    },
    { $unwind: '$course' },
    {
      $project: {
        _id: 0,
        courseCode: '$course.code',
        courseTitle: '$course.title',
        department: '$course.department',
        credits: '$course.credits',
        activeSectionsCount: { $size: '$distinctSections' },
        totalEnrolled: 1
      }
    },
    { $sort: { totalEnrolled: -1 } }
  ]);

  res.status(200).json({
    success: true,
    data: {
      courseTotals,
      sectionBreakdown
    }
  });
});

/**
 * GET /api/reports/attendance-summary
 * AGGREGATION PIPELINE #3:
 * Subject-wise overall attendance health across the university or assigned sections
 */
const getSubjectAttendanceSummary = asyncHandler(async (req, res) => {
  const match = {};
  if (req.user.role === 'faculty') {
    const sections = await Section.find({ faculty: req.user._id }).select('_id');
    match.section = { $in: sections.map((s) => s._id) };
  }

  const summary = await Attendance.aggregate([
    { $match: match },
    {
      $group: {
        _id: { course: '$course', section: '$section' },
        totalRecords: { $sum: 1 },
        distinctSessions: { $addToSet: { date: '$sessionDate', num: '$sessionNumber' } },
        presentRecords: {
          $sum: { $cond: [{ $in: ['$status', ['present', 'late', 'excused']] }, 1, 0] }
        },
        absentRecords: {
          $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] }
        }
      }
    },
    {
      $lookup: {
        from: 'courses',
        localField: '_id.course',
        foreignField: '_id',
        as: 'course'
      }
    },
    { $unwind: '$course' },
    {
      $lookup: {
        from: 'sections',
        localField: '_id.section',
        foreignField: '_id',
        as: 'section'
      }
    },
    { $unwind: '$section' },
    {
      $project: {
        _id: 0,
        courseCode: '$course.code',
        courseTitle: '$course.title',
        sectionName: '$section.name',
        sessionsConducted: { $size: '$distinctSessions' },
        totalAttendanceEntries: '$totalRecords',
        presentEntries: '$presentRecords',
        absentEntries: '$absentRecords',
        averageAttendancePercent: {
          $round: [
            { $multiply: [{ $divide: ['$presentRecords', '$totalRecords'] }, 100] },
            2
          ]
        }
      }
    },
    { $sort: { courseCode: 1, sectionName: 1 } }
  ]);

  res.status(200).json({
    success: true,
    count: summary.length,
    data: summary
  });
});

/**
 * GET /api/reports/attendance/export-csv
 * Advanced Feature: Downloadable CSV report of student-wise subject attendance
 */
const exportAttendanceCsv = asyncHandler(async (req, res) => {
  const match = {};
  if (req.query.courseId) {
    match.course = new mongoose.Types.ObjectId(req.query.courseId);
  }
  if (req.query.sectionId) {
    match.section = new mongoose.Types.ObjectId(req.query.sectionId);
  }
  if (req.user.role === 'faculty') {
    const mySections = await Section.find({ faculty: req.user._id }).select('_id');
    const allowedIds = mySections.map((s) => s._id);
    match.section = match.section ? match.section : { $in: allowedIds };
  }

  const rows = await Attendance.aggregate([
    { $match: match },
    {
      $group: {
        _id: { student: '$student', course: '$course', section: '$section' },
        totalClasses: { $sum: 1 },
        classesAttended: {
          $sum: { $cond: [{ $in: ['$status', ['present', 'late', 'excused']] }, 1, 0] }
        }
      }
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id.student',
        foreignField: '_id',
        as: 'student'
      }
    },
    { $unwind: '$student' },
    {
      $lookup: {
        from: 'courses',
        localField: '_id.course',
        foreignField: '_id',
        as: 'course'
      }
    },
    { $unwind: '$course' },
    {
      $lookup: {
        from: 'sections',
        localField: '_id.section',
        foreignField: '_id',
        as: 'section'
      }
    },
    { $unwind: '$section' },
    {
      $project: {
        rollNumber: '$student.rollNumber',
        studentName: '$student.name',
        email: '$student.email',
        department: '$student.department',
        courseCode: '$course.code',
        courseTitle: '$course.title',
        sectionName: '$section.name',
        totalClasses: 1,
        classesAttended: 1,
        attendancePercent: {
          $round: [
            { $multiply: [{ $divide: ['$classesAttended', '$totalClasses'] }, 100] },
            2
          ]
        }
      }
    },
    { $sort: { courseCode: 1, sectionName: 1, rollNumber: 1 } }
  ]);

  const headers = [
    { key: 'rollNumber', label: 'Roll Number' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'email', label: 'Email' },
    { key: 'department', label: 'Department' },
    { key: 'courseCode', label: 'Course Code' },
    { key: 'courseTitle', label: 'Course Title' },
    { key: 'sectionName', label: 'Section' },
    { key: 'totalClasses', label: 'Total Classes' },
    { key: 'classesAttended', label: 'Classes Attended' },
    { key: 'attendancePercent', label: 'Attendance (%)' }
  ];

  const csvContent = toCsv(headers, rows);
  const fileName = `attendance_report_${new Date().toISOString().slice(0, 10)}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.status(200).send(csvContent);
});

/**
 * GET /api/reports/overview
 * Quick top-level counts for dashboard KPIs
 */
const getDashboardOverview = asyncHandler(async (req, res) => {
  const [studentsCount, facultyCount, coursesCount, sectionsCount, enrollmentsCount, announcementsCount] =
    await Promise.all([
      User.countDocuments({ role: 'student', isActive: true }),
      User.countDocuments({ role: 'faculty', isActive: true }),
      Course.countDocuments({ isActive: true }),
      Section.countDocuments({ isActive: true }),
      Enrollment.countDocuments({ status: 'active' }),
      Announcement.countDocuments()
    ]);

  res.status(200).json({
    success: true,
    data: {
      studentsCount,
      facultyCount,
      coursesCount,
      sectionsCount,
      enrollmentsCount,
      announcementsCount
    }
  });
});

module.exports = {
  getLowAttendanceReport,
  getEnrollmentSummaryReport,
  getSubjectAttendanceSummary,
  exportAttendanceCsv,
  getDashboardOverview
};
