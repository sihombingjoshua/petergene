import { parseLrc, type Line, type Word } from './lrc';

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function clockToSeconds(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?s?$/.test(trimmed)) return parseFloat(trimmed);
  const parts = trimmed.replace(/s$/, '').split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
}

function attr(tag: string, name: string): string | null {
  const match = new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag);
  return match ? match[1] : null;
}

function parseTtml(raw: string): Line[] {
  const lines: Line[] = [];
  const paragraphRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let paragraph: RegExpExecArray | null;

  while ((paragraph = paragraphRe.exec(raw))) {
    const openTag = paragraph[0].slice(0, paragraph[0].indexOf('>') + 1);
    const body = paragraph[1];
    const begin = attr(openTag, 'begin');
    const lineStart = begin ? clockToSeconds(begin) : null;

    const words: Word[] = [];
    const spanRe = /<span\b[^>]*>([\s\S]*?)<\/span>/gi;
    let span: RegExpExecArray | null;
    let previousEnd = 0;
    let pending = '';

    while ((span = spanRe.exec(body))) {
      const gap = decodeEntities(body.slice(previousEnd, span.index).replace(/<[^>]+>/g, ''));
      previousEnd = span.index + span[0].length;
      const spanTag = span[0].slice(0, span[0].indexOf('>') + 1);
      const spanBegin = attr(spanTag, 'begin');
      const text = decodeEntities(span[1].replace(/<[^>]+>/g, ''));
      const t = spanBegin ? clockToSeconds(spanBegin) : null;
      if (t === null || !text) {
        pending += gap + text;
        continue;
      }
      words.push({ t, text: pending + gap + text });
      pending = '';
    }

    const tail = decodeEntities(body.slice(previousEnd).replace(/<[^>]+>/g, ''));
    if (words.length) {
      words[words.length - 1].text += pending + tail;
      words[0].text = words[0].text.replace(/^\s+/, '');
      words[words.length - 1].text = words[words.length - 1].text.replace(/\s+$/, '');
    }

    const stripped = decodeEntities(body.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    const text = stripped || words.map((w) => w.text).join('');

    if (!text) continue;
    const t = lineStart ?? words[0]?.t ?? 0;
    lines.push({ t, text, words });
  }

  lines.sort((a, b) => a.t - b.t);
  return lines;
}

function parseMsTagged(raw: string): Line[] {
  const lines: Line[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const head = /^\[(\d+),(\d+)\](.*)$/.exec(rawLine.trim());
    if (!head) continue;
    const lineStart = Number(head[1]) / 1000;
    let rest = head[3];

    const tupleRe = /\((\d+),(\d+)(?:,(\d+))?\)/g;
    const tuples = [...rest.matchAll(tupleRe)];
    if (!tuples.length) {
      const text = rest.trim();
      if (text) lines.push({ t: lineStart, text, words: [] });
      continue;
    }

    const words: Word[] = [];
    if (rest.trimStart().startsWith('(')) {
      for (let i = 0; i < tuples.length; i++) {
        const tuple = tuples[i];
        const from = (tuple.index ?? 0) + tuple[0].length;
        const to = i + 1 < tuples.length ? tuples[i + 1].index : rest.length;
        const text = rest.slice(from, to);
        if (text.trim()) words.push({ t: Number(tuple[1]) / 1000, text });
      }
    } else {
      let previousEnd = 0;
      for (const tuple of tuples) {
        const text = rest.slice(previousEnd, tuple.index);
        previousEnd = (tuple.index ?? 0) + tuple[0].length;
        if (text.trim()) words.push({ t: Number(tuple[1]) / 1000, text });
      }
      const tail = rest.slice(previousEnd);
      if (tail.trim() && words.length) words[words.length - 1].text += tail;
    }

    if (!words.length) continue;
    lines.push({ t: lineStart, text: words.map((w) => w.text).join(''), words });
  }

  lines.sort((a, b) => a.t - b.t);
  return lines;
}

export function parseLyrics(raw: string): Line[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (/<tt[\s>]/i.test(trimmed) || /<p\b[^>]*\bbegin\s*=/i.test(trimmed)) return parseTtml(trimmed);
  if (/^\[\d+,\d+\]/m.test(trimmed)) return parseMsTagged(trimmed);
  return parseLrc(raw);
}
