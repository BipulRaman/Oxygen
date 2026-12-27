const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Menu ---------- */

const bar = $('#bar');
const menu = $('#menu');
function setMenu(open) {
  bar.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', open);
  menu.textContent = open ? 'Close' : 'Menu';
}
menu.addEventListener('click', () => setMenu(!bar.classList.contains('open')));
$('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && bar.classList.contains('open')) { setMenu(false); menu.focus(); }
});
document.addEventListener('pointerdown', (e) => { if (!bar.contains(e.target)) setMenu(false); });

/* ---------- Layers ---------- */

const DARK = [2, 4];
const stage = $('#stage');
const deck = $('.deck');
const tabs = $$('#tabs a');
const chapters = $$('.chapter');
const last = chapters.length - 1;
const stacked = matchMedia('(max-width: 900px) and (max-aspect-ratio: 11/10)');
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
let scene = null;
let active = 0;
let shown = 0; // position between layers, which animates towards `active`
let move = null;
let opened = calm.matches ? 1 : 0.12;
let frame = 0;
let lastFrame = 0;
let slow = 0;
let ratio = 0;

function measure() {
  if (!scene) return;
  const w = stage.clientWidth;
  const left = chapters[0].offsetLeft;
  const right = w - left;
  const top = bar.offsetHeight;
  const room = deck.offsetHeight - top;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const regions = chapters.map((c, n) => {
    if (stacked.matches) {
      const pad = parseFloat(getComputedStyle(deck).paddingBottom);
      return { x: left, y: top + 4, w: right - left, h: Math.max(110, room - pad - c.offsetHeight - 24) };
    }
    const x = left + c.offsetWidth + (n ? Math.min(3.5 * rem, w * 0.03) : rem);
    const tall = room * (n ? 0.8 : 0.92);
    return { x, y: top + (room - tall) / 2, w: right - x, h: tall };
  });
  scene.layout(w, stage.clientHeight, regions, ratio);
}

function setBar() {
  const past = scrollY > stage.offsetHeight - bar.offsetHeight;
  bar.classList.toggle('solid', scrollY > 8);
  bar.classList.toggle('dark', DARK.includes(active) && !past);
}

function select(n) {
  if (n !== active) move = { from: shown, to: n, began: performance.now(), time: 850 + 130 * Math.abs(n - shown) };
  active = n;
  stage.dataset.layer = n;
  stage.classList.toggle('dark', DARK.includes(n));
  chapters.forEach((c, i) => {
    c.classList.toggle('on', i === n);
    c.classList.toggle('gone', i < n);
  });
  tabs.forEach((t, i) => { if (i === n) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
  setBar();
  if (calm.matches) draw(performance.now());
}

function draw(now) {
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0.016;
  lastFrame = now;
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  if (calm.matches) {
    shown = active;
    opened = 1;
    move = null;
  } else {
    if (move) {
      const t = Math.min(1, Math.max(0, (now - move.began) / move.time));
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      shown = move.from + (move.to - move.from) * k;
      if (t === 1) move = null;
    }
    pointer.sx += (pointer.x - pointer.sx) * ease(3.5);
    pointer.sy += (pointer.y - pointer.sy) * ease(3.5);
    opened += (1 - opened) * ease(2.4);
  }

  if (scene) {
    const index = Math.min(Math.floor(shown), last - 1);
    scene.render({ index, k: shown - index, open: opened, swayX: pointer.sx, swayY: pointer.sy, time: calm.matches ? 0 : now });
    // Drop the resolution on slower machines rather than the frame rate.
    slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow > 40 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); slow = 0; measure(); }
  }
  frame = calm.matches ? 0 : requestAnimationFrame(draw);
}
function restart() {
  cancelAnimationFrame(frame);
  lastFrame = 0;
  draw(performance.now());
}

// Links to a layer show it in place and return to the top of the page.
const layerFor = (hash) => (hash === '#top' ? 0 : chapters.findIndex((c) => c.id && `#${c.id}` === hash));
function goTo(hash, behavior = 'auto') {
  const n = layerFor(hash);
  if (n < 0) return false;
  select(n);
  scrollTo({ top: 0, behavior });
  return true;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  const tab = tabs.includes(a);
  if (tab) select(layerFor(a.hash));
  else if (!goTo(a.hash)) return;
  e.preventDefault();
  history[tab ? 'replaceState' : 'pushState'](null, '', a.hash);
  if (!tab) {
    chapters[active].tabIndex = -1;
    chapters[active].focus({ preventScroll: true });
  }
});
addEventListener('popstate', () => setTimeout(() => goTo(location.hash || '#top', 'instant')));
// The browser makes its own jump to a #link once the page loads, so correct it afterwards.
addEventListener('load', () => setTimeout(() => goTo(location.hash, 'instant'), 60));

async function start() {
  const first = layerFor(location.hash);
  if (first > 0) { select(first); shown = first; move = null; }
  setBar();
  try {
    await Promise.all(['500 40px "Mona Sans"', '640 40px "Mona Sans"'].map((f) => document.fonts.load(f)));
    ratio = Math.min(devicePixelRatio || 1, 2);
    scene = createStackScene($('#canvas'));
    measure();
    restart();
    stage.classList.add('live');
  } catch (err) {
    scene = null; // The still image stays in place.
  }
  // Only animate while the stack is on screen.
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) restart();
    else { cancelAnimationFrame(frame); frame = 0; }
  }).observe(stage);
  new ResizeObserver(() => { measure(); setBar(); restart(); }).observe(stage);
}
start();

addEventListener('scroll', setBar, { passive: true });
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  pointer.x = e.clientX / innerWidth - 0.5;
  pointer.y = e.clientY / innerHeight - 0.5;
}, { passive: true });
calm.addEventListener('change', restart);

/* ---------- Buy or build guide ---------- */

$('#weigh').addEventListener('change', () => {
  const on = $$('#weigh input:checked');
  const score = on.reduce((sum, i) => sum + Number(i.dataset.w), 0);
  $('#lean-mark').style.setProperty('--lean', score);
  $('#verdict').textContent = !on.length ? 'Select a statement to begin.'
    : score <= -2 ? "Buy. We’ll help you choose a product and set it up."
    : score === -1 ? 'Wait. Settle the process on paper before paying for software.'
    : score === 0 ? 'Too close to call. This one needs a conversation.'
    : score === 1 ? 'Start small. Connect the systems you already have.'
    : 'Build. This is worth owning.';
});

/* ---------- Contact ---------- */

const copyBtn = $('#copy');
const copyLabel = copyBtn.textContent;
let copyTimer = 0;
copyBtn.addEventListener('click', async () => {
  let result = 'Copied';
  try {
    await navigator.clipboard.writeText($('#email').textContent);
  } catch {
    // Copying can be blocked, so select the address for the visitor instead.
    getSelection().selectAllChildren($('#email'));
    result = 'Selected, now copy it';
  }
  copyBtn.textContent = $('#copy-status').textContent = result;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copyBtn.textContent = copyLabel; $('#copy-status').textContent = ''; }, 2400);
});
