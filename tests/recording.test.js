/**
 * The published recording names no machine and holds no secret: it is public the moment it is
 * merged. `scripts/cut.js` checks the names of the machine that recorded it; this checks the
 * shapes any machine's details would have, wherever the tests run, in the recording as its
 * windows show it: what agents streamed in pieces, read whole.
 */
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { say, streams, whole } from '../scripts/streams.js';

/** @import { Recording } from '../demo/replay.js' */

/** @type {Recording} */
const recording = await Bun.file(join(import.meta.dir, '..', 'demo', 'recording.json')).json();
// Each stream told in one piece: the half of a path that a piece ends on is not a path of its own.
for (const pieces of streams(recording.events)) {
  const all = whole(pieces);
  pieces.forEach((piece, i) => (piece.delta = i === 0 ? all : ''));
}
const shown = JSON.stringify(recording);

/** Every match of `pattern`, each once. @param {RegExp} pattern */
const found = (pattern) => [...new Set(shown.match(pattern) ?? [])];

test("every path is the clean room's", () => {
  expect(found(/\/(?:Users|home)\/(?!you\b)[\w.-]+/g)).toEqual([]);
  // A machine's own temporary folder carries an id of its user; its disks carry their names.
  expect(found(/\/(?:var\/folders|Volumes)\/[\w/]+/g)).toEqual([]);
});

test('no address of a person, a machine or a private network, and no place', () => {
  expect(found(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi).filter((address) => !address.endsWith('@example.com'))).toEqual([]);
  expect(found(/[\w-]+\.(?:ts\.net|local)\b/g)).toEqual([]);
  // Tailscale's range, and the private ones.
  expect(found(/\b(?:100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?:\.\d{1,3})?\b/g)).toEqual([]);
  // Agents say the time zone they are told: the clean room's is UTC.
  expect(found(/\b(?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Z]\w+/g)).toEqual([]);
});

test('no token, key or sealed blob', () => {
  expect(found(/token\W{1,4}[0-9a-f]{32,}/gi)).toEqual([]);
  expect(found(/\b(?:sk-[\w-]{20,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|tskey-[\w-]{10,}|Bearer\s+[\w.-]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/g)).toEqual([]);
  expect(found(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g)).toEqual([]);
  // What only a model provider can read (a signature, a sealed thought) is a long run of base64.
  expect(found(/[A-Za-z0-9+/]{200,}/g)).toEqual([]);
});

test('what the cut leaves out is out', () => {
  // omp's prompt and tools, and the model provider's ids for this account's requests.
  expect(found(/"(?:systemPrompt|dumpTools|thinkingSignature|credentialId|requestId|responseId)":/g)).toEqual([]);
  const kinds = new Set(recording.events.map(({ event }) => event.kind));
  expect(['stderr', 'garbled', 'terminal', 'workspaces'].filter((kind) => kinds.has(kind))).toEqual([]);
  const frames = recording.events.map(({ event }) => event.frame ?? {});
  const commands = frames.filter((frame) => frame.type === 'available_commands_update').flatMap((frame) => frame.commands);
  expect(commands.filter((command) => command.source !== 'builtin')).toEqual([]);
  expect(frames.filter((frame) => frame.command === 'get_login_providers').flatMap((frame) => frame.data.providers)).toEqual([]);
});

test('a name split over two streamed pieces is found, and renamed in the pieces themselves', () => {
  const pieces = [{ delta: 'cat /Users/' }, { delta: 'someone/code' }, { delta: '/todo.js' }];
  const events = pieces.map((piece) => ({ event: { kind: 'frame', session: 's', frame: { type: 'message_update', messageId: 'm', assistantMessageEvent: { ...piece, contentIndex: 0 } } } }));
  const [stream] = streams(events);
  expect(whole(stream)).toBe('cat /Users/someone/code/todo.js');
  say(stream, 'cat /Users/you/code/todo.js');
  // The events themselves now say it, still in three pieces.
  const deltas = events.map(({ event }) => event.frame.assistantMessageEvent.delta);
  expect(deltas.join('')).toBe('cat /Users/you/code/todo.js');
  expect(deltas.every((delta) => delta.length > 0)).toBe(true);
});
