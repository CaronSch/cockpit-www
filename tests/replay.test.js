/** The demo's playback arithmetic: pauses cut short, the clock that follows, and which answer a request gets. */
import { expect, test } from 'bun:test';
import { answerAt, LONGEST_PAUSE_MS, playbackTimes, recordingTime, SPEED } from '../demo/replay.js';

// An agent that thinks for a minute between two bursts of events.
const events = [{ t: 5 }, { t: 105 }, { t: 60_105 }, { t: 60_205 }];
const due = playbackTimes(events);

test('a long pause is cut short, and everything keeps its own timing, played faster', () => {
  const played = [5, 105, 105 + LONGEST_PAUSE_MS, 205 + LONGEST_PAUSE_MS].map((t) => t / SPEED);
  due.forEach((at, i) => expect(at).toBeCloseTo(played[i]));
});

test("the recording's clock keeps up with the playback and jumps over what a cut pause left out", () => {
  const at = (/** @type {number} */ elapsed) => recordingTime(events, due, elapsed);
  expect(at(0)).toBe(0);
  expect(at(50 / SPEED)).toBeCloseTo(50);
  // In the cut pause the clock runs on from the last event, and has not reached the next.
  expect(at(due[2] - 1)).toBeCloseTo(105 + LONGEST_PAUSE_MS - SPEED);
  expect(at(due[2])).toBe(60_105);
  // Past the last event it runs as a clock does, however fast the playback was.
  expect(at(due[3] + 3000)).toBe(60_205 + 3000);
});

test('reading time between simultaneous events does not advance the clock into a later reply', () => {
  const burst = [{ t: 0 }, { t: 0 }, { t: 100 }];
  const times = playbackTimes(burst, new Map([[0, 3000]]));
  expect(times[1]).toBe(3000);
  expect(recordingTime(burst, times, 2999)).toBe(0);
  expect(recordingTime(burst, times, times[2])).toBe(100);
});

test('a request gets the answer the page had been given by then', () => {
  const answers = [{ t: 0, body: 'empty' }, { t: 60_150, body: 'one run' }];
  expect(answerAt(answers, 100).body).toBe('empty');
  expect(answerAt(answers, 61_000).body).toBe('one run');
  // The page asking a moment sooner than it did when recorded still gets that answer.
  expect(answerAt(answers, 60_000).body).toBe('one run');
  // One recorded only later (a window the visitor opens early) is all there is to give.
  expect(answerAt([{ t: 90_000, body: 'the file' }], 10).body).toBe('the file');
});
