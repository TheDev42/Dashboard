import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig, saveConfig, publicConfig } from './config.js';
import { fetchAll } from './sources.js';

const app = express();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.json({ ok: true }));

/* Optional basic-auth: set AUTH_USER and AUTH_PASS */
if (process.env.AUTH_USER && process.env.AUTH_PASS) {
  const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
  const same = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));
  app.use((req, res, next) => {
    const [scheme, b64] = (req.headers.authorization || '').split(' ');
    if (scheme === 'Basic' && b64) {
      const decoded = Buffer.from(b64, 'base64').toString();
      const i = decoded.indexOf(':');
      if (i >= 0 && same(decoded.slice(0, i), process.env.AUTH_USER) && same(decoded.slice(i + 1), process.env.AUTH_PASS)) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="Dashboard"').status(401).send('Authentication required');
  });
}

app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.use(express.json({ limit: '1mb' }));

// Layout, refresh interval and the list of apps (API keys are never sent back, only whether one is set)
app.get('/api/config', (_req, res) => res.set('Cache-Control', 'no-store').json(publicConfig(loadConfig())));
app.put('/api/config', (req, res) => res.json(publicConfig(saveConfig(req.body || {}))));

// Every app's figures. Fetched server-side so API keys stay here and the browser needs no CORS.
// ?fresh=1 skips the short cache that stops several screens hitting the apps at once.
app.get('/api/data', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store').json(await fetchAll(loadConfig(), { fresh: req.query.fresh === '1' }));
  } catch (err) { next(err); }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(publicDir, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
app.get('*', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : err.message });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => console.log(`Dashboard listening on :${port}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
