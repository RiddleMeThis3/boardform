'use strict';
let aids = { snap: true, guides: true, measure: true, rulers: false, inches: false, grid: true };
const dim = (value) =>
  +(value / (aids.inches ? 15 : 1)).toFixed(aids.inches ? 2 : 1) + (aids.inches ? '″' : '');
function precisionMenu(el) {
  const names = {
    snap: 'Magnetic snapping',
    guides: 'Smart guides',
    measure: 'Show spacing',
    rulers: 'Rulers',
    inches: 'Whiteboard inches',
  };
  flyout(
    el,
    'aids',
    '<div class="cap">Drawing aids</div>' +
      Object.keys(names)
        .map((k) => menu('aid:' + k, names[k], aids[k] ? 'Check' : 'Square', k === 'rulers' ? 'R' : ''))
        .join('') +
      '<hr><p class="aidHint">Hold Option to drag freely. Inches use the 8 × 4 ft board.</p>',
    'up',
  );
}
function rulers() {
  let box = $('#rulers');
  if (!box) return;
  if (!aids.rulers || document.body.classList.contains('focus')) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const canvas = board.getBoundingClientRect(),
    area = view.getBoundingClientRect();
  const width = view.clientWidth,
    height = view.clientHeight;
  let art = `<path d="M0 19.5H${width}M19.5 0V${height}" stroke="#ccd3d9"/>`;
  const major =
    (aids.inches ? [15, 30, 45, 90, 180, 360, 720] : [10, 20, 50, 100, 200, 400, 800]).find(
      (v) => v * unit >= 48,
    ) || 720;
  for (let vertical of [false, true]) {
    const offset = vertical ? canvas.top - area.top : canvas.left - area.left;
    const scale = (major * unit) / 5;
    for (let i = Math.ceil((20 - offset) / scale); i * scale + offset < (vertical ? height : width); i++) {
      let q = offset + i * scale,
        full = i % 5 === 0,
        z = full ? 9 : 4;
      art += `<path d="${vertical ? 'M20 ' + q + 'h-' + z : 'M' + q + ' 20v-' + z}" stroke="${full ? '#7a8792' : '#c4ccd4'}"/>`;
      if (full)
        art += `<text transform="${vertical ? 'translate(11 ' + (q - 3) + ')rotate(-90)' : 'translate(' + (q + 3) + ' 11)'}">${dim((i * major) / 5)}</text>`;
    }
  }
  box.innerHTML = `<svg width="${width}" height="${height}" fill="#586777" font-family="Menlo, monospace" font-size="10"><path fill="#f5f7f9" d="M0 0H${width}v20H20V${height}H0Z"/>${art}</svg>`;
}
function snapMove(d, dx, dy, free) {
  const items = d.group || d.items;
  let box = spanBox(items.map((t) => ({ x: t.x - t.w / 2, y: t.y - t.h / 2, w: t.w, h: t.h })));
  const choices = d.neighbors,
    delta = [dx, dy],
    tolerance = Math.min(12, 5.5 / unit);
  let art = '';
  for (let i = 0; i < 2; i++) {
    const k = i ? 'y' : 'x',
      l = i ? 'x' : 'y',
      w = i ? 'h' : 'w',
      h = i ? 'w' : 'h';
    const a = box[k] + delta[i],
      q = box[l] + delta[1 - i],
      size = box[w];
    let best = tolerance,
      fix = 0,
      line = null,
      left = null,
      right = null;
    for (let t of choices) {
      for (let mode of [0, 0.5, 1]) {
        let target = t[k] + t[w] * mode,
          shift = target - (a + size * mode);
        if (Math.abs(shift) < best) {
          best = Math.abs(shift);
          fix = shift;
          line = [target, Math.min(q, t[l]) - 12, Math.max(q + box[h], t[l] + t[h]) + 12];
        }
      }
      if (t[l] + t[h] < q || t[l] > q + box[h]) continue;
      if (t[k] + t[w] <= a && (!left || t[k] + t[w] > left[k] + left[w])) left = t;
      if (t[k] >= a + size && (!right || t[k] < right[k])) right = t;
    }
    if (left && right) {
      let balanced = (left[k] + left[w] + right[k] - size) / 2 - a;
      if (Math.abs(balanced) < best) {
        fix = balanced;
        line = null;
      }
    }
    const snap = aids.snap && !free;
    if (snap) delta[i] += fix;
    if (!free && line && aids.guides && (snap || best < 1)) {
      const [x, y, z] = line;
      art += `<path d="${i ? 'M' + y + ' ' + x + 'H' + z : 'M' + x + ' ' + y + 'V' + z}" stroke="#4383a9" stroke-dasharray="5 3" stroke-width="${1 / unit}"/>`;
    }
    if (aids.measure && !free) {
      const from = box[k] + delta[i],
        pos = q + box[h] * 0.5;
      for (let [begin, end] of [
        [left ? left[k] + left[w] : 0, from],
        [from + size, right ? right[k] : i ? H : W],
      ]) {
        if (end - begin < 2) continue;
        const mid = (begin + end) / 2,
          caption = String(dim(end - begin)),
          len = caption.length * 6.6 + 10;
        let path = i ? 'M' + pos + ' ' + begin + 'V' + end : 'M' + begin + ' ' + pos + 'H' + end;
        const ox = i ? pos : mid,
          oy = i ? mid : pos;
        art += `<path d="${path}" fill="none" stroke="#a57648" stroke-width="${1 / unit}"/><g transform="translate(${ox} ${oy})scale(${1 / unit})"><rect x="${-len / 2}" y="-9" width="${len}" height="18" fill="#785535" rx="2"/><text text-anchor="middle" y="4" fill="white" font-family="Menlo, monospace" font-size="11">${caption}</text></g>`;
      }
    }
  }
  moveGroup(items, ...delta);
  draw();
  if (art) board.insertAdjacentHTML('beforeend', '<g id="aidLines" pointer-events="none">' + art + '</g>');
}
function initMove(n) {
  const group = multi.has(n.id) ? positions() : null,
    items = group || positions([n]);
  const ids = new Set(items.map((t) => t.n.id));
  const neighbors = scene(b)
    .nodes.filter((t) => !ids.has(t.id))
    .map((t) => rectBox(t));
  return { kind: 'move', n, group, items, neighbors };
}
function frameMove(d, e) {
  const [x, y] = coords(e);
  if (d.kind === 'newFrame') {
    d.left = Math.min(d.ax, x);
    d.top = Math.min(d.ay, y);
    d.w = Math.abs(d.ax - x);
    d.h = Math.abs(d.ay - y);
    $('#rubber')?.remove();
    board.insertAdjacentHTML(
      'beforeend',
      `<rect id="rubber" x="${d.left}" y="${d.top}" width="${d.w}" height="${d.h}" stroke="#315d84" stroke-width="2" fill="#315d8412" stroke-dasharray="5 4"/>`,
    );
  } else {
    if (d.kind === 'resizeFrame') {
      d.f.w = clamp(Math.round(x - d.f.x), 138, W - 6 - d.f.x);
      d.f.h = clamp(Math.round(y - d.f.y), 72, H - 6 - d.f.y);
    } else
      translateFrame(d.items, Math.round((e.clientX - d.x) / unit), Math.round((e.clientY - d.y) / unit));
    draw();
  }
}
