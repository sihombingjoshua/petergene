import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '../lib/types';
import { activeLine } from '../lib/lrc';
import { parseLyrics } from '../lib/rawLyrics';
import { getPref, setPref } from '../lib/prefs';
import { CollapseIcon, ExpandIcon, MinusIcon, PlusIcon } from './icons';

interface LyricsProps {
  song: Song;
  time: number;
  onSeek(t: number): void;
}

export function Lyrics({ song, time, onSeek }: LyricsProps) {
  const [offset, setOffset] = useState(0);
  const [manual, setManual] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const raw = getPref(`offset:${song.id}`);
    setOffset(raw ? Number(raw) : 0);
    setManual(false);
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

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  async function toggleFullscreen() {
    if (expanded) {
      setExpanded(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // browser may refuse if not in fullscreen
        }
      }
      return;
    }

    setExpanded(true);
    const element = sectionRef.current;
    if (element?.requestFullscreen) {
      try {
        await element.requestFullscreen();
      } catch {
        // keep the overlay fallback
      }
    }
  }

  function changeOffset(delta: number) {
    setOffset((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      setPref(`offset:${song.id}`, String(next));
      return next;
    });
  }

  const plainLines = song.lyrics?.plain && !synced ? song.lyrics.plain.split(/\r?\n/) : [];

  return (
    <section ref={sectionRef} className={`lyrics-column${expanded ? ' expanded' : ''}`}>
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
          {(synced || plainLines.length > 0) && (
            <button
              type="button"
              className="text-btn"
              onClick={toggleFullscreen}
              aria-pressed={expanded}
              aria-label={expanded ? 'Keluar dari layar penuh' : 'Tampilkan lirik layar penuh'}
            >
              {expanded ? <CollapseIcon /> : <ExpandIcon />} {expanded ? 'Keluar' : 'Layar penuh'}
            </button>
          )}
        </div>
      </div>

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
          <p className="empty-copy">Lirik dicari otomatis saat lagu dibagikan. Jika tidak ditemukan, lagu tetap bisa diputar tanpa lirik.</p>
        </div>
      )}
    </section>
  );
}
