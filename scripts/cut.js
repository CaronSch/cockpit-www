/**
 * Cuts the demo's recording out of a raw one (`bun run record`): one page load's event stream
 * and the answers that page and those loaded after it were given, timed from the moment its
 * stream opened, with only what is listed here let through, and this machine renamed: the clean
 * room becomes a home of nobody's, its user `you`. Writes `demo/recording.json`, and refuses to
 * while it still names this machine.
 */
import { homedir, hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import { cockpitRef, ROOT } from './cockpit.js';
import { RAW, ROOM } from './record.js';
import { say, streams, whole } from './streams.js';

/** @import { RawRecording } from './record.js' */
/** @import { Recording } from '../demo/replay.js' */

/**
 * The requests whose answers the demo may hold, by their method and the start of their path.
 * Anything else the page asked for is left out, and the demo answers it "not in this demo".
 * What names this machine's accounts and tools (Setup, Phone access, Connectors, GitHub) must
 * never be listed here. Workspaces are not: the demo keeps those itself, from the stream's `hello`.
 */
const KEPT = [
  'GET /api/config',
  'GET /api/history',
  'GET /api/conversation',
  'GET /api/decisions/',
  'GET /api/asides/',
  'GET /api/annotations/',
  'GET /api/plans',
  'GET /api/schedule/runs',
  'GET /api/text',
  'GET /api/events/',
  'GET /api/subagent',
  'GET /api/stats',
];
/** A page asks its first questions just before it opens its stream: they are that page load's too. */
const LEAD_MS = 5000;
/** What the clean room, the recorded daemon's home, is called in the recording. */
const HOME = '/Users/you';
/**
 * What no window reads and says something of the machine's account with its model provider:
 * the provider's signature on what an agent thought, its ids for the requests, and which of
 * omp's stored credentials paid for them.
 */
const UNREAD = new Set(['thinkingSignature', 'requestId', 'responseId', 'credentialId']);

const user = userInfo().username;
const USER = new RegExp(`\\b${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
/** `text` with the room renamed, as its path stands in text and as a request's query spells it. @param {string} text */
const roomed = (text) => text.replaceAll(ROOM, HOME).replaceAll(encodeURIComponent(ROOM), encodeURIComponent(HOME));
/** `text` with this machine renamed: the room, and the user its files belong to (`ls -l` names them). @param {string} text */
const renamed = (text) => roomed(text).replace(USER, 'you');
/**
 * A tool call's arguments as the agent was still writing them: a room's path cut short, which no
 * renaming of the whole path finds, becomes the published one.
 * @param {string} key @param {unknown} value
 */
const unwritten = (key, value) => {
  if (UNREAD.has(key)) return undefined;
  if (typeof value === 'string' && ROOM.startsWith(value) && !HOME.startsWith(value)) return HOME;
  return value;
};

/**
 * An event as the demo publishes it: itself, less what it carries of this machine that no
 * window reads. What a process printed outside omp's protocol says whatever this machine did:
 * a scene has none, on its stream or read as an event too large for it.
 * @param {any} event
 */
function published(event) {
  if (['stderr', 'garbled', 'terminal'].includes(event.kind)) throw new Error(`the scene holds what a process printed outside omp's protocol (${JSON.stringify(event).slice(0, 200)}): record it again without that`);
  // Cockpit's own maintenance warnings: which tool versions this machine has, and where the
  // recorder's checkout is.
  if (event.kind === 'hello') return { ...event, risks: [] };
  const frame = event.kind === 'frame' ? event.frame : null;
  if (frame?.type === 'response' && frame.command === 'get_state' && frame.data) {
    // omp's whole system prompt and every tool's description, this machine's own agents among them.
    const { systemPrompt: _prompt, dumpTools: _tools, ...data } = frame.data;
    return { ...event, frame: { ...frame, data } };
  }
  // Which accounts this machine is signed in to.
  if (frame?.type === 'response' && frame.command === 'get_login_providers') return { ...event, frame: { ...frame, data: { providers: [] } } };
  // Slash commands from this machine's own files and extensions: omp's built-in ones stay.
  if (frame?.type === 'available_commands_update' && Array.isArray(frame.commands)) {
    return { ...event, frame: { ...frame, commands: frame.commands.filter((/** @type {any} */ command) => command?.source === 'builtin') } };
  }
  return event;
}

/** @type {RawRecording} */
const raw = await Bun.file(RAW).json();
// The scene is the page load before the last: the last is where what a visitor may click was
// clicked, in a page of its own so that the scene does not end with its conversations read.
const stream = raw.streams.at(-2);
if (stream?.events[0]?.event.kind !== 'hello') throw new Error(`of the ${raw.streams.length} page loads recorded, the one before the last has no events: the scene is played in one page load, and what a visitor may click is clicked in the next (README)`);
// The page's own requests, and those of the page loads after it, so a visitor clicking what was
// clicked there finds an answer.
const from = stream.openedAt - LEAD_MS;

/** @type {Recording['answers']} */
const answers = {};
/** How many answers were left out, by method and path. @type {Record<string, number>} */
const left = {};
for (const { at, method, url, status, body } of raw.answers) {
  if (at < from) continue;
  const asked = `${method} ${url.split('?')[0]}`;
  if (status !== 200 || !KEPT.some((kept) => asked.startsWith(kept))) {
    left[asked] = (left[asked] ?? 0) + 1;
    continue;
  }
  const given = (answers[`${method} ${url}`] ??= []);
  // An event too large for the stream is read this way: published as on the stream.
  const said = asked.startsWith('GET /api/events/') ? published(body) : body;
  // The same answer again says nothing new.
  if (JSON.stringify(given.at(-1)?.body) !== JSON.stringify(said)) given.push({ t: Math.max(0, at - stream.openedAt), body: said });
}

const events = stream.events
  // The demo keeps the workspaces itself, and says so as they change: the recording's own news
  // of them would undo a visitor's changes.
  .filter(({ event }) => event.kind !== 'workspaces')
  .map(({ at, event }) => ({ t: at - stream.openedAt, event: published(event) }));
const cockpitAt = await cockpitRef();
const written = () => JSON.stringify({ cockpit: cockpitAt, startedAt: stream.openedAt, events, answers }, unwritten);

// A path of this machine outside the room would pass for the room's once its user is renamed.
const outside = [written(), ...streams(events).map(whole)].map(roomed).join('\n');
const strayed = [homedir(), ROOT].filter((path) => outside.includes(path));
if (strayed.length > 0) throw new Error(`the recording holds paths outside the clean room (${strayed.join(', ')}): an agent looked there, so record the scene again`);

// What agents streamed is renamed whole: a name split over two pieces is still a name.
for (const pieces of streams(events)) {
  const said = whole(pieces);
  if (renamed(said) !== said) say(pieces, renamed(said));
}
const text = renamed(written());

/** @type {Recording} */
const recording = JSON.parse(text);
// The machine's names, where it is (agents say the time zone they are told), and the recorded
// daemon's access token, in the recording as it is written and as its windows show it.
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const names = [user, hostname().split('.')[0], raw.token, ...(zone === 'UTC' ? [] : [zone, zone.replace(/^.*\//, '').replaceAll('_', ' ')])];
const shown = [text, ...streams(recording.events).map(whole)].join('\n').toLowerCase();
const named = names.filter((name) => shown.includes(name.toLowerCase()));
if (named.length > 0) throw new Error(`the recording still names this machine (${named.join(', ')}): find where, and leave it out above`);

const file = join(ROOT, 'demo', 'recording.json');
await Bun.write(file, text);
const seconds = Math.round((recording.events.at(-1)?.t ?? 0) / 1000);
console.log(`${file}: ${recording.events.length} events over ${seconds} s, ${Object.values(answers).flat().length} answers, ${Math.round(text.length / 1024)} KB`);
for (const [asked, count] of Object.entries(left)) console.log(`  left out: ${asked} ×${count}`);
