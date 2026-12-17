import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';

const app = express();
const port = process.env.PORT || 4000;

app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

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

app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
