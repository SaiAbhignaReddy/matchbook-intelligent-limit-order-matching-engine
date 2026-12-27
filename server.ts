import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import dotenv from 'dotenv';
import { OrderService } from './src/engine/services/OrderService/OrderService';
import { attachWebSocketHub } from './src/server/ws/wsHub';
import { createApiRouter } from './src/server/routes/apiRoutes';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Independent DSA engine service seeded with a compact sample book
  const orderService = new OrderService();
  orderService.loadSampleBook();

  const server = http.createServer(app);
  const wsHub = attachWebSocketHub(server, () => orderService.getSnapshot());

  // Mount REST API
  app.use('/api', createApiRouter(orderService, wsHub));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MatchBook server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start MatchBook server:', err);
  process.exit(1);
});
