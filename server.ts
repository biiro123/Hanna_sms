import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { attachChatWebSocketServer } from './server/chatWs.ts';
import { createApiRouter } from './server/routes.ts';
import { getDb } from './server/db.ts';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  // Initialize SQLite database and sample Ugandan primary school dataset
  getDb();

  app.use(express.json({ limit: '10mb' }));
  app.use('/api', createApiRouter());

  // Serve live uploaded/replaced school images with priority before Vite or dist static bundles
  const liveWebsiteMediaDir = path.resolve(process.cwd(), 'data', 'uploads', 'website_media');
  fs.mkdirSync(liveWebsiteMediaDir, { recursive: true });
  fs.mkdirSync(path.join(liveWebsiteMediaDir, 'staff'), { recursive: true });
  fs.mkdirSync(path.join(liveWebsiteMediaDir, 'students'), { recursive: true });
  app.use('/assets/images', express.static(liveWebsiteMediaDir, { maxAge: 0 }));
  app.use('/assets/images', express.static(path.resolve(process.cwd(), 'public', 'assets', 'images'), { maxAge: 0 }));
  app.use('/assets/aistudio', express.static(path.resolve(process.cwd(), 'public', 'assets', 'aistudio'), { maxAge: 0 }));

  // Attach real-time WebSocket server for Staff & Parent chat on /ws/chat
  attachChatWebSocketServer(httpServer);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HANNA SMS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HANNA SMS server:', err);
  process.exit(1);
});
