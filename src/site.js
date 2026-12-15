/** The interactive replay and its companion phone. Smaller screens only load a screenshot. */
/** @import { Demo, DemoFrame } from '../demo/client.js' */

for (const button of document.querySelectorAll('.cmd-copy')) {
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
// Start with most of a screen in view, then keep playing across the connection,
// where only part of each screen is visible. Explicit Play needs just the controls.
const visibleAt = 0.01;
const pauseBelow = 0.2;
const autoplayAt = 0.65;
let autoplay = false;
let manual = reduced.matches ? false : null;
let stageView = 0;
let phoneView = 0;

function playing() {
  return Math.max(stageView, phoneView) >= visibleAt && (manual ?? autoplay);
}

function sync() {
  if (document.hidden || !playing()) demo?.pause();
  else demo?.play();
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.target === stage) stageView = entry.intersectionRatio;
    else phoneView = entry.intersectionRatio;
  }
  const view = Math.max(stageView, phoneView);
  if (view >= autoplayAt) autoplay = true;
  else if (view < pauseBelow) autoplay = false;
  sync();
}, {
  threshold: [visibleAt, pauseBelow, autoplayAt],
  rootMargin: `-${getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim()} 0px 0px`,
});
observer.observe(stage);
observer.observe(phone);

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
  manual = true;
  start();
});
toggle.addEventListener('click', () => {
  manual = !playing();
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
    manual = false;
    sync();
  }
});
document.addEventListener('visibilitychange', sync);
small.addEventListener('change', () => {
  if (!small.matches && !demo) start();
  else sync();
});
if (!small.matches) start();
