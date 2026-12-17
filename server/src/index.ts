import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initializeDatabase } from './db/schema.js';
import { verifyJwt } from './utils/crypto.js';
import { setSocketServer } from './services/realtime.js';
import { startAlarmScheduler } from './services/alarmScheduler.js';

const app = createApp();
let dbInitPromise: Promise<void> | null = null;

function ensureDb() {
  if (!dbInitPromise) {
    dbInitPromise = initializeDatabase();
  }
  return dbInitPromise;
}

// Ensure database is initialized on serverless cold starts
app.use(async (_req, _res, next) => {
  try {
    await ensureDb();
    next();
  } catch (err) {
    next(err);
  }
});

if (!process.env.VERCEL) {
  ensureDb()
    .then(() => {
      const server = http.createServer(app);
      const io = new SocketIOServer(server, {
        cors: {
          origin: env.CLIENT_URL,
          credentials: true,
        },
      });

      io.use((socket, next) => {
        try {
          const token = socket.handshake.auth?.token as string | undefined;
          if (!token) return next(new Error('Unauthorized'));
          const decoded = verifyJwt(token);
          socket.data.userId = decoded.userId;
          next();
        } catch {
          next(new Error('Unauthorized'));
        }
      });

      io.on('connection', (socket) => {
        const userId = socket.data.userId as string;
        if (userId) {
          socket.join(`user:${userId}`);
        }
      });

      setSocketServer(io);
      startAlarmScheduler();

      server.listen(env.PORT, () => {
        console.log(`LinkWell server running on http://localhost:${env.PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start LinkWell server:', err);
      process.exit(1);
    });
}

export default app;
