import fs from 'node:fs';
import path from 'node:path';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export function newId(len = 10) {
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

export function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'db.json');

  let data = { songs: [] };
  if (fs.existsSync(file)) {
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      data = { songs: [] };
    }
  }
  if (!Array.isArray(data.songs)) data.songs = [];

  function persist() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  return {
    all() {
      return data.songs;
    },
    find(id) {
      return data.songs.find((s) => s.id === id) || null;
    },
    insert(song) {
      data.songs.unshift(song);
      persist();
      return song;
    },
    update(id, patch) {
      const song = this.find(id);
      if (!song) return null;
      Object.assign(song, patch);
      persist();
      return song;
    },
    recent(limit = 20) {
      return data.songs.slice(0, limit);
    }
  };
}
