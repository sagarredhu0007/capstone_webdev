const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Announcement title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters']
    },
    content: {
      type: String,
      required: [true, 'Announcement body is required'],
      trim: true,
      maxlength: [3000, 'Announcement content cannot exceed 3000 characters']
    },
    scope: {
      type: String,
      enum: {
        values: ['university', 'course', 'section'],
        message: 'Scope must be university, course, or section'
      },
      default: 'university'
    },
    priority: {
      type: String,
      enum: ['normal', 'important', 'urgent'],
      default: 'normal'
    },
    targetCourse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null
    },
    targetSection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      default: null
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    isPinned: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

announcementSchema.index({ scope: 1, createdAt: -1 });
announcementSchema.index({ targetCourse: 1, createdAt: -1 });
announcementSchema.index({ targetSection: 1, createdAt: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);
