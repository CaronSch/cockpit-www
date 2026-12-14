/**
 * One in-memory daemon shared by Cockpit's desktop and phone pages. Both receive the very same
 * events on the same clock, including changes made in the other frame. What a visitor
 * changes that a window alone can show (the layout and workspaces, what they have read) is kept
 * for as long as the page is open, by the daemon's own rules, and nothing longer: every load
 * starts from the recording, and nothing is left in the visitor's browser. Anything else that
 * needs a real daemon (a prompt, a terminal, a sign-in) is answered "not in this demo".
 */
import recording from './recording.json' with { type: 'json' };
import { answerAt, playbackTimes, recordingTime } from './replay.js';
import { applyDrop, branch, findLeaf } from './src/layout/grid-model.js';
import { newWorkspaceId, nextWorkspaceName, workspaceName } from './src/workspace/model.js';

/** @import { Recording } from './replay.js' */
/** @import { Leaf } from './src/layout/grid-model.js' */
/** @import { Workspace } from './daemon/wire.js' */

const { startedAt, events, answers } = /** @type {Recording} */ (/** @type {unknown} */ (recording));
const hello = events[0].event;
const [agent, runs] = /** @type {Leaf[]} */ (hello.workspaces[0].tree.children);

// Edit points in this recording, located by the action, not by a wall clock. The table and
// chart arrive in the same burst, so give the visitor time to read one before drawing the other.
const prompt = events.findIndex(({ event }) => event.frame?.message?.role === 'user' && event.frame.type === 'message_end');
const scheduled = events.findIndex(({ event }) => event.kind === 'schedule');
const table = events.findIndex(({ event }) => event.frame?.assistantMessageEvent?.delta?.includes('```vega'));
// The final table cell and the start of the code fence share a token batch. Move the
// fence to the next batch so the reading pause doesn't leave half a tag on screen.
const lastCell = events[table].event.frame.assistantMessageEvent;
const firstLine = events[table + 1].event.frame.assistantMessageEvent;
const fence = lastCell.delta.indexOf('```');
firstLine.delta = lastCell.delta.slice(fence) + firstLine.delta;
lastCell.delta = lastCell.delta.slice(0, fence);
const chart = events.findIndex(({ event }) => event.frame?.type === 'agent_end');
const check = events.findIndex(({ event }, i) => i > chart && event.kind === 'schedule');
const due = playbackTimes(events, new Map([[prompt, 1500], [scheduled, 2500], [table, 3600], [chart, 5000], [check, 1800]]));
const NOT_HERE = 'Not in this demo: nothing runs here. Install Cockpit to do it for real.';

let position = due[prompt];
/** @type {number | null} */
let playingSince = null;
let timer = 0;
let guided = true;
let cue = 'The agent reads the load test';
const elapsed = () => playingSince === null ? position : position + performance.now() - playingSince;
const recorded = () => recordingTime(events, due, elapsed());

// The page's clock is the recording's: "2 minutes ago" and "tomorrow at 9" stay true whenever
// the demo is watched.
const now = () => startedAt + recorded();
/** The workspaces as they stand, the visitor's changes included. @type {Workspace[]} */
let workspaces = [{ ...hello.workspaces[0], tree: agent }];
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

/** @typedef {(data: string) => void} Listener */
/** @type {Set<Listener>} */
const listeners = new Set();
/** @param {any} event */
function send(event) {
  const data = JSON.stringify(event);
  for (const listener of listeners) listener(data);
}

/** Add a pane, then give the plot more room. Never rearrange a visitor's own layout. */
function arrange() {
  if (document.querySelector('.is-dragging, .is-resizing')) guided = false;
  if (!guided) return;
  const current = workspaces[0];
  const file = /** @type {Leaf} */ ({
    kind: 'leaf', id: 'w_loadtest', widget: 'file', params: { path: `${agent.params?.cwd}/load.csv` },
  });
  const side = next === events.length ? branch('col', [runs, file], [0.62, 0.38]) : runs;
  const tree = branch('row', [findLeaf(current.tree, agent.id) ?? agent, side], next > table ? [0.66, 0.34] : [0.56, 0.44]);
  keep([{ ...current, rev: current.rev + 1, tree }]);
}

let next = 0;
function update() {
  frameElement?.dispatchEvent(new CustomEvent('playback', { detail: { cue, playing: playingSince !== null, ended: next === events.length } }));
}

/** Deliver all events now due in order. Skipping to the end needs just the last layout. */
function tick() {
  const at = elapsed();
  const before = next;
  for (; next < events.length && due[next] <= at; next++) {
    const { event } = events[next];
    if (event.kind === 'schedule') schedule = event;
    if (event.kind === 'unread') unread = event.unread;
    if (event.kind === 'hello') send({ ...event, workspaces, unread: unreadNow() });
    else send(event.kind === 'unread' ? { ...event, unread: unreadNow() } : event);
  }
  const ended = next === events.length;
  const previousCue = cue;
  if (ended) {
    position = due[next - 1];
    playingSince = null;
    cue = 'Drag a title bar to move a window, or a divider to resize';
  } else if (next > check) cue = 'The agent checks back on its own';
  else if (next > chart) cue = 'The chart compares both indexes under load';
  else if (next > table) cue = 'The agent builds a comparison table';
  else if (next > scheduled) cue = 'The agent schedules its own follow-up';
  if (ended || (before <= scheduled && next > scheduled) || (before <= table && next > table)) arrange();
  if (cue !== previousCue || !before) update();
  if (playingSince !== null) timer = window.setTimeout(tick, due[next] - at);
}

function pause() {
  position = elapsed();
  playingSince = null;
  clearTimeout(timer);
  update();
}

export const demo = {
  now, answer, agent,
  get chartReady() { return guided && next > chart; },
  takeOver() { guided = false; },
  /** @param {Listener} listener */
  connect(listener) {
    // A phone that opens later catches up on the conversation, not another playback.
    if (next) {
      listener(JSON.stringify({ ...hello, workspaces, unread: unreadNow() }));
      for (let i = 1; i < next; i++) {
        const { event } = events[i];
        if (event.kind !== 'unread' && event.kind !== 'schedule') listener(JSON.stringify(event));
      }
      listener(JSON.stringify(schedule));
    }
    listeners.add(listener);
    if (!next) tick();
    return () => listeners.delete(listener);
  },
  pause,
  play() {
    if (playingSince !== null || next === events.length) return;
    playingSince = performance.now();
    update();
    tick();
  },
  finish() {
    clearTimeout(timer);
    position = due[events.length - 1];
    playingSince = null;
    tick();
  },
};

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
    guided = false;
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
