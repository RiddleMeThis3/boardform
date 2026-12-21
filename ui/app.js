'use strict';
const native = window.webkit?.messageHandlers?.boardform;
const bridge = (op, payload = {}) => native.postMessage({ op, ...payload });
const view = $('#view'),
  board = $('#board'),
  panel = $('#inspector'),
  shade = $('#shade'),
  dialog = $('#dialog'),
  fly = $('#flyout'),
  peek = $('#peek'),
  tip = $('#tip');
let b,
  library = [],
  selected = '',
  tool = 'select',
  addRole = 'step',
  source = '',
  past = [],
  future = [],
  zoom = 1,
  pan = [0, 0],
  unit = 1,
  drag = null,
  held = false,
  modal = '',
  popup = '',
  storeTimer,
  tipTimer,
  peekTimer,
  toastTimer,
  edited = false;
let getNode = (id) => b.nodes.find((n) => n.id === id),
  getEdge = (id) => b.edges.find((e) => e.id === id);
const act = (id, name, icon, cls = '', extra = '') =>
  `<button class="${cls}" data-act="${id}" ${extra}>${icon ? ic(icon) : ''}${name}</button>`;
const btn = (id, icon, hint, cls = '', size = 18) =>
  `<button class="icon ${cls}" aria-label="${hint}" data-tip="${hint}" data-act="${id}">${ic(icon, size)}</button>`;
const menu = (id, name, icon = '', key = '', cls = '') =>
  act(id, name + (key ? '<kbd>' + key + '</kbd>' : ''), icon, 'menu ' + cls);
const opt = (v, txt, s) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''}>${esc(txt)}</option>`;
const field = (label, id, txt, max = 100) =>
  `<label class="field" for="${id}">${label}</label><input id="${id}" maxlength="${max}" value="${esc(txt)}">`;
function toast(msg, ms = 2700) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  t.hidden = false;
  t.textContent = msg;
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}
function openModal(name, title, content, large = false) {
  if (modal && modal !== name && ['agent', 'scan'].includes(modal)) closeModal();
  closeFly();
  hidePeek();
  tip.hidden = true;
  clearTimeout(toastTimer);
  $('#toast').hidden = true;
  modal = name;
  // A keyboard command may have opened the dialog from a live inspector field.
  $('#bar').inert = $('#space').inert = true;
  dialog.className = large ? 'large' : '';
  dialog.innerHTML = `<div class="row head"><h2 id="dialogTitle">${title}</h2>${btn('close', 'X', 'Close')}</div>${content}`;
  shade.hidden = false;
  dialog.focus({ preventScroll: true });
  dialog.scrollTop = 0;
}
function closeModal() {
  if (modal === 'agent') endAgentReview();
  if (modal === 'scan') {
    if (agentState.scan) disconnectAgent('photo');
    closeReading();
    discardTransfer();
    stopCamera();
  }
  modal = '';
  $('#bar').inert = $('#space').inert = false;
  shade.hidden = true;
  dialog.innerHTML = '';
}
function closeFly() {
  fly.hidden = true;
  fly.replaceChildren();
  popup = '';
}
function follow(el, x, y) {
  el.style.left = clamp(x, 8, innerWidth - el.offsetWidth - 8) + 'px';
  el.style.top = clamp(y, 8, innerHeight - el.offsetHeight - 8) + 'px';
}
function flyout(el, id, html, dir = 'down') {
  if (popup === id) {
    closeFly();
    return;
  }
  let { left, top, bottom } = el.getBoundingClientRect();
  popup = id;
  fly.hidden = false;
  fly.innerHTML = html;
  fly.scrollTop = 0;
  follow(
    fly,
    dir === 'left' ? left - fly.offsetWidth - 7 : Math.min(innerWidth - fly.offsetWidth - 14, left),
    dir === 'up' ? top - fly.offsetHeight - 7 : dir === 'left' ? top : bottom + 7,
  );
}
function status(name) {
  $('#status').innerHTML =
    ic(name === 'Saved' ? 'Check' : name === 'Saving…' ? 'Clock' : 'CircleAlert', 17) +
    '<span>' +
    esc(name) +
    '</span>';
  $('#status').dataset.tip = name === 'Saved' ? 'Saved on this Mac' : name;
  $('#status').ariaLabel = $('#status').dataset.tip;
  $('#status').classList.toggle('problem', !['Saved', 'Saving…'].includes(name));
}
let saveTail = Promise.resolve();
function persist(active = b) {
  clearTimeout(storeTimer);
  if (!active) return Promise.resolve(true);
  const token = revision;
  const snapshot = { ...bareBoard(active), photo: active.photo };
  const task = saveTail.then(() => writeBoard(snapshot, active, token));
  saveTail = task.catch(() => {});
  return task;
}
async function flushEdits() {
  finishField();
  if (drag) endDrag(null);
  while (edited) if (!(await persist())) return false;
  return true;
}
async function writeBoard(active, owner, token) {
  try {
    await autoVersion(active);
    const entry = { id: active.id, title: active.title, modified: active.modified };
    const next = [entry, ...library.filter((t) => t.id !== active.id)].sort((a, b) => b.modified - a.modified);
    if (native) await bridge('save', { json: JSON.stringify(active), id: active.id });
    else {
      localStorage.setItem('bf-' + active.id, JSON.stringify(active));
      localStorage.setItem('bf-list', JSON.stringify(next));
    }
    library = next;
    if (b === owner && token === revision) {
      lastBoardState = bareBoard(active);
      edited = false;
      status('Saved');
    }
    return true;
  } catch (err) {
    status('Save failed');
    toast('Could not save. Export an editable file to keep your work. ' + err, 5000);
    return false;
  }
}
const historyState = () => JSON.stringify({ ...b, photo: undefined });
function historyEntry(state = historyState()) {
  return { state, selection: multi.size ? [...multi] : selected ? [selected] : [] };
}
function record(before = historyState()) {
  past.push(historyEntry(before));
  if (past.length > 80) past.shift();
  future = [];
  historyButtons();
}
function changed() {
  revision = uid();
  b.modified = Date.now();
  edited = true;
  status('Saving…');
  clearTimeout(storeTimer);
  storeTimer = setTimeout(() => persist(), 240);
}
function stepHistory(rev) {
  finishField();
  const stack = rev ? future : past;
  if (!stack.length) return;
  (rev ? past : future).push(historyEntry());
  const entry = stack.pop();
  b = { ...JSON.parse(entry.state), photo: b.photo };
  const visible = scene(b);
  const ids = new Set([...visible.nodes, ...visible.edges, ...visible.frames].map((t) => t.id));
  selectGroup(entry.selection.filter((id) => ids.has(id)));
  renderTitle();
  changed();
  historyButtons();
}
async function readBoard(id) {
  return JSON.parse(native ? await bridge('load', { id }) : localStorage.getItem('bf-' + id));
}
async function useBoard(obj, save = true, linked = false) {
  if (b && !(await flushEdits())) return;
  changeAgentBoard();
  document.body.classList.remove('focus');
  if (!linked) returnPath = [];
  multi.clear();
  b = upgradeBoard(obj);
  beginHistory(b);
  past = [];
  future = [];
  selected = '';
  source = '';
  tool = 'select';
  closeModal();
  closeFly();
  hidePeek();
  header();
  toolbar();
  renderPanel();
  fit();
  draw();
  historyButtons();
  if (save) {
    if (!(await persist())) edited = true;
  }
  else status('Saved');
}
async function boot() {
  try {
    await readProfiles();
    await loadWorkspace();
    library = native ? await bridge('list') : JSON.parse(localStorage.getItem('bf-list') || '[]');
    if (library.length) await useBoard(await readBoard(library[0].id), false);
    else await useBoard(sample());
  } catch (e) {
    await useBoard(sample(), false);
    status('Library unavailable');
    toast(String(e), 6000);
  }
}
function header() {
  $('#bar').innerHTML =
    `<button id="brand" data-act="library" aria-label="My boards" data-tip="My boards">${logo}<span>Boardform</span></button><div class="vline"></div>
 ${returnPath.length ? btn('backBoard', 'ArrowLeft', 'Back to previous diagram') : ''}<button id="docTitle" data-act="docmenu" data-tip="Board menu"><span></span>${ic('ChevronDown', 16)}</button>
 <div id="status" role="status"></div><div class="grow"></div>
 ${b.photo ? btn('reference', 'Image', 'View source photo') : ''}
 ${act('export', '<span class="textCollapse">Export</span>' + ic('ChevronDown', 15), 'Download', '', 'aria-label="Export" data-tip="Export a copy"')}
 ${act('print', '<span class="textCollapse">Print</span>', 'Printer', 'line', 'aria-label="Print" data-tip="Print or save PDF  ⌘P"')}
 <div class="vline"></div>
 ${act('agent', '<span>Agent<span id="agentSharing"></span></span>', 'Sparkles', 'line', 'id="askAgent" data-tip="Ask an agent  ⌘K"')}
 ${native ? act('iphone', '<span class="textCollapse">iPhone</span>', 'Smartphone', '', 'aria-label="iPhone" data-tip="Take a photo with your iPhone"') : ''}
 ${act('scan', 'Scan board', 'ScanLine', 'primary')}`;
  renderTitle();
  refreshConnection();
}
function renderTitle() {
  $('#docTitle span').textContent = b.title;
  document.title = b.title + ' — Boardform';
}
function toolbar() {
  let tb = (t, i, l, more = false) =>
    `<button class="${tool === t ? 'active ' : ''}${more ? '' : 'icon'}" data-act="${t}" data-tool="${t}" data-tip="${l}" aria-label="${l}">${ic(i, 21)}${more ? ic('ChevronDown', 13) : ''}</button>`;
  $('#tools').innerHTML =
    tb('select', 'MousePointer2', 'Select  V') +
    tb('hand', 'Hand', 'Pan  H') +
    '<div class="vline"></div>' +
    tb('shape', 'Shapes', 'Add shape  S', true) +
    tb('connect', 'MoveUpRight', 'Connect  C') +
    tb('text', 'Type', 'Text  T') +
    tb('note', 'StickyNote', 'Annotation  N') +
    tb('layers', 'Layers', 'Layers and structure  L') +
    '<div class="vline"></div>' +
    act('tidy', 'Auto layout', 'Workflow', '', 'data-tip="Arrange shapes automatically"') +
    act('guide', 'Styles', 'SwatchBook', '', 'data-tip="Manage shape types, variations and typography"');
  $('#bottom').innerHTML =
    `<div class="float">${btn('undo', 'Undo2', 'Undo  ⌘Z')}${btn('redo', 'Redo2', 'Redo  ⇧⌘Z')}</div>
 <div class="float">${btn('minus', 'Minus', 'Zoom out', '', 16)}${act('zoom', '100%', null, '', 'id="zoomLabel"')}${btn('plus', 'Plus', 'Zoom in', '', 16)}<div class="vline"></div>${btn('fit', 'Scan', 'Fit board  0')}${btn('aids', 'Ruler', 'Rulers and snapping  R')}</div>
 <div class="grow"></div><div class="float">${act('style', 'Monochrome', 'SwatchBook', 'dimension', 'id="styleLabel" data-tip="Change diagram style"')}<div class="vline"></div>${act('settings', '8 × 4 ft', 'RectangleHorizontal', 'dimension', 'data-tip="Board settings"')}<div class="vline"></div>${btn('focus', 'Maximize', 'Focus mode  F')}</div>
 <div class="float">${btn('help', 'CircleHelp', 'Tips and shortcuts', '', 19)}</div>`;
  historyButtons();
  cursors();
}
function historyButtons() {
  $('[data-act="undo"]').disabled = !past.length;
  $('[data-act="redo"]').disabled = !future.length;
}
function cursors() {
  view.className =
    held || tool === 'hand'
      ? 'hand'
      : ['shape', 'text', 'note', 'connect', 'frame'].includes(tool)
        ? 'place'
        : '';
  $$('[data-tool]').forEach((t) => t.classList.toggle('active', tool === t.dataset.tool));
  showTransform();
}
function setTool(t) {
  multi.clear();
  tool = t;
  source = '';
  selected = '';
  hidePeek();
  renderPanel();
  resize();
  draw();
  cursors();
}
function fit() {
  zoom = 1;
  pan = [0, 0];
  resize();
}
function resize() {
  let w = view.clientWidth,
    h = view.clientHeight,
    focus = document.body.classList.contains('focus');
  let pad = focus ? 16 : Math.max(50, Math.min(88, h * 0.098));
  unit = Math.max(0.05, Math.min((w - 34) / W, (h - pad * 2) / H)) * zoom;
  Object.assign(board.style, {
    width: W * unit + 'px',
    height: H * unit + 'px',
    left: (w - W * unit) / 2 + pan[0] + 'px',
    top: (h - H * unit) / 2 + pan[1] + (focus ? 0 : 5) + 'px',
  });
  view.style.backgroundPosition = pan[0] + 'px ' + pan[1] + 'px';
  view.style.backgroundSize = 21 * zoom + 'px ' + 21 * zoom + 'px';
  view.style.backgroundImage = aids.grid && !focus ? '' : 'none';
  rulers();
  showTransform();
  if ($('#zoomLabel')) $('#zoomLabel').textContent = Math.round(zoom * 100) + '%';
}
function zoomBy(by, pt) {
  let n = clamp(zoom * by, 0.25, 4),
    r = n / zoom;
  pt = pt || [0, 0];
  pan = pan.map((p, i) => p * r + pt[i] * (1 - r));
  zoom = n;
  resize();
  hidePeek();
}
function pinchZoom(amount, x, y) {
  const r = view.getBoundingClientRect();
  if (modal || drag || x < r.left || x > r.right || y < r.top || y > r.bottom) return;
  const center = document.body.classList.contains('focus') ? 0 : 5;
  zoomBy(1 + amount, [x - r.left - r.width / 2, y - r.top - r.height / 2 - center]);
}
function zoomSelection() {
  const box = measureSelection();
  if (!box) return toast('Select a shape or group first');
  const base = unit / zoom;
  zoom = clamp(Math.min((view.clientWidth - 110) / box.w,
    (view.clientHeight - 180) / box.h) / base, 0.25, 4);
  pan = [(W / 2 - box.x - box.w / 2) * base * zoom, (H / 2 - box.y - box.h / 2) * base * zoom];
  resize();
  hidePeek();
}
function coords(e) {
  let rect = board.getBoundingClientRect();
  return [(e.clientX - rect.left) / unit, (e.clientY - rect.top) / unit];
}
function draw() {
  if ($('#styleLabel'))
    $('#styleLabel').innerHTML =
      ic('SwatchBook', 16) + (themeOf(b) === 'mono' ? 'Monochrome' : 'Neutral tones') + ic('ChevronDown', 13);
  board.innerHTML = diagram(
    b,
    true,
    source || (multi.size > 1 ? multi : selected),
    tool === 'select' && !document.body.classList.contains('focus'),
  );
  showTransform();
  $('#empty')?.remove();
  if (!b.nodes.length && !b.frames.length && tool === 'select' && !document.body.classList.contains('focus'))
    view.insertAdjacentHTML(
      'beforeend',
      `<div id="empty"><h3>Start your diagram</h3><div class="row">${act('shape', 'Add a shape', 'Shapes', 'line')}${act('scan', 'Scan board', 'Camera', 'primary')}</div></div>`,
    );
}
function choose(id, focus = false) {
  multi.clear();
  selected = id;
  tool = 'select';
  source = '';
  hidePeek();
  cursors();
  renderPanel();
  resize();
  draw();
  if (focus) {
    panel.scrollTop = 0;
    $('#label')?.focus();
    $('#label')?.select();
  }
}
function clearSelection() {
  choose('');
}
function hidePeek() {
  peek.hidden = true;
  clearTimeout(peekTimer);
}
function hover(n, el) {
  hidePeek();
  if (!hasDetails(n) || drag || selected === n.id || modal || popup || tool !== 'select') return;
  peekTimer = setTimeout(() => {
    if (!el.isConnected || drag) return;
    let col = paint(b, n);
    peek.innerHTML = `<div class="row">${n.showIcon && n.icon ? artwork(n.icon, ink, 20) : glyph(n.role, 24, col)}<div><h3>${esc(n.label)}</h3><div class="sub">${esc(typeName(b, n.role))} · ${esc(col.name)}</div></div></div><ul style="--dot:${col.stroke}">${n.notes
      .filter((s) => s.trim())
      .slice(0, 7)
      .map((t) => '<li>' + esc(t) + '</li>')
      .join('')}</ul>${relatedSummary(n)}`;
    peek.hidden = false;
    let r = el.getBoundingClientRect(),
      w = peek.offsetWidth,
      h = peek.offsetHeight;
    follow(peek, (r.right + r.left - w) / 2, r.top - h < 80 ? r.bottom + 9 : r.top - h - 9);
  }, 225);
}
function addNode(x, y) {
  record();
  let n = node(
    { text: 'Text', note: 'Annotation' }[addRole] || typeName(b, addRole),
    addRole,
    x,
    y,
    undefined,
    [],
    b,
  );
  n.parent = targetFrame(x, y);
  b.nodes.push(keep(n, b));
  changed();
  choose(n.id, true);
}
function connect(a, c, startSide = 'auto', endSide = 'auto') {
  if (!a || !c || a.id === c.id) return;
  const existing = b.edges.find((e) => e.from === a.id && e.to === c.id);
  if (existing) {
    choose(existing.id);
    return toast('Selected the existing connection');
  }
  record();
  let e = { ...edge(a, c), startSide, endSide };
  b.edges.push(e);
  changed();
  choose(e.id);
}
function autosize(t) {
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 3 + 'px';
}
function change(fn, rebuild = true) {
  const before = historyState();
  fn();
  if (before === historyState()) {
    if (rebuild) renderPanel();
    return;
  }
  record(before);
  changed();
  draw();
  if (rebuild) renderPanel();
}
function nameDialog(isNew) {
  openModal(
    isNew ? 'new' : 'rename',
    isNew ? 'New board' : 'Rename board',
    field('Board name', 'name', isNew ? 'Untitled board' : b.title) +
      `<div class="actions">${act('close', 'Cancel')}${act('acceptName', isNew ? 'Create board' : 'Rename', null, 'primary')}</div>`,
  );
  $('#name').select();
}
function styleOptions() {
  return opt('neutral', 'Neutral tones', themeOf(b)) + opt('mono', 'Monochrome', themeOf(b));
}
function settings() {
  openModal(
    'settings',
    'Board settings',
    `<p class="sub">8 × 4 ft landscape &nbsp; · &nbsp; 2:1 aspect ratio</p>
 <label for="appearance" class="field">Diagram style</label><select id="appearance">${styleOptions()}</select>
 <p class="sub" style="margin-top:8px">Applies to this board and its exports. Switch back at any time to see your color choices.</p><hr>
 ${[
   ['showTitle', 'Show title', b.showTitle],
   ['showKey', 'Show shape key', b.showKey],
   ['grid', 'Show dot grid while editing', aids.grid],
 ]
   .map(
     ([id, t, v]) =>
       `<label class="check"><input id="${id}" type="checkbox" ${v ? 'checked' : ''}>${t}</label>`,
   )
   .join('')}
 <div class="actions">${act('close', 'Cancel')}${act('applySettings', 'Done', null, 'primary')}</div>`,
  );
}
function help() {
  openModal(
    'help',
    'Using Boardform',
    `<div class="sub">Scan a whiteboard or add shapes to the canvas. Hover to read notes. Click any shape or line to edit it. Drag from a blue dot to another shape to connect them.</div><hr>
 ${[
   ['Ask an agent', '⌘K'],
   ['Select / pan', 'V / H or hold Space'],
   ['Shape / text / annotation', 'S / T / N'],
   ['Connect two shapes', 'C or drag a port'],
   ['Layers / group', 'L / ⌘G'],
   ['Rulers / bypass snap', 'R / hold Option'],
   ['Details', 'Click a note badge'],
   ['Select multiple / all', '⇧ click / ⌘A'],
   ['Cut / copy / paste selection', '⌘X / ⌘C / ⌘V'],
   ['Move selection', 'Arrows · ⇧ for 10'],
   ['Scale selection', 'Drag a square corner'],
   ['Stretch shape / resize from center', '⇧ drag / ⌥ drag'],
   ['Zoom / fit board / fit selection', '+ or − / 0 / 1'],
   ['Duplicate / delete', '⌘D / Delete'],
   ['Undo / redo', '⌘Z / ⇧⌘Z'],
   ['Focus / exit', 'F / Esc'],
   ['My boards / new', '⌘O / ⌘N'],
   ['Print or save PDF', '⌘P'],
 ]
   .map(([a, k]) => '<div class="shortcut">' + a + '<kbd>' + k + '</kbd></div>')
   .join('')}
 <p class="sub" style="margin-top:15px">Boards autosave on this Mac. Export an editable file to back one up with its photo. Printed pages and images exclude the source photo.</p>`,
  );
}
function focusMode(enable) {
  document.body.classList.toggle('focus', enable);
  const toggle = $('#bottom [data-act="focus"]');
  toggle.ariaLabel = toggle.dataset.tip = enable ? 'Exit focus mode  Esc' : 'Focus mode  F';
  toggle.innerHTML = ic(enable ? 'Shrink' : 'Maximize');
  setTool('select');
  fit();
}
async function action(id, el) {
  if (drag) return;
  finishField();
  let [a, v] = id.split(':'),
    n = getNode(selected),
    e = getEdge(selected);
  if (!['docmenu', 'shape', 'zoom', 'export', 'symbol', 'style', 'layers', 'aids'].includes(a)) closeFly();
  if (a.startsWith('agent')) return agentAction(a, v, el);
  if (workspaceActions.includes(a)) return workspaceAction(a, v, el);
  if (modal === 'guide' && a !== 'close') return guideAction(a, v, el);
  switch (a) {
    case 'layers':
    case 'putFrame':
    case 'lanes':
    case 'stackLanes':
    case 'outline':
    case 'jump':
    case 'unfold':
    case 'fold':
    case 'fitFrame':
    case 'unpack':
    case 'wrap':
      return layerAction(a, v, el);
    case 'aids':
      return precisionMenu(el);
    case 'aid':
      if (Object.hasOwn(aids, v)) {
        aids[v] = !aids[v];
        rulers();
        await saveWorkspace();
        toast(
          (v === 'inches' ? 'Whiteboard inches' : v[0].toUpperCase() + v.slice(1)) +
            (aids[v] ? ' on' : ' off'),
        );
      }
      return;
    case 'info':
    case 'editInfo':
      return detailDialog(v, a === 'editInfo' || (!hasDetails(getNode(v)) && !dependents(getNode(v)).length));
    case 'applyInfo':
      return saveDetails();
    case 'visit':
      return visitBoard(v);
    case 'backBoard':
      return visitBoard(returnPath.at(-1), true);
    case 'url':
      return followReference(v);
    case 'guide':
      return guideDialog(n?.role);
    case 'all':
      return selectGroup(scene(b).nodes.map((o) => o.id));
    case 'docmenu':
      return flyout(
        el,
        a,
        menu('library', 'My boards', 'LayoutGrid', '⌘O') +
          menu('new', 'New board', 'Plus', '⌘N') +
          menu('import', 'Import editable file', 'FileUp') +
          menu('scope:templates', 'Templates', 'LayoutTemplate') +
          menu('saveTemplate', 'Save as template', 'Save') +
          '<hr>' +
          menu('rename', 'Rename', 'Pencil') +
          menu('copyBoard', 'Duplicate board', 'Copy') +
          menu('history', 'Version history', 'Clock') +
          menu('move:' + b.id, 'Move to…', 'Folder') +
          menu('guide', 'Diagram styles', 'SwatchBook') +
          menu('settings', 'Board settings', 'Settings2') +
          (b.photo ? menu('reference', 'Source photo', 'Image') : '') +
          '<hr>' +
          menu('help', 'Tips and shortcuts', 'CircleHelp', '?'),
      );
    case 'export':
      return flyout(
        el,
        a,
        '<div class="cap">Save a copy</div>' +
          menu('json', 'Editable board (.json)', 'FileJson') +
          menu('svg', 'Vector image (.svg)', 'FileImage') +
          menu('png', 'High-resolution PNG', 'Image') +
          menu('print', 'PDF or print…', 'Printer', '⌘P'),
      );
    case 'zoom':
      return flyout(
        el,
        a,
        menu('fit', 'Fit board', 'Scan', '0') +
          (measureSelection() ? menu('fitSelection', 'Fit selection', 'Maximize', '1') : '') +
          '<hr>' +
          [50, 75, 100, 150, 200, 300]
            .map((z) => menu('z:' + z, z + '%', zoom * 100 === z ? 'Check' : ''))
            .join(''),
        'up',
      );
    case 'shape':
      return flyout(
        el,
        a,
        '<div class="cap">Add shape</div>' +
          types.map((k) => act('add:' + k, glyph(k, 24) + esc(typeName(b, k)), null, 'menu')).join(''),
      );
    case 'symbol':
      return flyout(
        el,
        a,
        '<div class="symbolGrid">' +
          symbols
            .map((s) =>
              act(
                'icon:' + s,
                s ? artwork(s, ink, 21) : ic('X'),
                '',
                n.icon === s ? 'picked' : '',
                'aria-label="' + (s || 'No illustration') + '"',
              ),
            )
            .join('') +
          '</div>',
        'left',
      );
    case 'new':
    case 'rename':
      nextFolder = modal === 'library' && folderBy(scope) ? scope : '';
      return nameDialog(a === 'new');
    case 'acceptName': {
      let title = $('#name').value.trim() || 'Untitled board';
      if (modal === 'new') return newInFolder(blank(title));
      change(() => (b.title = title));
      renderTitle();
      return closeModal();
    }
    case 'style':
      return flyout(
        el,
        a,
        '<div class="cap">Display & export</div>' +
          menu('look:neutral', 'Neutral tones', themeOf(b) === 'neutral' ? 'Check' : 'Palette') +
          menu('look:mono', 'Monochrome', themeOf(b) === 'mono' ? 'Check' : 'SwatchBook') +
          '<hr>' +
          menu('guide', 'Diagram styles', 'SwatchBook') +
          menu('settings', 'Board settings', 'Settings2'),
        'up',
      );
    case 'look':
      if (themeOf(b) !== v) change(() => (b.style = v));
      return;
    case 'key':
      return guideDialog(n?.role);
    case 'settings':
      return settings();
    case 'applySettings': {
      const grid = $('#grid').checked;
      change(() => {
        b.style = $('#appearance').value;
        b.showTitle = $('#showTitle').checked;
        b.showKey = $('#showKey').checked;
      });
      const gridChanged = aids.grid !== grid;
      aids.grid = grid;
      resize();
      closeModal();
      if (gridChanged) await saveWorkspace();
      return;
    }
    case 'copyBoard':
      return newInFolder(
        { ...copy(b), id: uid(), title: b.title + ' copy', modified: Date.now() },
        folderOf(b.id)?.id || '',
      );
    case 'help':
      return help();
    case 'library':
      return showLibrary(!modal);
    case 'open':
      return useBoard({ ...(await readBoard(v)), modified: Date.now() });
    case 'example':
      return useBoard(sample());
    case 'delete':
      return openModal(
        'delete',
        'Delete this board?',
        `<p class="sub">${esc(library.find((t) => t.id === v)?.title)} and its photo and version history will be deleted from this Mac.</p><div class="actions">${act('library', 'Cancel')}${act('destroy:' + v, 'Delete board', null, 'red')}</div>`,
      );
    case 'destroy': {
      if (native) await bridge('delete', { id: v });
      else {
        localStorage.removeItem('bf-' + v);
        localStorage.removeItem('bf-versions' + v);
      }
      library = library.filter((t) => t.id !== v);
      delete workspace.locations[v];
      workspace.stars = workspace.stars.filter((t) => t !== v);
      if (!native) localStorage.setItem('bf-list', JSON.stringify(library));
      if (v === b.id) await useBoard(library.length ? await readBoard(library[0].id) : blank());
      return refreshLibrary();
    }
    case 'close':
      return closeModal();
    case 'deselect':
      return clearSelection();
    case 'focus':
      return focusMode(!document.body.classList.contains('focus'));
    case 'select':
    case 'hand':
    case 'connect':
      setTool(a);
      if (a === 'connect') toast('Click the first shape, then the destination');
      return;
    case 'link':
      setTool('connect');
      source = n.id;
      draw();
      toast('Click the destination shape');
      return;
    case 'add':
    case 'note':
    case 'text':
      addRole = v || a;
      setTool(a === 'add' ? 'shape' : a);
      toast('Click anywhere to place ' + (a === 'text' ? 'text' : 'a shape'), 1550);
      return;
    case 'undo':
    case 'redo':
      return stepHistory(a === 'redo');
    case 'duplicate':
      return duplicate();
    case 'remove':
      if (byFrame(selected)) return layerAction('unpack');
      return remove(selected);
    case 'icon':
      return change(() => {
        n.icon = v;
        n.showIcon = !!v;
      });
    case 'reverse':
      return change(() => {
        [e.from, e.to] = [e.to, e.from];
        [e.startSide, e.endSide] = [e.endSide, e.startSide];
        [e.startAt, e.endAt] = [e.endAt, e.startAt];
        if (e.trunk) e.trunk = 100 - e.trunk;
      });
    case 'cut':
    case 'bullet':
      return editPoints(a, v);
    case 'minus':
    case 'plus':
      return zoomBy(a === 'plus' ? 1.2 : 1 / 1.2);
    case 'fit':
      return fit();
    case 'fitSelection':
      return zoomSelection();
    case 'z':
      return zoomBy(+v / 100 / zoom);
    case 'tidy':
      if (b.frames.length) return tidyFrames();
      if (!b.nodes.length) return toast('Add shapes to arrange them');
      change(() => tidy(b));
      clearSelection();
      fit();
      return toast('Shapes arranged · ⌘Z to undo');
    case 'import':
      return $('#import').click();
    case 'iphone':
      return phoneMenu(el);
    case 'closePhoneHelp':
      return $('#phoneSetup')?.remove();
    case 'scan':
    case 'reference':
      return startScan(a === 'reference');
    case 'print':
      return printDialog();
    case 'json':
    case 'png':
    case 'svg':
      return exportFile(a);
    default:
      if (modal === 'scan') return scanAction(a, v);
      if (modal === 'print') return printAction(a);
      if (!modal) return inspectAction(a, v);
  }
}
function run(id, el) {
  action(id, el).catch((e) => toast(e.message || String(e), 5500));
}
// Assistive technologies can activate SVG buttons with a click alone.
board.addEventListener('click', (e) => {
  const id = e.target.closest('[data-node]')?.dataset.node;
  if (!id || e.detail || modal || drag || tool !== 'select' || held) return;
  if (document.body.classList.contains('focus')) {
    if (hasDetails(getNode(id))) detailDialog(id);
  } else choose(id);
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (t && !t.disabled) {
    if (!modal && document.body.classList.contains('focus') && t.dataset.act !== 'focus') return;
    if (view.contains(t) && (tool !== 'select' || held)) return;
    run(t.dataset.act, t);
  }
});
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.target !== document.activeElement && panel.contains(document.activeElement) &&
        !e.target.closest('label')?.contains(document.activeElement)) document.activeElement.blur();
    if (!fly.hidden && !fly.contains(e.target) && e.target.closest('[data-act]')?.dataset.act !== popup)
      closeFly();
    tip.hidden = true;
    clearTimeout(tipTimer);
    hidePeek();
  },
  true,
);
document.addEventListener('pointerover', (e) => {
  let n = e.target.closest('[data-node]');
  if (n && !n.contains(e.relatedTarget)) hover(getNode(n.dataset.node), n);
  let t = e.target.closest('[data-tip]');
  if (!t || t.contains(e.relatedTarget) || drag) return;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    if (!t.isConnected) return;
    let r = t.getBoundingClientRect();
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    follow(
      t,
      (r.left + r.right - tip.offsetWidth) / 2,
      r.bottom + 40 < innerHeight ? r.bottom + 7 : r.top - tip.offsetHeight - 7,
    );
  }, 550);
});
document.addEventListener('pointerout', (e) => {
  let n = e.target.closest('[data-node]');
  if (n && !n.contains(e.relatedTarget)) hidePeek();
  let t = e.target.closest('[data-tip]');
  if (t && !t.contains(e.relatedTarget)) {
    tip.hidden = true;
    clearTimeout(tipTimer);
  }
});
// Selecting a shape rebuilds the SVG and can move it when the inspector opens.
// Track the first click independently of that transient DOM target.
let labelClick;
view.addEventListener('pointerdown', (e) => {
  if (e.button === 2 || e.target.closest('#empty') || drag) return;
  const previous = labelClick;
  labelClick = null;
  if (previous && previous.id === selected && tool === 'select' && e.button === 0 &&
      !held && !e.shiftKey && !e.altKey && e.timeStamp - previous.time < 430 &&
      Math.hypot(e.clientX - previous.x, e.clientY - previous.y) <= 5) {
    e.preventDefault();
    return choose(previous.id, true);
  }
  let t = e.target.closest('[data-node]'),
    line = e.target.closest('[data-edge]'),
    port = e.target.closest('[data-port]'),
    n = getNode(t?.dataset.node);
  let [x, y] = coords(e),
    f = byFrame(e.target.closest('[data-frame]')?.dataset.frame);
  if (tool === 'hand' || held || e.button === 1) drag = { kind: 'pan', pan: [...pan] };
  else if (document.body.classList.contains('focus')) {
    if (n && e.target.closest('[data-details]')) return detailDialog(n.id);
    drag = { kind: 'pan', pan: [...pan] };
  } else if (tool === 'select' && e.target.dataset.resize) {
    drag = { kind: 'scale', box: measureSelection(), corner: e.target.dataset.resize, unit };
  } else if (tool === 'frame') drag = { kind: 'newFrame', ax: x, ay: y };
  else if (tool === 'select' && e.target.closest('[data-details]')) {
    e.preventDefault();
    return detailDialog(n.id);
  } else if (tool === 'select' && e.target.closest('[data-fold]')) {
    e.preventDefault();
    return run('fold:' + f.id);
  } else if (tool === 'select' && f)
    drag = {
      kind: e.target.closest('[data-stretch]') ? 'resizeFrame' : 'moveFrame',
      f,
      items: frameStart(f),
    };
  else if (['shape', 'note', 'text'].includes(tool)) {
    e.preventDefault();
    return addNode(x, y);
  } else if (tool === 'connect') {
    if (n) {
      if (source && source !== n.id) connect(getNode(source), n);
      else {
        source = n.id;
        draw();
      }
    } else {
      source = '';
      draw();
    }
    return;
  } else if (n && e.shiftKey) {
    e.preventDefault();
    return toggleGroup(n.id);
  } else if (port) drag = { kind: 'link', n, side: port.dataset.side };
  else if (n) drag = initMove(n);
  else if (line) {
    choose(line.dataset.edge);
    return;
  } else if (e.target.closest('[data-act]')) return;
  else drag = { kind: 'pan', pan: [...pan], blank: true };
  e.preventDefault();
  Object.assign(drag, { x: e.clientX, y: e.clientY, pointer: e.pointerId });
  if (e.isTrusted) view.setPointerCapture(e.pointerId);
});
view.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  let dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) < 4 && !drag.moved) return;
  if (!drag.moved && ['move', 'moveFrame', 'resizeFrame', 'scale'].includes(drag.kind)) {
    drag.before = historyState();
    clearTimeout(storeTimer);
  }
  drag.moved = true;
  hidePeek();
  if (drag.kind === 'scale') dragScale(drag, dx, dy, e);
  if (drag.kind === 'pan') {
    view.classList.add('panning');
    pan = [drag.pan[0] + dx, drag.pan[1] + dy];
    resize();
  }
  if (drag.kind === 'move') snapMove(drag, Math.round(dx / unit), Math.round(dy / unit), e.altKey);
  if (drag.kind.endsWith('Frame')) frameMove(drag, e);
  if (drag.kind === 'link') {
    $('#temp')?.remove();
    let n = drag.n;
    board.insertAdjacentHTML(
      'beforeend',
      `<path id="temp" d="M${portPoint(n, drag.side, b)}L${coords(e)}" stroke="#326390" stroke-width="3" stroke-dasharray="8 5" marker-end="url(#arrowSel)" pointer-events="none"/>`,
    );
  }
});
function endDrag(e) {
  if (!drag || (e && e.pointerId !== drag.pointer)) return;
  const d = drag;
  drag = null;
  cursors();
  $('#temp')?.remove();
  $('#aidLines')?.remove();
  if (d.before && d.before !== historyState()) record(d.before);
  if (d.kind === 'scale') {
    if (d.moved) {
      changed();
      if (byFrame(selected)) renderPanel();
      else syncGeometry();
      draw();
    }
    return;
  }
  if (d.kind.endsWith('Frame')) return finishFrame(d);
  if (d.kind === 'move') {
    if (d.moved) {
      for (let { n } of d.items) n.parent = targetFrame(n.x, n.y);
      changed();
      if (!d.group && d.n.id !== selected) choose(d.n.id);
      else renderPanel();
    } else {
      choose(d.n.id);
      if (e) labelClick = { id: d.n.id, time: e.timeStamp, x: e.clientX, y: e.clientY };
    }
  } else if (d.kind === 'link' && e) {
    let hit = document.elementFromPoint(e.clientX, e.clientY),
      t = hit?.closest('[data-node]');
    if (t && t.dataset.node !== d.n.id)
      connect(d.n, getNode(t.dataset.node), d.side, hit.closest('[data-port]')?.dataset.side);
    else {
      setTool('connect');
      source = d.n.id;
      draw();
      toast('Click the destination shape');
    }
  } else if (d.blank && !d.moved) clearSelection();
}
function cancelDrag(e) {
  if (!drag || (e?.pointerId != null && e.pointerId !== drag.pointer)) return;
  const d = drag;
  drag = null;
  if (view.hasPointerCapture(d.pointer)) view.releasePointerCapture(d.pointer);
  if (d.before) {
    b = { ...JSON.parse(d.before), photo: b.photo };
    if (edited) persist();
    renderPanel();
  }
  if (d.pan) pan = d.pan;
  cursors();
  resize();
  draw();
}
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', cancelDrag);
view.addEventListener('lostpointercapture', cancelDrag);
view.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (drag) return;
    if (e.ctrlKey || e.metaKey || (Math.abs(e.deltaY) > 50 && e.deltaX === 0))
      zoomBy(Math.exp(-clamp(e.deltaY, -70, 70) * (e.ctrlKey ? 0.012 : 0.004)), [
        e.clientX - view.clientWidth / 2,
        e.clientY - view.getBoundingClientRect().top - view.clientHeight / 2,
      ]);
    else {
      pan[0] -= e.deltaX;
      pan[1] -= e.deltaY;
      resize();
      hidePeek();
    }
  },
  { passive: false },
);
document.addEventListener('keydown', (e) => {
  let k = e.key.toLowerCase(),
    cmd = e.metaKey || e.ctrlKey,
    edit = e.target.matches('textarea,select,input');
  if (k === 'escape') {
    e.preventDefault();
    if (drag) return cancelDrag();
    if (!modal && !popup && panel.contains(e.target) && edit) return e.target.blur();
    if ($('#largePhoto')) return $('#largePhoto').remove();
    if ($('#phoneSetup')) return $('#phoneSetup').remove();
    if (popup) closeFly();
    else if (modal) closeModal();
    else if (document.body.classList.contains('focus')) focusMode(false);
    else setTool('select');
    return;
  }
  if (drag || e.isComposing) return;
  if (e.target.hasAttribute('data-bullet') && !e.shiftKey && !cmd && !e.altKey) {
    const empty = !e.target.value;
    if (k === 'enter' || (k === 'backspace' && empty)) {
      e.preventDefault();
      if (!e.repeat) run((k === 'enter' ? 'bullet:' : 'cut:') + e.target.dataset.bullet);
      return;
    }
  }
  if (modal) {
    if (k === 'enter' && e.target.matches('#name,#folderName,#templateName,#versionTitle,#saveName')) {
      e.preventDefault();
      const submit = {
        name: 'acceptName', folderName: 'commitFolder:', templateName: 'commitTemplate',
        versionTitle: 'checkpoint', saveName: 'saveProfile',
      }[e.target.id];
      if (!e.repeat) dialog.querySelector('[data-act^="' + submit + '"]')?.click();
    }
    return;
  }
  if (cmd && k === 'k') {
    e.preventDefault();
    return run('agent');
  }
  if (cmd && k === 's') {
    e.preventDefault();
    flushEdits().then((saved) => { if (saved) toast('Saved on this Mac'); });
    return;
  }
  if (cmd && k === 'p') {
    e.preventDefault();
    run('print');
    return;
  }
  if (e.target.dataset.node && (k === ' ' || k === 'enter')) {
    e.preventDefault();
    const id = e.target.dataset.node;
    if (document.body.classList.contains('focus')) {
      if (hasDetails(getNode(id))) detailDialog(id);
    } else if (e.shiftKey) toggleGroup(id);
    else choose(id, k === 'enter');
    return;
  }
  if (document.body.classList.contains('focus') && (cmd || !['f', '+', '-', '0', '='].includes(k))) return;
  if (edit) {
    if (k === 'enter' && panel.contains(e.target) && e.target.matches('input')) {
      e.preventDefault();
      e.target.blur();
    }
    return;
  }
  if (k === 'r' && !cmd) {
    e.preventDefault();
    return run('aid:rulers');
  }
  if (k === ' ' && !held && !e.target.closest('button,summary')) {
    held = true;
    cursors();
    e.preventDefault();
    return;
  }
  if (k === 'enter' && selected && !e.target.closest('button,summary')) return choose(selected, true);
  if (selected && (byFrame(selected) || getNode(selected)) && k.startsWith('arrow')) {
    e.preventDefault();
    let s = e.shiftKey ? 10 : 1;
    const dx = k === 'arrowright' ? s : k === 'arrowleft' ? -s : 0,
      dy = k === 'arrowdown' ? s : k === 'arrowup' ? -s : 0;
    change(() =>
      byFrame(selected)
        ? translateFrame(frameStart(byFrame(selected)), dx, dy)
        : moveGroup(positions(), dx, dy),
    );
    return;
  }
  let id = cmd
    ? { a: 'all', g: 'wrap', z: e.shiftKey ? 'redo' : 'undo', d: 'duplicate', o: 'library', n: 'new' }[k]
    : {
        l: 'layers',
        delete: 'remove',
        backspace: 'remove',
        v: 'select',
        h: 'hand',
        n: 'note',
        c: 'connect',
        t: 'text',
        s: 'shape',
        '?': 'help',
        0: 'fit',
        1: 'fitSelection',
        '=': 'plus',
        '+': 'plus',
        '-': 'minus',
        f: 'focus',
      }[k];
  if (!id) return;
  e.preventDefault();
  run(id, $('[data-act="' + id + '"]'));
});
document.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    held = false;
    cursors();
  }
});
window.addEventListener('blur', () => {
  held = false;
  cursors();
  hidePeek();
  if (drag) cancelDrag();
  if (edited) flushEdits();
});
window.addEventListener('resize', () => {
  resize();
  closeFly();
  hidePeek();
});
$('#import').onchange = async (e) => {
  let f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 32e6) throw Error('File exceeds 32 MB');
    await useBoard(validate(JSON.parse(await f.text())));
  } catch (err) {
    toast('Import failed. ' + err.message, 5000);
  }
};
