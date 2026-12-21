'use strict';
const W = 1440,
  H = 720,
  $ = (sel) => document.querySelector(sel),
  $$ = (sel) => [...document.querySelectorAll(sel)],
  clamp = (v, l, h) => Math.max(l, Math.min(h, v)),
  uid = () => crypto.randomUUID(),
  copy = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const ic = (n, z = 18) =>
  '<svg width="' +
  z +
  '" height="' +
  z +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (icons[n] || '') +
  '</svg>';
const logo =
  '<svg viewBox="0 0 38 38" width="34" height="34" fill="none"><rect width="38" height="38" rx="4" fill="#23344a"/><path d="M8 26V11q0-3 3-3h8l-6 11 6 0-5 10h-3q-3 0-3-3" fill="#fff"/><path d="M22 8h3a5 5 0 0 1 2 9.6A6 6 0 0 1 24 29h-7l6-12h-6Z" fill="#fff"/></svg>';
const roles = {
  idea: { label: 'Idea', icon: 'bulb', shape: 'circle' },
  step: { label: 'Process', icon: 'tasks', shape: 'rect' },
  decision: { label: 'Decision', icon: 'fork', shape: 'diamond' },
  feedback: { label: 'Feedback', icon: 'cycle', shape: 'hex' },
  outcome: { label: 'Outcome', icon: 'rocket', shape: 'double' },
  data: { label: 'Input / output', icon: 'FileText', shape: 'slant' },
  document: { label: 'Document', icon: 'FileText', shape: 'page' },
  store: { label: 'Storage', icon: 'Database', shape: 'drum' },
  terminal: { label: 'Terminal', icon: 'Flag', shape: 'pill' },
  note: { label: 'Annotation', shape: 'note' },
  text: { label: 'Text', shape: 'text' },
};
const sizes = {
  circle: [144, 144],
  rect: [200, 90],
  pill: [202, 90],
  hex: [202, 92],
  diamond: [212, 164],
  double: [202, 90],
  slant: [220, 94],
  page: [192, 112],
  drum: [180, 122],
  note: [248, 80],
  text: [240, 78],
};
const shapeKeys = Object.keys(sizes),
  roleKeys = Object.keys(roles),
  types = roleKeys.filter((k) => !['note', 'text'].includes(k));
const roleFromShape = (s) => roleKeys.find((k) => roles[k].shape === s) || 'step';
function node(label, role = 'step', x = 720, y = 360, icon, notes = [], doc = null) {
  const r = roles[role];
  return {
    id: uid(),
    label,
    role,
    x,
    y,
    icon: icon ?? r.icon ?? '',
    notes,
    variant: variantDefault(doc, role),
    shape: r.shape,
    scale: 1,
  };
}
function edge(a, b, label = '', route = 'auto', dash = false) {
  return { id: uid(), from: a.id, to: b.id, label, route, dash };
}
function blank(title = 'Untitled board') {
  const config = defaultProfile();
  return {
    id: uid(),
    title,
    modified: Date.now(),
    nodes: [],
    edges: [],
    version: 4,
    frames: [],
    sheet: {},
    style: config.style,
    guide: config.guide,
    showTitle: true,
    showKey: true,
    photo: '',
    description: '',
  };
}
function sample() {
  let b = blank('Product launch');
  b.guide = newGuide();
  b.style = 'neutral';
  sampleMeanings(b);
  let a = node('Idea', 'idea', 135, 334, 'bulb', [
      'Identify a real customer problem',
      'Write a one-sentence value proposition',
    ]),
    r = node('Research', 'step', 397, 334, 'lens', [
      'Interview five potential users',
      'Compare existing solutions',
      'Define the success metric',
    ]),
    d = node('Design', 'step', 695, 209, 'pen', [
      'Map the core user journey',
      'Prototype the main interaction',
      'Test with early users',
    ]),
    c = node('Build', 'step', 695, 459, 'code', [
      'Implement the core features',
      'Add tests and instrumentation',
    ]),
    q = node('Ready?', 'decision', 991, 334, 'fork', [
      'Does the product solve the problem?',
      'Have all launch blockers been fixed?',
    ]),
    l = node('Launch', 'outcome', 1280, 334, 'rocket', [
      'Publish the first release',
      'Share the announcement',
      'Monitor feedback and adoption',
    ]),
    f = node('Refine', 'feedback', 991, 575, 'cycle', [
      'Prioritize the feedback',
      'Update the scope and retest',
    ]);
  r.variant = 'slate';
  d.variant = 'sand';
  c.variant = 'sage';
  l.variant = 'ink';
  b.nodes = [a, r, d, c, q, l, f];
  b.edges = [
    edge(a, r),
    edge(r, d),
    edge(r, c),
    edge(d, q),
    edge(c, q),
    edge(q, l, 'Yes'),
    edge(q, f, 'No', 'vertical'),
    edge(f, r, '', 'back', true),
  ];

  return b;
}
function infer(label) {
  let a = label.toLowerCase(),
    role = 'step',
    icon = 'tasks';
  if (/\?|\b(if|decision|approved|ready|review|passed|valid|check)\b/.test(a)) role = 'decision';
  else if (/\b(retry|feedback|iterate|refine|redo|fix|revise|rework|loop|reject)\b/.test(a))
    role = 'feedback';
  else if (/\b(end|done|finish|complete|launch|publish|ship|deploy|success|output|deliver)\b/.test(a))
    role = 'outcome';
  else if (/\b(idea|start|concept|begin|brainstorm|input|inspiration)\b/.test(a)) role = 'idea';
  if (role !== 'step') icon = roles[role].icon;
  else
    for (let [pattern, name] of [
      ['design|sketch|draw|wireframe|prototype', 'pen'],
      ['research|discover|search|explore|find|analy', 'lens'],
      ['build|develop|code|implement|frontend', 'code'],
      ['plan|schedule|calendar', 'Calendar'],
      ['customer|team|people|user', 'Users'],
      ['cloud', 'Cloud'],
      ['data|storage|store', 'Database'],
      ['email|notify', 'Mail'],
      ['test|qa', 'ShieldCheck'],
      ['server|api', 'Server'],
      ['pay|purchase|order', 'ShoppingCart'],
      ['market|promot', 'Megaphone'],
      ['report|metric', 'ChartNoAxesCombined'],
    ])
      if (new RegExp(pattern).test(a)) {
        icon = name;
        break;
      }
  return { role, icon };
}
function baseSize(n, doc) {
  const [w, h] = sizes[n.shape],
    d = typeDefaults(doc, n.role);
  return [n.width ?? d.width ?? w, n.height ?? d.height ?? h];
}
function bounds(n, doc) {
  let [w, h] = baseSize(n, doc);
  return { w: w * n.scale, h: h * n.scale };
}
// Stored dimensions are unscaled so inherited styles keep working. The inspector,
// canvas and agent protocol all use the resulting, visible dimensions.
const minScale = 0.05, maxScale = 4;
const insetFor = (n) => n.kind ? 6 : n.shape === 'note' ? 18 : 10;
function dimensionRange(n, key) {
  return [key === 'width' ? 12 : 8, (key === 'width' ? W : H) - 2 * insetFor(n)];
}
function setDimension(n, key, length) {
  n[key] = clamp(length, ...dimensionRange(n, key)) / n.scale;
}
function keep(n, doc) {
  const p = insetFor(n), [width, height] = baseSize(n, doc);
  n.scale = Math.min(clamp(n.scale || 1, minScale, maxScale), (W - p * 2) / width, (H - p * 2) / height);
  let { w, h } = bounds(n, doc);
  n.x = clamp(n.x, w / 2 + p, W - w / 2 - p);
  n.y = clamp(n.y, h / 2 + p, H - h / 2 - p);
  return n;
}
function validate(obj) {
  if (!obj || !Array.isArray(obj.nodes) || !Array.isArray(obj.edges) || typeof obj.title !== 'string')
    throw Error('Choose a Boardform JSON file.');
  let b = blank(obj.title.slice(0, 100)),
    m = new Map();
  b.style = themeOf(obj);
  b.guide = readGuide(obj.guide);
  b.instructions = String(obj.instructions || '').slice(0, 2100);
  b.showTitle = obj.showTitle !== false;
  b.showKey = obj.showKey !== false;
  b.description = String(obj.description || '').slice(0, 12000);
  if (typeof obj.photo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(obj.photo))
    b.photo = obj.photo;
  if (obj.nodes.length > 240 || obj.edges.length > 600) throw Error('This board is too large to import.');
  for (let t of obj.nodes) {
    const n = node(
      String(t.label ?? '').slice(0, 180),
      roleKeys.includes(t.role) ? t.role : 'step',
      Number(t.x) || 0,
      Number(t.y) || 0,
    );
    if (typeof t.color === 'string') n.color = t.color;
    if (shapeKeys.includes(t.shape)) n.shape = t.shape;
    n.variant = variantIds.includes(t.variant) ? t.variant : 'paper';
    if (obj.version >= 3) n.shape = roles[n.role].shape;
    readOverrides(t, n, instanceRanges);
    if (symbols.includes(t.icon)) n.icon = t.icon;
    n.showIcon = t.showIcon === true;
    if (Array.isArray(t.notes)) n.notes = t.notes.map((v) => String(v).slice(0, 2000)).slice(0, 120);
    n.scale = clamp(+t.scale || 1, minScale, maxScale);
    if (t.sized === true) n.sized = true;
    n.tilt = clamp(+t.tilt || 0, -8, 8);
    n.doodle = !!t.doodle;
    b.nodes.push(keep(n, b));
    m.set(t.id, n);
  }
  for (let e of obj.edges)
    if (m.has(e.from) && m.has(e.to) && e.from !== e.to) {
      let item = edge(
        m.get(e.from),
        m.get(e.to),
        String(e.label || '').slice(0, 80),
        ['auto', 'vertical', 'back', 'straight', 'bottom'].includes(e.route) ? e.route : 'auto',
        !!e.dash,
      );
      if (isFiniteNumber(e.weight)) item.weight = clamp(e.weight, 0.2, 24);
      if (['solid', 'dash', 'dot'].includes(e.pattern)) item.pattern = e.pattern;
      if (['arrow', 'both', 'none'].includes(e.ends)) item.ends = e.ends;
      if (isFiniteNumber(e.bend)) item.bend = clamp(e.bend, 0, 32);
      readLine(e, item);
      b.edges.push(item);
    }
  if (obj.photoAnalysis && b.photo)
    try {
      b.photoAnalysis = readGraph(obj.photoAnalysis);
      if (['auto', 'overview', 'flow', 'photo', 'none'].includes(obj.photoLayout)) b.photoLayout = obj.photoLayout;
      if (obj.photoBase === true) b.photoBase = true;
      b.photoContext = String(obj.photoContext || '').slice(0, 2100);
    } catch {}
  readExtras(obj, b, m);
  return upgradeBoard(b, obj.version >= 3 ? null : obj);
}
// A forward layout uses the longest incoming path and ignores cycle-closing edges.
function tidy(b, initial = false) {
  // A draft needs a position for every label. Preserve free annotations once
  // the user has placed them on a diagram.
  const shapes = b.nodes.filter((n) => !['note', 'text'].includes(n.shape));
  const nodes = initial || !shapes.length ? b.nodes : shapes;
  if (!nodes.length) return;
  const ids = new Set(nodes.map((n) => n.id)),
    next = new Map(nodes.map((n) => [n.id, []])),
    prev = new Map(nodes.map((n) => [n.id, []]));
  function reaches(s, t, seen = new Set()) {
    if (s === t) return true;
    if (seen.has(s)) return false;
    seen.add(s);
    return next.get(s).some((a) => reaches(a, t, seen));
  }
  for (let e of b.edges)
    if (ids.has(e.from) && ids.has(e.to) && !reaches(e.to, e.from)) {
      next.get(e.from).push(e.to);
      prev.get(e.to).push(e.from);
    }
  const rank = new Map();
  function depth(id) {
    if (!rank.has(id)) rank.set(id, Math.max(0, ...prev.get(id).map((pid) => depth(pid) + 1)));
    return rank.get(id);
  }
  const count = nodes.length,
    target = Math.max(2, Math.ceil(Math.sqrt(count * 1.6))),
    longest = Math.max(...nodes.map((n) => depth(n.id))) + 1;
  const cols = longest < 2 ? target : longest > Math.max(7, target + 1) ? target : longest;
  let grid = [];
  if (longest === 1 || longest > cols) {
    const ordered = nodes.slice().sort((a, b) => depth(a.id) - depth(b.id));
    const rows = Math.ceil(count / cols);
    for (let j = 0; j < rows; j++) {
      let row = ordered.slice(j * cols, j * cols + cols);
      if (j % 2) row.reverse();
      grid.push(row.map((n, i) => ({ n, col: i, row: j, total: rows })));
    }
  } else {
    const layers = Array.from({ length: cols }, () => []);
    nodes.forEach((n) => layers[depth(n.id)].push(n));
    grid = layers.map((list, col) => list.map((n, row) => ({ n, col, row, total: list.length })));
  }

  const top = nodes !== b.nodes && b.nodes.some((n) => n.shape === 'note' && n.y <= 150) ? 195 : b.showTitle ? 124 : 24,
    bot = b.showKey ? 643 : 696,
    maxRows = Math.max(...grid.flat().map((g) => g.total)),
    cw = 1360 / Math.min(cols, count),
    ch = (bot - top) / maxRows;
  const scale = Math.min(
    1.08,
    cw / Math.max(270, ...nodes.map((n) => baseSize(n, b)[0] + 61)),
    ch / Math.max(184, ...nodes.map((n) => baseSize(n, b)[1] + 48)),
  );
  const placements = grid.flat();
  // Manual dimensions are durable. Allocate each column its actual footprint
  // first and distribute spare room around it, including asymmetric branches.
  const manual = nodes.some((n) => n.sized);
  for (const n of nodes) if (!n.sized) n.scale = scale;
  const tracks = Array.from({ length: Math.min(cols, count) }, () => ({ w: 0, rows: [] }));
  for (const { n, col, row, total } of placements) {
    const t = tracks[col], { w, h } = bounds(n, b);
    t.w = Math.max(t.w, w);
    t.rows[row] = h;
    t.rows.length = total;
  }
  const centers = (sizes, start, length) => {
    const gap = (length - sizes.reduce((sum, size) => sum + size, 0)) / sizes.length;
    return sizes.map((size) => {
      const center = start + (size + gap) / 2;
      start += size + gap;
      return center;
    });
  };
  const xs = centers(tracks.map((t) => t.w), 40, 1360);
  const ys = tracks.map((t) => centers(Array.from(t.rows, (h) => h || 0), top, bot - top));
  placements.forEach(({ n, col, row, total }) => {
    n.x = manual ? xs[col] : 40 + (col + 0.5) * cw;
    n.y = manual ? ys[col][row] : top + ((row + 0.5) * (bot - top)) / total;
    keep(n, b);
  });
  // The router recomputes automatic paths when the board is drawn. Layout
  // must not rewrite the user's line styles, attachment points or routes.
}
