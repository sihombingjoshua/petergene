import type { Song, YoutubeSearchResult } from './types';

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
  fromYoutubeId: (id: string) =>
    request<Song>('/api/songs/youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    }),
  searchYoutube: async (q: string) =>
    (
      await request<{ results: YoutubeSearchResult[] }>(`/api/youtube/search?q=${encodeURIComponent(q)}`)
    ).results,
  upload: (form: FormData) => request<Song>('/api/songs/upload', { method: 'POST', body: form }),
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
