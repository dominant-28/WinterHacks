import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || 'ap-south-1' }));
const TABLE = process.env.USERS_TABLE || 'aaji-users';
const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET is missing. Add it to server/.env');

const cookie = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
const week = 7 * 24 * 60 * 60 * 1000;
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

function startSession(res, user, status = 200) {
  const data = { userId: user.userId, name: user.name, email: user.email };
  res.cookie('token', jwt.sign(data, SECRET, { expiresIn: '7d' }), { ...cookie, maxAge: week });
  res.status(status).json({ user: data });
}

// Use this on every private route
export function requireAuth(req, res, next) {
  try {
    req.user = jwt.verify(req.cookies.token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Please log in.' });
  }
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

export const authRouter = Router();

authRouter.post('/signup', limiter, async (req, res) => {
  const name = text(req.body?.name);
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || name.length > 60) return res.status(400).json({ error: 'Enter your name (up to 60 characters).' });
  if (email.length > 200 || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  if (password.length < 8 || Buffer.byteLength(password) > 72) return res.status(400).json({ error: 'Password must be 8 to 72 characters.' });

  const user = {
    email,
    userId: randomUUID(),
    name,
    passwordHash: await bcrypt.hash(password, 12),
    createdAt: new Date().toISOString(),
  };

  try {
    await db.send(new PutCommand({ TableName: TABLE, Item: user, ConditionExpression: 'attribute_not_exists(email)' }));
  } catch (err) {
    if (err.name === 'ConditionalCheckFailedException') return res.status(409).json({ error: 'This email already has an account. Log in instead.' });
    throw err;
  }
  startSession(res, user, 201);
});

authRouter.post('/login', limiter, async (req, res) => {
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });

  const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { email } }));
  if (!Item || !(await bcrypt.compare(password, Item.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is wrong.' });
  }
  startSession(res, Item);
});

authRouter.post('/logout', (req, res) => {
  res.clearCookie('token', cookie).json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const { userId, name, email } = req.user;
  res.json({ user: { userId, name, email } });
});
