'use strict';

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ACCESS_CODE = '0489'; // Change this if you want a different login code.
const SESSION_COOKIE = 'meronotes_session';
const SESSION_SECRET = crypto.randomBytes(32); // Local session signing key; no .env file needed.
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const NOTES_FILE = path.join(DATA_DIR, 'notes.json');
const SUBJECTS = ['IIT', 'Digital Logic', 'Mathematics', 'Physics', 'C Programming'];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(NOTES_FILE)) fs.writeFileSync(NOTES_FILE, '[]', 'utf8');

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.static(path.join(ROOT, 'public'), { etag: true, maxAge: '1h' }));

function readNotes() {
  try {
    const value = JSON.parse(fs.readFileSync(NOTES_FILE, 'utf8'));
    return Array.isArray(value) ? value : [];
  } catch (error) {
    console.error('Could not read notes.json:', error.message);
    return [];
  }
}

function writeNotes(notes) {
  const temporary = `${NOTES_FILE}.tmp`;
  const serialized = JSON.stringify(notes, null, 2);
  // Keep a rolling backup of the previous saved notes before replacing them.
  if (fs.existsSync(NOTES_FILE)) {
    const backupDir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(NOTES_FILE, path.join(backupDir, `notes-${stamp}.json`));
    const backups = fs.readdirSync(backupDir)
      .filter(name => /^notes-.*\.json$/.test(name))
      .sort();
    while (backups.length > 10) {
      const oldest = backups.shift();
      fs.unlinkSync(path.join(backupDir, oldest));
    }
  }
  fs.writeFileSync(temporary, serialized, 'utf8');
  fs.renameSync(temporary, NOTES_FILE);
}

function makeSignature(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function makeSession() {
  const expiry = String(Date.now() + SESSION_SECONDS * 1000);
  return `${expiry}.${makeSignature(expiry)}`;
}

function isAuthenticated(req) {
  const cookieHeader = req.headers.cookie || '';
  const entry = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`));
  if (!entry) return false;
  const token = decodeURIComponent(entry.slice(SESSION_COOKIE.length + 1));
  const [expiry, signature] = token.split('.');
  if (!expiry || !signature || !/^\d+$/.test(expiry) || Number(expiry) < Date.now()) return false;
  const expected = makeSignature(expiry);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireLogin(req, res, next) {
  if (!isAuthenticated(req)) return res.status(401).json({ error: 'Please log in again.' });
  next();
}

const loginAttempts = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginAttempts.get(ip) || { count: 0, start: now, blockedUntil: 0 };
  if (record.blockedUntil > now) {
    return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  }
  const supplied = String(req.body.code || '');
  const expected = Buffer.from(ACCESS_CODE);
  const actual = Buffer.from(supplied);
  const matches = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  if (!matches) {
    if (now - record.start > 10 * 60 * 1000) { record.count = 0; record.start = now; }
    record.count += 1;
    if (record.count >= 7) record.blockedUntil = now + 5 * 60 * 1000;
    loginAttempts.set(ip, record);
    return res.status(401).json({ error: 'Wrong code. Please try again.' });
  }
  loginAttempts.delete(ip);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(makeSession())}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}`);
  res.json({ ok: true, subjects: SUBJECTS });
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
    callback(null, `${crypto.randomUUID()}${extension}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) return callback(new Error('Only PDF, JPG, PNG, GIF, and WEBP files are allowed.'));
    callback(null, true);
  }
});

app.get('/api/notes', requireLogin, (_req, res) => {
  const notes = readNotes().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json({ notes, subjects: SUBJECTS });
});

app.post('/api/notes', requireLogin, (req, res) => {
  upload.single('file')(req, res, (uploadError) => {
    if (uploadError) {
      const status = uploadError.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: uploadError.message || 'Could not upload file.' });
    }
    const question = String(req.body.question || '').trim().slice(0, 20000);
    const answer = String(req.body.answer || '').trim().slice(0, 60000);
    const typedTitle = String(req.body.title || '').trim().slice(0, 140);
    const title = typedTitle || question.replace(/\s+/g, ' ').slice(0, 72);
    const subject = String(req.body.subject || 'IIT');
    if (!question || !answer) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Both the question and the answer are required. The title is optional.' });
    }
    if (!SUBJECTS.includes(subject)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Please choose a valid subject.' });
    }
    const now = new Date().toISOString();
    const note = {
      id: crypto.randomUUID(), title, subject, question, answer,
      file: req.file ? {
        storedName: req.file.filename,
        originalName: path.basename(req.file.originalname).slice(0, 180),
        mimeType: req.file.mimetype,
        size: req.file.size
      } : null,
      createdAt: now, updatedAt: now
    };
    const notes = readNotes();
    notes.push(note);
    writeNotes(notes);
    res.status(201).json({ note });
  });
});

app.put('/api/notes/:id', requireLogin, (req, res) => {
  const notes = readNotes();
  const index = notes.findIndex(note => note.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Note not found.' });
  const question = String(req.body.question || '').trim().slice(0, 20000);
  const answer = String(req.body.answer || '').trim().slice(0, 60000);
  const typedTitle = String(req.body.title || '').trim().slice(0, 140);
  const title = typedTitle || question.replace(/\s+/g, ' ').slice(0, 72);
  const subject = String(req.body.subject || 'IIT');
  if (!question || !answer) return res.status(400).json({ error: 'Both the question and the answer are required. The title is optional.' });
  if (!SUBJECTS.includes(subject)) return res.status(400).json({ error: 'Please choose a valid subject.' });
  notes[index] = {
    ...notes[index], title, subject, question, answer,
    updatedAt: new Date().toISOString()
  };
  writeNotes(notes);
  res.json({ note: notes[index] });
});

app.delete('/api/notes/:id', requireLogin, (req, res) => {
  const notes = readNotes();
  const note = notes.find(item => item.id === req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found.' });
  const remaining = notes.filter(item => item.id !== req.params.id);
  writeNotes(remaining);
  if (note.file && note.file.storedName) {
    const filePath = path.join(UPLOAD_DIR, path.basename(note.file.storedName));
    fs.unlink(filePath, () => {});
  }
  res.json({ ok: true });
});

app.get('/api/files/:filename', requireLogin, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('File not found.');
  const note = readNotes().find(item => item.file && item.file.storedName === filename);
  if (!note) return res.status(404).send('File not found.');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(note.file.originalName)}`);
  res.sendFile(filePath);
});

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'MeroNotes' }));

function getIPv4Addresses() {
  const addresses = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) addresses.push(item.address);
    }
  }
  return [...new Set(addresses)];
}

app.listen(PORT, '0.0.0.0', () => {
  console.log('\n======================================');
  console.log('  MeroNotes is running');
  console.log('======================================');
  console.log(`On this laptop:  http://localhost:${PORT}`);
  const ips = getIPv4Addresses();
  if (ips.length) {
    console.log('On your phone (same Wi-Fi):');
    ips.forEach(ip => console.log(`  http://${ip}:${PORT}`));
  } else {
    console.log(`Phone URL: find this laptop's Wi-Fi IPv4 address, then open http://YOUR-IP:${PORT}`);
  }
  console.log('\nLogin code: 0489');
  console.log('Keep this window open while using MeroNotes.\n');
});
