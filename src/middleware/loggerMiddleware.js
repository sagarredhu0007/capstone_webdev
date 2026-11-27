const fs = require('fs');
const path = require('path');

const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logFilePath = path.join(logsDir, 'api-requests.log');

/**
 * Custom request logger demonstrating Node.js core `fs` & `path` modules alongside process timing
 */
const requestLogger = (req, res, next) => {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const userTag = req.user ? `${req.user.role}:${req.user.email}` : 'anonymous';
    const line = `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs.toFixed(1)}ms) [${userTag}]\n`;

    fs.appendFile(logFilePath, line, (err) => {
      if (err && process.env.NODE_ENV !== 'test') {
        console.error('[Logger] Failed writing request log:', err.message);
      }
    });
  });

  next();
};

module.exports = requestLogger;
