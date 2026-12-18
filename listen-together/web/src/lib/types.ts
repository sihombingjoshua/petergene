export interface Lyrics {
  source: string;
  lrc: string | null;
  plain: string | null;
  matchedTitle: string | null;
  matchedArtist: string | null;
  updatedAt: string;
}

export interface Song {
  id: string;
  kind: 'youtube' | 'upload';
  ytId: string | null;
  title: string;
  artist: string;
  album: string | null;
  duration: number | null;
  cover: string | null;
  hasFile: boolean;
  lyrics: Lyrics | null;
  createdAt: string;
}

export interface RoomStateMsg {
  songId: string;
  position: number;
  playing: boolean;
  at: number;
}
