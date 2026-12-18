const USER_AGENT = 'LinerNotes/0.1 (local music sharing app)';

const LRCLIB = 'https://lrclib.net/api';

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
