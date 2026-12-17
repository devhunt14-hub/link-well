let cachedApp: any = null;

export default async function handler(req: any, res: any) {
  try {
    if (!cachedApp) {
      const { createApp } = await import('../server/dist/app.js');
      cachedApp = createApp();
    }
    return cachedApp(req, res);
  } catch (err: any) {
    console.error('API handler error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err?.message || 'Server initialization failed',
        code: err?.code,
        stack: err?.stack?.split('\n').slice(0, 6),
      })
    );
  }
}
