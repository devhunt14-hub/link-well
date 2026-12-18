let cachedApp: any = null;

async function getApp() {
  if (!cachedApp) {
    const { createApp } = await import('./app.js');
    cachedApp = createApp();
  }
  return cachedApp;
}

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
        app,
      ] = await Promise.all([
        import('http'),
        import('./config/env.js'),
        import('./db/schema.js'),
        import('./utils/crypto.js'),
        import('./services/realtime.js'),
        import('./services/alarmScheduler.js'),
        import('socket.io'),
        getApp(),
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
        console.log(`LinkWell server running on http://localhost:${env.PORT}`);
      });
    } catch (err) {
      console.error('Failed to start LinkWell server:', err);
      process.exit(1);
    }
  })();
}

export default async function handler(req: any, res: any) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err: any) {
    console.error('Vercel handler boot error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err?.message || 'Server boot error',
        code: err?.code,
        stack: err?.stack?.split('\n').slice(0, 6),
      })
    );
  }
}
