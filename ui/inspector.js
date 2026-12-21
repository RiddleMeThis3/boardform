'use strict';
const textOpt = (key, name, value, max = 24) =>
  `<label class="control">${name}<input type="text" maxlength="${max}" value="${esc(value)}" data-config="${key}"></label>`;
const picker = (key, name, values, now) =>
  `<label class="control">${name}<select data-config="${key}">${Object.entries(values)
    .map(([k, v]) => opt(k, v, String(now)))
    .join('')}</select></label>`;
const numberField = (key, name, value, min, max, step = 1, place = 'Auto') =>
  `<label class="control">${name}<input type="number" data-value="${key}" aria-label="${name}" value="${value == null ? '' : Math.round(value * 100) / 100}" placeholder="${place}" min="${min}" max="${max}" step="${step}"></label>`;
const knob = (key, name, value, step = 1) => numberField(key, name, value, ...limits[key], step);
const weights = { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' };
const nameForShape = {
  rect: 'Rectangle',
  diamond: 'Diamond',
  circle: 'Circle',
  hex: 'Hexagon',
  double: 'Double border',
  pill: 'Capsule',
  slant: 'Parallelogram',
  page: 'Document',
  drum: 'Cylinder',
};
let editingGuide = null,
  guideType = 'step',
  guideTab = 'variants',
  multi = new Set(),
  copiedStyle;
function guideDialog(type, section = 'variants') {
  editingGuide = { guide: copy(b.guide), style: themeOf(b) };
  guideType = roleKeys.includes(type) ? type : 'step';
  guideTab = section;
  drawGuide();
}
function guideColor(id) {
  const c = colorEntry(editingGuide, guideType, id);
  return `<div class="variantRow" data-variant="${id}">
   <input type="radio" name="initial" data-default="${id}" aria-label="Default ${esc(c.name)}" ${id === variantDefault(editingGuide, guideType) ? 'checked' : ''}>
   <input class="variantName" type="text" data-v="name" maxlength="24" aria-label="${id} name" value="${esc(c.name)}">
   ${['fill', 'stroke'].map((k) => `<div class="hexInput"><input data-v="${k}" type="color" value="${c[k]}" aria-label="${id} ${k} picker"><input type="text" data-hex="${k}" aria-label="${id} ${k}" maxlength="7" value="${c[k].toUpperCase()}"></div>`).join('')}
   ${btn('revertTone:' + id, 'RotateCcw', 'Reset variation', '', 14)}
 </div>`;
}
function typeList() {
  return ` <div class="typeList"><div class="kicker">Shape type</div>${roleKeys.map((k) => act('guideType:' + k, glyph(k, 24) + `<span class="cut">${esc(typeName(editingGuide, k))}</span><small>${b.nodes.filter((n) => n.role === k).length || ''}</small>`, null, k === guideType ? 'picked' : '')).join('')}</div>`;
}
function defaultsPane() {
  const d = typeDefaults(editingGuide, guideType),
    shape = roles[guideType].shape,
    g = editingGuide.guide;
  let [w, h] = sizes[shape];
  return `<div class="guidePane">${typeList()}<div class="defaultsPane">
 <div class="pair"><h3>${esc(typeName(editingGuide, guideType))} defaults</h3>${act('resetType', 'Reset type defaults', 'RotateCcw', 'link')}</div>
 <p class="sub">These settings apply to all variations of this type. Individual overrides take priority. Clear a number to inherit the standard value.</p>
 <div class="fields">
 ${numberField('width', 'Width', d.width, 60, 540, 1, w)}
 ${numberField('height', 'Height', d.height, 42, 320, 1, h)}
 ${numberField('fontSize', 'Label size', d.fontSize, 12, 38, 1, guideType === 'note' ? 18 : guideType === 'text' ? 26 : g.label)}
 ${picker('weight', 'Weight', { '': 'Inherit', ...weights }, d.weight || '')}
 ${picker('align', 'Alignment', { '': 'Inherit', start: 'Left', middle: 'Center', end: 'Right' }, d.align || '')}
 ${types.includes(guideType) ? picker('outline', 'Outline', patterns, d.outline || 'solid') : ''}
 ${shape !== 'text' ? numberField('border', 'Line width', d.border, 0.8, 5, 0.1, g.outline) : ''}
 ${['rect', 'double'].includes(shape) ? numberField('radius', 'Corner radius', d.radius, 0, 22, 1, g.radius) : ''}</div>
 <div id="typeSpecimen"></div></div></div>`;
}
function variantsPane() {
  let entry = editingGuide.guide.types[guideType];
  return `<div class="guidePane">
 ${typeList()}
 <div class="variantList">
 <div class="row"><div class="grow">${textOpt('typeName', 'Type name', entry.name, 26)}</div><div id="variantDemo"></div></div>
 <p class="sub">Give each tone a meaning for this shape. The default applies to new shapes.</p>
 <div class="variantRow kicker"><span>Default</span><span>Variation</span><span>Fill</span><span>Outline</span></div>
 ${variantIds.map(guideColor).join('')}
 </div></div>`;
}
function typePane() {
  let g = editingGuide.guide;
  const box = (key, description) =>
    `<label class="check"><input type="checkbox" data-config="${key}" ${g[key] ? 'checked' : ''}>${description}</label>`;
  return `<div class="guidePane fontPane"><div class="col">
 <div class="kicker">Typography</div>
 ${picker('face', 'Typeface', Object.fromEntries(Object.keys(faces).map((k) => [k, k])), g.face)}
 <div class="fields">${knob('title', 'Title size', g.title)}${knob('label', 'Label size', g.label)}${picker('weight', 'Weight', weights, g.weight)}</div>
 <div class="kicker">Geometry</div>
 <div class="fields two">${knob('radius', 'Corner radius', g.radius)}${knob('outline', 'Outline width', g.outline, 0.1)}${knob('line', 'Connector width', g.line, 0.1)}${knob('bend', 'Elbow radius', g.bend)}</div>
 <div>${box('captions', 'Show variation names inside shapes')}${box('variants', 'Group variations in the legend')}</div>
 </div><div class="col"><div id="specimen"></div><p class="sub">These settings apply to the board and its exports. Shape and connector overrides take precedence.</p>
 ${act('resetGuideType', 'Reset typography and lines', 'RotateCcw', 'line')}</div></div>`;
}
function profilesPane() {
  const list = styleLibrary.list;
  return `<div class="profiles"><div class="row"><div class="grow"><label class="control">Save the current design<input id="saveName" type="text" placeholder="Style name" maxlength="48"></label></div>${act('saveProfile', 'Save style', 'Save', 'line')}</div>
 <label class="check"><input type="checkbox" id="futureStyle">Use this style for new boards and scans</label>
 <hr><h3>Saved styles</h3>
 <p class="sub">Each style stores type names, variations, typography, and lines on this Mac. Applying a style leaves your labels, notes, and layout in place.</p>
 <div class="savedList">${[...[{ name: 'Boardform', guide: newGuide(), style: 'neutral' }], ...list]
   .map(
     (p, i) => `<div class="row profileRow">
 <div class="grow"><b>${esc(p.name)}</b>${(styleLibrary.current || 'Boardform') === p.name ? '<span class="mutedText">Default</span>' : ''}<div class="sub">${esc(p.guide.face)} · ${p.guide.label} pt · ${p.style === 'mono' ? 'Monochrome' : 'Neutral tones'}</div></div>
 ${act('loadProfile:' + i, 'Load', null, 'line')}${act('defaultProfile:' + i, 'Set default', null, 'line')}${i ? btn('removeProfile:' + i, 'Trash2', 'Remove style', 'danger') : ''}</div>`,
   )
   .join('')}</div></div>`;
}
function drawGuide() {
  openModal(
    'guide',
    'Diagram styles',
    `<div class="guideTabs">${Object.entries({
      variants: 'Shapes & variations',
      defaults: 'Type defaults',
      type: 'Typography & lines',
      profiles: 'Saved styles',
    })
      .map(([k, t]) => act('guideTab:' + k, t, null, guideTab === k ? 'current' : ''))
      .join('')}</div>
 <div id="editorContent">${guideTab === 'variants' ? variantsPane() : guideTab === 'defaults' ? defaultsPane() : guideTab === 'type' ? typePane() : profilesPane()}</div>
 <div class="actions"><div class="grow"><select id="colorMode" aria-label="Color mode" data-config="style">${opt('neutral', 'Neutral tones', editingGuide.style)}${opt('mono', 'Monochrome', editingGuide.style)}</select></div>${act('close', 'Cancel')}${act('applyGuide', 'Apply to board', 'Check', 'primary')}</div>`,
    true,
  );
  previewGuide();
}
function previewGuide(id) {
  const g = editingGuide.guide;
  if ($('#typeSpecimen')) {
    const n = node(typeName(editingGuide, guideType), guideType, 0, 0, '', [], editingGuide);
    const [w, h] = baseSize(n, editingGuide),
      vw = Math.max(560, w + 30),
      vh = Math.max(161, h + 27);
    $('#typeSpecimen').innerHTML =
      `<svg viewBox="${-vw / 2} ${-vh / 2} ${vw} ${vh}" font-family="${faceOf(editingGuide)}">${nodeSVG(editingGuide, n)}</svg>`;
  }
  if ($('#variantDemo')) {
    let v = id || variantDefault(editingGuide, guideType),
      n = node('Example', guideType, 112, 58, '', [], editingGuide);
    n.variant = v;
    n.label = colorEntry(editingGuide, guideType, v).name;
    const [w, h] = baseSize(n, editingGuide);
    n.scale = Math.min(0.75, 214 / w, 109 / h);
    $('#variantDemo').innerHTML =
      `<svg viewBox="0 0 224 116" width="154" height="72" font-family="${faceOf(editingGuide)}">${nodeSVG(editingGuide, n)}</svg>`;
    $('.typeList .picked .cut').textContent = typeName(editingGuide, guideType);
  }
  if ($('#specimen')) {
    let a = node('Research', 'step', 130, 152),
      c = node('Design', 'step', 398, 230);
    a.variant = 'slate';
    c.variant = 'sand';
    for (let n of [a, c]) {
      const [w, h] = baseSize(n, editingGuide);
      n.scale = Math.min(1, 226 / w, 148 / h);
    }
    const e = edge(a, c),
      map = new Map([
        [a.id, a],
        [c.id, c],
      ]);
    $('#specimen').innerHTML =
      `<svg viewBox="0 0 535 325" font-family="${faceOf(editingGuide)}"><text x="30" y="65" font-size="${g.title}" font-weight="600" fill="${ink}">Project workflow</text>${edgeSVG(editingGuide, e, map, false, false)}${nodeSVG(editingGuide, a)}${nodeSVG(editingGuide, c)}</svg>`;
  }
}
function editGuide(e) {
  if (modal !== 'guide') return;
  const t = e.target,
    id = t.closest('[data-variant]')?.dataset.variant,
    d = t.dataset,
    raw = t.value.trim(),
    g = editingGuide.guide,
    entry = g.types[guideType];
  if (guideTab === 'defaults' && d.config !== 'style') {
    const k = d.value || d.config,
      opts = entry.defaults;
    if (!raw) delete opts[k];
    else if (d.value) {
      opts[k] = clamp(+raw, +t.min, +t.max);
      if (e.type === 'change') t.value = opts[k];
    } else opts[k] = k === 'weight' ? +raw : raw;
  } else if (d.config) {
    if (d.config === 'typeName') entry.name = raw || roles[guideType].label;
    else if (d.config === 'style') editingGuide.style = raw;
    else g[d.config] = t.type === 'checkbox' ? t.checked : d.config === 'weight' ? +raw : raw;
  } else if (d.value) {
    if (!raw || !Number.isFinite(+raw)) {
      if (e.type === 'change') t.value = g[d.value];
      return;
    }
    g[d.value] = clamp(+raw, ...limits[d.value]);
    if (e.type === 'change') t.value = g[d.value];
  } else if (id) {
    if (d.default) entry.initial = id;
    else {
      let key = d.v || d.hex,
        c = (entry.colors[id] ??= { ...colorEntry(editingGuide, guideType, id) });
      if (key === 'name') c.name = raw || swatches[id][0];
      else {
        const code = raw.startsWith('#') ? raw : '#' + raw;
        if (!isHex(code)) {
          if (e.type === 'change') {
            t.value = c[key].toUpperCase();
            toast('Enter a six-digit hex color, such as #D9E4ED.');
          }
          return;
        }
        c[key] = code;
        t.closest('.hexInput').querySelector('input[type=color]').value = code;
        if (t.type === 'color' || e.type === 'change')
          t.closest('.hexInput').querySelector('input[type=text]').value = code.toUpperCase();
      }
    }
  }
  previewGuide(id);
}
dialog.addEventListener('input', editGuide);
dialog.addEventListener('change', editGuide);
function checkNames() {
  const seen = new Set();
  for (let k of roleKeys) {
    const type = typeName(editingGuide, k),
      key = normal(type),
      tones = new Set();
    if (!key || seen.has(key)) return [k, 'Choose a distinct name for each shape type.'];
    seen.add(key);
    for (let id of variantIds) {
      const tone = normal(colorEntry(editingGuide, k, id).name);
      if (!tone || tones.has(tone)) return [k, 'Give each variation of ' + type + ' a distinct name.'];
      tones.add(tone);
    }
  }
}
async function guideAction(a, v, el) {
  if (a === 'applyGuide' || a === 'saveProfile') {
    const issue = checkNames();
    if (issue) {
      guideType = issue[0];
      guideTab = 'variants';
      drawGuide();
      return toast(issue[1]);
    }
  }
  if (a === 'guideTab') {
    guideTab = v;
    return drawGuide();
  }
  if (a === 'guideType') {
    guideType = v;
    return drawGuide();
  }
  if (a === 'resetType') {
    editingGuide.guide.types[guideType].defaults = {};
    return drawGuide();
  }
  if (a === 'revertTone') {
    delete editingGuide.guide.types[guideType].colors[v];
    drawGuide();
    return previewGuide(v);
  }
  if (a === 'resetGuideType') {
    editingGuide.guide = { ...newGuide(), types: editingGuide.guide.types };
    return drawGuide();
  }
  if (a === 'applyGuide') {
    change(() => {
      b.guide = readGuide(editingGuide.guide);
      b.style = editingGuide.style;
      b.nodes.forEach((n) => keep(n, b));
    });
    closeModal();
    return;
  }
  const lib = copy(styleLibrary),
    idx = Number(v) - 1,
    entry = lib.list[idx] || { guide: newGuide(), style: 'neutral', name: '' };
  if (a === 'loadProfile') {
    editingGuide = { guide: copy(entry.guide), style: entry.style };
    guideTab = 'variants';
    drawGuide();
    return toast('Style loaded. Apply to board to finish.');
  }
  if (a === 'defaultProfile') lib.current = entry.name;
  else if (a === 'removeProfile') {
    if (!el.dataset.confirm) {
      el.dataset.confirm = 'true';
      el.textContent = 'Delete?';
      el.classList.remove('icon');
      return;
    }
    if (lib.current === entry.name) lib.current = '';
    lib.list.splice(idx, 1);
  } else if (a === 'saveProfile') {
    const name = $('#saveName').value.trim();
    if (!name || name.toLowerCase() === 'boardform') return toast('Enter a unique style name.');
    if (lib.list.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      return toast('That style exists. Choose a different name.');
    lib.list.push({ name, style: editingGuide.style, guide: readGuide(editingGuide.guide) });
    if ($('#futureStyle').checked) lib.current = name;
  } else return;
  await saveProfiles(lib);
  drawGuide();
  toast(
    a === 'removeProfile'
      ? 'Style removed'
      : a === 'saveProfile'
        ? 'Style saved on this Mac'
        : 'Default updated for new boards and scans',
  );
}

// Selection and group operations use a single history entry for each command.
const selection = () =>
  multi.size ? [...multi].map(getNode).filter(Boolean) : [getNode(selected)].filter(Boolean);
function selectGroup(ids) {
  if (ids.length < 2) return choose(ids[0] || '');
  selected = ids[0];
  multi = new Set(ids);
  source = '';
  tool = 'select';
  hidePeek();
  cursors();
  renderPanel();
  resize();
  draw();
}
function toggleGroup(id) {
  const ids = new Set(selection().map((n) => n.id));
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  selectGroup([...ids]);
}
function positions(nodes = selection()) {
  return nodes.map((n) => ({ n, x: n.x, y: n.y, ...bounds(n, b) }));
}
function moveGroup(items, dx, dy) {
  if (!items.length) return;
  for (let { n, w, h, x, y } of items) {
    const p = n.shape === 'note' ? 18 : 10;
    dx = clamp(dx, p + w / 2 - x, W - w / 2 - p - x);
    dy = clamp(dy, p + h / 2 - y, H - h / 2 - p - y);
  }
  for (let a of items) {
    a.n.x = a.x + dx;
    a.n.y = a.y + dy;
  }
}
function duplicate() {
  const group = selection();
  if (!group.length) return;
  record();
  const ids = new Map();
  let copies = group.map((n) => {
    let item = copy(n);
    item.id = uid();
    ids.set(n.id, item.id);
    return item;
  });
  for (let t of copies) t.depends = (t.depends || []).map((id) => ids.get(id) || id);
  moveGroup(positions(copies), 36, 38);
  b.nodes.push(...copies);
  b.edges.push(
    ...b.edges
      .filter((e) => ids.has(e.from) && ids.has(e.to))
      .map((e) => ({ ...e, id: uid(), from: ids.get(e.from), to: ids.get(e.to) })),
  );
  changed();
  selectGroup([...ids.values()]);
}
function remove(id) {
  if (!id) return;
  const ids = multi.size ? multi : new Set([id]);
  record();
  b.nodes = b.nodes.filter((n) => !ids.has(n.id));
  for (let n of b.nodes) if (n.depends) n.depends = n.depends.filter((k) => !ids.has(k));
  b.edges = b.edges.filter((e) => ![e.id, e.from, e.to].some((v) => ids.has(v)));
  clearSelection();
  changed();
}
function arrange(k) {
  const items = positions(),
    axis = ['top', 'middle', 'bottom', 'y'].includes(k) ? 'y' : 'x',
    dim = axis === 'x' ? 'w' : 'h';
  const lo = Math.min(...items.map((a) => a[axis] - a[dim] / 2)),
    hi = Math.max(...items.map((a) => a[axis] + a[dim] / 2));
  if (k === axis) {
    items.sort((a, b) => a[axis] - b[axis]);
    const gap = (hi - lo - items.reduce((s, a) => s + a[dim], 0)) / (items.length - 1);
    let place = lo;
    for (let a of items) {
      a.n[axis] = place + a[dim] / 2;
      keep(a.n, b);
      place += a[dim] + gap;
    }
  } else
    for (let a of items) {
      a.n[axis] = ['left', 'top'].includes(k)
        ? lo + a[dim] / 2
        : ['right', 'bottom'].includes(k)
          ? hi - a[dim] / 2
          : (lo + hi) / 2;
      keep(a.n, b);
    }
}
const patterns = { solid: 'Solid', dash: 'Dashed', dot: 'Dotted' };
const block = (name, body, open = false) =>
  `<details data-block="${name}" ${open ? 'open' : ''}><summary>${name}${ic('ChevronDown', 15)}</summary><div class="block">${body}</div></details>`;
const chip = (cmd, content, picked, hint, extra = '') =>
  act(
    cmd,
    content,
    null,
    picked ? 'picked' : '',
    `aria-pressed="${picked}" data-tip="${esc(hint)}" aria-label="${esc(hint)}" ${extra}`,
  );
function shapePicker(list) {
  const n = list[0],
    same = list.every((t) => t.role === n.role),
    tons = same && list.every((t) => t.variant === n.variant);
  const total = scene(b).nodes.filter((t) => t.role === n.role).length;
  const title = (text, action) => `<div class="sectionHead pair"><b>${text}</b>${action || ''}</div>`;
  let body = title(
    'Shape type',
    same && total > list.length ? act('same', 'Select all ' + total, null, 'link') : null,
  );
  body += `<div class="shapeMatrix">${(types.includes(n.role) ? types : roleKeys).map((k) => chip('type:' + k, glyph(k, 25) + '<span class="cut">' + esc(typeName(b, k)) + '</span>', same && n.role === k, typeName(b, k) + ' · ' + (nameForShape[roles[k].shape] || roles[k].label))).join('')}</div>`;
  body += title('Variation', act('guide', 'Edit styles', null, 'link'));
  if (!same)
    return body + '<p class="sub">Select matching shapes or choose a common type to edit variations.</p>';
  return (
    body +
    `<div class="toneMatrix">${variantIds
      .map((id) => {
        let tone = paint(b, { role: n.role, variant: id });
        return chip(
          'tone:' + id,
          `<span class="sample" style="background:${tone.fill};border-color:${tone.stroke}">${n.role === 'text' ? '<b style="color:' + tone.text + '">T</b>' : ''}</span><span class="cut">${esc(tone.name)}</span>`,
          tons && n.variant === id,
          tone.name + (id === variantDefault(b, n.role) ? ' · Default' : ''),
        );
      })
      .join('')}</div>`
  );
}
function nodeDetail(n) {
  let d = typeDefaults(b, n.role),
    [w, h] = baseSize({ shape: n.shape, role: n.role }, b);
  const optSize = (key, name, current, placeholder) =>
    numberField(
      key,
      name,
      current,
      ...nodeRanges.find((t) => t[0] === key).slice(1),
      key === 'border' ? 0.1 : 1,
      placeholder,
    );
  return (
    (b.frames.length ? block('Container', framePicker(n)) : '') +
    block(
      'Position & size',
      `<div class="fields two">${numberField('x', 'Center X', n.x, 0, W)}${numberField('y', 'Center Y', n.y, 0, H)}
 ${optSize('width', 'Width', n.width, w)}${optSize('height', 'Height', n.height, h)}</div>
 <div class="row scale"><label for="size">Scale</label><input id="size" type="range" min="14" max="180" value="${n.scale * 100}"><span id="sizeValue">${Math.round(n.scale * 100)}%</span></div>`,
    ) +
    block(
      'Typography & outline',
      `<div class="fields two">
 ${optSize('fontSize', 'Label size', n.fontSize, d.fontSize ?? (n.role === 'note' ? 18 : n.role === 'text' ? 26 : b.guide.label))}
 ${picker('weight', 'Weight', { '': 'Inherit', ...weights }, n.weight || '')}
 ${picker('align', 'Alignment', { '': 'Inherit', start: 'Left', middle: 'Center', end: 'Right' }, n.align || '')}
 ${types.includes(n.role) ? picker('outline', 'Outline', { '': 'Inherit', ...patterns }, n.outline || '') : ''}
 ${n.role !== 'text' ? optSize('border', 'Line width', n.border, d.border ?? b.guide.outline) : ''}
 ${['rect', 'double'].includes(n.shape) ? optSize('radius', 'Corner radius', n.radius, d.radius ?? b.guide.radius) : ''}</div>
 ${types.includes(n.role) ? `<div class="pair"><b>Symbol</b>${act('symbol', (n.showIcon && n.icon ? artwork(n.icon, ink, 18) : 'None') + ic('ChevronDown', 15), null, 'line')}</div>` : ''}
 <div class="pair">${act('copyStyle', 'Copy style', null, 'link')}${copiedStyle ? act('pasteStyle', 'Paste style', null, 'link') : ''}${act('reset', 'Reset', null, 'link')}</div>`,
    ) +
    block(
      'Hover notes · ' + n.notes.length,
      n.notes
        .map(
          (t, i) =>
            `<div class="bullet"><textarea data-bullet="${i}" rows="1" aria-label="Point ${i + 1}" maxlength="2000" placeholder="Add a point">${esc(t)}</textarea>${btn('cut:' + i, 'X', 'Remove point', '', 15)}</div>`,
        )
        .join('') + act('bullet', 'Add point', 'Plus', 'link'),
      true,
    )
  );
}
function groupDetail() {
  let controls = Object.entries({
    left: 'Left',
    center: 'Center',
    right: 'Right',
    top: 'Top',
    middle: 'Middle',
    bottom: 'Bottom',
  })
    .map(([k, v]) => act('arrange:' + k, v, null, 'line'))
    .join('');
  return (
    `<div class="pair frameActions">${act('wrap:group', 'Group', 'Layers', 'line') + act('wrap:process', 'Subprocess', 'Workflow', 'line')}</div>` +
    block(
      'Align & distribute',
      `<div class="fields">${controls}</div><div class="fields two">${['x', 'y'].map((k) => act('arrange:' + k, k === 'x' ? 'Space across' : 'Space down', null, 'line', multi.size < 3 ? 'disabled' : '')).join('')}</div>`,
      true,
    ) +
    `<div class="pair">${copiedStyle ? act('pasteStyle', 'Paste style', null, 'link') : ''}${act('reset', 'Reset styles', null, 'link')}</div><p class="sub">Shift-click to add or remove shapes. Drag or use the arrow keys to move them together.</p>`
  );
}
function connectionDetail(e) {
  return (
    field('Label', 'label', e.label, 80) +
    `<div class="fields two">` +
    ['from', 'to']
      .map((k) =>
        picker(
          k,
          k === 'from' ? 'From' : 'To',
          Object.fromEntries(
            b.nodes.filter((n) => n.id !== e[k === 'from' ? 'to' : 'from']).map((t) => [t.id, t.label]),
          ),
          e[k],
        ),
      )
      .join('') +
    picker(
      'route',
      'Routing',
      {
        auto: 'Automatic',
        vertical: 'Vertical elbow',
        straight: 'Direct',
        back: 'Side to center',
        bottom: 'Loop below',
      },
      e.route,
    ) +
    picker('ends', 'Arrowheads', { arrow: 'End', both: 'Both ends', none: 'None' }, e.ends || 'arrow') +
    picker('pattern', 'Line style', patterns, e.pattern || (e.dash ? 'dash' : 'solid')) +
    numberField('weight', 'Width', e.weight, 0.8, 5, 0.1, b.guide.line) +
    numberField('bend', 'Elbow radius', e.bend, 0, 32, 1, b.guide.bend) +
    (['auto', 'vertical'].includes(e.route)
      ? numberField('trunk', 'Split position %', e.trunk, 10, 90, 1, 50)
      : '') +
    '</div>' +
    (['auto', 'vertical', 'straight'].includes(e.route)
      ? block(
          'Attachment points',
          '<div class="fields two">' +
            picker('startSide', 'Start side', sides, e.startSide || 'auto') +
            picker('endSide', 'End side', sides, e.endSide || 'auto') +
            numberField('startAt', 'Start offset %', e.startAt, 15, 85, 1, 50) +
            numberField('endAt', 'End offset %', e.endAt, 15, 85, 1, 50) +
            '</div><p class="sub">Offsets run from left to right or top to bottom. A value of 50 centers the port. Automatic paths steer around shapes.</p>',
          true,
        )
      : '') +
    act('reset', 'Reset line style', null, 'link')
  );
}
function renderPanel() {
  const n = getNode(selected),
    e = getEdge(selected),
    group = multi.size > 1;
  const old = panel.dataset.selection === selected ? panel.scrollTop : 0;
  const state = new Map($$('#inspector details').map((el) => [el.dataset.block, el.open]));
  const f = byFrame(selected);
  panel.hidden = !n && !e && !f;
  document.body.style.setProperty('--side', panel.hidden ? '0px' : '320px');
  if (panel.hidden) {
    panel.innerHTML = '';
    return;
  }
  panel.dataset.selection = selected;
  if (f) {
    panel.innerHTML = framePanel(f);
    panel.scrollTop = old;
    return;
  }
  let head = `<div class="pair inspectorHead"><h3>${group ? multi.size + ' shapes' : n ? 'Shape' : 'Connection'}</h3>${btn('deselect', 'X', 'Close editor')}</div>`;
  let body = n
    ? (group ? '' : field('Label', 'label', n.label, 180) + detailButton(n)) +
      shapePicker(selection()) +
      (group ? groupDetail() : nodeDetail(n))
    : connectionDetail(e);
  panel.innerHTML =
    head +
    body +
    `<div class="row foot">${n ? btn('duplicate', 'Copy', 'Duplicate  ⌘D') + (group ? '' : act('link', 'Connect', 'MoveUpRight', 'line')) : act('reverse', 'Reverse', 'ArrowLeftRight', 'line')}<div class="grow"></div>${btn('remove', 'Trash2', 'Delete', 'danger')}</div>`;
  $$('#inspector details').forEach((el) => {
    if (state.has(el.dataset.block)) el.open = state.get(el.dataset.block);
    el.ontoggle = () => {
      if (el.open) $$('.bullet textarea').forEach(autosize);
    };
  });
  $$('.bullet textarea').forEach(autosize);
  panel.scrollTop = old;
}
const shapeProps = [
  'width',
  'height',
  'fontSize',
  'border',
  'radius',
  'weight',
  'align',
  'outline',
  'scale',
  'showIcon',
  'icon',
];
function inspectAction(a, v) {
  const list = selection(),
    n = list[0],
    e = getEdge(selected);
  const each = (fn) =>
    change(() =>
      list.forEach((t) => {
        fn(t);
        keep(t, b);
      }),
    );
  switch (a) {
    case 'type':
      return each((t) => {
        if (t.role !== v) setType(b, t, v);
      });
    case 'tone':
      return each((t) => (t.variant = v));
    case 'same':
      return selectGroup(
        scene(b)
          .nodes.filter((t) => t.role === n.role)
          .map((t) => t.id),
      );
    case 'arrange':
      return change(() => arrange(v));
    case 'copyStyle':
      copiedStyle = copy(n);
      renderPanel();
      return toast('Style copied');
    case 'pasteStyle':
      if (copiedStyle)
        return each((t) => {
          for (let key of shapeProps)
            if (copiedStyle[key] == null) delete t[key];
            else t[key] = copiedStyle[key];
          if (t.role === copiedStyle.role) t.variant = copiedStyle.variant;
        });
      break;
    case 'reset':
      if (e)
        return change(() => {
          for (let k of [
            'weight',
            'bend',
            'ends',
            'pattern',
            'dash',
            'startSide',
            'endSide',
            'startAt',
            'endAt',
            'trunk',
          ])
            delete e[k];
        });
      return each((t) => {
        for (let key of shapeProps) delete t[key];
        t.scale = 1;
        t.variant = variantDefault(b, t.role);
        t.icon = roles[t.role].icon || '';
      });
  }
}
panel.addEventListener('input', (e) => {
  const t = e.target,
    n = getNode(selected),
    o = n || getEdge(selected),
    d = t.dataset;
  if (byFrame(selected)) return frameInput(t, byFrame(selected));
  if (!o || t.type === 'number') return;
  if (!d.tracked) {
    record();
    d.tracked = '1';
  }
  if (t.id === 'size') {
    n.scale = t.value / 100;
    keep(n, b);
    $('#sizeValue').textContent = t.value + '%';
  } else if (t.hasAttribute('data-bullet')) {
    n.notes[+d.bullet] = t.value;
    autosize(t);
  } else if (t.id === 'label') o.label = t.value;
  else if (d.config) {
    if (t.value === '') delete o[d.config];
    else o[d.config] = d.config === 'weight' ? +t.value : t.value;
    if (['from', 'to', 'route'].includes(d.config)) renderPanel();
  }
  changed();
  draw();
});
panel.addEventListener('focusout', (e) => {
  delete e.target.dataset.tracked;
});
panel.addEventListener('change', (e) => {
  const t = e.target,
    key = t.dataset.value,
    n = getNode(selected),
    o = n || getEdge(selected);
  delete t.dataset.tracked;
  if (t.id === 'size') {
    syncPosition(n);
    return;
  }
  if (key && byFrame(selected)) return frameNumber(t, byFrame(selected));
  if (!key || !o) return;
  if (!t.value && ['x', 'y'].includes(key)) {
    t.value = o[key];
    return;
  }
  record();
  if (!t.value) delete o[key];
  else o[key] = clamp(+t.value, +t.min, +t.max);
  if (n) {
    keep(n, b);
    syncPosition(n);
  }
  t.value = o[key] ?? '';
  changed();
  draw();
});
function syncPosition(n) {
  for (let k of ['x', 'y']) {
    let t = panel.querySelector('[data-value="' + k + '"]');
    if (t) t.value = +n[k].toFixed(2);
  }
}
