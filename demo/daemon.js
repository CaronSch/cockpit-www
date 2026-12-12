/**
 * The demo's stand-in for Cockpit's daemon, loaded ahead of Cockpit's own page code: it answers
 * the page's requests from the recording, plays the recorded event stream back as it came, and
 * sets the page's clock to the recording's, so every time reads as it did then. What a visitor
 * changes that a window alone can show (the layout and workspaces, what they have read) is kept
 * for as long as the page is open, by the daemon's own rules, and nothing longer: every load
 * starts from the recording, and nothing is left in the visitor's browser. Anything else that
 * needs a real daemon (a prompt, a terminal, a sign-in) is answered "not in this demo".
 *
 * Cockpit's page reaches its daemon through `fetch` and `EventSource` (src/daemon/client.js),
 * so standing in for those two is all it takes: Cockpit's own code runs unchanged. The one
 * thing it asks for another way is an image an agent's reply shows from disk (an `<img>` of
 * `/api/file`), which a scene must therefore not have.
 */
import recording from './recording.json' with { type: 'json' };
import { answerAt, playbackTimes, recordingTime } from './replay.js';
import { applyDrop, findLeaf } from './src/layout/grid-model.js';
import { newWorkspaceId, nextWorkspaceName, workspaceName } from './src/workspace/model.js';

/** @import { Recording } from './replay.js' */
/** @import { Leaf } from './src/layout/grid-model.js' */
/** @import { Workspace } from './daemon/wire.js' */

const { startedAt, events, answers } = /** @type {Recording} */ (/** @type {unknown} */ (recording));
const due = playbackTimes(events);
const NOT_HERE = 'Not in this demo: nothing runs here. Install Cockpit to do it for real.';

/** When the page opened its stream, on the page's own clock: the playback's start. @type {number | null} */
let playingSince = null;
/** The time in the recording now, in ms after its start: it stands still until the playback starts. */
const recorded = () => (playingSince === null ? 0 : recordingTime(events, due, performance.now() - playingSince));

// The page's clock is the recording's: "2 minutes ago" and "tomorrow at 9" stay true whenever
// the demo is watched.
const now = () => startedAt + recorded();
globalThis.Date = new Proxy(Date, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length > 0 ? args : [now()], newTarget),
  get: (target, key) => (key === 'now' ? now : Reflect.get(target, key)),
});

// What Cockpit keeps per browser (the workspace shown last, Config's choices) lasts as long as
// the page, so the next load starts on the scene again. Cockpit reads and writes it through
// these three alone (src/ui/prefs.js, src/workspace/shown.js).
/** @type {Map<string, string>} */
const kept = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (/** @type {string} */ key) => kept.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, String(value)),
    removeItem: (/** @type {string} */ key) => void kept.delete(key),
  },
});
// Cockpit keeps the diagrams it drew in a database, and draws them again without one
// (src/omp/visuals.js).
Object.defineProperty(globalThis, 'indexedDB', { value: undefined });
// Nothing typed here can be saved, so leaving never asks: this listener is the first, and
// stops the one a file window with unsaved edits would answer with.
addEventListener('beforeunload', (event) => event.stopImmediatePropagation());

/** The stream's first event: the daemon's state as the page loaded, which requests made before it draw on too. */
const hello = events[0].event;
/** The workspaces as they stand, the visitor's changes included. @type {Workspace[]} */
let workspaces = hello.workspaces;
/** The unread conversations as the recording last had them, by omp's id: since when. @type {Record<string, number>} */
let unread = hello.unread;
/** When the visitor read, or marked unread, a conversation: later than the recording's mark, it wins. @type {Record<string, { at: number, unread: boolean }>} */
const marked = {};
/** The scheduled prompts and their runs as the daemon last told of them, less the runs the visitor has looked at since. */
let schedule = { kind: 'schedule', ...hello.schedule };

/** What is unread now: the recording's marks, but for what the visitor did since. */
function unreadNow() {
  const all = { ...unread };
  for (const [id, mark] of Object.entries(marked)) {
    if ((all[id] ?? 0) > mark.at) continue;
    if (mark.unread) all[id] = mark.at;
    else delete all[id];
  }
  return all;
}

/** The page's event stream, once it has opened it. @type {Stream | null} */
let stream = null;

/** Sends the page an event. @param {any} event */
const send = (event) => stream?.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) }));

/** The next recorded event to play. */
let next = 0;

/** Plays every recorded event that is due, and comes back for the next. */
function play() {
  playingSince ??= performance.now();
  const elapsed = performance.now() - playingSince;
  for (; next < events.length && due[next] <= elapsed; next++) {
    const { event } = events[next];
    if (event.kind === 'schedule') schedule = event;
    if (event.kind === 'unread') unread = event.unread;
    if (event.kind === 'hello') send({ ...event, workspaces, unread: unreadNow() });
    else send(event.kind === 'unread' ? { ...event, unread: unreadNow() } : event);
  }
  if (next < events.length) setTimeout(play, due[next] - elapsed);
}

/**
 * The page's event stream: as much of `EventSource` as Cockpit's client uses of the one stream
 * it opens. It never fails, so what the client's error handler reads of one is not here.
 */
class Stream {
  /** @type {((message: MessageEvent) => void) | null} */
  onmessage = null;

  constructor() {
    stream = this;
    // The page sets `onmessage` after this returns: the first event waits for it.
    setTimeout(play);
  }
}
globalThis.EventSource = /** @type {typeof EventSource} */ (/** @type {unknown} */ (Stream));

/** @param {unknown} body @param {number} [status] */
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const done = () => new Response(null, { status: 204 });
/** @param {number} status @param {string} error */
const refused = (status, error) => json({ error }, status);

/**
 * Keeps the workspaces as changed, and tells the page once its request is on its way, as the
 * daemon tells every page.
 * @param {Workspace[]} next
 */
function keep(next) {
  workspaces = next;
  queueMicrotask(() => send({ kind: 'workspaces', workspaces }));
}

/**
 * A change to the workspaces, by the daemon's rules (Cockpit's daemon/workspace.js).
 * @param {string} method @param {string | undefined} id @param {string | undefined} verb @param {any} body
 */
function changeWorkspaces(method, id, verb, body) {
  if (!id) {
    if (method !== 'POST') return null;
    const made = { id: newWorkspaceId(), name: workspaceName(body?.name) ?? nextWorkspaceName(workspaces.map((w) => w.name)), rev: 0, tree: null };
    keep([...workspaces, made]);
    return json(made, 201);
  }
  const current = workspaces.find((w) => w.id === id);
  /** @param {Workspace} next */
  const replace = (next) => keep(workspaces.map((w) => (w.id === id ? next : w)));
  if (method === 'PUT' && !verb) {
    // A layout made from an older one is refused, and gives way to the one kept.
    if (!current || current.rev !== body?.base) return json({ error: 'the workspace changed since this layout was loaded', current: current ?? null }, 409);
    replace({ ...current, rev: current.rev + 1, tree: body.tree });
    return json({ rev: current.rev + 1 });
  }
  if (!current) return refused(404, 'no such workspace');
  if (method === 'PATCH' && !verb) {
    const name = workspaceName(body?.name);
    if (name === null) return refused(400, 'a workspace name is 1 to 40 characters');
    replace({ ...current, name });
    return done();
  }
  if (method === 'DELETE' && !verb) {
    if (workspaces.length === 1) return refused(409, 'the last workspace cannot be deleted');
    keep(workspaces.filter((w) => w.id !== id));
    return done();
  }
  if (method === 'POST' && verb === 'windows') {
    /** @type {Leaf} */
    const leaf = body?.leaf;
    if (findLeaf(current.tree, leaf.id)) return refused(409, 'that window is in this workspace already');
    replace({ ...current, rev: current.rev + 1, tree: applyDrop(current.tree, { source: { kind: 'new', leaf }, target: { kind: 'edge' }, dir: 'right' }) });
    return done();
  }
  return null;
}

/**
 * The daemon's answer to a request of the page's.
 * @param {string} method @param {URL} url @param {any} body its JSON body, parsed
 */
function answer(method, url, body) {
  const [area, id, verb] = url.pathname.slice('/api/'.length).split('/').map(decodeURIComponent);
  if (area === 'workspaces') {
    if (method === 'GET') return json({ workspaces });
    const changed = changeWorkspaces(method, id, verb, body);
    if (changed) return changed;
  }
  if (area === 'unread' && id && (method === 'PUT' || verb === 'read')) {
    // Read as it was at the time the page says, the daemon's rule (Cockpit's daemon/unread.js).
    marked[id] = method === 'PUT' ? { at: now(), unread: true } : { at: body.at, unread: false };
    send({ kind: 'unread', unread: unreadNow() });
    return done();
  }
  if (method === 'POST' && area === 'schedule' && verb === 'seen') {
    // The runs looked at, one conversation's or all, are no longer counted as unseen. The page
    // is told only when that changes a count, as the daemon tells it: the window that looked
    // reads its runs again on being told, and would look, and be told, without end.
    /** @param {string} file */
    const looked = (file) => !body.sessionFile || body.sessionFile === file;
    const counts = Object.entries(schedule.runCounts);
    if (counts.some(([file, count]) => looked(file) && count.unseen > 0)) {
      schedule = { ...schedule, runCounts: Object.fromEntries(counts.map(([file, count]) => [file, looked(file) ? { ...count, unseen: 0 } : count])) };
      send(schedule);
    }
    return done();
  }
  // A window in use keeps its session awake: nothing to keep here.
  if (method === 'POST' && verb === 'seen') return done();
  const given = answers[`${method} ${url.pathname}${url.search}`];
  if (!given) return refused(method === 'GET' ? 404 : 501, NOT_HERE);
  const said = answerAt(given, recorded()).body;
  // Whether a quiet run that ended has been seen is the visitor's doing, not the recorder's,
  // who looked at it later on: seen once the visitor has looked at its conversation's runs.
  if (area === 'schedule' && id === 'runs') {
    return json({ ...said, runs: said.runs.map((/** @type {any} */ run) => (run.endedAt !== null && !run.notify ? { ...run, seen: !schedule.runCounts[run.target.sessionFile]?.unseen } : run)) });
  }
  return json(said);
}

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = /** @type {typeof fetch} */ (
  async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    return answer(init?.method ?? 'GET', url, typeof init?.body === 'string' ? JSON.parse(init.body) : null);
  }
);
