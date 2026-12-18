const SENTENCE_END = /[.?!।]$/;
const round = (n) => Math.round(n * 100) / 100;

// Groups Transcribe's timed words into short numbered segments.
// A segment ends at sentence punctuation, after a pause, or after too many words.
export function buildSegments(items, { pause = 0.8, maxWords = 25 } = {}) {
  const segments = [];
  let cur = null;

  const close = () => {
    if (!cur) return;
    segments.push({ id: segments.length + 1, start: round(cur.start), end: round(cur.end), text: cur.words.join(' ') });
    cur = null;
  };

  for (const item of items) {
    const text = item.alternatives?.[0]?.content ?? '';
    if (item.type === 'punctuation') {
      if (cur) {
        cur.words[cur.words.length - 1] += text;
        if (SENTENCE_END.test(text)) close();
      }
      continue;
    }
    const start = Number(item.start_time);
    const end = Number(item.end_time);
    if (cur && (start - cur.end > pause || cur.words.length >= maxWords)) close();
    cur ??= { start, end, words: [] };
    cur.words.push(text);
    cur.end = end;
  }
  close();
  return segments;
}
