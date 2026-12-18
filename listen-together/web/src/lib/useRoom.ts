import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerApi } from './usePlayer';
import type { QueueItem, RoomStateMsg } from './types';
import { getPref } from './prefs';

type Role = 'host' | 'guest';

interface RoomApi {
  connected: boolean;
  role: Role;
  members: number;
  offsetMs: number;
  notice: string | null;
  queue: QueueItem[];
  currentUid: string | null;
  currentSongId: string | null;
  controlToggle(): void;
  controlSeek(t: number): void;
  addToQueue(songId: string): void;
  moveInQueue(uid: string, toIndex: number): void;
  removeFromQueue(uid: string): void;
  jumpTo(uid: string): void;
  next(): void;
  prev(): void;
}

interface ServerMsg {
  t: string;
  [key: string]: unknown;
}

export function useRoom(code: string, player: PlayerApi): RoomApi {
  const [connected, setConnected] = useState(false);
  const [role, setRole] = useState<Role>('guest');
  const [members, setMembers] = useState(1);
  const [offsetMs, setOffsetMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [currentUid, setCurrentUid] = useState<string | null>(null);
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const roleRef = useRef<Role>('guest');
  const offsetRef = useRef(0);
  const bestRttRef = useRef(Infinity);
  const stateRef = useRef<RoomStateMsg | null>(null);
  const welcomeRef = useRef<RoomStateMsg | null>(null);
  const playerRef = useRef(player);
  const currentSongIdRef = useRef<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  playerRef.current = player;
  currentSongIdRef.current = currentSongId;

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2500);
  }, []);

  const send = useCallback((msg: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const sendState = useCallback(() => {
    const p = playerRef.current;
    const songId = currentSongIdRef.current;
    if (!p.ready || !songId || p.songId !== songId) return;
    send({ t: 'state', songId, position: p.getTime(), playing: p.playing });
  }, [send]);

  const applyState = useCallback((state: RoomStateMsg) => {
    const p = playerRef.current;
    if (!p.ready || p.songId !== state.songId) return;
    const target = state.position + (state.playing ? (Date.now() + offsetRef.current - state.at) / 1000 : 0);
    if (Math.abs(p.getTime() - target) > 0.6) p.seek(target);
    if (state.playing && !p.playing) p.play();
    if (!state.playing && p.playing) p.pause();
  }, []);

  useEffect(() => {
    stateRef.current = null;
    welcomeRef.current = null;
    currentSongIdRef.current = null;
    setQueue([]);
    setCurrentUid(null);
    setCurrentSongId(null);
  }, [code]);

  useEffect(() => {
    let stopped = false;
    let retry: number | undefined;

    const connect = () => {
      const token = getPref(`host:${code}`) || '';
      const ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(code)}&host=${token}`
      );
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!stopped) retry = window.setTimeout(connect, 2500);
      };

      ws.onmessage = (event) => {
        let msg: ServerMsg;
        try {
          msg = JSON.parse(event.data as string);
        } catch {
          return;
        }
        switch (msg.t) {
          case 'welcome': {
            const nextRole = msg.role === 'host' ? 'host' : 'guest';
            roleRef.current = nextRole;
            setRole(nextRole);
            setMembers(Number(msg.count) || 1);
            const state = msg.state as RoomStateMsg & { now: number };
            stateRef.current = state;
            welcomeRef.current = state;
            currentSongIdRef.current = state.songId;
            setCurrentSongId(state.songId);
            setQueue(Array.isArray(msg.queue) ? (msg.queue as QueueItem[]) : []);
            setCurrentUid(typeof msg.currentUid === 'string' ? msg.currentUid : null);
            break;
          }
          case 'members':
            setMembers(Number(msg.count) || 1);
            break;
          case 'queue': {
            setQueue(Array.isArray(msg.queue) ? (msg.queue as QueueItem[]) : []);
            setCurrentUid(typeof msg.currentUid === 'string' ? msg.currentUid : null);
            if (typeof msg.songId === 'string') {
              currentSongIdRef.current = msg.songId;
              setCurrentSongId(msg.songId);
            }
            break;
          }
          case 'state': {
            const state = msg as unknown as RoomStateMsg;
            stateRef.current = state;
            if (typeof state.songId === 'string' && state.songId !== currentSongIdRef.current) {
              currentSongIdRef.current = state.songId;
              setCurrentSongId(state.songId);
            }
            if (roleRef.current === 'guest') applyState(state);
            break;
          }
          case 'host':
            if (typeof msg.name === 'string') showNotice(`${msg.name} sekarang host`);
            break;
          case 'promoted':
            roleRef.current = 'host';
            setRole('host');
            showNotice('Kamu sekarang host room ini');
            break;
          case 'req': {
            if (roleRef.current !== 'host') break;
            const p = playerRef.current;
            if (msg.cmd === 'toggle') p.toggle();
            else if (msg.cmd === 'seek' && typeof msg.position === 'number') p.seek(msg.position);
            showNotice(`${String(msg.from || 'Tamu')} mengubah pemutaran`);
            window.setTimeout(sendState, 120);
            break;
          }
          case 'pong': {
            const rtt = Date.now() - Number(msg.t0);
            if (rtt <= bestRttRef.current) {
              bestRttRef.current = rtt;
              offsetRef.current = Number(msg.now) - (Number(msg.t0) + rtt / 2);
              setOffsetMs(Math.round(offsetRef.current));
            }
            break;
          }
          case 'notice':
            if (typeof msg.text === 'string') showNotice(msg.text);
            break;
          case 'closed':
            showNotice(typeof msg.reason === 'string' ? msg.reason : 'Room ditutup');
            break;
        }
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [code, applyState, sendState, showNotice]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      send({ t: 'ping', id: Date.now(), t0: Date.now() });

      const welcome = welcomeRef.current;
      if (welcome) {
        const p = playerRef.current;
        if (p.ready) {
          welcomeRef.current = null;
          applyState(welcome);
        }
      } else if (roleRef.current === 'host') {
        if (playerRef.current.playing) sendState();
      } else if (stateRef.current) {
        applyState(stateRef.current);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [send, sendState, applyState]);

  const controlToggle = useCallback(() => {
    if (roleRef.current === 'host') {
      playerRef.current.toggle();
      window.setTimeout(sendState, 80);
    } else {
      send({ t: 'req', cmd: 'toggle' });
    }
  }, [send, sendState]);

  const controlSeek = useCallback(
    (t: number) => {
      if (roleRef.current === 'host') {
        playerRef.current.seek(t);
        window.setTimeout(sendState, 80);
      } else {
        send({ t: 'req', cmd: 'seek', position: t });
      }
    },
    [send, sendState]
  );

  const addToQueue = useCallback((songId: string) => send({ t: 'queue:add', songId }), [send]);
  const moveInQueue = useCallback((uid: string, toIndex: number) => send({ t: 'queue:move', uid, toIndex }), [send]);
  const removeFromQueue = useCallback((uid: string) => send({ t: 'queue:remove', uid }), [send]);
  const jumpTo = useCallback((uid: string) => send({ t: 'queue:jump', uid }), [send]);
  const next = useCallback(() => send({ t: 'queue:next' }), [send]);
  const prev = useCallback(() => send({ t: 'queue:prev' }), [send]);

  return {
    connected,
    role,
    members,
    offsetMs,
    notice,
    queue,
    currentUid,
    currentSongId,
    controlToggle,
    controlSeek,
    addToQueue,
    moveInQueue,
    removeFromQueue,
    jumpTo,
    next,
    prev
  };
}
