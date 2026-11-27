const mongoose = require('mongoose');

let memoryServer = null;

const connectDB = async () => {
  let uri = process.env.MONGO_URI ? process.env.MONGO_URI.trim() : '';

  if (!uri) {
    // Fallback to local embedded MongoDB instance when external mongod / Atlas URI isn't provided
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({
      binary: { version: '7.0.14' },
      instance: { dbName: 'campus_management_db' }
    });
    uri = memoryServer.getUri();
    console.log(`[Database] Embedded MongoDB 7.0 started at ${uri}`);
  }

  const conn = await mongoose.connect(uri);
  console.log(`[Database] Connected to MongoDB host: ${conn.connection.host}`);
  return { conn, isEmbedded: Boolean(memoryServer) };
};

const disconnectDB = async () => {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
};

module.exports = { connectDB, disconnectDB };
