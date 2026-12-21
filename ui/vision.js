'use strict';
// Keep a structured proposal independent of the local text parser. IDs preserve
// distinct shapes with identical labels, punctuation and edited branch names.
const cleanInk = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const inkList = (a, count, max) =>
  Array.isArray(a)
    ? a
        .slice(0, count)
        .map((s) => cleanInk(s, max))
        .filter(Boolean)
    : [];
function readGraph(raw) {
  if (
    !raw ||
    !Array.isArray(raw.nodes) ||
    !Array.isArray(raw.arrows) ||
    raw.nodes.length > 100 ||
    raw.arrows.length > 350
  )
    throw Error('The diagram is too large or incomplete. Crop to a smaller section and analyze again.');
  const graph = {
      title: cleanInk(raw.title, 100),
      kind: raw.kind === 'architecture' ? 'architecture' : 'diagram',
      nodes: [],
      arrows: [],
      review: inkList(raw.review, 8, 250),
    },
    ids = new Set();
  const coordinate = (q) => (Number.isFinite(q) ? clamp(Math.round(q), 0, 1000) : 500);
  let skipped = 0;
  for (let t of raw.nodes) {
    if (!t || !Number.isSafeInteger(t.id) || t.id < 0 || t.id > 9999999 || ids.has(t.id)) {
      skipped++;
      continue;
    }
    ids.add(t.id);
    const label = cleanInk(t.label, 180),
      shape = roleKeys.includes(t.shape) ? t.shape : 'step';
    const alternatives = [...new Set(inkList(t.alternatives, 2, 180))].filter((s) => s !== label);
    graph.nodes.push({
      id: t.id,
      section: cleanInk(t.section, 80),
      label,
      shape,
      notes: inkList(t.notes, 50, 1000),
      x: coordinate(t.x),
      y: coordinate(t.y),
      uncertain: !label || t.uncertain === true,
      alternatives,
    });
  }
  if (!graph.nodes.length)
    throw Error('No diagram found. Try a closer crop or add a little context about what is on the board.');
  const links = new Map();
  for (const t of raw.arrows) {
    if (!t || !ids.has(t.from) || !ids.has(t.to) || t.from === t.to) {
      skipped++;
      continue;
    }
    const label = cleanInk(t.label, 80),
      key = JSON.stringify([t.from, t.to, label]);
    if (links.has(key)) {
      if (t.uncertain) links.get(key).uncertain = true;
      continue;
    }
    const item = { from: t.from, to: t.to, label, uncertain: t.uncertain === true };
    links.set(key, item);
    graph.arrows.push(item);
  }
  if (skipped)
    graph.review.unshift(
      'Some shapes or connections could not be matched. Check the photo for missing items.',
    );
  return graph;
}
function graphDraft(graph, title, layout, style) {
  const doc = blank(title.trim() || 'Untitled board'),
    map = new Map();
  if (style) {
    doc.guide = readGuide(style.guide);
    doc.style = style.style;
  }
  for (let [i, t] of graph.nodes.entries()) {
    const n = node(
      t.label.trim() || 'Unreadable ' + (i + 1),
      t.shape,
      95 + t.x * 1.25,
      110 + t.y * 0.5,
      undefined,
      [...t.notes],
      doc,
    );
    if (t.uncertain || !t.label.trim())
      n.details =
        'Check this label against the source photo.' +
        (t.alternatives.length ? ' Other readings include ' + t.alternatives.join(' / ') + '.' : '');
    map.set(t.id, n);
    doc.nodes.push(n);
  }
  if (layout !== 'none')
    for (let t of graph.arrows) {
      const a = map.get(t.from),
        c = map.get(t.to);
      if (a && c && a !== c) doc.edges.push(edge(a, c, t.label.trim(), 'auto', t.uncertain));
    }
  if (useOverview(graph, layout)) {
    arrangeOverview(doc, graph, map, !style || style.base);
  } else if (layout === 'photo') {
    for (let a of doc.nodes) {
      let scale = 0.96;
      for (let c of doc.nodes)
        if (a !== c) scale = Math.min(scale, Math.max(Math.abs(c.x - a.x) / 265, Math.abs(c.y - a.y) / 210));
      a.scale = clamp(scale, 0.27, 0.96);
      keep(a, doc);
    }
  } else tidy(doc, true);
  doc.photoAnalysis = copy(graph);
  doc.photoLayout = layout;
  doc.description = graph.nodes
    .flatMap((t) => ['[' + t.shape + '] ' + t.label, ...t.notes.map((s) => '- ' + s)])
    .concat(
      graph.arrows.map(
        (t) => map.get(t.from)?.label + ' → ' + (t.label ? '{' + t.label + '} ' : '') + map.get(t.to)?.label,
      ),
    )
    .join('\n')
    .slice(0, 12000);
  return doc;
}
const aiActive = () => !!(scan?.graph && scan.mode === 'ai');
const awaitingVision = () => !!(scan?.photo && scan.mode === 'ai' && !scan.graph);
function photoPanel() {
  return `<section id="visionPanel" hidden>
  <div id="visionTabs">${act('aiView', 'Agent', 'Sparkles') + act('ocrView', 'Local text', 'ScanText')}</div>
  <div id="visionControls">
  <div class="pair" id="agentProviderRow"><label for="providerChoice">Photo reader</label>${providerSelect()}</div>
  <details id="visionOptions" open>
  <summary>Read the handwriting</summary>
  <p class="sub" id="visionHelp">Read labels, shapes, arrows and bullet points together. Add any names or terms that are hard to make out.</p>
  <textarea id="photoContext" rows="2" maxlength="2100" aria-label="Photo context" placeholder="Optional context, e.g. “The initials are CRM. The team is Acme.”">${esc(scan.reference ? b.photoContext || '' : '')}</textarea>
  <label id="zoomOption" class="check"><input type="checkbox" id="zoomCheck" checked><span>Double-check uncertain labels and arrows<br><span class="sub">One extra Codex request only when needed</span></span></label>
  <div class="row" id="visionRun">${act('analyzePhoto', 'Analyze photo with AI', 'Sparkles', 'primary')}</div>
  <p class="sub" id="cloudNotice"></p>
  </details>
  <div id="checkActions">${act('stopVision', 'Stop', null, 'line', 'hidden') + act('recheckPhoto', 'Recheck flagged readings with Codex', 'Sparkles', 'link', 'hidden')}</div>
  <div class="pair mcpPhotoRow">${act('agentPhoto', 'Share scan via MCP', 'Link2', 'link')}<span class="sub">Local clients · 30 min</span></div>
  <div id="visionStatus" role="status" hidden></div>
  </div>
 </section><div id="visionReview" hidden></div>`;
}
function syncVision() {
  if (modal !== 'scan') return;
  const visible = !!(scan.photo && !scan.transfer && !scan.camera),
    busy = !!scan.req,
    mode = aiActive();
  $('#visionPanel').hidden = !visible;
  $('#visionReview').hidden = !visible || !mode;
  const photoAI = visible && scan.mode === 'ai',
    empty = photoAI && !mode;
  $('#scanSaveHint').textContent = busy
    ? 'Waiting for ' + providers[provider] + '…'
    : empty
      ? 'Review the draft before saving a board.'
      : scan.photo
        ? 'Saves a new board with the photo on this Mac'
        : 'Boards save on this Mac';
  $('#visionControls').hidden = !photoAI;
  $('#textReview').hidden = photoAI;
  $('.scanGrid').classList.toggle('waitingPhoto', empty);
  $('#draftPreview').hidden = $('#totals').parentElement.hidden = empty;
  $('[data-act="generate"]').hidden = empty;
  for (const tab of $$('#visionTabs button')) {
    const current = (tab.dataset.act === 'aiView') === photoAI;
    tab.classList.toggle('current', current);
    tab.setAttribute('aria-pressed', String(current));
    tab.disabled = busy || !!scan.busy || !!scan.cropping;
  }
  $('.mcpPhotoRow').hidden = !!(mode && !agentState.scan && !$('#visionOptions').open);
  $('#visionOptions summary').textContent = mode ? 'Context & reanalysis' : 'Read the handwriting';
  $('#visionHelp').textContent = mode
    ? 'Edit context here and choose Analyze again for a new draft. You can restore the previous draft.'
    : 'Boardform groups system diagrams and puts smaller details in notes. Add any hard-to-read names below.';
  const run = $('#visionRun [data-act="analyzePhoto"]');
  run.disabled = busy || scan.busy || scan.cropping || !native;
  run.classList.toggle('thinking', busy);
  run.innerHTML =
    ic('Sparkles') +
    (busy ? 'Reading handwriting…' : scan.graph ? 'Analyze again' : 'Analyze with ' + providers[provider]);
  run.hidden = !!scan.checking;
  $('#zoomOption').hidden = provider !== 'codex';
  $('#zoomCheck').disabled = busy;
  $('#checkActions [data-act="stopVision"]').hidden = !busy;
  const recheck = $('#checkActions [data-act="recheckPhoto"]');
  const targets = mode && checkTargets(scan.graph, scan.edited);
  recheck.hidden = !mode || busy || provider !== 'codex' ||
    !(targets.labels.length || targets.arrows.length);
  recheck.disabled = !!scan.cropping || !agentInfo.codex || !native;
  $('#photoContext').disabled = busy;
  $('#providerChoice').disabled = busy;
  $('#cloudNotice').textContent = agentInfo[provider]
    ? 'Sends the photo, close-ups, context and any readings to check to ' +
      (provider === 'codex' ? 'OpenAI' : 'Anthropic') +
      ' using your ' +
      providers[provider] +
      ' account. Local text works offline.'
    : 'Install and sign in to ' + providers[provider] + ' or choose another agent. Local text works offline.';
  run.disabled = run.disabled || !agentInfo[provider];
  $('[data-act="agentPhoto"]').disabled = busy || !!scan.cropping || !native;
  refreshConnection();
  $('#visionStatus').hidden = !scan.visionMessage;
  $('#visionStatus').textContent = scan.visionMessage || '';
  $('#visionStatus').classList.toggle('error', !!scan.visionError);
  $('#photoZoom').hidden = !visible || !mode || !!scan.cropping || scan.previewID == null;
  if (!mode || scan.cropping) $('#photoMarker')?.remove();
  $('#visionReview').inert = busy || !!scan.cropping;
  $('#scanMsg').hidden = mode;
  $('#scanTitle').disabled = busy;
  if (scan.graph && mode) {
    const count =
      scan.graph.nodes.filter((t) => t.uncertain || !t.label.trim()).length +
      scan.graph.arrows.filter((t) => t.uncertain).length;
    const pill = $('#uncertainCount');
    if (pill) {
      if (!count) scan.onlyUnclear = false;
      pill.hidden = !count;
      pill.textContent = scan.onlyUnclear ? 'Show all · ' + count + ' left' : count + ' to check';
      pill.title = scan.onlyUnclear ? 'Show all readings' : 'Show flagged readings only';
      pill.setAttribute('aria-pressed', String(!!scan.onlyUnclear));
      $('#visionReview').classList.toggle('onlyUnclear', !!scan.onlyUnclear);
      pill.classList.toggle('hasIssues', !!count);
    }
  }
}
function closeReading() {
  if (!scan?.req) return;
  const id = scan.req;
  scan.req = null;
  scan.checking = false;
  if (native) bridge('stopAnalysis', { id }).catch(() => {});
}
function resetReading() {
  closeReading();
  Object.assign(scan, {
    mode: 'text',
    graph: null,
    previousGraph: null,
    check: null,
    onlyUnclear: false,
    graphLayout: null,
    visionMessage: '',
    visionError: false,
    previewID: null,
    cropping: false,
  });
  $('#visionReview').innerHTML = '';
  $('#photoZoom').innerHTML = '';
  $('#visionOptions').open = true;
}
function showInk(id) {
  if (modal !== 'scan' || !aiActive() || !scan.photo || scan.cropping || scan.transfer || scan.camera) return;
  const n = scan.graph.nodes.find((n) => n.id === id),
    img = $('#photoBox img');
  if (!n || !img) return;
  scan.previewID = id;
  if (!img.naturalWidth) {
    img.onload = () => showInk(id);
    return;
  }
  const box = $('#photoBox'),
    r = img.getBoundingClientRect(),
    frame = box.getBoundingClientRect(),
    W = img.naturalWidth,
    H = img.naturalHeight;
  const x = n.x / 1000,
    y = n.y / 1000;
  const cw = Math.min(W, Math.max(W * 0.34, 360)),
    ch = Math.min(H, cw * 0.23);
  const ox = clamp(W * x - cw / 2, 0, W - cw),
    oy = clamp(H * y - ch / 2, 0, H - ch);
  $('#photoMarker')?.remove();
  const marker = document.createElement('div');
  marker.id = 'photoMarker';
  Object.assign(marker.style, {
    left: r.left - frame.left + (r.width * ox) / W + 'px',
    top: r.top - frame.top + (r.height * oy) / H + 'px',
    width: (r.width * cw) / W + 'px',
    height: (r.height * ch) / H + 'px',
  });
  box.appendChild(marker);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cw);
  canvas.height = Math.round(ch);
  canvas.getContext('2d').drawImage(img, ox, oy, cw, ch, 0, 0, cw, ch);
  const zoom = $('#photoZoom');
  zoom.replaceChildren(canvas);
  zoom.hidden = false;
  $$('#visionReview [data-ink]').forEach((el) => el.classList.toggle('readingNow', +el.dataset.ink === id));
}
window.addEventListener('resize', () => {
  if (modal === 'scan' && aiActive() && scan.previewID != null) showInk(scan.previewID);
});
function graphRows() {
  const g = scan.graph;
  if (!g) return;
  const grouped = useOverview(g, 'auto');
  function alternatives(t) {
    if (!t.uncertain) return '';
    const word = checkAlternative(t);
    const suggestion = word ? act('inkSuggestion:' + t.id, 'Close-up · ' + esc(word), null, 'inkAlt') : '';
    return suggestion + t.alternatives.map((s, i) =>
      s === word ? '' : act('inkAlt:' + t.id + '-' + i, esc(s), null, 'inkAlt')).join('');
  }
  const shapeRow = (t) => `<div data-ink="${t.id}" class="inkRow ${t.uncertain ? 'unclear' : ''}">
  <div class="row inkMain"><span class="inkNumber">${t.id}</span><input value="${esc(t.label)}" data-ink-key="label" maxlength="180" placeholder="Unreadable" aria-label="Shape ${t.id} label">
  <select data-ink-key="shape" aria-label="Shape ${t.id} type">${roleKeys.map((k) => opt(k, roles[k].label, t.shape)).join('')}</select>
  ${btn('inkRemove:' + t.id, 'X', 'Remove shape and its links', '', 14)}</div>
  <div class="row inkActions">${t.uncertain ? act('inkConfirm:' + t.id, 'Confirm', 'Check', 'inkConfirm') : ''}
  ${alternatives(t)}
  ${grouped ?
    act('inkGroup:' + t.id, esc(t.section || 'Section'), null, 'inkSection') : ''}
  ${act('inkNotes:' + t.id, t.notes.length ? t.notes.length + ' notes' : 'Add note', null, 'inkNotes')}</div>
  <input data-ink-key="section" maxlength="80" list="inkSections" value="${esc(t.section || '')}" aria-label="Section for shape ${t.id}" placeholder="Section name or blank for none" hidden>
  <textarea rows="2" maxlength="6000" data-ink-key="notes" aria-label="Bullet points for shape ${t.id}" placeholder="One point per line" hidden>${esc(t.notes.join('\n'))}</textarea>
 </div>`;
  const select = (e, k, i) =>
    `<select data-arrow-key="${k}" aria-label="Arrow ${i + 1} ${k}">${g.nodes.map((t) => opt(String(t.id), t.id + ' · ' + (t.label || 'Unreadable'), String(e[k]))).join('')}</select>`;
  const arrow = (
    e,
    i,
  ) => `<div data-wire="${i}" class="wireRow ${e.uncertain ? 'unclear' : ''}"><div class="row">
 ${select(e, 'from', i)}${btn('inkReverse:' + i, 'ArrowLeftRight', 'Reverse arrow', '', 15)}${select(e, 'to', i)}${btn('inkCut:' + i, 'X', 'Remove arrow', '', 14)}</div>
 <div class="row"><input data-arrow-key="label" maxlength="80" value="${esc(e.label)}" aria-label="Arrow ${i + 1} label" placeholder="Optional arrow label">
 ${e.uncertain ? act('inkCheck:' + i, 'Confirm direction', 'Check', 'inkConfirm') : ''}</div></div>`;
  const warnings = g.review.map((s) => '<div class="inkWarning">' + esc(s) + '</div>').join('');
  $('#visionReview').innerHTML =
    checkReport() + `<div class="pair reviewHead"><h3>${g.nodes.length} shapes</h3><button type="button" class="line" id="uncertainCount" data-act="inkFilter"></button></div>
 <datalist id="inkSections">${[...new Set(g.nodes.map(t => t.section).filter(Boolean))].map(name => '<option value="' + esc(name) + '"></option>').join('')}</datalist>
 <p class="sub">Click a label to see the handwriting. Check the highlighted readings and arrow directions before saving.</p>
 ${scan.previousGraph ? act('undoVision', 'Restore previous AI draft', 'Undo2', 'link') : ''}
 ${scan.check && warnings ? '<details><summary>First-pass notes</summary>' + warnings + '</details>' : warnings}
 ${g.nodes.map(shapeRow).join('')}
 ${act('inkAdd', 'Add shape', 'Plus', 'link')}
 <div class="pair reviewHead"><h3>${g.arrows.length} connections</h3>${act('inkConnect', 'Add arrow', 'Plus', 'link', g.nodes.length < 2 ? 'disabled' : '')}</div>
 ${g.arrows.map(arrow).join('')}`;
}
function displayGraph() {
  graphRows();
  updateDraft();
  const g = scan.graph;
  const n = g.nodes.find((t) => t.id === scan.previewID) || g.nodes.find((t) => t.uncertain) || g.nodes[0];
  if (n) showInk(n.id);
  else {
    scan.previewID = null;
    $('#photoZoom').hidden = true;
    $('#photoMarker')?.remove();
  }
}
function setupVision() {
  $('#visionOptions').ontoggle = syncVision;
  const list = $('#visionReview');
  function inspect(e) {
    const el = e.target.closest('[data-ink]');
    if (el) showInk(+el.dataset.ink);
  }
  list.addEventListener('toggle', showEvidence, true);
  list.addEventListener('focusin', inspect);
  list.addEventListener('click', inspect);
  list.addEventListener('input', (e) => {
    const t = e.target,
      g = scan.graph;
    if (!g) return;
    if (t.dataset.inkKey) {
      const id = +t.closest('[data-ink]').dataset.ink,
        n = g.nodes.find((v) => v.id === id);
      if (t.dataset.inkKey === 'notes') {
        n.notes = t.value.split('\n').map((s) => s.trim()).filter(Boolean);
        const count = n.notes.length;
        t.closest('[data-ink]').querySelector('.inkNotes').textContent =
          count ? count + (count === 1 ? ' note' : ' notes') : 'Add note';
      } else if (t.dataset.inkKey === 'section') {
        n.section = cleanInk(t.value, 80);
        t.closest('[data-ink]').querySelector('.inkSection').textContent = n.section || 'Section';
      } else n[t.dataset.inkKey] = t.value;
      if (t.dataset.inkKey === 'label') {
        scan.edited.add(n);
        for (let option of $$('[data-arrow-key] option'))
          if (+option.value === id) option.textContent = id + ' · ' + (t.value || 'Unreadable');
      }
    } else if (t.dataset.arrowKey) {
      const a = g.arrows[+t.closest('[data-wire]').dataset.wire],
        k = t.dataset.arrowKey;
      if (k !== 'label' && +t.value === a[k === 'from' ? 'to' : 'from']) {
        t.value = String(a[k]);
        return toast('Choose two different shapes.');
      }
      scan.edited.add(a);
      a[k] = k === 'label' ? t.value : +t.value;
    }
    updateDraft();
  });
}
function inkAction(a, v) {
  if (scan.req || !scan.graph) return;
  const g = scan.graph,
    [id, k] = (v || '').split('-').map(Number),
    n = g.nodes.find((t) => t.id === id),
    e = g.arrows[id];
  switch (a) {
    case 'inkFilter':
      scan.onlyUnclear = !scan.onlyUnclear;
      syncVision();
      if (scan.onlyUnclear) {
        const next = g.nodes.find(t => t.uncertain);
        if (next) showInk(next.id);
      }
      return;
    case 'inkGroup': {
      const input = $('[data-ink="' + id + '"] [data-ink-key="section"]');
      input.hidden = !input.hidden;
      if (!input.hidden) input.focus();
      return;
    }
    case 'inkRemove':
      g.nodes = g.nodes.filter((t) => t.id !== id);
      g.arrows = g.arrows.filter((t) => t.from !== id && t.to !== id);
      break;
    case 'inkNotes': {
      const t = $('[data-ink="' + id + '"] textarea');
      t.hidden = !t.hidden;
      if (!t.hidden) t.focus();
      return;
    }
    case 'inkSuggestion':
      if (!n?.uncertain || !checkAlternative(n)) return;
      n.label = checkAlternative(n);
      n.uncertain = false;
      break;
    case 'inkAlt':
      n.label = n.alternatives[k];
      n.uncertain = false;
      break;
    case 'inkConfirm':
      if (!n.label.trim()) return toast('Enter the missing word first.');
      n.uncertain = false;
      break;
    case 'inkCut':
      g.arrows.splice(id, 1);
      break;
    case 'inkReverse':
      scan.edited.add(e);
      [e.from, e.to] = [e.to, e.from];
      e.uncertain = false;
      break;
    case 'inkCheck':
      e.uncertain = false;
      break;
    case 'inkAdd': {
      if (g.nodes.length >= 100) return toast('This draft already has 100 shapes.');
      const fresh = g.nodes.reduce((max, t) => Math.max(max, t.id), 0) + 1;
      g.nodes.push({
        id: fresh,
        label: '',
        x: 500,
        y: 500,
        shape: 'step',
        uncertain: true,
        notes: [],
        alternatives: [],
      });
      scan.edited.add(g.nodes.at(-1));
      displayGraph();
      $('[data-ink="' + fresh + '"] input').focus();
      return;
    }
    case 'inkConnect':
      if (g.arrows.length >= 350) return toast('This draft already has 350 arrows.');
      if (g.nodes.length >= 2) {
        g.arrows.push({ from: g.nodes[0].id, to: g.nodes[1].id, label: '', uncertain: true });
        scan.edited.add(g.arrows.at(-1));
      }
      break;
    default:
      return;
  }
  displayGraph();
}
async function analyzePhoto() {
  if (!native || scan.mode !== 'ai' || !scan.photo || scan.busy || scan.req || scan.transfer || scan.cropping)
    return;
  if (agentState.scan) disconnectAgent('photo');
  const ref = scan,
    id = uid(),
    pic = scan.photo,
    automatic = provider === 'codex' && $('#zoomCheck').checked,
    context = $('#photoContext').value.trim();
  scan.mode = 'ai';
  scan.req = id;
  scan.visionMessage = 'Checking the full board, labels and connections…';
  scan.visionError = false;
  showPhoto();
  updateDraft();
  try {
    const raw = await bridge('analyzePhoto', { id, provider, context, data: pic.split(',')[1] });
    if (modal !== 'scan' || scan !== ref || scan.req !== id || scan.photo !== pic) return;
    let proposal;
    try {
      proposal = JSON.parse(raw);
    } catch {
      throw Error('The AI response was incomplete. Try again or use Local text.');
    }
    reviewReading(proposal, context);
    const targets = checkTargets(scan.graph);
    if (automatic && (targets.labels.length || targets.arrows.length)) {
      scan.req = null;
      await recheckPhoto();
    }
  } catch (error) {
    if (scan === ref && scan.req === id && modal === 'scan') {
      scan.visionError = true;
      scan.visionMessage = error?.message || String(error);
    }
  } finally {
    if (modal === 'scan' && scan === ref && scan.req === id) {
      scan.req = null;
      showPhoto();
      if (aiActive()) displayGraph();
      else updateDraft();
    }
  }
}

function reviewReading(proposal, context) {
  const graph = readGraph(proposal);
  if (scan.graph)
    scan.previousGraph = { graph: scan.graph, title: scan.title, context: scan.context, check: scan.check };
  scan.check = null;
  scan.graph = graph;
  scan.onlyUnclear = false;
  scan.mode = 'ai';
  scan.previewID = null;
  scan.context = context;
  if (!scan.title || scan.title === scan.ocrTitle || scan.title === scan.previousGraph?.graph.title)
    $('#scanTitle').value = graph.title;
  $('#visionOptions').open = false;
  scan.visionMessage = '';
  $('.scanRight').scrollTop = 0;
  $('.scanLeft').scrollTop = 0;
  scan.visionError = false;
}
