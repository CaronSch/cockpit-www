/** Connect either Cockpit page to the same recording without changing the host page's globals. */
/** @typedef {typeof import('./daemon.js').demo} Demo */
/** @typedef {HTMLIFrameElement & { demo?: Demo }} DemoFrame */
const frame = /** @type {DemoFrame | null} */ (frameElement);
const phone = location.pathname.endsWith('/phone.html');
const demo = frame?.demo ?? (await import('./daemon.js')).demo;

// In the phone, Back goes to Sessions, never out of the landing page. The one conversation
// is open from the start, just as on a phone opened from a notification.
/** @typedef {{ params: import('./src/layout/grid-model.js').LeafParams } | null} PhoneState */
export const phoneHistory = {
  state: /** @type {PhoneState} */ ({ params: demo.agent.params ?? {} }),
  /** @param {PhoneState} state */
  replaceState(state) { this.state = state; },
  /** @param {PhoneState} state */
  pushState(state) { this.state = state; },
  back() {
    this.state = null;
    dispatchEvent(new PopStateEvent('popstate'));
  },
};

const now = demo.now;
globalThis.Date = new Proxy(Date, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
  get: (target, key) => (key === 'now' ? now : Reflect.get(target, key)),
});

// Each screen has its own preferences and drafts. Nothing survives a replay.
const zoom = matchMedia('(max-width: 1150px), (max-height: 560px)').matches ? '1' : '1.2';
const kept = new Map([['cockpit.zoom', zoom], ['cockpit.settings', '{"onlyResponses":true}']]);
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (/** @type {string} */ key) => kept.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, String(value)),
    removeItem: (/** @type {string} */ key) => void kept.delete(key),
  },
});
Object.defineProperty(globalThis, 'indexedDB', { value: undefined });
addEventListener('beforeunload', (event) => event.stopImmediatePropagation());

// A window also saves its own settings as the agent works. Only a change to the grid itself
// hands it over to the visitor. Catch that at the edit, before Cockpit's debounced save.
/** @param {import('./src/layout/grid-model.js').Tree} tree */
const layout = (tree) => JSON.stringify(tree, (key, value) => key === 'params' ? undefined : value);
/** @param {import('./src/layout/grid-model.js').Tree} before @param {typeof before} after */
export function layoutChanged(before, after) {
  if (layout(before) !== layout(after)) demo.takeOver();
}

// Pin the comparison while it loads and the scheduled turn arrives, even if the
// transcript lost its place as the plot grew. A reader who scrolls away takes over.
/** @type {number | undefined} */
let pinned;
/** @param {HTMLElement} pane */
export function frameChart(pane) {
  if (phone || !demo.chartReady || (pinned !== undefined && pane.scrollTop !== pinned)) return false;
  // A chart's box gets its shadow root once it is drawn, and only then has its height.
  const box = pane.querySelector('.md-visual');
  const plot = box?.shadowRoot ? box.parentElement : null;
  if (!plot || !pane.clientHeight) return false;
  const card = plot.getBoundingClientRect();
  const table = pane.querySelector('.md-table')?.getBoundingClientRect();
  const top = table && card.bottom - table.top + 20 <= pane.clientHeight ? table.top : card.top;
  pane.scrollTop += top - pane.getBoundingClientRect().top - 8;
  pinned = pane.scrollTop;
  return true;
}

class Stream {
  /** @type {((message: MessageEvent) => void) | null} */
  onmessage = null;

  constructor() {
    // Cockpit assigns its message handler once the constructor returns.
    queueMicrotask(() => {
      const disconnect = demo.connect((data) => this.onmessage?.(new MessageEvent('message', { data })));
      window.addEventListener('pagehide', (event) => { if (!event.persisted) disconnect(); });
      if (frame?.classList.contains('desktop')) frame.dispatchEvent(new CustomEvent('ready', { detail: demo }));
      else if (!frame?.demo) demo.play();
    });
  }
}
globalThis.EventSource = /** @type {typeof EventSource} */ (/** @type {unknown} */ (Stream));

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = /** @type {typeof fetch} */ (
  async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    return demo.answer(init?.method ?? 'GET', url, typeof init?.body === 'string' ? JSON.parse(init.body) : null);
  }
);
