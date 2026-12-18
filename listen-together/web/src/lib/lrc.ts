export interface Word {
  t: number;
  text: string;
}

export interface Line {
  t: number;
  text: string;
  words: Word[];
}

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const WORD_STAMP = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/;

function toSeconds(mm: string, ss: string): number {
  return Number(mm) * 60 + Number(ss.replace(':', '.'));
}

export function parseLrc(raw: string): Line[] {
  let offset = 0;
  const lines: Line[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const offsetMatch = /\[offset:\s*([+-]?\d+)\]/i.exec(rawLine);
    if (offsetMatch) {
      offset = Number(offsetMatch[1]) / 1000;
      continue;
    }

    const stamps: number[] = [];
    for (const m of rawLine.matchAll(STAMP)) stamps.push(toSeconds(m[1], m[2]));
    if (!stamps.length) continue;

    let rest = rawLine.replace(STAMP, '').trim();
    if (!rest) continue;

    rest = rest.replace(/\[[a-z]+:[^\]]*\]/gi, '').trim();
    if (!rest) continue;

    const words: Word[] = [];
    let text = '';
    if (WORD_STAMP.test(rest)) {
      const parts = rest.split(/<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/g);
      text = parts[0] || '';
      for (let i = 1; i + 2 < parts.length + 1; i += 3) {
        const t = toSeconds(parts[i], parts[i + 1]);
        const word = parts[i + 2] || '';
        if (word) {
          words.push({ t: t + offset, text: word });
          text += word;
        }
      }
    } else {
      text = rest;
    }

    for (const stamp of stamps) {
      lines.push({
        t: stamp + offset,
        text,
        words: words.length ? words.map((w) => ({ ...w })) : []
      });
    }
  }

  lines.sort((a, b) => a.t - b.t);
  return lines;
}

export function activeLine(lines: Line[], time: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= time) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
