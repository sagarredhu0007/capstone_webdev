const mongoose = require('mongoose');

const scheduleSlotSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      required: true
    },
    startTime: { type: String, required: true }, // e.g., "09:30"
    endTime: { type: String, required: true },   // e.g., "10:30"
    room: { type: String, trim: true }
  },
  { _id: false }
);

const sectionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Section name is required (e.g., Sec-A)'],
      trim: true,
      uppercase: true
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: [true, 'Course reference is required']
    },
    faculty: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned faculty reference is required']
    },
    academicTerm: {
      type: String,
      required: [true, 'Academic term is required (e.g., Odd-2026)'],
      trim: true,
      default: 'Odd-2026'
    },
    maxCapacity: {
      type: Number,
      default: 60,
      min: [5, 'Section capacity must be at least 5'],
      max: [300, 'Section capacity cannot exceed 300']
    },
    room: {
      type: String,
      trim: true,
      default: 'LH-101'
    },
    schedule: {
      type: [scheduleSlotSchema],
      default: []
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

// Prevent creating duplicate section names for the same course in the same academic term
sectionSchema.index({ course: 1, name: 1, academicTerm: 1 }, { unique: true });
sectionSchema.index({ faculty: 1, academicTerm: 1 });

module.exports = mongoose.model('Section', sectionSchema);
