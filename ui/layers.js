'use strict';
const frameNames = { section: 'Section', lane: 'Swimlane', group: 'Group', process: 'Subprocess' };
const frameIcons = { section: 'SquareDashed', lane: 'PanelsTopLeft', group: 'Layers', process: 'Workflow' };
const byFrame = (id, doc = b) => doc?.frames?.find((f) => f.id === id);
const shortText = (value, max) => String(value ?? '').slice(0, max);
const sides = { auto: 'Automatic', left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' };
const inside = (f, x, y) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;
const rectBox = (n, doc = b) => {
  if (n.kind) return { x: n.x, y: n.y, w: n.w, h: n.h };
  const { w, h } = bounds(n, doc);
  return { x: n.x - w / 2, y: n.y - h / 2, w, h };
};
const spanBox = (boxes) => {
  const x = Math.min(...boxes.map((t) => t.x)),
    y = Math.min(...boxes.map((t) => t.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((t) => t.x + t.w)) - x,
    h: Math.max(...boxes.map((t) => t.y + t.h)) - y,
  };
};
function frame(kind, label, x, y, w, h, parent = '') {
  return { kind, label, x, y, w, h, parent, id: uid(), collapsed: false, tone: 'stone' };
}
function safeFrame(f) {
  f.w = clamp(+f.w || 300, 138, W - 12);
  f.h = clamp(+f.h || 140, 72, H - 12);
  f.x = clamp(+f.x || 0, 6, W - f.w - 6);
  f.y = clamp(+f.y || 0, 6, H - f.h - 6);
  return f;
}
function ancestors(item, doc = b) {
  let a = [],
    seen = new Set([item.id]),
    f = byFrame(item.parent, doc);
  while (f && !seen.has(f.id)) {
    a.push(f);
    seen.add(f.id);
    f = byFrame(f.parent, doc);
  }
  return a;
}
const descendant = (item, id, doc = b) => ancestors(item, doc).some((f) => f.id === id);
const hiddenBy = (item, doc = b) =>
  ancestors(item, doc)
    .reverse()
    .find((f) => f.collapsed);
const children = (f, doc = b) => [...doc.nodes, ...doc.frames].filter((t) => t.parent === f.id);
function visibleFrames(doc) {
  return (doc.frames || [])
    .filter((f) => !hiddenBy(f, doc))
    .sort((a, c) => ancestors(a, doc).length - ancestors(c, doc).length);
}
function targetFrame(x, y, ignore = '') {
  return (
    visibleFrames(b)
      .reverse()
      .find((t) => !t.collapsed && t.id !== ignore && !descendant(t, ignore) && inside(t, x, y))?.id || ''
  );
}
function readExtras(obj, doc, m) {
  const ids = new Map();
  doc.frames = [];
  for (let raw of (Array.isArray(obj.frames) ? obj.frames : []).slice(0, 160)) {
    if (!raw || !Object.hasOwn(frameNames, raw.kind) || ids.has(raw.id)) continue;
    const f = safeFrame(frame(raw.kind, shortText(raw.label, 80), raw.x, raw.y, raw.w, raw.h));
    f.collapsed = raw.collapsed === true;
    f.tone = variantIds.includes(raw.tone) ? raw.tone : 'stone';
    ids.set(raw.id, f);
    doc.frames.push(f);
  }
  for (let raw of Array.isArray(obj.frames) ? obj.frames.slice(0, 160) : []) {
    let f = ids.get(raw?.id),
      p = ids.get(raw?.parent);
    if (f && p && f !== p && !descendant(p, f.id, doc)) f.parent = p.id;
  }
  for (let raw of obj.nodes) {
    const n = m.get(raw.id);
    if (!n) continue;
    n.parent = ids.get(raw.parent)?.id || '';
    n.details = shortText(raw.details, 6000);
    n.refs = shortText(raw.refs, 3000);
    n.depends = [
      ...new Set(
        (Array.isArray(raw.depends) ? raw.depends : [])
          .map((k) => m.get(k)?.id)
          .filter((k) => k && k !== n.id),
      ),
    ];
    n.linked = /^[\da-f-]{36}$/i.test(raw.linked) ? String(raw.linked) : '';
  }
  doc.sheet = readSheet(obj.sheet);
}
function readLine(raw, o) {
  for (let k of ['startSide', 'endSide']) if (Object.hasOwn(sides, raw[k])) o[k] = raw[k];
  for (let k of ['startAt', 'endAt']) if (isFiniteNumber(raw[k])) o[k] = clamp(raw[k], 15, 85);
  if (isFiniteNumber(raw.trunk)) o.trunk = clamp(raw.trunk, 10, 90);
}
// The expanded model is immutable during rendering. A collapsed container
// substitutes one visible endpoint for its contents, including nested frames.
function scene(doc) {
  const frames = visibleFrames(doc),
    map = new Map(),
    nodes = [],
    proxy = new Map();
  for (let f of frames)
    if (f.collapsed) {
      const n = {
        id: f.id,
        role: 'step',
        shape: 'rect',
        scale: 1,
        x: f.x + f.w / 2,
        y: f.y + f.h / 2,
        width: Math.min(244, f.w),
        height: 64,
        container: true,
      };
      map.set(f.id, n);
    }
  for (let n of doc.nodes) {
    let owner = hiddenBy(n, doc);
    if (owner) proxy.set(n.id, owner.id);
    else {
      nodes.push(n);
      map.set(n.id, n);
    }
  }
  const edges = [];
  for (let e of doc.edges) {
    const from = proxy.get(e.from) || e.from,
      to = proxy.get(e.to) || e.to;
    if (from === to || !map.has(from) || !map.has(to)) continue;
    edges.push(
      from === e.from && to === e.to
        ? e
        : { ...e, from, to, route: 'auto', startSide: 'auto', endSide: 'auto' },
    );
  }
  return { frames, map, nodes, edges };
}
function frameSVG(doc, f, edit, sel, map) {
  const c = paint(doc, { role: 'step', variant: f.tone }),
    lane = f.kind === 'lane',
    active = sel.has(f.id);
  const count = doc.nodes.filter((n) => descendant(n, f.id, doc)).length;
  let { x, y, w, h } = f;
  if (f.collapsed) ({ x, y, w, h } = rectBox(map.get(f.id), doc));
  const line = active ? '#315d84' : f.collapsed ? c.stroke : '#aab3ba';
  const z = f.collapsed ? 17 : lane ? 16 : 15;
  const bar = lane ? Math.min(145, w * 0.23) : w;
  const [startX, endX] = lane || f.collapsed ? [x, x + w] : headingArea(f, map);
  const text = linesFor(
    f.label || frameNames[f.kind],
    f.collapsed ? w - 54 : lane ? bar - 26 : endX - startX,
    z,
    faceOf(doc),
    500,
    lane && !f.collapsed ? 3 : 1,
  );
  const toggle = edit
    ? `<g data-fold="${f.id}" class="fold" transform="translate(${f.collapsed ? 20 : lane ? bar / 2 : w - 18} ${f.collapsed ? 32 : 17})"><rect x="-12" y="-12" width="24" height="24" fill="transparent"/><path d="${f.collapsed ? 'M-6 0H6M0 -6V6' : 'M-6 0H6'}" stroke="#415565" stroke-width="1.8"/></g>`
    : '';
  const style = `stroke="${line}" stroke-width="${active ? 2 : 1.1}"`;
  const start = `<g transform="translate(${x} ${y})" ${edit ? 'data-frame="' + f.id + '" class="frame"' : ''}>`;
  if (f.collapsed)
    return (
      start +
      `<rect width="${w}" height="64" fill="#fff" ${style}/><path d="M0 0h5v64H0Z" fill="${c.stroke}"/><text x="${edit ? 39 : 18}" y="27" font-size="${text.size}" font-weight="500" fill="${ink}">${esc(text.rows.join(' '))}</text><text x="${edit ? 39 : 18}" y="48" font-size="13" fill="#566471">${frameNames[f.kind]} · ${count} ${count === 1 ? 'item' : 'items'}</text>${toggle}</g>`
    );
  let fill = f.kind === 'group' ? 'none' : '#fff';
  let header = lane
    ? `<rect width="${bar}" height="${h}" fill="${c.fill}" fill-opacity="${c.text === '#ffffff' ? 1 : 0.67}" /><path d="M${bar} 0v${h}" stroke="#bdc5cb"/>`
    : `<rect width="${w}" height="33" fill="${c.fill}" fill-opacity="${c.text === '#ffffff' ? 1 : f.kind === 'group' ? 0.24 : 0.62}"/>`;
  let title = text.rows
    .map(
      (s, i) =>
        `<text x="${lane ? bar / 2 : startX - x}" y="${lane ? h / 2 + (i - (text.rows.length - 1) / 2) * text.size * 1.16 + 5 : 22}" text-anchor="${lane ? 'middle' : 'start'}" font-size="${text.size}" font-weight="500" fill="${c.text}">${esc(s)}</text>`,
    )
    .join('');
  return (
    start +
    `<rect width="${w}" height="${h}" fill="${fill}" fill-opacity=".72" pointer-events="none"/>
 ${header}<rect width="${w}" height="${h}" fill="none" ${style} ${f.kind === 'group' ? 'stroke-dasharray="6 5"' : ''}/>${title}${toggle}
 ${active && edit ? `<rect data-stretch="${f.id}" x="${w - 7}" y="${h - 7}" width="14" height="14" fill="white" stroke="${line}" stroke-width="2"/>` : ''}</g>`
  );
}
function frameMenu(el) {
  let rows = Object.keys(frameNames)
    .map((k) => menu('putFrame:' + k, frameNames[k], frameIcons[k]))
    .join('');
  return flyout(
    el,
    'layers',
    '<div class="cap">Draw on canvas</div>' +
      rows +
      '<hr>' +
      menu('outline', 'Board outline', 'List') +
      menu('lanes', 'Create swimlanes…', 'PanelsTopLeft') +
      (selection().length ? menu('wrap:group', 'Group selection', 'Layers', '⌘G') : ''),
  );
}
function framePicker(item) {
  return picker(
    'parent',
    'Inside',
    Object.fromEntries([
      ['', 'Canvas'],
      ...b.frames
        .filter((t) => t.id !== item.id && !descendant(t, item.id) && !t.collapsed)
        .map((t) => [t.id, t.label]),
    ]),
    item.parent || '',
  );
}
function framePanel(f) {
  const list = children(f);
  return `<div class="pair inspectorHead"><h3>${frameNames[f.kind]}</h3>${btn('deselect', 'X', 'Close editor')}</div>
 ${field('Name', 'label', f.label, 80)}
 <div class="fields two">${picker('kind', 'Structure', frameNames, f.kind)}${picker('tone', 'Header', Object.fromEntries(variantIds.map((k) => [k, swatches[k][0]])), f.tone)}</div>
 ${framePicker(f)}
 <div class="row frameActions">${act('fold:' + f.id, f.collapsed ? 'Expand' : 'Collapse', f.collapsed ? 'Expand' : 'Shrink', 'line') + act('fitFrame', 'Fit contents', 'Scan', 'line', list.length ? '' : 'disabled')}</div>
 ${block('Position & size', '<div class="fields two">' + numberField('x', 'Left', f.x, 6, W) + numberField('y', 'Top', f.y, 6, H) + numberField('w', 'Width', f.w, 138, W - 12) + numberField('h', 'Height', f.h, 72, H - 12) + '</div>', true)}
 ${block('Contents · ' + list.length, list.map((t) => jumpButton(t)).join('') || '<p class="sub">Drop shapes inside, or choose this container in a shape’s inspector.</p>', true)}
 <div class="pair">${act('wrap:group', 'Nest in group', 'Layers', 'link') + act('unpack', 'Ungroup', null, 'link')}</div><p class="sub">Drag the header to move everything inside. Ungroup keeps the contents.</p>`;
}
function jumpButton(t, depth = 0) {
  return act(
    'jump:' + t.id,
    (t.kind ? ic(frameIcons[t.kind], 18) : glyph(t.role, 20, paint(b, t))) +
      '<span class="cut">' +
      esc(t.label || 'Untitled') +
      '</span>',
    null,
    'jumpBtn',
    `style="padding-left:${6 + depth * 17}px"`,
  );
}
function outlineDialog() {
  const tree = (id = '', level = 0) =>
    [...b.frames, ...b.nodes]
      .filter((t) => (t.parent || '') === id)
      .map((t) => jumpButton(t, level) + (t.kind ? tree(t.id, level + 1) : ''))
      .join('');
  openModal(
    'outline',
    'Board outline',
    `<div class="outlineList">${tree() || '<p class="sub">No shapes yet.</p>'}</div><div class="actions">${act('unfold', 'Expand all', 'Expand', 'line') + act('close', 'Done', null, 'primary')}</div>`,
  );
}
function jump(id) {
  const t = getNode(id) || byFrame(id);
  if (!t) return;
  if (hiddenBy(t)) change(() => ancestors(t).forEach((p) => (p.collapsed = false)), false);
  closeModal();
  choose(id);
  fit();
}
function frameFromSelection(kind) {
  const items = byFrame(selected) ? [byFrame(selected)] : selection();
  if (!items.length) return toast('Select one or more shapes first.');
  const parent = items.every((t) => t.parent === items[0].parent) ? items[0].parent : '';
  const f = frame(kind, frameNames[kind], 0, 0, 300, 180, parent);
  record();
  b.frames.push(f);
  items.forEach((t) => (t.parent = f.id));
  fitFrame(f);
  changed();
  choose(f.id, true);
}
function fitFrame(f) {
  let list = children(f);
  if (!list.length) return;
  const box = spanBox(list.map((t) => rectBox(t))),
    lane = f.kind === 'lane',
    left = lane ? 158 : 19,
    top = lane ? 17 : 48;
  Object.assign(f, { x: box.x - left, y: box.y - top, w: box.w + left + 19, h: box.h + top + 18 });
  safeFrame(f);
}
function frameStart(f) {
  const related = [
    f,
    ...b.frames.filter((t) => descendant(t, f.id)),
    ...b.nodes.filter((t) => descendant(t, f.id)),
  ];
  return related.map((t) => ({ t, ...rectBox(t), ox: t.x, oy: t.y }));
}
function translateFrame(items, dx, dy) {
  let box = spanBox(items);
  dx = clamp(dx, 6 - box.x, W - 6 - box.x - box.w);
  dy = clamp(dy, 6 - box.y, H - 6 - box.y - box.h);
  for (let { t, ox, oy } of items) {
    t.x = ox + dx;
    t.y = oy + dy;
  }
}
function finishFrame(d) {
  let f = d.f;
  if (d.kind === 'newFrame') {
    $('#rubber')?.remove();
    f = safeFrame(
      frame(placeKind, frameNames[placeKind], d.left ?? d.ax, d.top ?? d.ay, d.w || 450, d.h || 185),
    );
    f.parent = targetFrame(f.x + f.w / 2, f.y + f.h / 2);
    record();
    for (let t of [...b.nodes, ...b.frames]) {
      const q = rectBox(t);
      if ((t.parent || '') === f.parent && inside(f, q.x + q.w / 2, q.y + q.h / 2)) t.parent = f.id;
    }
    b.frames.push(f);
    changed();
    choose(f.id, true);
    return;
  }
  if (d.moved) changed();
  choose(f.id);
}
function stackLanes() {
  const labels = $('#rows')
    .value.split('\n')
    .map((s) => s.trim().slice(0, 80))
    .filter(Boolean);
  if (!labels.length || labels.length > 6) return toast('Use one to six lane names.');
  record();
  const h = 514 / labels.length;
  labels.forEach((s, i) => {
    let f = frame('lane', s, 56, 118 + i * h, 1328, h - 5);
    f.tone = ['slate', 'stone', 'sand', 'sage', 'lilac', 'clay'][i];
    b.frames.push(f);
    for (let n of b.nodes) if (!n.parent && inside(f, n.x, n.y)) n.parent = f.id;
  });
  closeModal();
  changed();
  choose(b.frames.at(-1).id);
}
let placeKind = 'section';
function layerAction(a, v, el) {
  const f = byFrame(selected);
  switch (a) {
    case 'layers':
      return frameMenu(el);
    case 'putFrame':
      placeKind = v;
      setTool('frame');
      return toast('Drag a rectangle on the canvas or click to place it.');
    case 'lanes':
      return openModal(
        'lanes',
        'Create swimlanes',
        `<p class="sub">One name per row, up to six. Shapes inside the new lanes will move with them.</p><textarea id="rows" rows="5" maxlength="480">Planning\nOperations\nReview</textarea><div class="actions">${act('close', 'Cancel') + act('stackLanes', 'Create lanes', null, 'primary')}</div>`,
      );
    case 'stackLanes':
      return stackLanes();
    case 'outline':
      return outlineDialog();
    case 'jump':
      return jump(v);
    case 'unfold':
      change(() => b.frames.forEach((t) => (t.collapsed = false)));
      return closeModal();
    case 'fold': {
      const t = byFrame(v);
      if (!t) return;
      record();
      t.collapsed = !t.collapsed;
      changed();
      return choose(t.id);
    }
    case 'fitFrame':
      return change(() => fitFrame(f));
    case 'unpack':
      if (!f) return;
      record();
      children(f).forEach((t) => (t.parent = f.parent || ''));
      b.frames = b.frames.filter((t) => t !== f);
      changed();
      return clearSelection();
    case 'wrap':
      return frameFromSelection(v || 'group');
  }
}
function frameInput(t, f) {
  if (!f || t.type === 'number') return;
  if (!t.dataset.tracked) {
    record();
    t.dataset.tracked = '1';
  }
  if (t.id === 'label') f.label = t.value;
  else if (['tone', 'kind', 'parent'].includes(t.dataset.config)) f[t.dataset.config] = t.value;
  changed();
  draw();
  if (t.dataset.config) renderPanel();
}
function frameNumber(t, f) {
  if (!t.value) {
    renderPanel();
    return;
  }
  record();
  const k = t.dataset.value;
  if (k === 'x' || k === 'y')
    translateFrame(frameStart(f), k === 'x' ? +t.value - f.x : 0, k === 'y' ? +t.value - f.y : 0);
  else {
    f[k] = +t.value;
    safeFrame(f);
  }
  changed();
  draw();
  renderPanel();
}

function tidyFrames() {
  // Keep container bounds and nested groups stable. Space each leaf in reading order.
  const list = b.frames.filter(
    (f) => !hiddenBy(f) && !f.collapsed && children(f).length && !children(f).some((t) => t.kind),
  );
  if (!list.length) return toast('Expand a group with shapes to arrange its contents.');
  clearSelection();
  change(() => {
    for (const f of list) {
      const items = children(f).sort((a, b) => a.x - b.x || a.y - b.y);
      const left = f.kind === 'lane' ? Math.min(145, f.w * 0.23) + 8 : 8,
        top = f.kind === 'lane' ? 8 : 36;
      const w = f.w - left - 8,
        h = f.h - top - 8;
      const cols = Math.max(
        1,
        Math.min(items.length, Math.round(Math.sqrt(((items.length * w) / h) * 0.55))),
      );
      const rows = Math.ceil(items.length / cols),
        cw = w / cols,
        ch = h / rows;
      const size = Math.min(
        1.05,
        ...items.map((n) => {
          let [a, c] = baseSize(n, b);
          return Math.min(cw / (a + 30), ch / (c + 18));
        }),
      );
      for (let i = 0; i < items.length; i++) {
        let n = items[i];
        n.scale = clamp(size, 0.14, 1.05);
        n.x = f.x + left + cw * ((i % cols) + 0.5);
        n.y = f.y + top + ch * (Math.floor(i / cols) + 0.5);
        keep(n, b);
      }
    }
  });
  fit();
  toast('Arranged shapes in leaf containers · ⌘Z to undo');
}
