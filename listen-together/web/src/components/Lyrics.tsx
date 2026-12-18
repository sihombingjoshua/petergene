import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '../lib/types';
import { activeLine } from '../lib/lrc';
import { parseLyrics } from '../lib/rawLyrics';
import { api } from '../lib/api';
import { MinusIcon, PlusIcon, SearchIcon } from './icons';

interface LyricsProps {
  song: Song;
  time: number;
  onSeek(t: number): void;
  onSong(next: Song): void;
}

export function Lyrics({ song, time, onSeek, onSong }: LyricsProps) {
  const [offset, setOffset] = useState(0);
  const [manual, setManual] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [query, setQuery] = useState('');
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState<'search' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const raw = localStorage.getItem(`ln:offset:${song.id}`);
    setOffset(raw ? Number(raw) : 0);
    setManual(false);
    setShowSearch(false);
    setShowPaste(false);
    setError(null);
  }, [song.id]);

  const lines = useMemo(() => (song.lyrics?.lrc ? parseLyrics(song.lyrics.lrc) : []), [song.lyrics?.lrc]);
  const synced = lines.length > 0;
  const hasWordTiming = lines.some((l) => l.words.length > 0);
  const clock = time + offset;
  const active = synced ? activeLine(lines, clock) : -1;

  useEffect(() => {
    if (manual || active < 0) return;
    lineRefs.current[active]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [active, manual]);

  function changeOffset(delta: number) {
    setOffset((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      localStorage.setItem(`ln:offset:${song.id}`, String(next));
      return next;
    });
  }

  async function runSearch() {
    setBusy('search');
    setError(null);
    try {
      const next = await api.searchLyrics(song.id, query.trim() || undefined);
      onSong(next);
      setShowSearch(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pencarian gagal');
    } finally {
      setBusy(null);
    }
  }

  async function runSave() {
    if (!pasted.trim()) return;
    setBusy('save');
    setError(null);
    try {
      const next = await api.saveLyrics(song.id, pasted);
      onSong(next);
      setShowPaste(false);
      setPasted('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setBusy(null);
    }
  }

  const plainLines = song.lyrics?.plain && !synced ? song.lyrics.plain.split(/\r?\n/) : [];

  return (
    <section className="lyrics-column">
      <div className="lyrics-head">
        <div className="lyrics-source">
          <span className="eyebrow">Lirik</span>
          <span className="lyrics-origin">
            {song.lyrics ? (
              <>
                {song.lyrics.source === 'Unison' ? (
                  <a className="lyrics-credit" href="https://unison.betterlyrics.org" target="_blank" rel="noreferrer">
                    Unison
                  </a>
                ) : (
                  song.lyrics.source
                )}
                {synced ? (hasWordTiming ? ' · tersinkron kata/suku kata' : ' · tersinkron per baris') : ' · teks biasa'}
              </>
            ) : (
              'belum ada'
            )}
          </span>
        </div>
        <div className="lyrics-actions">
          {synced && (
            <div className="offset-controls" role="group" aria-label="Penyesuaian waktu lirik">
              <button type="button" className="icon-btn" onClick={() => changeOffset(-0.5)} aria-label="Lirik maju 0,5 detik">
                <MinusIcon />
              </button>
              <span className="offset-value">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
              <button type="button" className="icon-btn" onClick={() => changeOffset(0.5)} aria-label="Lirik mundur 0,5 detik">
                <PlusIcon />
              </button>
            </div>
          )}
          <button type="button" className="text-btn" onClick={() => { setShowSearch((v) => !v); setShowPaste(false); }}>
            <SearchIcon /> Cari
          </button>
          <button type="button" className="text-btn" onClick={() => { setShowPaste((v) => !v); setShowSearch(false); }}>
            Tempel LRC
          </button>
        </div>
      </div>

      {showSearch && (
        <div className="inline-form">
          <input
            className="text-input small"
            value={query}
            placeholder="Judul atau artis (kosongkan untuk cari otomatis)"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && runSearch()}
          />
          <button type="button" className="btn small" disabled={busy === 'search'} onClick={runSearch}>
            {busy === 'search' ? 'Mencari…' : 'Cari lirik'}
          </button>
        </div>
      )}

      {showPaste && (
        <div className="inline-form column">
          <textarea
            className="textarea"
            rows={6}
            value={pasted}
            placeholder={'Tempel lirik di sini: LRC, LRC enhanced (<mm:ss.xx>), TTML, QRC, atau YRC\n[00:12.40] Baris pertama\n[00:18.02] <00:18.02>Ka<00:18.40>ta <00:18.80>per <00:19.10>su<00:19.30>ku <00:19.60>ka<00:19.90>ta'}
            onChange={(e) => setPasted(e.target.value)}
          />
          <button type="button" className="btn small" disabled={busy === 'save' || !pasted.trim()} onClick={runSave}>
            {busy === 'save' ? 'Menyimpan…' : 'Simpan lirik'}
          </button>
        </div>
      )}

      {error && <p className="form-error">{error}</p>}

      {synced ? (
        <div className="lyrics-wrap">
          <div
            ref={scrollRef}
            className="lyrics-scroll"
            onWheel={() => setManual(true)}
            onTouchMove={() => setManual(true)}
          >
            {lines.map((line, i) => {
              const isActive = i === active;
              return (
                <button
                  key={`${line.t}-${i}`}
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  type="button"
                  className={`lyric-line${isActive ? ' active' : ''}${i < active ? ' past' : ''}`}
                  onClick={() => onSeek(Math.max(line.t - offset, 0))}
                >
                  {line.words.length > 0
                    ? line.words.map((word, j) => {
                        const sung = word.t <= clock;
                        const isNow = sung && (j === line.words.length - 1 || line.words[j + 1].t > clock);
                        const [, lead = '', core = word.text, trail = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(word.text) || [];
                        return (
                          <Fragment key={j}>
                            {lead}
                            <span className={`word${sung ? ' sung' : ''}${isNow ? ' now' : ''}`}>{core}</span>
                            {trail}
                          </Fragment>
                        );
                      })
                    : line.text}
                </button>
              );
            })}
          </div>
          {manual && (
            <button type="button" className="resume-pill" onClick={() => setManual(false)}>
              Lanjutkan autoscroll
            </button>
          )}
        </div>
      ) : plainLines.length > 0 ? (
        <div className="lyrics-scroll plain">
          {plainLines.map((line, i) => (
            <p key={i} className="plain-line">{line || '\u00a0'}</p>
          ))}
        </div>
      ) : (
        <div className="lyrics-empty">
          <p className="empty-title">Belum ada lirik untuk lagu ini.</p>
          <p className="empty-copy">Cari otomatis di LRCLib, atau tempel lirik bertimestamp (LRC, TTML, QRC, YRC) agar tampil tersinkron hingga per suku kata.</p>
        </div>
      )}
    </section>
  );
}
