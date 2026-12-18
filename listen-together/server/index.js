import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

import express from 'express';
import multer from 'multer';
import { parseFile } from 'music-metadata';

import { createStore, newId } from './store.js';
import { findLyrics } from './lyrics.js';
import { createRooms } from './rooms.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, '..', 'data');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT, '..', 'uploads');
const COVER_DIR = path.join(UPLOAD_DIR, 'covers');
const WEB_DIST = path.join(ROOT, '..', 'web', 'dist');
const PORT = Number(process.env.PORT) || 8790;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(COVER_DIR, { recursive: true });

const store = createStore(DATA_DIR);
const app = express();
const server = http.createServer(app);
const rooms = createRooms(server);

app.use(express.json({ limit: '2mb' }));

const AUDIO_MIME = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  opus: 'audio/ogg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  webm: 'audio/webm',
  wav: 'audio/wav',
  flac: 'audio/flac'
};
const COVER_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${newId(12)}${path.extname(file.originalname).toLowerCase()}`)
  }),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(1);
    if (file.fieldname === 'audio' && AUDIO_MIME[ext]) return cb(null, true);
    if (file.fieldname === 'lrc' && (ext === 'lrc' || ext === 'txt')) return cb(null, true);
    cb(new Error(`Format tidak didukung: ${file.originalname}`));
  }
});

function youtubeId(input) {
  try {
    const url = new URL(String(input).trim());
    if (url.hostname === 'youtu.be') return url.pathname.split('/')[1] || null;
    if (url.pathname.startsWith('/shorts/')) return url.pathname.split('/')[2] || null;
    if (url.pathname.startsWith('/embed/')) return url.pathname.split('/')[2] || null;
    return url.searchParams.get('v');
  } catch {
    return null;
  }
}

function cleanArtist(name) {
  return String(name || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();
}

function cleanTitle(title) {
  return String(title || '')
    .replace(/\s*[([][^)\]]*(official|lyrics?|audio|video|visualizer|remaster|live)[^)\]]*[)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchYoutubeMeta(id) {
  const res = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`,
    { headers: { 'User-Agent': 'LinerNotes/0.1' } }
  );
  if (!res.ok) throw new Error('Video tidak ditemukan');
  return res.json();
}

async function saveYoutubeCover(id, songId) {
  try {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
    if (!res.ok) return null;
    const name = `${songId}.jpg`;
    fs.writeFileSync(path.join(COVER_DIR, name), Buffer.from(await res.arrayBuffer()));
    return name;
  } catch {
    return null;
  }
}

function attachLyrics(song, lyrics) {
  if (!lyrics) return song;
  return store.update(song.id, {
    lyrics: {
      source: lyrics.source,
      lrc: lyrics.lrc,
      plain: lyrics.plain,
      matchedTitle: lyrics.trackName || null,
      matchedArtist: lyrics.artistName || null,
      updatedAt: new Date().toISOString()
    }
  });
}

async function autoLyrics(song) {
  try {
    const lyrics = await findLyrics({
      title: cleanTitle(song.title),
      artist: song.artist,
      duration: song.duration,
      videoId: song.ytId
    });
    return attachLyrics(song, lyrics);
  } catch (err) {
    console.warn('lyrics lookup failed:', err.message);
    return song;
  }
}

function publicSong(song) {
  const { file, ...rest } = song;
  return { ...rest, hasFile: !!file };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/songs', (_req, res) => {
  res.json(store.recent(24).map(publicSong));
});

app.get('/api/songs/:id', (req, res) => {
  const song = store.find(req.params.id);
  if (!song) return res.status(404).json({ error: 'Lagu tidak ditemukan' });
  res.json(publicSong(song));
});

app.post('/api/songs/youtube', async (req, res, next) => {
  try {
    const id = youtubeId(req.body?.url);
    if (!id) return res.status(400).json({ error: 'Link YouTube tidak valid' });
    const existing = store.all().find((s) => s.kind === 'youtube' && s.ytId === id);
    if (existing) return res.json(publicSong(existing));

    const meta = await fetchYoutubeMeta(id);
    const songId = newId(10);
    let song = store.insert({
      id: songId,
      kind: 'youtube',
      ytId: id,
      title: meta.title || 'Tanpa judul',
      artist: cleanArtist(meta.author_name),
      album: null,
      duration: null,
      cover: await saveYoutubeCover(id, songId),
      lyrics: null,
      createdAt: new Date().toISOString()
    });
    song = await autoLyrics(song);
    res.status(201).json(publicSong(song));
  } catch (err) {
    next(err);
  }
});

app.post('/api/songs/upload', upload.fields([{ name: 'audio', maxCount: 1 }, { name: 'lrc', maxCount: 1 }]), async (req, res, next) => {
  try {
    const audio = req.files?.audio?.[0];
    if (!audio) return res.status(400).json({ error: 'File audio wajib diunggah' });

    let title = (req.body.title || '').trim();
    let artist = (req.body.artist || '').trim();
    let album = null;
    let duration = null;
    let cover = null;

    let meta = null;
    try {
      meta = await parseFile(path.join(UPLOAD_DIR, audio.filename), { duration: true });
    } catch {
      meta = null;
    }
    if (meta) {
      title ||= meta.common.title?.trim() || '';
      artist ||= meta.common.artist?.trim() || '';
      album = meta.common.album || null;
      duration = meta.format?.duration ? Math.round(meta.format.duration) : null;
      const pic = meta.common.picture?.[0];
      if (pic) {
        const ext = (pic.format || 'image/jpeg').split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
        cover = `${newId(10)}.${ext}`;
        fs.writeFileSync(path.join(COVER_DIR, cover), pic.data);
      }
    }

    const base = path.basename(audio.originalname, path.extname(audio.originalname));
    title ||= base;
    artist ||= 'Artis tidak diketahui';

    let song = store.insert({
      id: newId(10),
      kind: 'upload',
      ytId: null,
      file: audio.filename,
      mime: AUDIO_MIME[path.extname(audio.filename).slice(1)] || 'application/octet-stream',
      title,
      artist,
      album,
      duration,
      cover,
      lyrics: null,
      createdAt: new Date().toISOString()
    });

    if (req.files?.lrc?.[0]) {
      const raw = fs.readFileSync(req.files.lrc[0].path, 'utf8');
      fs.rmSync(req.files.lrc[0].path, { force: true });
      song = store.update(song.id, {
        lyrics: { source: 'Manual', lrc: raw, plain: raw, matchedTitle: null, matchedArtist: null, updatedAt: new Date().toISOString() }
      });
    } else {
      song = await autoLyrics(song);
    }
    res.status(201).json(publicSong(song));
  } catch (err) {
    next(err);
  }
});

app.post('/api/songs/:id/lyrics', async (req, res, next) => {
  try {
    const song = store.find(req.params.id);
    if (!song) return res.status(404).json({ error: 'Lagu tidak ditemukan' });
    const { query, lrc, plain } = req.body || {};

    if (typeof lrc === 'string' && lrc.trim()) {
      const updated = store.update(song.id, {
        lyrics: { source: 'Manual', lrc, plain: plain || lrc, matchedTitle: null, matchedArtist: null, updatedAt: new Date().toISOString() }
      });
      return res.json(publicSong(updated));
    }

    const lyrics = await findLyrics({
      title: song.title,
      artist: song.artist,
      duration: song.duration,
      videoId: song.ytId,
      query: query?.trim() || undefined
    });
    if (!lyrics) return res.status(404).json({ error: 'Lirik tidak ditemukan di LRCLib' });
    res.json(publicSong(attachLyrics(song, lyrics)));
  } catch (err) {
    next(err);
  }
});

app.get('/api/stream/:id', (req, res) => {
  const song = store.find(req.params.id);
  if (!song?.file) return res.status(404).json({ error: 'File tidak ditemukan' });
  const file = path.join(UPLOAD_DIR, song.file);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'File hilang' });

  const stat = fs.statSync(file);
  const type = song.mime || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    let start = match?.[1] ? Number(match[1]) : 0;
    let end = match?.[2] ? Number(match[2]) : stat.size - 1;
    if (start >= stat.size) {
      res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    end = Math.min(end, stat.size - 1);
    res.status(206).set({
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': type
    });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.set({ 'Content-Length': stat.size, 'Content-Type': type, 'Accept-Ranges': 'bytes' });
    fs.createReadStream(file).pipe(res);
  }
});

app.get('/api/cover/:id', (req, res) => {
  const song = store.find(req.params.id);
  if (!song?.cover) return res.status(404).end();
  const file = path.join(COVER_DIR, song.cover);
  if (!fs.existsSync(file)) return res.status(404).end();
  const ext = path.extname(file).slice(1).toLowerCase();
  res.set({ 'Content-Type': COVER_MIME[ext] || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
  fs.createReadStream(file).pipe(res);
});

app.post('/api/rooms', (req, res) => {
  const song = store.find(req.body?.songId);
  if (!song) return res.status(404).json({ error: 'Lagu tidak ditemukan' });
  res.status(201).json(rooms.createRoom(song.id));
});

app.get('/api/rooms/:code', (req, res) => {
  const room = rooms.getRoom(String(req.params.code).toUpperCase());
  if (!room) return res.status(404).json({ error: 'Room tidak ditemukan' });
  res.json({ code: room.code, members: room.members.size, songId: room.state.songId });
});

if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Terjadi kesalahan' });
});

server.listen(PORT, () => {
  console.log(`listen-together server on http://localhost:${PORT}`);
});
