'use strict';
// The workspace index contains folder membership and templates. Revision files
// are separate per board. Neither duplicates full-resolution photo data.
let workspace = { folders: [], locations: {}, templates: [], stars: [] },
  scope = 'all',
  query = '',
  nextFolder = '',
  lastBoardState = null,
  lastSnapshot = 0;
let writes = Promise.resolve();
function serializeWrite(job) {
  const task = writes.then(job);
  writes = task.catch(() => {});
  return task;
}
async function sideRead(key, id = '') {
  const json = native ? await bridge('sideRead', { key, id }) : localStorage.getItem('bf-' + key + id);
  return json ? JSON.parse(json) : null;
}
async function sideWrite(key, value, id = '') {
  const json = JSON.stringify(value);
  if (native) return bridge('sideWrite', { key, id, json });
  localStorage.setItem('bf-' + key + id, json);
}
async function loadWorkspace() {
  try {
    const data = await sideRead('workspace');
    if (data) workspace = { ...workspace, ...data };
    Object.assign(aids, workspace.aids || {});
  } catch {
    toast('Could not read workspace settings. Your boards are still available.');
  }
}
function saveWorkspace() {
  workspace.aids = { ...aids };
  return sideWrite('workspace', workspace);
}
const folderBy = (id) => workspace.folders.find((v) => v.id === id);
const folderOf = (id) => folderBy(workspace.locations[id]);
function folderChain(id) {
  const out = [];
  let f = folderBy(id);
  while (f && !out.includes(f)) {
    out.unshift(f);
    f = folderBy(f.parent);
  }
  return out;
}
const folderPath = (id) =>
  folderChain(id)
    .map((t) => t.name)
    .join(' / ');
const bareBoard = (doc) => copy({ ...doc, photo: undefined });
function beginHistory(doc) {
  lastBoardState = bareBoard(doc);
  lastSnapshot = 0;
}
async function captureVersions(doc, title, auto = false) {
  const snapshot = bareBoard(doc);
  return serializeWrite(async () => {
    let items = (await sideRead('versions', doc.id)) || [];
    if (auto && items.length && items[0].doc.modified === snapshot.modified) return;
    items.unshift({ key: uid(), date: Date.now(), title, auto, doc: snapshot });
    let autos = 0;
    items = items.filter((t) => !t.auto || ++autos <= 15);
    await sideWrite('versions', items, doc.id);
  });
}
async function autoVersion(doc) {
  if (!lastBoardState || lastBoardState.id !== doc.id || !edited || Date.now() - lastSnapshot < 600000)
    return;
  const prev = lastBoardState;
  lastSnapshot = Date.now();
  try {
    await captureVersions(prev, 'Automatic checkpoint', true);
  } catch (err) {
    lastSnapshot = 0;
    toast('Could not save a history checkpoint. ' + err, 5000);
  }
}
let historyItems = [];
const stamp = (t) =>
  new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
async function historyDialog() {
  if (edited && !(await persist())) return;
  await writes;
  historyItems = (await sideRead('versions', b.id)) || [];
  openModal(
    'history',
    'Version history',
    `<div class="row"><div class="grow"><input id="versionTitle" maxlength="70" placeholder="Name this version" aria-label="Version name"></div>${act('checkpoint', 'Save version', 'Save', 'primary')}</div>
 <p class="sub explanation">Named versions stay until removed. Boardform also keeps the last 15 automatic checkpoints. Restoring keeps your source photo.</p>
 <div class="historyGrid"><div id="historyList">${historyItems.map((t, i) => act('inspectVersion:' + i, `<span class="cut">${esc(t.title)}</span><small>${stamp(t.date)}</small>`, null, 'historyRow')).join('') || '<p class="sub">Your first saved version will appear here.</p>'}</div><div id="pastView"></div></div>
 <div class="actions">${act('close', 'Done', null, 'line')}</div>`,
    true,
  );
  inspectVersion(0);
}
function inspectVersion(i) {
  const entry = historyItems[i];
  $$('.historyRow').forEach((t, j) => t.classList.toggle('picked', j === i));
  $('#pastView').innerHTML =
    `<div class="sheetMini">${svgDoc(entry?.doc || b)}</div>` +
    (entry
      ? `<div class="row"><span class="grow sub">${entry.doc.nodes.length} shapes · ${entry.doc.edges.length} links</span>${btn('discardVersion:' + i, 'Trash2', 'Remove version', 'danger') + act('forkVersion:' + i, 'Open copy', null, 'line') + act('restoreVersion:' + i, 'Restore', null, 'primary')}</div>`
      : '<p class="sub">Current board</p>');
}
async function restoreVersion(i) {
  const doc = copy(historyItems[i].doc);
  await captureVersions(b, 'Before restore', true);
  record();
  b = { ...doc, id: b.id, photo: b.photo };
  clearSelection();
  renderTitle();
  changed();
  closeModal();
  fit();
  lastSnapshot = Date.now();
  await persist();
  toast('Version restored · ⌘Z to undo');
}
function belongs(id, filter = scope) {
  if (filter === 'all') return true;
  if (filter === 'starred') return workspace.stars.includes(id);
  if (filter === 'inbox') return !folderOf(id);
  return folderChain(workspace.locations[id]).some((t) => t.id === filter);
}
function sidebar() {
  const item = (id, name, icon, level = 0) =>
    act(
      'scope:' + id,
      ic(icon, 16) +
        '<span class="cut">' +
        esc(name) +
        '</span><small>' +
        (id === 'templates'
          ? workspace.templates.length + 3
          : library.filter((t) => belongs(t.id, id)).length) +
        '</small>',
      null,
      'scope ' + (scope === id ? 'picked' : ''),
      `style="padding-left:${8 + level * 14}px"`,
    );
  const branch = (id = '', level = 0) =>
    workspace.folders
      .filter((f) => f.parent === id)
      .map((f) => item(f.id, f.name, level ? 'Folder' : 'LayoutGrid', level) + branch(f.id, level + 1))
      .join('');
  return (
    item('all', 'All boards', 'PanelsTopLeft') +
    item('starred', 'Favorites', 'Star') +
    item('inbox', 'Unfiled', 'FolderOpen') +
    item('templates', 'Templates', 'LayoutTemplate') +
    `<div class="pair projectHead"><span class="kicker">Projects</span>${btn('addProject', 'Plus', 'New project')}</div>` +
    branch() +
    (!workspace.folders.length ? act('addProject', 'New project', 'Plus', 'link') : '')
  );
}
function libraryCollections() {
  return [
    { name: 'Release handoff', doc: handoff() },
    { name: 'Three swimlanes', doc: laneTemplate() },
    { name: 'Product launch', doc: sample() },
    ...workspace.templates,
  ];
}
function tile(t, i, template) {
  const id = template ? String(i) : t.id,
    title = template ? t.name : t.title,
    action = template ? 'useTemplate' : 'open';
  const sub = template
    ? i < 3
      ? 'Built in'
      : 'My template'
    : (folderOf(id)?.name || 'Unfiled') + ' · ' + new Date(t.modified).toLocaleDateString();
  return `<article class="tile" data-key="${esc((title + ' ' + sub).toLowerCase())}"><button class="preview" data-act="${action}:${id}" aria-label="Open ${esc(title)}"><svg viewBox="0 0 1440 720" id="tile-${id}"></svg></button><div class="pair"><div><h3 class="cut">${esc(title)}</h3><div class="sub cut">${esc(sub)}</div></div>${template ? (i < 3 ? '' : btn('deleteTemplate:' + i, 'Trash2', 'Delete template', 'danger', 16)) : btn('boardMenu:' + id, 'Ellipsis', 'Board options', '', 18)}</div></article>`;
}
let workspaceEpoch = 0,
  builtins = [];
async function showLibrary(reset = false) {
  if (edited && !(await persist())) return;
  if (reset) {
    scope = 'all';
    query = '';
  }
  const current = folderBy(scope),
    templates = scope === 'templates',
    epoch = ++workspaceEpoch;
  const rows = templates ? (builtins = libraryCollections()) : library.filter((t) => belongs(t.id));
  openModal(
    'library',
    'My boards',
    `<div class="workspace"><aside>${sidebar()}</aside>
 <div class="workContent"><div class="row"><input id="find" placeholder="${templates ? 'Search templates' : 'Search boards'}" value="${esc(query)}" aria-label="Search boards">
 ${templates ? act('saveTemplate', 'Save current as template', 'Plus', 'line') : act('import', 'Import', 'Upload', 'line') + act('new', 'New board', 'Plus', 'primary')}</div>
 ${current ? `<div class="pair workFolder"><span class="cut">${esc(folderPath(scope))}</span><div>${btn('addFolder', 'Plus', 'New folder') + btn('editFolder', 'Pencil', 'Rename or move') + btn('deleteFolder', 'Trash2', 'Remove folder', 'danger', 16)}</div></div>` : ''}
 <div class="gallery">${rows.map((t, i) => tile(t, i, templates)).join('')}</div><p id="noMatch" class="sub" hidden>${rows.length ? 'No matches.' : 'No boards here yet. Use the menu on a board to move it here.'}</p></div></div>`,
    true,
  );
  const filter = () => {
    query = $('#find').value;
    let any = false;
    $$('.tile').forEach((t) => {
      t.hidden = !t.dataset.key.includes(query.toLowerCase());
      any ||= !t.hidden;
    });
    $('#noMatch').hidden = any;
  };
  $('#find').oninput = filter;
  filter();
  for (let i = 0; i < rows.length; i++) {
    if (modal !== 'library' || epoch !== workspaceEpoch) return;
    const t = rows[i];
    try {
      const doc = templates ? t.doc : await readBoard(t.id);
      const target = $('#tile-' + (templates ? i : t.id));
      if (target && epoch === workspaceEpoch) target.innerHTML = diagram(doc);
    } catch {}
  }
}
function folderChoices(value, exclude = '') {
  return workspace.folders
    .filter((t) => !folderChain(t.id).some((f) => f.id === exclude))
    .map((t) => opt(t.id, folderPath(t.id), value))
    .join('');
}
function editFolder(mode) {
  const f = mode === 'editFolder' ? folderBy(scope) : null;
  const parent = f ? f.parent : mode === 'addFolder' ? scope : '';
  openModal(
    'folder',
    f ? 'Edit folder' : parent ? 'New folder' : 'New project',
    field('Name', 'folderName', f?.name || '', 54) +
      `<label class="field" for="folderParent">Location</label><select id="folderParent">${opt('', 'Top level · project', parent) + folderChoices(parent, f?.id)}</select><div class="actions">${act('library', 'Cancel') + act('commitFolder:' + (f?.id || ''), 'Save', null, 'primary')}</div>`,
  );
  $('#folderName').focus();
}
function moveDialog(id) {
  openModal(
    'move',
    'Move board',
    `<p class="sub">${esc(boardBy(id).title)}</p><label for="moveTo" class="field">Location</label><select id="moveTo">${opt('', 'Unfiled', workspace.locations[id] || '') + folderChoices(workspace.locations[id])}</select><div class="actions">${act('library', 'Cancel') + act('applyMove:' + id, 'Move', null, 'primary')}</div>`,
  );
}
async function newInFolder(doc, id = nextFolder) {
  nextFolder = '';
  if (id && folderBy(id)) {
    workspace.locations[doc.id] = id;
    await saveWorkspace();
  }
  return useBoard(doc);
}
async function refreshLibrary() {
  await saveWorkspace();
  return showLibrary();
}
const workspaceActions = [
  'scope',
  'boardMenu',
  'star',
  'move',
  'applyMove',
  'addProject',
  'addFolder',
  'editFolder',
  'commitFolder',
  'deleteFolder',
  'removeFolder',
  'saveTemplate',
  'commitTemplate',
  'useTemplate',
  'deleteTemplate',
  'removeTemplate',
  'history',
  'checkpoint',
  'inspectVersion',
  'forkVersion',
  'restoreVersion',
  'discardVersion',
];
async function workspaceAction(a, v, el) {
  const f = folderBy(scope);
  switch (a) {
    case 'scope':
      scope = v;
      query = '';
      return showLibrary();
    case 'boardMenu':
      return flyout(
        el,
        'boardMenu',
        menu('move:' + v, 'Move to…', 'Folder') +
          menu('star:' + v, workspace.stars.includes(v) ? 'Remove favorite' : 'Add to favorites', 'Star') +
          menu('delete:' + v, 'Delete board', 'Trash2', '', 'danger'),
      );
    case 'star':
      workspace.stars = workspace.stars.includes(v)
        ? workspace.stars.filter((x) => x !== v)
        : workspace.stars.concat(v);
      return refreshLibrary();
    case 'move':
      return moveDialog(v);
    case 'applyMove':
      scope = workspace.locations[v] = $('#moveTo').value;
      scope ||= 'inbox';
      query = '';
      return refreshLibrary();
    case 'addProject':
    case 'addFolder':
    case 'editFolder':
      return editFolder(a);
    case 'commitFolder': {
      const name = $('#folderName').value.trim(),
        parent = $('#folderParent').value;
      if (!name) return toast('Enter a name.');
      if (
        workspace.folders.some(
          (t) => t.parent === parent && t.id !== v && t.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return toast('That name already exists in this folder.');
      const item = folderBy(v) || { id: uid() };
      Object.assign(item, { name, parent });
      if (!v) workspace.folders.push(item);
      scope = item.id;
      query = '';
      return refreshLibrary();
    }
    case 'deleteFolder':
      return openModal(
        'removeFolder',
        'Remove ' + esc(f.name) + '?',
        `<p class="sub">Boards and nested folders move up one level. All boards are kept.</p><div class="actions">${act('library', 'Cancel') + act('removeFolder', 'Remove', null, 'red')}</div>`,
      );
    case 'removeFolder':
      for (let t of workspace.folders) if (t.parent === scope) t.parent = f.parent;
      for (let id of Object.keys(workspace.locations))
        if (workspace.locations[id] === scope) workspace.locations[id] = f.parent;
      workspace.folders = workspace.folders.filter((t) => t !== f);
      scope = f.parent || 'all';
      return refreshLibrary();
    case 'saveTemplate':
      openModal(
        'template',
        'Save as template',
        field('Template name', 'templateName', b.title, 65) +
          `<p class="sub explanation">Keeps layout, labels, notes, references and styles. The source photo, scan text, revision details and links to other boards stay private.</p><div class="actions">${act('close', 'Cancel') + act('commitTemplate', 'Save template', null, 'primary')}</div>`,
      );
      return $('#templateName').select();
    case 'commitTemplate': {
      const name = $('#templateName').value.trim();
      if (!name) return toast('Enter a template name.');
      const doc = bareBoard(b);
      delete doc.instructions;
      delete doc.photoAnalysis;
      delete doc.photoLayout;
      delete doc.photoBase;
      delete doc.photoContext;
      doc.description = '';
      doc.sheet = {};
      doc.title = name;
      doc.nodes.forEach((n) => delete n.linked);
      workspace.templates.push({ name, doc });
      scope = 'templates';
      query = '';
      return refreshLibrary();
    }
    case 'useTemplate':
      return useBoard(validate(builtins[+v].doc));
    case 'deleteTemplate':
      return openModal(
        'deleteTemplate',
        'Delete template?',
        `<p class="sub">Existing boards will stay in place.</p><div class="actions">${act('library', 'Cancel') + act('removeTemplate:' + v, 'Delete', null, 'red')}</div>`,
      );
    case 'removeTemplate':
      if (+v >= 3) workspace.templates.splice(+v - 3, 1);
      return refreshLibrary();
    case 'history':
      return historyDialog();
    case 'checkpoint':
      await captureVersions(b, $('#versionTitle').value.trim() || b.title);
      return historyDialog();
    case 'inspectVersion':
      return inspectVersion(+v);
    case 'forkVersion':
      return newInFolder(
        {
          ...copy(historyItems[v].doc),
          id: uid(),
          photo: b.photo,
          title: historyItems[v].doc.title + ' copy',
          modified: Date.now(),
        },
        folderOf(b.id)?.id || '',
      );
    case 'restoreVersion':
      return restoreVersion(+v);
    case 'discardVersion':
      if (!el.dataset.confirm) {
        el.dataset.confirm = 'yes';
        el.textContent = 'Delete?';
        el.classList.remove('icon');
        return;
      }
      historyItems.splice(+v, 1);
      await sideWrite('versions', historyItems, b.id);
      return historyDialog();
  }
}
