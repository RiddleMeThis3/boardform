'use strict';

// Always measure from the beginning of a gesture. Repeated pointer moves and
// partially typed numbers must not compound rounding or edge corrections.
function measureSelection() {
  const f = byFrame(selected);
  const list = f ? frameStart(f).map(({ t }) => t) : selection();
  if (!list.length) return null;
  const items = list.map((n) => ({
    n, ...rectBox(n), scale: n.scale, width: n.width, height: n.height,
  }));
  return { ...spanBox(items), items, single: !f && items.length === 1 };
}

function scaleRange(box, ax = 0.5, ay = 0.5) {
  let min = 0, max = Infinity;
  for (const item of box.items) {
    if (item.n.kind) min = Math.max(min, 138 / item.w, 72 / item.h);
    else {
      min = Math.max(min, minScale / item.scale, 12 / item.w, 8 / item.h);
      max = Math.min(max, maxScale / item.scale);
    }
    const pad = insetFor(item.n);
    for (const [pos, len, side, limit] of [['x', 'w', ax, W], ['y', 'h', ay, H]]) {
      const start = box[pos] + side * box[len];
      const left = start - item[pos], right = item[len] - left;
      if (side === 0.5) {
        // Centered edits can slide the selection intact to fit the page.
        max = Math.min(max, (limit - 2 * pad) / box[len]);
      } else if (side === 1 && left > 0) max = Math.min(max, (start - pad) / left);
      else if (side === 0 && right > 0) max = Math.min(max, (limit - pad - start) / right);
    }
  }
  return [Math.min(min, 1), Math.max(max, 1)];
}
function scaleSelection(box, factor, ax = 0.5, ay = 0.5) {
  const k = clamp(factor, ...scaleRange(box, ax, ay));
  let x = box.x + box.w * ax * (1 - k), y = box.y + box.h * ay * (1 - k);
  for (const t of box.items) {
    const p = insetFor(t.n);
    x = clamp(x, p - (t.x - box.x) * k, W - p - (t.x - box.x + t.w) * k);
    y = clamp(y, p - (t.y - box.y) * k, H - p - (t.y - box.y + t.h) * k);
  }
  for (const t of box.items) {
    const n = t.n, left = x + (t.x - box.x) * k, top = y + (t.y - box.y) * k;
    if (n.kind) {
      Object.assign(n, { x: left, y: top, w: t.w * k, h: t.h * k });
    } else {
      // A Shift drag can switch back to proportional resizing mid-gesture.
      for (const key of ['width', 'height']) {
        if (t[key] == null) delete n[key];
        else n[key] = t[key];
      }
      Object.assign(n, {
        x: left + t.w * k / 2, y: top + t.h * k / 2, scale: t.scale * k, sized: true,
      });
    }
  }
}
function stretchShape(box, w, h, ax, ay) {
  const { n, scale } = box.items[0];
  n.scale = scale;
  const p = insetFor(n);
  const room = (pos, len, side, limit) =>
    side === 0.5 ? limit - 2 * p : side ? pos + len - p : limit - p - pos;
  setDimension(n, 'width', Math.min(w, room(box.x, box.w, ax, W)));
  setDimension(n, 'height', Math.min(h, room(box.y, box.h, ay, H)));
  const size = bounds(n, b);
  n.x = box.x + ax * box.w + (0.5 - ax) * size.w;
  n.y = box.y + ay * box.h + (0.5 - ay) * size.h;
  n.sized = true;
  keep(n, b);
}
function dragScale(d, dx, dy, e) {
  const { box, corner } = d;
  const sx = corner.endsWith('e') ? 1 : -1, sy = corner.startsWith('s') ? 1 : -1;
  const ax = e.altKey ? 0.5 : sx > 0 ? 0 : 1, ay = e.altKey ? 0.5 : sy > 0 ? 0 : 1;
  const multiplier = (e.altKey ? 2 : 1) / d.unit;
  const dw = sx * dx * multiplier, dh = sy * dy * multiplier;
  if (box.single && e.shiftKey) stretchShape(box, box.w + dw, box.h + dh, ax, ay);
  else {
    const amount = (dw * box.w + dh * box.h) / (box.w ** 2 + box.h ** 2);
    scaleSelection(box, 1 + amount, ax, ay);
  }
  draw();
  syncGeometry();
}

// A separate screen-space layer keeps handles easy to grab at every zoom and
// makes it impossible for them to appear in a preview, SVG, PNG or print job.
const overlay = $('#transform');
overlay.innerHTML = ['nw', 'ne', 'sw', 'se'].map((key) =>
  `<span class="grip ${key}" data-resize="${key}" aria-hidden="true"></span>`,
).join('') + '<output hidden></output>';
function showTransform() {
  const f = byFrame(selected);
  const active = selected && tool === 'select' && !held && !document.body.classList.contains('focus') &&
    (!f || (!f.collapsed && f.kind === 'group'));
  const box = active && measureSelection();
  overlay.hidden = !box;
  if (!box) return;
  const r = board.getBoundingClientRect(), v = view.getBoundingClientRect();
  const pad = 6;
  Object.assign(overlay.style, {
    left: r.left - v.left + box.x * unit - pad + 'px',
    top: r.top - v.top + box.y * unit - pad + 'px',
    width: box.w * unit + 2 * pad + 'px',
    height: box.h * unit + 2 * pad + 'px',
  });
  const out = overlay.querySelector('output');
  out.hidden = drag?.kind !== 'scale' || !drag.moved;
  if (!out.hidden) {
    out.textContent = dim(box.w) + ' × ' + dim(box.h);
    out.classList.toggle('above', overlay.offsetTop + overlay.offsetHeight > view.clientHeight - 80);
  }
}
