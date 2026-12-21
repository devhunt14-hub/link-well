import { createApp } from './app.js';

const app = createApp();

if (!process.env.VERCEL) {
  (async () => {
    try {
      const [
        httpMod,
        { env },
        { initializeDatabase },
        { verifyJwt },
        { setSocketServer },
        { startAlarmScheduler },
        { Server: SocketIOServer },
      ] = await Promise.all([
        import('http'),
        import('./config/env.js'),
        import('./db/schema.js'),
        import('./utils/crypto.js'),
        import('./services/realtime.js'),
        import('./services/alarmScheduler.js'),
        import('socket.io'),
      ]);

      await initializeDatabase();
      const server = httpMod.default.createServer(app);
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

      io.on('connection', async (socket) => {
        const userId = socket.data.userId as string;
        if (userId) {
          socket.join(`user:${userId}`);
          try {
            const { execute } = await import('./db/client.js');
            await execute(`UPDATE users SET is_online = 1, last_seen_at = datetime('now') WHERE id = ?`, [userId]);
          } catch {}
          socket.on('disconnect', async () => {
            try {
              const { execute } = await import('./db/client.js');
              await execute(`UPDATE users SET is_online = 0, last_seen_at = datetime('now') WHERE id = ?`, [userId]);
            } catch {}
          });
        }
      });

      setSocketServer(io);
      startAlarmScheduler();

      server.listen(env.PORT, () => {
        console.log(`Lead Note server running on http://localhost:${env.PORT}`);
      });
    } catch (err) {
      console.error('Failed to start Lead Note server:', err);
      process.exit(1);
    }
  })();
}

export default app;
