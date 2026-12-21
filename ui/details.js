'use strict';
const hasDetails = (n) =>
  !!(
    n?.notes?.some((s) => s.trim()) ||
    n?.details?.trim() ||
    n?.refs?.trim() ||
    n?.linked ||
    n?.depends?.length
  );
const boardBy = (id) => library.find((o) => o.id === id);
const dependents = (n) => b.nodes.filter((t) => t.depends?.includes(n.id));
const depNodes = (n) => (n.depends || []).map(getNode).filter(Boolean);
const refRows = (n) =>
  (n.refs || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
function relatedSummary(n) {
  const titles = [];
  if (n.details) titles.push(shortText(n.details, 180) + (n.details.length > 180 ? '…' : ''));
  if (n.depends?.length)
    titles.push(
      'Depends on ' +
        depNodes(n)
          .map((t) => t.label)
          .join(', '),
    );
  if (n.linked) titles.push('Linked board · ' + (boardBy(n.linked)?.title || 'Unavailable'));
  if (n.refs) titles.push(refRows(n).length + ' references');
  return (
    titles.map((v) => '<div class="peekMore">' + esc(v) + '</div>').join('') +
    '<div class="sub peekHelp">Click the badge for details</div>'
  );
}
function detailButton(n) {
  const count = (n.depends?.length || 0) + refRows(n).length + (n.linked ? 1 : 0);
  return `<div class="infoLine">${act('info:' + n.id, 'Details & links' + (count ? ' · ' + count : ''), 'Link2', 'link')}${n.linked && boardBy(n.linked) ? btn('visit:' + n.linked, 'ArrowUpRight', 'Open linked diagram', '', 16) : ''}</div>`;
}
let detailID = '',
  returnPath = [];
function pointFields(notes) {
  return notes.map((t, i) =>
    `<div class="bullet"><textarea data-bullet="${i}" rows="1" aria-label="Point ${i + 1}" maxlength="2000" placeholder="Add a point">${esc(t)}</textarea>${btn('cut:' + i, 'X', 'Remove point ' + (i + 1), '', 15)}</div>`
  ).join('') + act('bullet', 'Add point', 'Plus', 'link');
}
const draftPoints = () => $$('#infoPoints textarea').map((t) => t.value);
function editPoints(command, index) {
  const draft = $('#infoPoints');
  const notes = draft ? draftPoints() : getNode(selected).notes;
  const add = command === 'bullet';
  if (add && notes.length >= 120) return toast('A shape can hold up to 120 points.');
  const at = index == null ? notes.length : +index + (add ? 1 : 0);
  const edit = () => add ? notes.splice(at, 0, '') : notes.splice(at, 1);
  if (draft) {
    edit();
    draft.innerHTML = pointFields(notes);
    $$('#infoPoints textarea').forEach(autosize);
  } else {
    change(edit);
    panel.querySelector('[data-notes]').open = true;
  }
  const root = draft || panel;
  const target = root.querySelector('[data-bullet="' + (add ? at : Math.max(0, at - 1)) + '"]');
  if (!target) return root.querySelector('[data-act="bullet"]').focus();
  target.focus();
  target.setSelectionRange(target.value.length, target.value.length);
  target.scrollIntoView({ block: 'nearest' });
}
function detailDialog(id, edit = false) {
  const n = getNode(id);
  if (!n) return;
  detailID = id;
  const list = depNodes(n),
    down = dependents(n),
    linked = boardBy(n.linked);
  const section = (title, body) =>
    body ? `<section class="infoSection"><div class="kicker">${title}</div>${body}</section>` : '';
  const title = `<div class="detailTitle">${glyph(n.role, 28, paint(b, n))}<span class="cut">${esc(n.label || 'Untitled')}</span></div>`;
  let body;
  if (!edit) {
    let refs = refRows(n)
      .map((s, i) =>
        /^https?:\/\//i.test(s)
          ? act('url:' + i, esc(s), 'ExternalLink', 'refLink')
          : '<div class="refLine">' + esc(s) + '</div>',
      )
      .join('');
    const notes = n.notes
      .filter((s) => s.trim())
      .map((t) => '<li>' + esc(t) + '</li>')
      .join('');
    body =
      section('Description', n.details ? '<p class="longNote">' + esc(n.details) + '</p>' : '') +
      section('Hover notes', notes ? '<ul>' + notes + '</ul>' : '') +
      section('Depends on', list.map((t) => jumpButton(t)).join('')) +
      section('Required by', down.map((t) => jumpButton(t)).join('')) +
      section('References', refs) +
      section(
        'Linked diagram',
        linked
          ? act('visit:' + linked.id, esc(linked.title), 'ArrowUpRight', 'refLink')
          : n.linked
            ? '<p class="sub">Board unavailable on this Mac</p>'
            : '',
      );
    body =
      (body || '<p class="sub">Add context, a reference, or a dependency to this shape.</p>') +
      `<div class="actions">${document.body.classList.contains('focus') ? '' : act('editInfo:' + id, 'Edit details', 'Pencil', 'line')}${act('close', 'Done', null, 'primary')}</div>`;
  } else {
    const options = library
      .filter((t) => t.id !== b.id)
      .map((t) => opt(t.id, t.title, n.linked))
      .join('');
    const rows = b.nodes
      .filter((t) => t.id !== id)
      .map(
        (t) =>
          `<label class="check"><input type="checkbox" data-dep="${t.id}" ${n.depends?.includes(t.id) ? 'checked' : ''}>${glyph(t.role, 20, paint(b, t))}<span class="cut">${esc(t.label)}</span></label>`,
      )
      .join('');
    body = `<label for="infoText" class="field">Description</label><textarea id="infoText" rows="4" maxlength="6000" placeholder="Intent, decisions or instructions">${esc(n.details)}</textarea>
  <div class="field">Hover notes</div><div id="infoPoints">${pointFields(n.notes)}</div>
  <label for="references" class="field">References · one URL or citation per line</label><textarea id="references" rows="2" maxlength="3000">${esc(n.refs)}</textarea>
  <label class="field" for="linked">Linked diagram</label><select id="linked"><option value="">No linked board</option>${n.linked && !linked ? opt(n.linked, 'Unavailable on this Mac', n.linked) : ''}${options}</select>
  <label class="field">Depends on</label><div class="dependencyList">${rows || '<p class="sub">Add another shape to set a dependency.</p>'}</div>
  <div class="actions">${act('close', 'Cancel') + act('applyInfo', 'Save details', 'Check', 'primary')}</div>`;
  }
  openModal('info', title, body);
  $$('#infoPoints textarea').forEach(autosize);
}
dialog.addEventListener('input', (e) => {
  if (e.target.matches('#infoPoints textarea')) autosize(e.target);
});
function saveDetails() {
  const n = getNode(detailID);
  if (!n) return;
  const fields = {
    notes: draftPoints().filter((t) => t.trim()),
    details: $('#infoText').value.trim(),
    refs: $('#references').value.trim(),
    linked: $('#linked').value,
    depends: $$('[data-dep]:checked').map((el) => el.dataset.dep),
  };
  change(() => Object.assign(n, fields));
  closeModal();
}
async function followReference(i) {
  const value = refRows(getNode(detailID))[+i];
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error('Check the reference URL.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw Error('Use a web URL without embedded credentials.');
  if (native) return bridge('openReference', { url: url.href });
  window.open(url.href, '_blank', 'noopener,noreferrer');
}
async function visitBoard(id, back = false) {
  if (!boardBy(id)) return toast('This diagram is no longer in your library.');
  const doc = await readBoard(id);
  if (edited && !(await persist())) return;
  if (back) returnPath.pop();
  else returnPath.push(b.id);
  await useBoard({ ...doc, modified: Date.now() }, true, true);
}
function appendDetails(n) {
  const rows = [...n.notes];
  if (n.details) rows.push(n.details);
  if (n.depends?.length)
    rows.push(
      'Depends on ' +
        depNodes(n)
          .map((t) => t.label)
          .join(', '),
    );
  if (boardBy(n.linked)) rows.push('Linked diagram · ' + boardBy(n.linked).title);
  return rows.concat(refRows(n));
}
