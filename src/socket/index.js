const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const Section = require('../models/Section');

let ioInstance = null;

/**
 * Initializes Socket.IO server with JWT handshake verification and automatic room subscriptions
 */
const initSocket = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  // Authenticate every incoming WebSocket connection using the same JWT Access Secret
  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : null);

      if (!token) {
        return next(new Error('Authentication error: JWT access token missing in socket handshake'));
      }

      const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      const user = await User.findById(decoded.id);
      if (!user || !user.isActive) {
        return next(new Error('Authentication error: User invalid or inactive'));
      }

      socket.user = user;
      next();
    } catch (err) {
      next(new Error('Authentication error: Invalid or expired JWT token'));
    }
  });

  ioInstance.on('connection', async (socket) => {
    const user = socket.user;
    const joinedRooms = ['university', `user:${user._id}`, `role:${user.role}`];

    // Join global university channel, personal room, and role channel
    joinedRooms.forEach((room) => socket.join(room));

    // Automatically subscribe students to their enrolled course & section rooms
    if (user.role === 'student') {
      const enrollments = await Enrollment.find({ student: user._id, status: 'active' }).select(
        'course section'
      );
      enrollments.forEach((enr) => {
        const cRoom = `course:${enr.course}`;
        const sRoom = `section:${enr.section}`;
        socket.join(cRoom);
        socket.join(sRoom);
        joinedRooms.push(cRoom, sRoom);
      });
    }

    // Automatically subscribe faculty to the courses & sections they teach
    if (user.role === 'faculty') {
      const assignedSections = await Section.find({ faculty: user._id, isActive: true }).select(
        '_id course'
      );
      assignedSections.forEach((sec) => {
        const cRoom = `course:${sec.course}`;
        const sRoom = `section:${sec._id}`;
        socket.join(cRoom);
        socket.join(sRoom);
        joinedRooms.push(cRoom, sRoom);
      });
    }

    socket.emit('socket:connected', {
      message: `Connected to Campus Real-Time Stream as ${user.name} (${user.role})`,
      userId: user._id,
      role: user.role,
      rooms: [...new Set(joinedRooms)]
    });

    socket.on('ping:server', (cb) => {
      if (typeof cb === 'function') {
        cb({ status: 'ok', serverTime: new Date().toISOString() });
      }
    });
  });

  return ioInstance;
};

const getIO = () => ioInstance;

module.exports = { initSocket, getIO };
