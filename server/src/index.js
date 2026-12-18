import express from 'express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { authRouter } from './auth.js';
import { recipesRouter } from './recipes.js';

const app = express();
const port = process.env.PORT || 4000;

app.set('trust proxy', 1); // behind CloudFront
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/recipes', recipesRouter);

// Unknown API routes return JSON, not the React page
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// In production, serve the built React app
const dist = path.join(import.meta.dirname, '../../client/dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*splat}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' });
});

app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
