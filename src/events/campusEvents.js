const EventEmitter = require('events');
const Notification = require('../models/Notification');
const Enrollment = require('../models/Enrollment');
const { getIO } = require('../socket');

/**
 * Decoupled internal domain event bus built on Node.js core EventEmitter (Unit 4 requirement).
 * Keeps HTTP controllers clean and fast while side-effects (persisting notifications,
 * broadcasting Socket.IO events, evaluating low-attendance warnings) run asynchronously.
 */
class CampusEventBus extends EventEmitter {}

const campusEvents = new CampusEventBus();

// 1. Listener: Broadcast & persist newly created announcements
campusEvents.on('announcement:published', async ({ announcement }) => {
  try {
    const io = getIO();
    const payload = {
      id: announcement._id,
      title: announcement.title,
      content: announcement.content,
      scope: announcement.scope,
      priority: announcement.priority,
      targetCourse: announcement.targetCourse,
      targetSection: announcement.targetSection,
      author: announcement.author,
      createdAt: announcement.createdAt
    };

    if (io) {
      if (announcement.scope === 'university') {
        io.to('university').emit('announcement:new', payload);
      } else if (announcement.scope === 'course' && announcement.targetCourse) {
        const courseId = announcement.targetCourse._id || announcement.targetCourse;
        io.to(`course:${courseId}`).emit('announcement:new', payload);
        io.to('role:admin').emit('announcement:new', payload);
      } else if (announcement.scope === 'section' && announcement.targetSection) {
        const sectionId = announcement.targetSection._id || announcement.targetSection;
        io.to(`section:${sectionId}`).emit('announcement:new', payload);
        io.to('role:admin').emit('announcement:new', payload);
      }
    }

    // Create persistent notification records for enrolled students if scoped to a course/section
    if (announcement.scope === 'course' || announcement.scope === 'section') {
      const filter =
        announcement.scope === 'course'
          ? { course: announcement.targetCourse._id || announcement.targetCourse, status: 'active' }
          : { section: announcement.targetSection._id || announcement.targetSection, status: 'active' };

      const enrollments = await Enrollment.find(filter).select('student');
      if (enrollments.length > 0) {
        const docs = enrollments.map((e) => ({
          recipient: e.student,
          type: 'ANNOUNCEMENT',
          title: `New ${announcement.scope} notice: ${announcement.title}`,
          message: announcement.content.slice(0, 180),
          metadata: { announcementId: announcement._id, scope: announcement.scope }
        }));
        await Notification.insertMany(docs);
      }
    }
  } catch (err) {
    console.error('[EventBus] Error handling announcement:published ->', err.message);
  }
});

// 2. Listener: Real-time attendance updates & automated low-attendance alert check
campusEvents.on('attendance:marked', async ({ records, course, section, sessionDate }) => {
  try {
    const io = getIO();

    for (const item of records) {
      // Push live attendance status to that specific student's private Socket.IO room
      if (io) {
        io.to(`user:${item.student}`).emit('attendance:updated', {
          courseId: course._id,
          courseCode: course.code,
          courseTitle: course.title,
          sectionName: section.name,
          sessionDate,
          status: item.status,
          percentage: item.currentPercentage
        });
      }

      // Automated Low-Attendance Alert when percentage drops below course threshold (after >= 3 sessions)
      const threshold = course.minAttendancePercent || Number(process.env.DEFAULT_ATTENDANCE_THRESHOLD) || 75;
      if (item.totalSessions >= 3 && item.currentPercentage < threshold) {
        const alertMsg = `Your attendance in ${course.code} (${course.title}) is ${item.currentPercentage}%, below the required ${threshold}%.`;

        await Notification.create({
          recipient: item.student,
          type: 'LOW_ATTENDANCE_ALERT',
          title: `Low Attendance Warning: ${course.code}`,
          message: alertMsg,
          metadata: {
            courseId: course._id,
            courseCode: course.code,
            percentage: item.currentPercentage,
            threshold
          }
        });

        if (io) {
          io.to(`user:${item.student}`).emit('attendance:low-alert', {
            courseCode: course.code,
            courseTitle: course.title,
            percentage: item.currentPercentage,
            threshold,
            message: alertMsg
          });
        }
      }
    }
  } catch (err) {
    console.error('[EventBus] Error handling attendance:marked ->', err.message);
  }
});

// 3. Listener: Student enrollment confirmation event
campusEvents.on('enrollment:created', async ({ studentId, course, section }) => {
  try {
    await Notification.create({
      recipient: studentId,
      type: 'ENROLLMENT',
      title: `Enrolled in ${course.code}`,
      message: `You have been enrolled in ${course.code} - ${course.title} (${section.name}).`,
      metadata: { courseId: course._id, sectionId: section._id }
    });

    const io = getIO();
    if (io) {
      io.to(`user:${studentId}`).emit('enrollment:confirmed', {
        courseCode: course.code,
        courseTitle: course.title,
        sectionName: section.name
      });
    }
  } catch (err) {
    console.error('[EventBus] Error handling enrollment:created ->', err.message);
  }
});

module.exports = campusEvents;
