import type { Song } from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Permintaan gagal (${res.status})`);
  return data as T;
}

export const api = {
  recent: () => request<Song[]>('/api/songs'),
  song: (id: string) => request<Song>(`/api/songs/${id}`),
  fromYoutube: (url: string) =>
    request<Song>('/api/songs/youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    }),
  upload: (form: FormData) => request<Song>('/api/songs/upload', { method: 'POST', body: form }),
  searchLyrics: (id: string, query?: string) =>
    request<Song>(`/api/songs/${id}/lyrics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query ? { query } : {})
    }),
  saveLyrics: (id: string, lrc: string) =>
    request<Song>(`/api/songs/${id}/lyrics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lrc })
    }),
  createRoom: (songId: string) =>
    request<{ code: string; hostToken: string }>('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ songId })
    }),
  room: (code: string) => request<{ code: string; members: number; songId: string }>(`/api/rooms/${code}`)
};

export function coverUrl(song: Song): string | null {
  return song.cover ? `/api/cover/${song.id}` : null;
}

export function streamUrl(song: Song): string {
  return `/api/stream/${song.id}`;
}
