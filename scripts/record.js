/**
 * Records a Cockpit daemon for the demo. `bun run record` builds a clean room (`ROOM`: a home of
 * its own, with the demo's small project in it), starts Cockpit's daemon from the pinned commit
 * there, and puts a proxy in front of it that keeps every event its streams send and every JSON
 * answer to a request, each with the time it came. Open the address it prints, play the scene
 * (README: Recording the demo), and Ctrl+C writes `.cache/recording.raw.json`; `bun run cut`
 * then makes the demo's recording from it.
 *
 * The clean room is what keeps this machine out of the demo: the daemon gets a home, state and
 * session folders of its own and none of this machine's environment, and omp none of its
 * instructions, skills, rules, extensions or MCP servers, only its account to sign in with. The
 * raw recording still holds whatever the daemon said, so it stays in `.cache/`, which git
 * ignores: only what `cut.js` lets through is published.
 *
 *   bun scripts/record.js [--port 4778]   the proxy's port; the daemon takes the next one
 */
import { writeFileSync } from 'node:fs';
import { chmod, cp, mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { $ } from 'bun';
import { cockpit, ROOT } from './cockpit.js';

/**
 * @typedef {{ at: number, event: any }} RawEvent an event of a stream, and when it came (epoch ms)
 * @typedef {{ openedAt: number, events: RawEvent[] }} RawStream one page load's connection
 * @typedef {{ at: number, method: string, url: string, status: number, body: any }} RawAnswer a request's JSON answer, and when it was asked for
 * @typedef {{ token: string, streams: RawStream[], answers: RawAnswer[] }} RawRecording `token`: the recorded daemon's access token, which must never be published
 */

export const RAW = join(ROOT, '.cache', 'recording.raw.json');
/**
 * The clean room: the recorded daemon's home, which `cut.js` renames in what it publishes. It
 * stands apart from this checkout and from its user's home, alone in a folder, so that an agent
 * looking in the folders right above its project finds nothing of this machine's.
 */
export const ROOM = '/Users/Shared/home/you';

/**
 * Builds the clean room afresh: the demo's project as a git repository, and the omp the daemon
 * runs there.
 * @returns {Promise<{ omp: string, project: string }>}
 */
async function cleanRoom() {
  await rm(ROOM, { recursive: true, force: true });
  const project = join(ROOM, 'code', 'todo');
  await cp(join(ROOT, 'demo', 'project'), project, { recursive: true });
  await $`git init -q && git add . && git -c user.name=You -c user.email=you@example.com commit -qm "A tiny todo list"`.cwd(project);
  await mkdir(join(ROOM, 'tmp'));
  const real = Bun.which('omp');
  if (!real) throw new Error('omp is not on PATH: Cockpit needs it (https://omp.sh)');
  // Its journals go in a folder for the project, as omp keeps them and Cockpit lists them.
  // `--only-mcp` loads the servers it names and no other: this names none there is.
  const omp = join(ROOM, 'omp');
  await Bun.write(omp, `#!/bin/sh\nexec "${real}" --session-dir "${join(ROOM, 'sessions', 'todo')}" --no-context-files --no-skills --no-rules --no-extensions --only-mcp cockpit-demo-none "$@"\n`);
  await chmod(omp, 0o755);
  return { omp, project };
}

/**
 * Starts Cockpit's daemon in the clean room, to end when this script does; resolves with its
 * access token once it is up.
 * @param {number} port @returns {Promise<string>}
 */
async function startDaemon(port) {
  const { omp, project } = await cleanRoom();
  const env = {
    // Nothing of this machine's environment but where its programs are: an agent's shell has it
    // all. An agent launched by Cockpit also has COCKPIT_STATE_DIR there, naming its user's real
    // state, which this daemon would load and write instead of the room's.
    PATH: process.env.PATH ?? '',
    SHELL: process.env.SHELL ?? '/bin/sh',
    TERM: 'xterm-256color',
    LANG: 'en_US.UTF-8',
    HOME: ROOM,
    USER: 'you',
    LOGNAME: 'you',
    // Agents say the time zone they are told, and the machine's says where it is; its own
    // temporary folder carries an id of its user.
    TZ: 'UTC',
    TMPDIR: join(ROOM, 'tmp'),
    // Without these, git signs an agent's commit with the machine's user and host names.
    GIT_AUTHOR_NAME: 'You',
    GIT_AUTHOR_EMAIL: 'you@example.com',
    GIT_COMMITTER_NAME: 'You',
    GIT_COMMITTER_EMAIL: 'you@example.com',
    // Cockpit looks for updates to its own checkout. Here it is not one, and git would find
    // this site's around it instead.
    GIT_CEILING_DIRECTORIES: join(ROOT, '.cache'),
    COCKPIT_STATE_DIR: join(ROOM, '.cockpit'),
    COCKPIT_OMP_SESSIONS: join(ROOM, 'sessions'),
    // omp's account is all the room takes from the machine.
    PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR ?? join(homedir(), '.omp', 'agent'),
  };
  const child = Bun.spawn(['bun', 'daemon/main.js', '--port', String(port), '--omp', omp, '--cwd', project], { cwd: await cockpit(), env, stdout: 'pipe', stderr: 'inherit' });
  process.on('exit', () => child.kill());
  const { promise, resolve, reject } = /** @type {PromiseWithResolvers<string>} */ (Promise.withResolvers());
  // Its output is read to the end, so the daemon never writes to a closed pipe.
  void (async () => {
    const decoder = new TextDecoder();
    let said = '';
    for await (const chunk of child.stdout) {
      said += decoder.decode(chunk, { stream: true });
      const token = /\?token=([0-9a-f]+)\s/.exec(said)?.[1];
      if (token) resolve(token);
    }
    reject(new Error(`Cockpit's daemon ended before it was up:\n${said}`));
  })();
  return promise;
}

/**
 * Keeps a stream's events as they pass, read off a copy of its body.
 * @param {ReadableStream<Uint8Array>} body @param {RawEvent[]} events
 */
async function keepEvents(body, events) {
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    for (let end = pending.indexOf('\n\n'); end >= 0; end = pending.indexOf('\n\n')) {
      // One message: its `data:` lines are the event; ids and heartbeat comments are the wire's own.
      const data = pending.slice(0, end).split('\n').filter((line) => line.startsWith('data: '));
      pending = pending.slice(end + 2);
      if (data.length > 0) events.push({ at: Date.now(), event: JSON.parse(data.map((line) => line.slice(6)).join('\n')) });
    }
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '4778' } } });
  const port = Number(values.port);
  const daemon = new URL(`http://127.0.0.1:${port + 1}`);
  const token = await startDaemon(port + 1);
  // The scene's switches: decision reviews on, and no Setup window, which shows this machine's sign-ins.
  const set = await fetch(new URL('/api/settings', daemon), {
    method: 'PUT',
    headers: { cookie: `ac_token=${token}`, origin: daemon.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ decisionReview: true, setupDone: true }),
  });
  if (!set.ok) throw new Error(`the daemon refused the scene's settings: ${set.status} ${await set.text()}`);

  /** @type {RawRecording} */
  const raw = { token, streams: [], answers: [] };
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port,
    idleTimeout: 0, // a stream stays open for as long as its page does
    async fetch(req) {
      const at = Date.now();
      const { pathname, search } = new URL(req.url);
      const headers = new Headers(req.headers);
      headers.delete('host');
      // The daemon answers its own origin only (its guard), and the page's is this proxy's.
      if (headers.has('origin')) headers.set('origin', daemon.origin);
      const res = await fetch(new URL(pathname + search, daemon), { method: req.method, headers, body: req.body, redirect: 'manual', signal: req.signal });
      // `fetch` has undone any compression, so the answer goes on plain.
      const plain = new Headers(res.headers);
      plain.delete('content-encoding');
      plain.delete('content-length');
      /** @param {BodyInit | null} body */
      const answer = (body) => new Response(body, { status: res.status, headers: plain });
      if (!pathname.startsWith('/api/') || !res.body) return answer(res.body);
      if (pathname === '/api/stream') {
        const [page, kept] = res.body.tee();
        /** @type {RawStream} */
        const stream = { openedAt: at, events: [] };
        raw.streams.push(stream);
        void keepEvents(kept, stream.events).catch(() => {}); // the page closing it ends the copy too
        return answer(page);
      }
      const bytes = await res.arrayBuffer();
      if (res.headers.get('content-type')?.includes('json')) {
        raw.answers.push({ at, method: req.method, url: pathname + search, status: res.status, body: JSON.parse(new TextDecoder().decode(bytes)) });
      }
      return answer(bytes);
    },
  });
  // Not `cockpit.localhost`: a cookie is its host's whatever the port, so this daemon's would
  // replace the one a Cockpit of the recorder's own keeps there, and sign it out.
  console.log(`Recording. Open http://127.0.0.1:${server.port}/?token=${token} and play the scene; Ctrl+C keeps it.`);

  // Written in one go: a second signal arriving meanwhile must not find the file half written.
  const keep = () => {
    writeFileSync(RAW, JSON.stringify(raw));
    console.log(`Kept ${raw.streams.length} page loads and ${raw.answers.length} answers in ${RAW}`);
    process.exit(0);
  };
  process.on('SIGINT', keep);
  process.on('SIGTERM', keep);
}
