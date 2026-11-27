const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Course code is required'],
      unique: true,
      uppercase: true,
      trim: true
    },
    title: {
      type: String,
      required: [true, 'Course title is required'],
      trim: true,
      maxlength: [120, 'Course title cannot exceed 120 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters']
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true
    },
    credits: {
      type: Number,
      required: [true, 'Course credits are required'],
      min: [1, 'Minimum credit value is 1'],
      max: [6, 'Maximum credit value is 6']
    },
    semester: {
      type: Number,
      required: [true, 'Target semester is required'],
      min: 1,
      max: 10
    },
    minAttendancePercent: {
      type: Number,
      default: () => Number(process.env.DEFAULT_ATTENDANCE_THRESHOLD) || 75,
      min: 50,
      max: 100
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  {
    timestamps: true
  }
);

courseSchema.index({ department: 1, semester: 1 });
courseSchema.index({ title: 'text', code: 'text', description: 'text' });

module.exports = mongoose.model('Course', courseSchema);
