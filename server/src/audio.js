import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { requireAuth } from './auth.js';

const run = promisify(execFile);
const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
const BUCKET = process.env.AUDIO_BUCKET;
const MAX_MB = Number(process.env.MAX_AUDIO_MB) || 20;
const MAX_SECONDS = Number(process.env.MAX_AUDIO_SECONDS) || 300;

const upload = multer({ dest: tmpdir(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } }).single('audio');

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user.userId,
  message: { error: 'Too many uploads. Try again in an hour.' },
});

function receive(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooBig ? 413 : 400).json({ error: tooBig ? `The file must be under ${MAX_MB} MB.` : 'Upload failed. Try again.' });
  });
}

// Converts any supported recording to mono MP3 and returns its length in seconds
async function toMp3(input, output) {
  await run('ffmpeg', [
    '-nostdin', '-v', 'error',
    '-protocol_whitelist', 'file',
    '-format_whitelist', 'mp3,mov,wav,ogg,matroska,aac,flac,amr',
    '-i', input,
    '-vn', '-ac', '1', '-ar', '44100', '-b:a', '96k',
    '-t', String(MAX_SECONDS + 1),
    output,
  ], { timeout: 60000 });
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', output]);
  return Number(stdout);
}

export const audioRouter = Router();

audioRouter.post('/', requireAuth, limiter, receive, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose or record some audio first.' });
  const input = req.file.path;
  const output = `${input}.mp3`;

  try {
    const language = req.body.language;
    if (!['mr-IN', 'hi-IN'].includes(language)) return res.status(400).json({ error: 'Choose Marathi or Hindi.' });

    let seconds;
    try {
      seconds = await toMp3(input, output);
    } catch (err) {
      console.error(err.message);
      return res.status(400).json({ error: 'Could not read this audio. Try MP3, M4A, WAV or a new recording.' });
    }
    if (!(seconds >= 1)) return res.status(400).json({ error: 'The recording is too short.' });
    if (seconds > MAX_SECONDS + 0.5) return res.status(400).json({ error: `Audio must be ${MAX_SECONDS / 60} minutes or less.` });

    const id = randomUUID();
    const key = `recordings/${req.user.userId}/${id}.mp3`;
    await s3.send(new PutObjectCommand({
      Bucket: BUCKET, Key: key, Body: await readFile(output), ContentType: 'audio/mpeg', Metadata: { language },
    }));
    const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 900 });
    res.status(201).json({ id, url, seconds: Math.round(seconds) });
  } finally {
    await Promise.all([rm(input, { force: true }), rm(output, { force: true })]);
  }
});
