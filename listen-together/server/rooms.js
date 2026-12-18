import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_QUEUE = 100;

function newCode() {
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

function newUid() {
  return crypto.randomBytes(6).toString('hex');
}

export function createRooms(httpServer, { songSummary = (id) => ({ id }) } = {}) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, url));
  });

  function queuePayload(room) {
    return {
      t: 'queue',
      queue: room.queue.map((item) => ({ uid: item.uid, ...songSummary(item.songId) })),
      currentUid: room.currentUid,
      songId: room.state.songId
    };
  }

  function currentIndex(room) {
    return room.queue.findIndex((item) => item.uid === room.currentUid);
  }

  function setCurrent(room, uid, { play = false } = {}) {
    const item = room.queue.find((entry) => entry.uid === uid);
    if (!item) return;
    room.currentUid = item.uid;
    room.state = {
      songId: item.songId,
      position: 0,
      playing: play,
      at: Date.now()
    };
    broadcast(room, queuePayload(room));
    broadcast(room, { t: 'state', ...room.state });
  }

  function advance(room, delta) {
    const index = currentIndex(room);
    if (index < 0) return;
    const next = index + delta;
    if (next < 0 || next >= room.queue.length) return;
    setCurrent(room, room.queue[next].uid, { play: true });
  }

  function createRoom(songId) {
    let code = newCode();
    while (rooms.has(code)) code = newCode();
    const entry = { uid: newUid(), songId };
    const room = {
      code,
      hostToken: crypto.randomBytes(12).toString('hex'),
      members: new Set(),
      host: null,
      state: { songId, position: 0, playing: false, at: Date.now() },
      queue: [entry],
      currentUid: entry.uid,
      emptySince: Date.now()
    };
    rooms.set(code, room);
    return { code, hostToken: room.hostToken };
  }

  function getRoom(code) {
    return rooms.get(code) || null;
  }

  function send(ws, msg) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  function broadcast(room, msg, except) {
    for (const member of room.members) {
      if (member !== except) send(member, msg);
    }
  }

  function notice(ws, text) {
    send(ws, { t: 'notice', text });
  }

  function membersMsg(room) {
    return {
      t: 'members',
      count: room.members.size,
      names: [...room.members].map((m) => m.meta.name)
    };
  }

  function hostName(room) {
    return room.host ? room.host.meta.name : null;
  }

  function promote(room) {
    room.host = room.members.values().next().value || null;
    if (room.host) {
      send(room.host, { t: 'promoted' });
      broadcast(room, { t: 'host', name: room.host.meta.name, promoted: true });
    }
  }

  wss.on('connection', (ws, req, url) => {
    const code = (url.searchParams.get('room') || '').toUpperCase();
    const token = url.searchParams.get('host') || '';
    const name = (url.searchParams.get('name') || 'Tamu').slice(0, 24);
    const room = rooms.get(code);
    if (!room) {
      send(ws, { t: 'closed', reason: 'Room tidak ditemukan' });
      ws.close();
      return;
    }

    ws.meta = { name, code };
    room.members.add(ws);
    room.emptySince = null;

    if (token && token === room.hostToken) {
      room.host = ws;
    } else if (!room.host) {
      room.host = ws;
    }

    send(ws, {
      t: 'welcome',
      code,
      role: room.host === ws ? 'host' : 'guest',
      host: hostName(room),
      state: { ...room.state, now: Date.now() },
      queue: queuePayload(room).queue,
      currentUid: room.currentUid,
      count: room.members.size
    });
    broadcast(room, membersMsg(room));

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.t !== 'string') return;

      switch (msg.t) {
        case 'ping':
          send(ws, { t: 'pong', id: msg.id, t0: msg.t0, now: Date.now() });
          break;
        case 'state': {
          if (room.host !== ws) {
            send(ws, { t: 'notice', text: 'Hanya host yang menyiarkan posisi.' });
            return;
          }
          if (msg.songId && msg.songId !== room.state.songId) return;
          room.state = {
            songId: room.state.songId,
            position: Number(msg.position) || 0,
            playing: !!msg.playing,
            at: Date.now()
          };
          broadcast(room, { t: 'state', ...room.state });
          break;
        }
        case 'req': {
          if (room.host === ws) return;
          if (room.host) {
            send(room.host, {
              t: 'req',
              cmd: msg.cmd,
              position: msg.position,
              from: ws.meta.name
            });
          }
          break;
        }
        case 'queue:add': {
          const songId = String(msg.songId || '');
          if (!songSummary(songId)) {
            notice(ws, 'Lagu tidak ditemukan');
            return;
          }
          if (room.queue.length >= MAX_QUEUE) {
            notice(ws, 'Antrean sudah penuh');
            return;
          }
          room.queue.push({ uid: newUid(), songId });
          broadcast(room, queuePayload(room));
          break;
        }
        case 'queue:move': {
          const from = room.queue.findIndex((item) => item.uid === msg.uid);
          const to = Number(msg.toIndex);
          if (from < 0 || !Number.isInteger(to)) return;
          const target = Math.max(0, Math.min(to, room.queue.length - 1));
          if (from === target) return;
          const [item] = room.queue.splice(from, 1);
          room.queue.splice(target, 0, item);
          broadcast(room, queuePayload(room));
          break;
        }
        case 'queue:remove': {
          if (room.queue.length <= 1) {
            notice(ws, 'Antrean minimal satu lagu');
            return;
          }
          const index = room.queue.findIndex((item) => item.uid === msg.uid);
          if (index < 0) return;
          if (room.queue[index].uid === room.currentUid) {
            notice(ws, 'Lagu yang sedang diputar tidak bisa dihapus');
            return;
          }
          room.queue.splice(index, 1);
          broadcast(room, queuePayload(room));
          break;
        }
        case 'queue:jump': {
          if (room.host !== ws) {
            notice(ws, 'Hanya host yang bisa memilih lagu');
            return;
          }
          setCurrent(room, String(msg.uid || ''), { play: true });
          break;
        }
        case 'queue:next':
          if (room.host === ws) advance(room, 1);
          break;
        case 'queue:prev':
          if (room.host === ws) advance(room, -1);
          break;
        case 'rename': {
          ws.meta.name = String(msg.name || 'Tamu').slice(0, 24);
          broadcast(room, membersMsg(room));
          break;
        }
        default:
          break;
      }
    });

    ws.on('close', () => {
      room.members.delete(ws);
      if (room.host === ws) {
        room.host = null;
        promote(room);
      }
      broadcast(room, membersMsg(room));
      if (room.members.size === 0) {
        room.emptySince = Date.now();
      }
    });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.members.size === 0 && room.emptySince && now - room.emptySince > 10 * 60 * 1000) {
        rooms.delete(code);
      }
    }
  }, 60 * 1000).unref();

  return { createRoom, getRoom };
}
