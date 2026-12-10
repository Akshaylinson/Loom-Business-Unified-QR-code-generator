import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_PUBLIC_ORIGIN } from './src/shared/constants';
import { createLoomApp, type AppRuntimeEnv } from './worker/src/app';
import { GitHubStorageAdapter } from './worker/src/githubAdapter';
import { LocalFilesystemStorageAdapter } from './server/localAdapter';
import { LocalSqliteD1 } from './server/localSqliteD1';

const PORT = 3000;
const ROOT_DIR = process.cwd();

// Keep in-memory fallback session secret per process when SESSION_SECRET env is unset
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const analyticsDb = new LocalSqliteD1(
    path.resolve(ROOT_DIR, 'admin-data/.local-d1.sqlite'),
    path.resolve(ROOT_DIR, 'worker/migrations/0001_analytics.sql'),
  );

  const githubToken = process.env.GITHUB_ACCESS_TOKEN || '';
  const githubOwner = process.env.GITHUB_OWNER || '';
  const githubRepo = process.env.GITHUB_REPOSITORY || '';
  const useGitHub = Boolean(githubToken && githubOwner && githubRepo && process.env.LOOM_USE_GITHUB === 'true');

  const storage = useGitHub
    ? new GitHubStorageAdapter({
        token: githubToken,
        owner: githubOwner,
        repo: githubRepo,
        productionBranch: process.env.PRODUCTION_BRANCH || 'main',
        draftBranch: process.env.DRAFT_BRANCH || 'loom-drafts',
        publicOrigin: process.env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN,
        cfAccountId: process.env.CF_ACCOUNT_ID,
        cfPagesProject: process.env.CF_PAGES_PROJECT,
        cfApiToken: process.env.CF_API_TOKEN,
      })
    : new LocalFilesystemStorageAdapter(ROOT_DIR);

  const runtimeEnv: AppRuntimeEnv = {
    storage,
    analyticsDb,
    sessionSecret: process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET,
    adminUsername: process.env.ADMIN_USERNAME || 'admin',
    adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || null,
    publicOrigin: process.env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN,
    productionBranch: process.env.PRODUCTION_BRANCH || 'main',
    draftBranch: process.env.DRAFT_BRANCH || 'loom-drafts',
    analyticsEnabled: process.env.ANALYTICS_ENABLED !== 'false',
    githubConfigured: Boolean(githubToken && githubOwner && githubRepo),
    cloudflarePagesConfigured: Boolean(process.env.CF_ACCOUNT_ID && process.env.CF_PAGES_PROJECT && process.env.CF_API_TOKEN),
  };

  const honoApp = createLoomApp(() => runtimeEnv);

  // Forward /api/v1/* requests to shared Hono Worker app
  app.use('/api/v1', async (req, res, next) => {
    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || `localhost:${PORT}`;
      const fullUrl = `${protocol}://${host}${req.originalUrl}`;

      const chunks: Buffer[] = [];
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        await new Promise<void>((resolve, reject) => {
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          req.on('end', () => resolve());
          req.on('error', reject);
        });
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      const webReq = new Request(fullUrl, {
        method: req.method,
        headers,
        body: req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined,
      });

      const webRes = await honoApp.fetch(webReq);
      res.status(webRes.status);
      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'set-cookie') {
          res.appendHeader('Set-Cookie', value);
        } else {
          res.setHeader(key, value);
        }
      });

      const buf = Buffer.from(await webRes.arrayBuffer());
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  // Never fall back to SPA HTML for missing /businesses/*.json or /assets/*
  app.get('/businesses/:file', (req, res, next) => {
    const file = req.params.file;
    if (!/^[0-9a-f-]{36}\.json$/.test(file)) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const target = path.resolve(ROOT_DIR, 'public/businesses', file);
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
      res.sendFile(target);
      return;
    }
    if (process.env.NODE_ENV === 'production') {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(404).json({ error: 'Not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Loom server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Loom server:', err);
  process.exit(1);
});
