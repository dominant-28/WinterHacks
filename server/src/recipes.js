import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { TranscribeClient, StartTranscriptionJobCommand, GetTranscriptionJobCommand } from '@aws-sdk/client-transcribe';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { requireAuth } from './auth.js';
import { buildSegments } from './segments.js';

const run = promisify(execFile);
const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
const region = process.env.AWS_REGION || 'ap-south-1';
const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const transcribe = new TranscribeClient({ region });
const TABLE = process.env.RECIPES_TABLE || 'aaji-recipes';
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

export const recipesRouter = Router();

// Moves a recipe to a new state, but only if it is still transcribing (safe if two requests arrive together)
async function move(item, status, fields = {}) {
  const names = { '#s': 'status' };
  const values = { ':s': status, ':t': 'transcribing' };
  const sets = ['#s = :s'];
  Object.entries(fields).forEach(([k, v], i) => { names[`#f${i}`] = k; values[`:f${i}`] = v; sets.push(`#f${i} = :f${i}`); });
  try {
    await db.send(new UpdateCommand({
      TableName: TABLE, Key: { recipeId: item.recipeId },
      UpdateExpression: `SET ${sets.join(', ')}`, ConditionExpression: '#s = :t',
      ExpressionAttributeNames: names, ExpressionAttributeValues: values,
    }));
  } catch (err) {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
  }
  const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { recipeId: item.recipeId } }));
  return Item;
}

async function checkTranscription(item) {
  const { TranscriptionJob: job } = await transcribe.send(new GetTranscriptionJobCommand({ TranscriptionJobName: item.recipeId }));
  if (job.TranscriptionJobStatus === 'FAILED') {
    console.error('Transcribe failed:', job.FailureReason);
    return move(item, 'failed', { error: 'The speech could not be transcribed. Try a clearer recording.' });
  }
  if (job.TranscriptionJobStatus !== 'COMPLETED') return item;

  const file = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: item.transcriptKey }));
  const data = JSON.parse(await file.Body.transformToString());
  const segments = buildSegments(data.results?.items ?? []);
  if (!segments.length) return move(item, 'failed', { error: 'No speech was found in this recording.' });
  return move(item, 'transcribed', { segments });
}

async function present(item) {
  const audioUrl = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: item.audioKey }), { expiresIn: 900 });
  return {
    id: item.recipeId, status: item.status, language: item.language, seconds: item.seconds,
    segments: item.segments ?? [], error: item.error ?? null, createdAt: item.createdAt, audioUrl,
  };
}

recipesRouter.post('/', requireAuth, limiter, receive, async (req, res) => {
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

    const recipeId = randomUUID();
    const audioKey = `recordings/${req.user.userId}/${recipeId}.mp3`;
    const transcriptKey = `transcripts/${req.user.userId}/${recipeId}.json`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: audioKey, Body: await readFile(output), ContentType: 'audio/mpeg' }));

    const item = {
      recipeId, ownerId: req.user.userId, status: 'transcribing', language,
      audioKey, transcriptKey, seconds: Math.round(seconds), createdAt: new Date().toISOString(),
    };
    await db.send(new PutCommand({ TableName: TABLE, Item: item }));

    try {
      await transcribe.send(new StartTranscriptionJobCommand({
        TranscriptionJobName: recipeId, LanguageCode: language, MediaFormat: 'mp3',
        Media: { MediaFileUri: `s3://${BUCKET}/${audioKey}` }, OutputBucketName: BUCKET, OutputKey: transcriptKey,
      }));
    } catch (err) {
      console.error(err);
      await move(item, 'failed', { error: 'Could not start transcription.' });
      return res.status(502).json({ error: 'Could not start transcription. Try again.' });
    }
    res.status(201).json({ id: recipeId });
  } finally {
    await Promise.all([rm(input, { force: true }), rm(output, { force: true })]);
  }
});

recipesRouter.get('/:id', requireAuth, async (req, res) => {
  const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { recipeId: req.params.id } }));
  if (!Item || Item.ownerId !== req.user.userId) return res.status(404).json({ error: 'Recipe not found.' });
  res.json({ recipe: await present(Item.status === 'transcribing' ? await checkTranscription(Item) : Item) });
});
