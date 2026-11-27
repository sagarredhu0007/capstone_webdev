const mongoose = require('mongoose');

const auditHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: ['present', 'absent', 'late', 'excused'],
      required: true
    },
    newStatus: {
      type: String,
      enum: ['present', 'absent', 'late', 'excused'],
      required: true
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    changedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: [true, 'Course reference is required']
    },
    section: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: [true, 'Section reference is required']
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Student reference is required']
    },
    sessionDate: {
      // Stored as normalized YYYY-MM-DD string to guarantee clean per-day uniqueness across timezones
      type: String,
      required: [true, 'Class session date (YYYY-MM-DD) is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'sessionDate must follow YYYY-MM-DD format']
    },
    sessionNumber: {
      // Allows multiple lectures on the same day if needed (default 1)
      type: Number,
      default: 1,
      min: 1,
      max: 6
    },
    topicCovered: {
      type: String,
      trim: true,
      maxlength: 200
    },
    status: {
      type: String,
      enum: {
        values: ['present', 'absent', 'late', 'excused'],
        message: 'Status must be present, absent, late, or excused'
      },
      required: true
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 250
    },
    auditTrail: {
      type: [auditHistorySchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

// Business Rule: Attendance records cannot be duplicated for the same student, course, date and session
attendanceSchema.index(
  { student: 1, course: 1, sessionDate: 1, sessionNumber: 1 },
  { unique: true }
);
attendanceSchema.index({ section: 1, sessionDate: -1 });
attendanceSchema.index({ course: 1, status: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
