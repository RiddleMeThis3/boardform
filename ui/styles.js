'use strict';
// An item keeps a stable variant ID inside its type. Its appearance is resolved
// at draw time, so renaming a swatch never breaks existing references.
const swatches = {
  paper: ['Paper', '#ffffff', '#59616a'],
  slate: ['Slate', '#d9e4ed', '#566d80'],
  sand: ['Sand', '#ede4d5', '#857357'],
  sage: ['Sage', '#dae6de', '#597364'],
  clay: ['Clay', '#ecddd8', '#936c62'],
  stone: ['Stone', '#e5e5e2', '#6d706c'],
  lilac: ['Heather', '#e4e1ea', '#746e86'],
  ink: ['Ink', '#313a44', '#313a44'],
};
const variantIds = Object.keys(swatches);
const faces = {
  'Helvetica Neue': "'Helvetica Neue',Helvetica,Arial,sans-serif",
  'Avenir Next': "'Avenir Next',Arial,sans-serif",
  'System Sans': "-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif",
  Menlo: 'Menlo,Consolas,monospace',
};
const font = faces['Helvetica Neue'];
const limits = {
  label: [15, 32],
  title: [24, 56],
  radius: [0, 18],
  outline: [0.8, 4],
  line: [0.8, 5],
  bend: [0, 32],
};
const nodeRanges = [
  ['width', 60, 540],
  ['height', 42, 320],
  ['fontSize', 12, 38],
  ['border', 0.8, 5],
  ['radius', 0, 22],
];
// A scaled instance may need a larger stored value to produce the same
// visible type size or stroke as an unscaled neighbor. Keep defaults separate.
const instanceRanges = [
  ['width', 1, W / minScale],
  ['height', 1, H / minScale],
  ['fontSize', 2, 120],
  ['border', 0.1, 24],
  ['radius', 0, 160],
];
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isHex = (x) => typeof x === 'string' && /^#[a-f0-9]{6}$/i.test(x);
const themeOf = (doc) => (doc?.style === 'mono' ? 'mono' : 'neutral');
const typeName = (doc, key) => doc?.guide?.types?.[key]?.name || roles[key].label;
const variantDefault = (doc, key) => doc?.guide?.types?.[key]?.initial || 'paper';
const faceOf = (doc) => faces[doc?.guide?.face] || font;
function newGuide() {
  return {
    face: 'Helvetica Neue',
    label: 22,
    title: 40,
    weight: 500,
    radius: 2,
    outline: 1.8,
    line: 2,
    bend: 3,
    captions: false,
    variants: true,
    types: Object.fromEntries(
      roleKeys.map((k) => [k, { name: roles[k].label, initial: 'paper', colors: {}, defaults: {} }]),
    ),
  };
}
function readOverrides(raw, out, ranges = nodeRanges) {
  for (const [key, lo, hi] of ranges) if (isFiniteNumber(raw[key])) out[key] = clamp(raw[key], lo, hi);
  if ([400, 500, 600, 700].includes(raw.weight)) out.weight = raw.weight;
  if (['solid', 'dash', 'dot'].includes(raw.outline)) out.outline = raw.outline;
  if (['start', 'middle', 'end'].includes(raw.align)) out.align = raw.align;
}
function typeDefaults(doc, role) {
  return doc?.guide?.types?.[role]?.defaults || {};
}
function readGuide(raw) {
  const g = newGuide();
  if (!raw || typeof raw !== 'object') return g;
  if (Object.hasOwn(faces, raw.face)) g.face = raw.face;
  for (let [k, [min, max]] of Object.entries(limits))
    if (isFiniteNumber(raw[k])) g[k] = clamp(raw[k], min, max);
  if ([400, 500, 600, 700].includes(raw.weight)) g.weight = raw.weight;
  g.captions = raw.captions === true;
  g.variants = raw.variants !== false;
  for (const k of roleKeys) {
    const entry = raw.types?.[k],
      out = g.types[k];
    if (!entry) continue;
    if (entry.defaults) readOverrides(entry.defaults, out.defaults);
    out.name =
      String(entry.name || '')
        .trim()
        .slice(0, 26) || roles[k].label;
    if (variantIds.includes(entry.initial)) out.initial = entry.initial;
    for (let id of variantIds) {
      const c = entry.colors?.[id];
      if (!c) continue;
      out.colors[id] = {
        name:
          String(c.name || '')
            .trim()
            .slice(0, 24) || swatches[id][0],
        fill: isHex(c.fill) ? c.fill : swatches[id][1],
        stroke: isHex(c.stroke) ? c.stroke : swatches[id][2],
      };
    }
  }
  return g;
}
function colorEntry(doc, role, id) {
  const [name, fill, stroke] = swatches[id] || swatches.paper;
  return doc?.guide?.types?.[role]?.colors?.[id] || { name, fill, stroke };
}
function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function luminance(hex) {
  let v = rgb(hex)
    .map((x) => x / 255)
    .map((q) => (q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4));
  return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
}
function grayscale(hex) {
  let [r, g, b] = rgb(hex);
  return (
    '#' +
    Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)
      .toString(16)
      .padStart(2, '0')
      .repeat(3)
  );
}
function paint(doc, n) {
  let { name, fill, stroke } = colorEntry(doc, n.role, n.variant);
  if (themeOf(doc) === 'mono') {
    fill = grayscale(fill);
    stroke = grayscale(stroke);
  }
  const light = luminance(fill);
  const text = light < 0.18 ? '#ffffff' : light < 0.29 ? '#080a0c' : '#212a32';
  return { name, fill, stroke, text };
}
function setType(doc, n, key) {
  if (key === n.role) return;
  n.role = key;
  n.shape = roles[key].shape;
  n.variant = variantDefault(doc, key);
  n.icon = roles[key].icon || '';
  keep(n, doc);
}
function sampleMeanings(doc) {
  for (const [id, name] of Object.entries({ slate: 'Discovery', sand: 'Definition', sage: 'Delivery' }))
    doc.guide.types.step.colors[id] = { ...colorEntry(doc, 'step', id), name };
}
function upgradeBoard(doc, legacy = doc.version >= 3 ? null : doc) {
  doc.frames ??= [];
  doc.sheet ??= {};
  doc.version = 4;
  if (!legacy) return doc;
  const priorStyle = legacy.style;
  doc.style = priorStyle === 'mono' ? 'mono' : 'neutral';
  doc.guide = newGuide();
  const oldTones = {
    yellow: 'sand',
    blue: 'slate',
    orange: 'clay',
    violet: 'lilac',
    green: 'sage',
    rose: 'clay',
    teal: 'slate',
    slate: 'stone',
  };
  const demo =
    legacy.title === 'Product launch' &&
    ['Research', 'Design', 'Build', 'Ready?', 'Launch'].every((s) => legacy.nodes.some((n) => n.label === s));
  for (let n of doc.nodes) {
    if (n.shape === 'pill' && n.role === 'outcome') n.shape = 'double';
    if (n.shape !== roles[n.role]?.shape) n.role = roleFromShape(n.shape);
    const standard = {
      idea: 'yellow',
      step: 'blue',
      decision: 'orange',
      feedback: 'violet',
      outcome: 'green',
      note: 'yellow',
      text: 'slate',
    }[n.role];
    const oldColor = Object.hasOwn(oldTones, n.color) ? oldTones[n.color] : 'paper';
    n.variant =
      (n.color && n.color !== standard) || priorStyle === 'muted'
        ? oldColor
        : n.role === 'outcome'
          ? 'ink'
          : 'paper';
    if (demo && n.role === 'step' && n.color === 'blue')
      n.variant = { Research: 'slate', Design: 'sand', Build: 'sage' }[n.label] || 'paper';
  }
  if (demo) sampleMeanings(doc);
  return doc;
}
let styleLibrary = { list: [], current: '' };
async function readProfiles() {
  try {
    const raw = JSON.parse((native ? await bridge('profiles') : localStorage.getItem('bf-profiles')) || '{}');
    styleLibrary = {
      current: String(raw.current || ''),
      list: (raw.list || []).map((s) => ({
        name: String(s.name).slice(0, 48),
        style: themeOf(s),
        guide: readGuide(s.guide),
      })),
    };
  } catch {
    toast('Saved styles could not be loaded. Board styles remain available.');
  }
}
function defaultProfile() {
  const p = styleLibrary.list.find((r) => r.name === styleLibrary.current);
  return p ? { style: p.style, guide: copy(p.guide) } : { style: 'neutral', guide: newGuide() };
}
async function saveProfiles(next) {
  const json = JSON.stringify(next);
  if (native) await bridge('saveProfiles', { json });
  else localStorage.setItem('bf-profiles', json);
  styleLibrary = next;
}
