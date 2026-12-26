const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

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

/* ---------- Layer story ---------- */

const DARK = [2, 4];
const story = $('#story');
const stage = $('#stage');
const keys = $('#keys');
const keyLinks = $$('a', keys);
const chapters = $$('.chapter');
const last = chapters.length - 1;
const stacked = matchMedia('(max-width: 900px) and (max-aspect-ratio: 11/10)');
const clamp01 = (n) => Math.max(0, Math.min(1, n));
const smooth = (n) => n * n * (3 - 2 * n);
const mix = (a, b, k) => a + (b - a) * k;
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
let scene = null;
let storyTop = 0;
let pitch = 1;
let shown = null;
let opened = calm.matches ? 1 : 0.12;
let storyFrame = 0;
let storyLast = 0;
let slow = 0;
let active = -1;
let ratio = 0;

function measure() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  storyTop = story.offsetTop;
  pitch = (story.offsetHeight - h) / last;
  if (!scene) return;

  const box = $('.deck').getBoundingClientRect();
  const from = stage.getBoundingClientRect();
  const left = chapters[0].offsetLeft;
  const right = w - left;
  const barH = bar.offsetHeight;
  const labels = getComputedStyle(keys).display !== 'none';
  const regions = chapters.map((c, n) => {
    if (stacked.matches) {
      const top = barH + 4;
      return { x: left, y: top, w: right - left, h: Math.max(110, h - c.offsetHeight - (h - (box.bottom - from.top)) - top - 28) };
    }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const x = left + c.offsetWidth + (n ? Math.min(3.5 * rem, w * 0.03) : 0.5 * rem);
    const end = n === 0 && labels ? right - 14.5 * rem : right;
    const room = h - barH;
    const tall = room * (n === 0 || n === last ? 0.86 : 0.72);
    return { x, y: barH + (room - tall) * (n === 0 || n === last ? 0.5 : 0.4), w: end - x, h: tall };
  });
  scene.layout(w, h, regions, ratio);
}

function drawStory(now) {
  const dt = storyLast ? Math.min((now - storyLast) / 1000, 0.1) : 0.016;
  storyLast = now;
  const target = Math.max(0, Math.min(last, (scrollY - storyTop) / pitch));
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  if (calm.matches) shown = Math.round(target);
  else if (shown === null) shown = target;
  else shown += (target - shown) * ease(9);
  pointer.sx += (pointer.x - pointer.sx) * ease(3.5);
  pointer.sy += (pointer.y - pointer.sy) * ease(3.5);
  opened = calm.matches ? 1 : opened + (1 - opened) * ease(2.4);

  const index = Math.min(Math.floor(shown), last - 1);
  const f = shown - index;
  const k = smooth(clamp01((f - 0.14) / 0.72));

  // Words and background switch as a whole, so stopping between layers never leaves them half faded.
  const near = Math.round(shown);
  const dark = DARK.includes(near);
  if (near !== active) {
    active = near;
    stage.dataset.layer = near;
    stage.classList.toggle('dark', dark);
    chapters.forEach((c, n) => {
      c.classList.toggle('on', n === near);
      c.classList.toggle('gone', n < near);
    });
  }
  const past = scrollY > storyTop + pitch * last + stage.clientHeight * 0.4;
  bar.classList.toggle('solid', past);
  bar.classList.toggle('dark', dark && !past);

  if (scene) {
    scene.render({ index, k, open: opened, swayX: pointer.sx, swayY: pointer.sy, time: calm.matches ? 0 : now });
    const o = clamp01(1 - shown * 6) * clamp01((opened - 0.7) / 0.25);
    keys.style.opacity = o;
    keys.style.visibility = o ? 'visible' : 'hidden';
    if (o) scene.corners().forEach(([x, y], n) => { keyLinks[n].style.transform = `translate3d(${(x + 10).toFixed(1)}px, ${(y - 14).toFixed(1)}px, 0)`; });

    // Drop the resolution on slower machines rather than the frame rate.
    slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow > 40 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); slow = 0; measure(); }
  }
  storyFrame = calm.matches ? 0 : requestAnimationFrame(drawStory);
}

function redraw() {
  if (calm.matches || !storyFrame) { cancelAnimationFrame(storyFrame); storyFrame = 0; storyLast = 0; drawStory(performance.now()); }
}

function goTo(hash, focus, behavior = 'auto') {
  const n = chapters.findIndex((c) => c.id && `#${c.id}` === hash);
  if (n < 0) return false;
  scrollTo({ top: storyTop + pitch * n, behavior });
  if (focus) { chapters[n].tabIndex = -1; chapters[n].focus({ preventScroll: true }); }
  return true;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button || !goTo(a.hash, true)) return;
  e.preventDefault();
  history.pushState(null, '', a.hash);
});
addEventListener('popstate', () => goTo(location.hash));
// The browser makes its own jump to a #link once the page loads, so correct it afterwards.
addEventListener('load', () => setTimeout(() => goTo(location.hash, false, 'instant'), 60));
// A link inside a faded chapter brings that chapter back when it receives focus.
$('.deck').addEventListener('focusin', (e) => {
  const n = chapters.indexOf(e.target.closest('.chapter'));
  if (e.target.matches('a') && Math.abs((scrollY - storyTop) / pitch - n) > 0.4) scrollTo({ top: storyTop + pitch * n });
});

async function startStory() {
  measure();
  goTo(location.hash, false, 'instant');
  redraw();
  try {
    await Promise.all(['500 40px "Mona Sans"', '640 40px "Mona Sans"'].map((f) => document.fonts.load(f)));
    ratio = Math.min(devicePixelRatio || 1, 2);
    scene = createStackScene($('#canvas'));
    measure();
    drawOnce();
    stage.classList.add('live');
  } catch (err) {
    scene = null; // The still image stays in place.
  }
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(storyFrame);
    storyFrame = 0;
    storyLast = 0;
    if (entry.isIntersecting) drawStory(performance.now());
  }).observe(story);
}
function drawOnce() {
  cancelAnimationFrame(storyFrame);
  storyLast = 0;
  drawStory(performance.now());
}
startStory();

addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  pointer.x = e.clientX / innerWidth - 0.5;
  pointer.y = e.clientY / innerHeight - 0.5;
}, { passive: true });
addEventListener('scroll', () => { if (calm.matches) drawStory(performance.now()); }, { passive: true });
new ResizeObserver(() => { measure(); redraw(); }).observe(stage);
calm.addEventListener('change', drawOnce);

/* ---------- Connected system demo ---------- */

// `at` is the distance along the route path where each stop sits.
const stops = [
  { name: 'Alder Bakery', detail: '4 Mill Lane, 2 parcels', at: 190 },
  { name: 'Quay Clinic', detail: '61 Quay Street, 1 parcel', at: 440 },
  { name: 'Mason Print', detail: '18 Tanner Row, 3 parcels', at: 570 },
  { name: 'Riverside School', detail: '2 Weir Road, 5 parcels', at: 850 },
  { name: 'Tully Hardware', detail: '90 North Gate, 2 parcels', at: 1050 },
];
const START = 2;
const LEAD = 70;
let done = START;
let vanAt = stops[START].at - LEAD;
let vanFrame = 0;

const route = $('#route');
const routeLength = route.getTotalLength();
const confirmBtn = $('#confirm');

const pins = stops.map((s) => {
  const p = route.getPointAtLength(s.at);
  const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  pin.setAttribute('cx', p.x);
  pin.setAttribute('cy', p.y);
  pin.setAttribute('r', 10);
  $('#map-stops').append(pin);
  return pin;
});
const rows = stops.map((s) => {
  const state = el('span');
  const row = el('li', {}, el('b', { textContent: s.name }), state);
  $('#stops').append(row);
  return { row, state };
});

function placeVan(at) {
  vanAt = at;
  const p = route.getPointAtLength(at);
  $('#van').setAttribute('transform', `translate(${p.x} ${p.y})`);
  $('#route-done').style.strokeDasharray = `${at} ${routeLength}`;
}

function driveTo(target) {
  cancelAnimationFrame(vanFrame);
  if (calm.matches) return placeVan(target);
  const from = vanAt;
  const began = performance.now();
  const step = (now) => {
    const k = Math.min((now - began) / 1400, 1);
    placeVan(from + (target - from) * (1 - (1 - k) ** 4));
    if (k < 1) vanFrame = requestAnimationFrame(step);
  };
  vanFrame = requestAnimationFrame(step);
}

function drawRound(changed) {
  stops.forEach((s, i) => {
    const state = i < done ? 'Delivered' : i === done ? 'On the way' : 'Scheduled';
    rows[i].state.textContent = state;
    rows[i].row.dataset.state = state;
    rows[i].row.classList.toggle('flash', i === changed);
    pins[i].classList.toggle('done', i < done);
  });
  $('#done-count').textContent = done;
  const next = stops[done];
  $('#next-label').textContent = next ? 'Next stop' : 'Finished';
  $('#next-name').textContent = next ? next.name : 'Round complete';
  $('#next-detail').textContent = next ? next.detail : 'All 5 stops delivered.';
  confirmBtn.textContent = next ? 'Confirm delivery' : 'Run it again';
}

confirmBtn.addEventListener('click', () => {
  if (done === stops.length) {
    done = START;
    drawRound();
    driveTo(stops[START].at - LEAD);
    return;
  }
  done += 1;
  drawRound(done - 1);
  driveTo(done === stops.length ? routeLength : stops[done].at - LEAD);
});

placeVan(vanAt);
drawRound();

/* ---------- Advice demo ---------- */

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
