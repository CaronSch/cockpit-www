/** The interactive replay and its companion phone. Smaller screens only load a screenshot. */
/** @import { Demo, DemoFrame } from '../demo/client.js' */

for (const button of document.querySelectorAll('.copy')) {
  button.addEventListener('click', async () => {
    const command = /** @type {HTMLElement} */ (button.previousElementSibling);
    try {
      await navigator.clipboard.writeText(command.innerText);
      button.textContent = 'Copied';
    } catch {
      getSelection()?.selectAllChildren(command);
      button.textContent = 'Selected';
    }
    setTimeout(() => (button.textContent = 'Copy'), 1500);
  });
}

const screen = /** @type {HTMLSourceElement} */ (document.querySelector('picture source'));
const image = /** @type {HTMLImageElement} */ (document.querySelector('picture img'));
const enlarge = /** @type {HTMLAnchorElement} */ (document.querySelector('.enlarge'));
const small = matchMedia(screen.media);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
for (const button of document.querySelectorAll('.switcher button')) {
  button.addEventListener('click', () => {
    document.querySelector('.switcher [aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    const phone = button.getAttribute('data-shot') === 'phone';
    image.alt = phone ? 'The agent’s load test chart and follow-up in Cockpit on a phone' : 'Open full size: Cockpit with the load test report, scheduled check and source data side by side';
    screen.srcset = phone ? 'assets/phone.webp' : 'assets/poster.webp';
    if (phone) enlarge.removeAttribute('href');
    else enlarge.href = screen.srcset;
  });
}

const stage = /** @type {HTMLElement} */ (document.querySelector('.stage'));
const desktop = /** @type {DemoFrame} */ (document.querySelector('.desktop'));
const phone = /** @type {DemoFrame} */ (document.querySelector('.phone'));
const toggle = /** @type {HTMLButtonElement} */ (stage.querySelector('.toggle'));
const skip = /** @type {HTMLButtonElement} */ (stage.querySelector('.skip'));
const restart = /** @type {HTMLButtonElement} */ (stage.querySelector('.restart'));
const expand = /** @type {HTMLButtonElement} */ (stage.querySelector('.expand'));
const cue = /** @type {HTMLElement} */ (stage.querySelector('.cue'));
/** @type {Demo | null} */
let demo = null;
let running = !reduced.matches;

function sync() {
  if (small.matches || document.hidden || !running) demo?.pause();
  else demo?.play();
}

/** Replace the frames' locations rather than adding steps to the Back button. */
function start() {
  demo?.pause();
  demo = null;
  toggle.disabled = skip.disabled = restart.disabled = true;
  cue.textContent = 'Opening Cockpit…';
  desktop.contentWindow?.location.replace(new URL('demo/', document.baseURI));
}

desktop.addEventListener('ready', (event) => {
  demo = /** @type {CustomEvent<Demo>} */ (event).detail;
  phone.demo = demo;
  phone.contentWindow?.location.replace(new URL('demo/phone.html', document.baseURI));
  toggle.disabled = skip.disabled = restart.disabled = false;
  sync();
});
desktop.addEventListener('playback', (event) => {
  const status = /** @type {CustomEvent<{ cue: string, playing: boolean, ended: boolean }>} */ (event).detail;
  if (cue.textContent !== status.cue) cue.textContent = status.cue;
  toggle.setAttribute('aria-label', status.playing ? 'Pause' : 'Play');
  toggle.hidden = skip.hidden = status.ended;
});
restart.addEventListener('click', () => {
  running = true;
  start();
});
toggle.addEventListener('click', () => {
  running = !running;
  sync();
});
skip.addEventListener('click', () => demo?.finish());
expand.addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void stage.requestFullscreen();
});
expand.hidden = !document.fullscreenEnabled;
document.addEventListener('fullscreenchange', () => {
  const full = document.fullscreenElement === stage;
  expand.setAttribute('aria-pressed', String(full));
  expand.setAttribute('aria-label', full ? 'Exit full screen' : 'Expand demo');
});
reduced.addEventListener('change', () => {
  if (reduced.matches) {
    running = false;
    sync();
  }
});
document.addEventListener('visibilitychange', sync);
small.addEventListener('change', () => {
  if (!small.matches && !demo) start();
  else sync();
});
if (!small.matches) start();
