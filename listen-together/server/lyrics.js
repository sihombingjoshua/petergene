const USER_AGENT = 'LinerNotes/0.1 (local music sharing app)';

const LRCLIB = 'https://lrclib.net/api';
const UNISON = 'https://unison.betterlyrics.org/lyrics';
const NETEASE = 'https://music.163.com';

function score(candidate, duration) {
  let s = 0;
  if (candidate.syncedLyrics) s += 4;
  else if (candidate.plainLyrics) s += 1;
  if (duration && candidate.duration) {
    const diff = Math.abs(candidate.duration - duration);
    if (diff < 2) s += 4;
    else if (diff < 6) s += 2;
    else if (diff > 20) s -= 2;
  }
  if (candidate.instrumental) s -= 3;
  return s;
}

async function request(path) {
  const res = await fetch(`${LRCLIB}${path}`, {
    headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLib ${res.status}`);
  return res.json();
}

export async function searchLyrics({ title, artist, album, duration, query }) {
  let list = [];
  if (query) {
    list = (await request(`/search?q=${encodeURIComponent(query)}`)) || [];
  } else if (title) {
    const params = new URLSearchParams({ track_name: title });
    if (artist) params.set('artist_name', artist);
    if (album) params.set('album_name', album);
    list = (await request(`/search?${params}`)) || [];
    if (!list.length && artist) {
      list = (await request(`/search?q=${encodeURIComponent(`${artist} ${title}`)}`)) || [];
    }
  }

  const best = list
    .map((item) => ({ item, s: score(item, duration) }))
    .sort((a, b) => b.s - a.s)[0];

  if (!best || best.s <= 0) return null;
  const item = best.item;
  return {
    source: 'LRCLib',
    lrc: item.syncedLyrics || null,
    plain: item.plainLyrics || null,
    trackName: item.trackName,
    artistName: item.artistName,
    albumName: item.albumName || null,
    duration: item.duration || null,
    instrumental: !!item.instrumental
  };
}

export async function searchUnison({ title, artist, duration, videoId }) {
  if (!title || !artist) return null;
  const params = new URLSearchParams({ song: title, artist });
  if (duration) params.set('duration', String(Math.round(duration)));
  if (videoId) params.set('v', videoId);

  const res = await fetch(`${UNISON}?${params}`, {
    headers: { 'User-Agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!res || !res.ok) return null;

  const body = await res.json().catch(() => null);
  const data = body?.data;
  if (!body?.success || !data?.lyrics) return null;
  if (data.format !== 'ttml' && data.format !== 'lrc') return null;

  return {
    source: 'Unison',
    lrc: data.lyrics,
    plain: null,
    trackName: data.song || null,
    artistName: data.artist || null,
    albumName: data.album || null,
    duration: duration || null,
    wordTimed: data.format === 'ttml' ? /<span[^>]*\bbegin\s*=/i.test(data.lyrics) : data.syncType === 'richsync'
  };
}

function norm(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function baseTitle(title) {
  return String(title || '').replace(/\s*[([][^)\]]*[)\]]/g, '').trim();
}

async function neteaseJson(path, params) {
  const url = new URL(path, NETEASE);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', referer: NETEASE },
    signal: AbortSignal.timeout(8000)
  }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.json().catch(() => null);
}

function neteaseScore(song, { title, artist, duration }) {
  const wanted = norm(title);
  const base = norm(baseTitle(title));
  const name = norm(song.name);
  let s = 0;
  if (name && (name === wanted || name === base)) s += 3;
  else if (name && base && (name.includes(base) || base.includes(name))) s += 1.5;

  const artists = (song.ar || song.artists || []).map((a) => norm(a.name));
  const who = norm(artist);
  if (who && artists.some((a) => a && (a === who || a.includes(who) || who.includes(a)))) s += 3;

  if (duration && song.dt) {
    const diff = Math.abs(song.dt / 1000 - duration);
    if (diff < 2) s += 3;
    else if (diff < 6) s += 1;
    else if (diff > 15) s -= 3;
  }
  return s;
}

const CREDIT_TAGS = [
  '作词', '作詞', '作曲', '词曲', '詞曲', '编曲', '編曲', '制作人', '製作人', '监制', '監製',
  '和声', '和聲', '混音', '母带', '母帶', '录音', '錄音', '出品', '发行', '發行', '统筹', '統籌',
  '策划', '策劃', '吉他', '贝斯', '键盘', '弦乐', '演唱', '原唱', '翻唱', '版权', '词', '詞', '曲',
  'producedby', 'writtenby', 'composer', 'lyricist', 'arranger', 'mixing', 'mastering',
  'guitar', 'bass', 'drums', 'producer', 'vocal'
];

function plainText(line) {
  return line
    .replace(/\[\d+,\d+\]/g, '')
    .replace(/\((\d+),(\d+)(,\d+)?\)/g, '')
    .replace(/\[[\d:.]+\]/g, '');
}

function isCredit(line) {
  const text = plainText(line).trim();
  if (!text) return false;
  if (text.includes('纯音乐，请欣赏')) return true;
  const index = text.search(/[:：]/);
  if (index < 0) return false;
  const label = text.slice(0, index).toLowerCase().replace(/\s+/g, '');
  if (label.includes('版权')) return true;
  return CREDIT_TAGS.some((tag) => label.includes(tag));
}

function stripCredits(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => !isCredit(line))
    .join('\n');
}

export async function searchNetease({ title, artist, duration }) {
  if (!title || !artist) return null;
  const found = await neteaseJson('/api/cloudsearch/pc', {
    s: `${baseTitle(title) || title} ${artist}`,
    type: 1,
    limit: 10
  });
  const songs = found?.result?.songs || [];
  const best = songs
    .map((song) => ({ song, s: neteaseScore(song, { title, artist, duration }) }))
    .sort((a, b) => b.s - a.s)[0];
  if (!best || best.s <= 0) return null;

  const song = best.song;
  const lyrics = await neteaseJson('/api/song/lyric/v1', { id: song.id, lv: -1, tv: -1, rv: -1, yv: -1 });
  if (!lyrics) return null;

  const yrc = stripCredits(
    String(lyrics.yrc?.lyric || '')
      .split(/\r?\n/)
      .filter((line) => /^\[\d+,\d+\]/.test(line.trim()))
      .join('\n')
  );
  const lrc = stripCredits(String(lyrics.lrc?.lyric || ''));
  const text = yrc || lrc;
  if (!text.trim()) return null;

  return {
    source: 'NetEase',
    lrc: text,
    plain: null,
    trackName: song.name || null,
    artistName: (song.ar || song.artists || []).map((a) => a.name).join(', ') || null,
    albumName: song.al?.name || song.album?.name || null,
    duration: song.dt ? Math.round(song.dt / 1000) : null,
    wordTimed: !!yrc
  };
}

export async function findLyrics({ title, artist, album, duration, videoId, query }) {
  const [lrclib, unison, netease] = await Promise.all([
    searchLyrics({ title, artist, album, duration, query }).catch(() => null),
    query ? Promise.resolve(null) : searchUnison({ title, artist, duration, videoId }).catch(() => null),
    query ? Promise.resolve(null) : searchNetease({ title, artist, duration }).catch(() => null)
  ]);

  if (unison?.wordTimed) return unison;
  if (netease?.wordTimed) return netease;
  if (lrclib?.lrc) return lrclib;
  return unison || netease || lrclib;
}
