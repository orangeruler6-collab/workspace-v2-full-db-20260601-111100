// Only the reading view is reflowed. All references point into the source text.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UsagiTranscriptLayout = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const count = text => Array.from(text.replace(/\s/g, '')).length;
  const cueLine = /^(?:（[^（）]+）|\([^()]+\)|【[^【】]+】|\[[^\[\]]+\])$/u;
  const endOfSentence = /[。！？!?；;…]["”’」』）]*$/u;

  // A transcript can also contain untimed stage directions, or line breaks
  // different from the ASR boundaries. Never estimate timestamps for the gaps.
  function sourceRanges(text, segments) {
    if (!segments.length) return [{ start: 0, end: text.length, index: null }];
    const offsets = Array.from(text.matchAll(/\S/g), m => m.index);
    const compact = text.replace(/\s/g, '');
    let cursor = 0;
    const ranges = [];
    const add = (end, index) => {
      const start = ranges.at(-1)?.end ?? 0;
      if (start < end) ranges.push({ start, end, index });
    };
    segments.forEach((segment, index) => {
      const key = segment.text.replace(/\s/g, '');
      if (!key) return;
      const at = compact.indexOf(key, cursor);
      if (at < 0) return;
      add(offsets[at], null);
      cursor = at + key.length;
      let end = offsets[cursor - 1] + 1;
      while (/[。！？!?，,；;、…]/u.test(text.charAt(end))) end++;
      add(end, index);
    });
    add(text.length, null);
    return ranges;
  }

  // Prefer a complete sentence, then a clause. An unpunctuated single line
  // still needs a bound, even when the ASR supplied just one timestamp.
  function splitLongLine(line) {
    const chars = Array.from(line);
    const pieces = [];
    let start = 0;
    while (chars.length - start > 140) {
      const window = chars.slice(start, start + 135).join('');
      const breaks = [...window.matchAll(/[。！？!?；;…]+["”’」』）]*/gu)];
      const clauses = [...window.matchAll(/[，,、\s]/gu)];
      const last = breaks.at(-1)?.index >= 76 ? breaks.at(-1) : clauses.at(-1);
      const length = last && last.index >= 76
        ? Array.from(window.slice(0, last.index + last[0].length)).length : 110;
      pieces.push(chars.slice(start, start + length).join(''));
      start += length;
    }
    pieces.push(chars.slice(start).join(''));
    return pieces;
  }

  function build(model, preference) {
    const text = model.fullText;
    const length = count(text);
    const mode = preference || (length > 600 ? 'paragraph' : 'original');
    const groups = [];
    let group = null;
    let size = 0;
    const segments = model.hasTimestamps ? model.segments : [];
    for (const range of sourceRanges(text, segments)) {
      const raw = text.slice(range.start, range.end);
      for (const line of raw.matchAll(/[^\r\n]+/g)) {
        const value = line[0].trim();
        if (!value) continue;
        const cue = cueLine.test(value);
        const pieces = mode === 'paragraph' && !cue ? splitLongLine(value) : [value];
        let start = range.start + line.index + line[0].indexOf(value);
        for (const piece of pieces) {
          const end = start + piece.length;
          const n = count(piece);
          const prev = group?.parts.at(-1);
          const gap = prev ? text.slice(prev.end, start) : '';
          const current = segments[range.index];
          const previous = segments[prev?.index];
          const pause = current && previous && current.startMs - previous.endMs >= 1200;
          if (!group || mode === 'original' || cue || group.cue || pause ||
              /\n\s*\n/.test(gap) || size + n > 140 || size >= 115 ||
              (size >= 90 && endOfSentence.test(prev.text))) {
            group = { start, end, cue, parts: [], first: current, last: current };
            groups.push(group);
            size = 0;
          }
          if (current) {
            group.first ??= current;
            group.last = current;
          }
          group.parts.push({ start, end, text: piece, index: range.index,
            space: Boolean(group.parts.length && (gap || (current && !/[。，、！？!?；;…]$/.test(prev.text)))) });
          group.end = end;
          size += n;
          start = end;
        }
      }
    }
    return { mode, length, groups };
  }

  return { build };
});
