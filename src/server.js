require('dotenv').config();
const http = require('http');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { initSocket } = require('./socket');
const { seedCampusData } = require('./utils/seedData');
const User = require('./models/User');

// Ensure EventEmitter listeners are registered at startup
require('./events/campusEvents');

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
  try {
    const { isEmbedded } = await connectDB();

    // Auto-seed sample campus dataset if DB is empty and AUTO_SEED_DEMO=true (or embedded DB)
    const existingUsers = await User.countDocuments();
    if (existingUsers === 0 && (isEmbedded || process.env.AUTO_SEED_DEMO === 'true')) {
      console.log('[Seed] Empty database detected — populating realistic university sample data...');
      await seedCampusData({ clearExisting: false });
      console.log('[Seed] Sample accounts ready (Admin, 3 Faculty, 6 Students, 4 Courses, 5 Sections).');
    }

    const server = http.createServer(app);
    initSocket(server);

    // Bind to 0.0.0.0 so both local clients and proxied preview hosts can reach the server
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`\n=============================================================`);
      console.log(` University Campus Management System running on port ${PORT}`);
      console.log(` REST API Base   : http://0.0.0.0:${PORT}/api`);
      console.log(` Socket.IO Ready : ws://0.0.0.0:${PORT}`);
      console.log(`=============================================================\n`);
    });

    const gracefulShutdown = async (signal) => {
      console.log(`\n[Process] Received ${signal}. Closing HTTP server & MongoDB connection...`);
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  } catch (err) {
    console.error('[Fatal] Failed to start server:', err);
    process.exit(1);
  }
};

startServer();
