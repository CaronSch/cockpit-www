/**
 * The landing page's behaviour: Copy buttons on its command lines, and the live demo's frame:
 * loaded only on a wide screen, started once it is well in view or clicked, scaled to fit, and
 * taking the pointer and the keyboard only once clicked.
 */

for (const button of document.querySelectorAll('.cmd-copy')) {
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(button.parentElement?.querySelector('code')?.textContent ?? '');
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = 'Copy'), 1500);
  });
}

/** The viewport the demo is laid out for, in CSS pixels: the iframe keeps it and is scaled. */
const DEMO_WIDTH = 1360;

const demo = /** @type {HTMLElement} */ (document.querySelector('.demo'));
const frame = /** @type {HTMLElement} */ (demo.querySelector('.demo-frame'));
const view = /** @type {HTMLElement} */ (demo.querySelector('.demo-view'));
const iframe = /** @type {HTMLIFrameElement} */ (demo.querySelector('iframe'));
const cover = /** @type {HTMLButtonElement} */ (demo.querySelector('.demo-cover'));
const replay = /** @type {HTMLButtonElement} */ (demo.querySelector('.demo-replay'));
/** Narrower than this, the demo would be scaled until its text cannot be read. */
const wide = matchMedia('(min-width: 1024px)');
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * `poster`: the screenshot alone, on a screen too narrow for the demo. `idle`: the demo plays
 * under a cover, so scrolling the page over it never gets stuck in it. `active`: it takes the
 * pointer and the keyboard.
 * @param {'poster' | 'idle' | 'active'} state
 */
function show(state) {
  demo.dataset.state = state;
  iframe.inert = state !== 'active';
}

/** Loads the demo, which plays its scene from the start; loads it again once it is there. */
function start() {
  inView.disconnect();
  // Cockpit moves the frame's address as its visitor switches workspace, so setting `src` again
  // would be a step in the page's history, and Back would replay the demo: it is replaced.
  if (iframe.hasAttribute('src')) iframe.contentWindow?.location.replace(iframe.src);
  else iframe.src = iframe.dataset.src ?? '';
}

// The demo starts by itself once it reaches the upper three fifths of the window: started with
// the page, its scene would be over before a reader of the headline scrolled down to it. Not
// for a visitor who asked for less motion: theirs starts when they click it. Until it starts,
// the screenshot shows.
const inView = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting && wide.matches && !lessMotion.matches) start();
  },
  { rootMargin: '0px 0px -40% 0px' },
);

function place() {
  if (!wide.matches) {
    show('poster');
    return;
  }
  // Watched anew, so that a window widened with the demo already in view starts it too.
  if (!iframe.hasAttribute('src')) {
    inView.unobserve(view);
    inView.observe(view);
  }
  if (demo.dataset.state === 'poster') show('idle');
}

/** Gives the page its pointer and keyboard back once either goes elsewhere. @param {Event} event */
function leave(event) {
  if (demo.dataset.state === 'active' && !frame.contains(/** @type {Node} */ (event.target))) show('idle');
}

new ResizeObserver(([entry]) => {
  demo.style.setProperty('--demo-scale', String(entry.contentRect.width / DEMO_WIDTH));
}).observe(view);

wide.addEventListener('change', place);
place();

cover.addEventListener('click', () => {
  if (!iframe.hasAttribute('src')) start();
  show('active');
  iframe.focus();
});
replay.addEventListener('click', start);
document.addEventListener('pointerdown', leave);
document.addEventListener('focusin', leave);
// The frame shows once the demo is in it: with no address yet it has loaded too, a blank page.
iframe.addEventListener('load', () => iframe.classList.toggle('is-loaded', iframe.hasAttribute('src')));
