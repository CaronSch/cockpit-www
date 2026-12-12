/**
 * What agents streamed in a recording: their replies, thinking and tool calls come piece by
 * piece, a few characters an event. A name can be split over two pieces (`/Users/` then
 * `someone/…`), where no search of the recording finds it and the window shows it all the same,
 * so what looks for names, or renames them, reads each stream whole.
 */

/**
 * A piece of streamed text, as omp's `message_update` frame carries it: `delta` is the text.
 * @typedef {{ delta: string }} Piece
 */

/**
 * Each stream's pieces in the order they came, by session, message and part of the message.
 * The pieces are the recording's own objects: changing a `delta` changes the recording.
 * @param {readonly { event: any }[]} events @returns {Piece[][]}
 */
export function streams(events) {
  /** @type {Map<string, Piece[]>} */
  const found = new Map();
  for (const { event } of events) {
    const update = event.kind === 'frame' && event.frame?.type === 'message_update' ? event.frame.assistantMessageEvent : null;
    if (typeof update?.delta !== 'string') continue;
    const stream = `${event.session} ${event.frame.messageId} ${update.contentIndex}`;
    const pieces = found.get(stream) ?? [];
    found.set(stream, pieces);
    pieces.push(update);
  }
  return [...found.values()];
}

/** A stream as its window shows it. @param {readonly Piece[]} pieces */
export const whole = (pieces) => pieces.map((piece) => piece.delta).join('');

/**
 * Has the stream say `text` instead, cut into pieces where it was cut before, as near as the
 * new length allows.
 * @param {Piece[]} pieces @param {string} text
 */
export function say(pieces, text) {
  const before = whole(pieces).length;
  let read = 0;
  let cut = 0;
  for (const [i, piece] of pieces.entries()) {
    read += piece.delta.length;
    let end = i === pieces.length - 1 ? text.length : Math.round((read / before) * text.length);
    // Never between the two halves of one character.
    if (end < text.length && text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff) end++;
    piece.delta = text.slice(cut, end);
    cut = end;
  }
}
