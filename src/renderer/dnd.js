// Pointer-based drag and drop: a glowing ghost follows the pointer, valid drop zones light up, a caret shows the insert position.
const THRESHOLD = 5;
let cfg = null;
let drag = null;

export function initDnd(options) {
  cfg = options;
  window.addEventListener('pointerdown', onDown, true);
}

export const dragging = () => !!(drag && drag.started);

function onDown(e) {
  if (e.button !== 0 || drag) return;
  const src = e.target.closest('[data-drag]');
  if (!src) return;
  const blocker = e.target.closest('input, select, textarea, button, [data-nodrag], a');
  if (blocker && src.contains(blocker) && blocker !== src) return;
  drag = { src, x0: e.clientX, y0: e.clientY, started: false, pointerId: e.pointerId };
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', cancel, true);
  window.addEventListener('keydown', onKey, true);
}

function start(e) {
  const payload = cfg.payload(drag.src);
  if (!payload) { cleanup(); return false; }
  drag.payload = payload;
  drag.started = true;
  window.getSelection()?.removeAllRanges();
  const r = drag.src.getBoundingClientRect();
  drag.rect = r;
  drag.dx = Math.min(e.clientX - r.left, 60);
  drag.dy = Math.min(e.clientY - r.top, 20);
  const ghost = drag.src.cloneNode(true);
  ghost.classList.add('dnd-ghost');
  ghost.removeAttribute('id');
  ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  ghost.style.width = Math.min(r.width, 520) + 'px';
  if (r.height > 160) { ghost.style.height = '120px'; ghost.style.overflow = 'hidden'; }
  document.getElementById('drag-layer').append(ghost);
  drag.ghost = ghost;
  if (payload.move) drag.src.classList.add('dnd-src');
  document.body.classList.add('dragging');
  drag.zones = [...document.querySelectorAll('[data-drop]')].filter(z => cfg.accept(payload, z));
  drag.zones.forEach(z => z.classList.add('can-drop'));
  if (cfg.start) cfg.start(payload);
  drag.caret = document.createElement('div');
  drag.caret.className = 'caret';
  drag.caret.hidden = true;
  document.getElementById('drag-layer').append(drag.caret);
  scrollLoop();
  return true;
}

function onMove(e) {
  if (!drag) return;
  if (!drag.started) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < THRESHOLD) return;
    if (!start(e)) return;
  }
  e.preventDefault();
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(-1.2deg) scale(1.02)`;
  const zone = findZone(e.clientX, e.clientY);
  if (zone !== drag.zone) {
    if (drag.zone) { drag.zone.classList.remove('drop-hot'); if (cfg.leave) cfg.leave(drag.payload, drag.zone); }
    drag.zone = zone;
    if (zone) zone.classList.add('drop-hot');
  }
  drag.index = zone ? placeCaret(zone, e.clientX, e.clientY) : null;
  if (!zone) drag.caret.hidden = true;
  if (zone && cfg.hover) cfg.hover(drag.payload, zone, drag.index);
}

function findZone(x, y) {
  let el = document.elementFromPoint(x, y);
  let zone = el && el.closest('[data-drop]');
  while (zone && !(drag.zones.includes(zone))) zone = zone.parentElement && zone.parentElement.closest('[data-drop]');
  return zone || null;
}

function placeCaret(zone, x, y) {
  const caret = drag.caret;
  const mode = zone.dataset.drop;
  if (mode === 'slot') {
    const toks = [...zone.children].filter(c => c.hasAttribute('data-tok') && !c.classList.contains('dnd-src'));
    let idx = toks.length;
    for (let i = 0; i < toks.length; i++) {
      const r = toks[i].getBoundingClientRect();
      if (y < r.top - 3 || (y <= r.bottom + 3 && x < r.left + r.width / 2)) { idx = i; break; }
    }
    const zr = zone.getBoundingClientRect();
    let cx, top, ht;
    if (idx < toks.length) { const r = toks[idx].getBoundingClientRect(); cx = r.left - 4; top = r.top; ht = r.height; }
    else if (toks.length) { const r = toks[toks.length - 1].getBoundingClientRect(); cx = r.right + 3; top = r.top; ht = r.height; }
    else { cx = zr.left + 8; top = zr.top + 5; ht = Math.max(18, zr.height - 10); }
    caret.className = 'caret';
    Object.assign(caret.style, { left: cx + 'px', top: top + 'px', height: ht + 'px', width: '2px', position: 'fixed' });
    caret.hidden = false;
    const all = [...zone.children].filter(c => c.hasAttribute('data-tok'));
    return idx < toks.length ? all.indexOf(toks[idx]) : all.length;
  }
  if (mode === 'list') {
    const items = [...zone.children].filter(c => c.hasAttribute('data-item'));
    let idx = items.length;
    for (let i = 0; i < items.length; i++) {
      const r = items[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) { idx = i; break; }
    }
    const zr = zone.getBoundingClientRect();
    const yy = idx < items.length ? items[idx].getBoundingClientRect().top - 4 : (items.length ? items[items.length - 1].getBoundingClientRect().bottom + 2 : zr.top + 4);
    caret.className = 'caret h';
    Object.assign(caret.style, { left: zr.left + 'px', top: yy + 'px', width: zr.width + 'px', height: '2px', position: 'fixed' });
    caret.hidden = false;
    return idx;
  }
  caret.hidden = true;
  return null;
}

function scrollLoop() {
  if (!drag || !drag.started) return;
  if (drag.x !== undefined) {
    const el = document.elementFromPoint(drag.x, drag.y);
    const sc = el && el.closest('.rail-scroll, .pal-body, .hud-content, .m-body, .drill, #panel-content');
    if (sc) {
      const r = sc.getBoundingClientRect();
      const edge = 44;
      if (drag.y < r.top + edge) sc.scrollTop -= Math.ceil((r.top + edge - drag.y) / 4);
      else if (drag.y > r.bottom - edge) sc.scrollTop += Math.ceil((drag.y - (r.bottom - edge)) / 4);
    }
  }
  requestAnimationFrame(scrollLoop);
}

function onUp(e) {
  if (!drag) return;
  if (!drag.started) { cleanup(); return; }
  e.preventDefault();
  e.stopPropagation();
  const { payload, zone, index } = drag;
  if (zone) {
    finish();
    try { cfg.drop(payload, zone, index); } catch (err) { console.error(err); }
  } else {
    flyBack();
  }
}

function flyBack() {
  const g = drag.ghost;
  const r = drag.rect;
  if (g && r) {
    g.classList.add('back');
    g.style.transform = `translate(${r.left}px, ${r.top}px)`;
    setTimeout(() => g.remove(), 240);
    drag.ghost = null;
  }
  finish();
}

function onKey(e) {
  if (e.key === 'Escape' && drag && drag.started) { e.preventDefault(); e.stopPropagation(); flyBack(); }
}

function cancel() { if (drag && drag.started) flyBack(); else cleanup(); }

function finish() {
  if (!drag) return;
  if (drag.ghost) drag.ghost.remove();
  if (drag.caret) drag.caret.remove();
  drag.src.classList.remove('dnd-src');
  (drag.zones || []).forEach(z => z.classList.remove('can-drop', 'drop-hot'));
  document.body.classList.remove('dragging');
  const p = drag.payload, z = drag.zone;
  cleanup();
  if (cfg.end) cfg.end(p, z);
  suppressClick();
}

function cleanup() {
  window.removeEventListener('pointermove', onMove, true);
  window.removeEventListener('pointerup', onUp, true);
  window.removeEventListener('pointercancel', cancel, true);
  window.removeEventListener('keydown', onKey, true);
  drag = null;
}

function suppressClick() {
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 60);
}
