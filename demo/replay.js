/**
 * The demo's recording played back: when each recorded event is due, what time it is in the
 * recording at any moment of the playback, and which recorded answer a request gets. Kept free
 * of the DOM so it can be tested; `daemon.js` wires it to the page.
 */

/**
 * A recording of one page load of Cockpit (`scripts/cut.js` makes it): the event stream the page
 * was sent and the answers its requests were given, by method, path and query
 * (`GET /api/history`) in the order they came, each `t` milliseconds after the stream opened at
 * `startedAt` (epoch ms). `cockpit` is the commit of Cockpit it was recorded from.
 * @typedef {{
 *   cockpit: string,
 *   startedAt: number,
 *   events: { t: number, event: any }[],
 *   answers: Record<string, { t: number, body: any }[]>,
 * }} Recording
 */

/** Shorten waits between bursts of events, not the time to read the result. */
export const SPEED = 1.8;
export const LONGEST_PAUSE_MS = 2000;
/** How much sooner than recorded a request may come and still get the answer recorded for it. */
const EARLY_MS = 400;

/**
 * When each event is due, in milliseconds of playback: the recording's own timing, with every
 * pause cut to `LONGEST_PAUSE_MS`, plus reading time after selected events. Even a whole reply
 * delivered in one millisecond can then be watched in stages.
 * @param {readonly { t: number }[]} events @param {Map<number, number>} holds @returns {number[]}
 */
export function playbackTimes(events, holds = new Map()) {
  let due = 0;
  let before = 0;
  return events.map(({ t }, index) => {
    due += Math.min(t - before, LONGEST_PAUSE_MS) / SPEED + (holds.get(index - 1) ?? 0);
    before = t;
    return due;
  });
}

/**
 * The time in the recording (ms after its start) once `elapsed` ms of playback have passed. It
 * runs as fast as the playback does, and jumps over what a cut pause left out as the next event
 * comes; past the last event it runs as a clock does.
 * @param {readonly { t: number }[]} events @param {readonly number[]} due from `playbackTimes`
 * @param {number} elapsed
 */
export function recordingTime(events, due, elapsed) {
  let last = -1;
  for (let lo = 0, hi = due.length - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (due[mid] <= elapsed) lo = (last = mid) + 1;
    else hi = mid - 1;
  }
  if (last < 0) return elapsed * SPEED;
  const since = elapsed - due[last];
  // A hold may separate two events with the same timestamp. Never run past the next one.
  if (last === events.length - 1) return events[last].t + since;
  return Math.min(events[last].t + since * SPEED, events[last + 1].t);
}

/**
 * The answer a request made at recording time `now` gets: of those recorded for it, in order,
 * the latest the page had been given by then, else the first. One made a moment before the
 * recorded one (the page a little quicker this time) still gets that one.
 * @template {{ t: number }} A
 * @param {readonly A[]} answers at least one @param {number} now @returns {A}
 */
export function answerAt(answers, now) {
  let found = answers[0];
  for (const answer of answers) {
    if (answer.t > now + EARLY_MS) break;
    found = answer;
  }
  return found;
}
