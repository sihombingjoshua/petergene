import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerApi } from './usePlayer';
import type { RoomStateMsg } from './types';

type Role = 'host' | 'guest';

interface RoomApi {
  connected: boolean;
  role: Role;
  members: number;
  offsetMs: number;
  notice: string | null;
  controlToggle(): void;
  controlSeek(t: number): void;
}

interface ServerMsg {
  t: string;
  [key: string]: unknown;
}

export function useRoom(code: string, songId: string | null, player: PlayerApi): RoomApi {
  const [connected, setConnected] = useState(false);
  const [role, setRole] = useState<Role>('guest');
  const [members, setMembers] = useState(1);
  const [offsetMs, setOffsetMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const roleRef = useRef<Role>('guest');
  const offsetRef = useRef(0);
  const bestRttRef = useRef(Infinity);
  const stateRef = useRef<RoomStateMsg | null>(null);
  const welcomeRef = useRef<RoomStateMsg | null>(null);
  const playerRef = useRef(player);
  const songIdRef = useRef(songId);
  const noticeTimer = useRef<number | undefined>(undefined);
  playerRef.current = player;
  songIdRef.current = songId;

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
    if (!p.ready) return;
    send({ t: 'state', songId: songIdRef.current, position: p.getTime(), playing: p.playing });
  }, [send]);

  const applyState = useCallback((state: RoomStateMsg) => {
    const p = playerRef.current;
    if (!p.ready) return;
    const target = state.position + (state.playing ? (Date.now() + offsetRef.current - state.at) / 1000 : 0);
    if (Math.abs(p.getTime() - target) > 0.6) p.seek(target);
    if (state.playing && !p.playing) p.play();
    if (!state.playing && p.playing) p.pause();
  }, []);

  useEffect(() => {
    let stopped = false;
    let retry: number | undefined;

    const connect = () => {
      const token = localStorage.getItem(`ln:host:${code}`) || '';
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
            break;
          }
          case 'members':
            setMembers(Number(msg.count) || 1);
            break;
          case 'state':
            stateRef.current = msg as unknown as RoomStateMsg;
            if (roleRef.current === 'guest') applyState(msg as unknown as RoomStateMsg);
            break;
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

  return { connected, role, members, offsetMs, notice, controlToggle, controlSeek };
}
