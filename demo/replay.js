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

/** How many times faster than the recording the playback runs: an agent's minutes of work, in well under one. */
export const SPEED = 2.5;
/** No pause of the recording counts for more than this: an agent's thinking and waiting are cut short. */
export const LONGEST_PAUSE_MS = 1000;
/** How much sooner than recorded a request may come and still get the answer recorded for it. */
const EARLY_MS = 400;

/**
 * When each event is due, in milliseconds of playback: the recording's own timing, with every
 * pause cut to `LONGEST_PAUSE_MS`, played `SPEED` times faster.
 * @param {readonly { t: number }[]} events @returns {number[]}
 */
export function playbackTimes(events) {
  let due = 0;
  let before = 0;
  return events.map(({ t }) => {
    due += Math.min(t - before, LONGEST_PAUSE_MS) / SPEED;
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
  return events[last].t + (last === events.length - 1 ? since : since * SPEED);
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
