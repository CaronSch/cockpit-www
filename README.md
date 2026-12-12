# cockpit-www

The landing page for [Cockpit](https://github.com/CaronSch/cockpit), with a live demo of the
workbench in it: <https://caronsch.github.io/cockpit-www/>

## How it is made

- **The page** is plain files: `index.html`, `styles/`, `src/site.js`, `assets/`. No framework,
  and nothing is compiled: the build only puts it beside the demo, whose copy of Cockpit's
  design tokens gives it the workbench's colours and fonts. It makes no third-party requests
  (its fonts are in `assets/`) and sets no cookies. Its screenshots are taken from the demo, so
  they show the recording too: take them again after recording a new one.
- **The demo** is Cockpit's own page, copied at build time from the commit `cockpit.ref` names,
  running without a daemon. `demo/daemon.js` stands in for it: it answers the page's requests
  from `demo/recording.json`, plays the recorded event stream back in time, and sets the page's
  clock to the recording's. Windows drag, split, stack and switch workspace as in Cockpit;
  anything that needs a real daemon answers "not in this demo".
- **Hosting** is GitHub Pages, free for a public repository. `.github/workflows/site.yml`
  checks and builds every pull request, and deploys every push to `main`.

## Working on it

```bash
bun install
bun run dev         # builds dist/ and serves it at http://localhost:4780/cockpit-www/
bun run typecheck   # tsc over JSDoc types
bun run test        # the playback arithmetic, and the recording's privacy check
```

`bun run dev` serves under `/cockpit-www/`, as GitHub Pages does, so a link that only works from
the root of an address fails here too. Every address in the page is relative.

## Recording the demo

The recording is public the moment it is merged, so it is made in a clean room and checked
three times. `bun run record` gives the daemon a home, state and session folders of its own
(`/Users/Shared/home/you` on a Mac, kept until the next recording), none of this machine's
environment, and omp none of its instructions, skills, rules, extensions or MCP servers.
`bun run cut` lets through only the requests it lists, renames the room `/Users/you`, and stops
if the result still names the machine or a path outside the room. `bun run test` then looks
for the shapes of any machine's details (paths, addresses, time zones, tokens).

No check knows what an agent may read and repeat: keep the scene to the room's own project, show
no image from disk in it (the demo has no daemon to serve one), and read the recording through
before it is merged.

1. `bun run record`, and open the address it prints. The workbench must be empty: windows of
   yours mean the daemon is not in the clean room, so stop.
2. Set the scene. Start three agents in `~/code/todo`:
   - a reviewer: *Review todo.js for bugs. Reply with a short table (bug, severity, fix), worst
     first. Do not change any file.* Then: *Every morning at 9, send me a one-line summary of
     the open todos in todos.json.*
   - one that asks: *I want todos to have a priority (high, normal or low). Before changing
     anything, ask me one question: how `list` should order them.* Leave its question open.
   - the builder, with no prompt yet.
3. Arrange the windows as visitors should find them (the demo is laid out for 1360 by 820):
   the builder on the left; the asking agent, a Timeline and Sessions on the right. Name the
   workspace, and add a second one with the reviewer beside `todo.js`.
4. Reload the page. This page load is the scene visitors watch. Send the builder its task from
   another tab or the daemon's API, so the message box stays empty: *Add optional due dates to the todo
   CLI: `add` takes `--due YYYY-MM-DD` anywhere in its arguments, and `list` shows `(due …)`
   after the text, soonest first. Smoke-test on a copy in a `scratch/` folder inside the project
   and delete it afterwards, so the real todos.json stays untouched. In your reply, give a table
   of the cases you tried and a small Mermaid flowchart of how a command goes through todo.js.
   When you are done, schedule a quiet check for one minute from now that the real todos.json
   still parses.*
5. Wait for the quiet check to run, and reload once more. In this last page load, click what a
   visitor may click, so its answer is in the recording: each file named in a reply, the plan
   and scheduled-runs chips, Stats, the other workspace. Clicked in the scene's own page load,
   they would end it with its conversations read.
6. Ctrl+C the recorder, then `bun run cut` (it takes the page load before the last as the
   scene) and `bun run dev`, and watch the demo through.

## Moving to a newer Cockpit

Put the commit in `cockpit.ref` and record the demo again: the build refuses a recording made
from another commit, as the daemon's events and the page's requests change between them. It also
stops if Cockpit's `index.html` no longer has what it rewrites.
