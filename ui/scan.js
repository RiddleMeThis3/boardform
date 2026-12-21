'use strict';
let scan,
  stream,
  scanVersion = 0;
const normal = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const clean = (s) =>
  s
    .trim()
    .replace(/^[|_~\s→<>]+|[|_~\s→<>]+$/g, '')
    .trim();
function draft(title, text, observations = [], layout = 'flow', profile = null) {
  const out = blank(title.trim() || 'Untitled board'),
    labels = new Map(),
    used = new Set();
  if (profile) {
    out.style = profile.style;
    out.guide = readGuide(profile.guide);
  }
  let last = null,
    question = null;
  function make(raw) {
    let name = clean(raw)
      .replace(
        /^(?:a |the )?(?:flow |diagram |process )?(?:starts?|begin(?:s)?) (?:at|with|from) |^(?:finally|first|next|then|after that|and then)[, ]+|^(?:end(?:s)?|finish(?:es)?) (?:at|with) |^we (?:start with |then )?/i,
        '',
      )
      .trim();
    const tag = name.match(/^\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\s*/);
    let explicit, variation;
    if (tag) {
      const type = normal(tag[1]);
      explicit =
        roleKeys.find((k) => normal(typeName(out, k)) === type) ||
        roleKeys.find((k) => k === type || normal(roles[k].label) === type) ||
        (type === 'start' ? 'idea' : type === 'end' ? 'outcome' : null);
      if (explicit) {
        name = name.slice(tag[0].length);
        if (tag[2])
          variation =
            variantIds.find((v) => normal(colorEntry(out, explicit, v).name) === normal(tag[2])) ||
            variantIds.find((v) => normal(swatches[v][0]) === normal(tag[2]));
      }
    }
    name = name
      .replace(/^(?:\d+[.)]|•)\s+/, '')
      .replace(/^[“"]|[”".]$/g, '')
      .trim()
      .slice(0, 180);
    let key = normal(name);
    if (!key) return null;
    let t = labels.get(key);
    if (!t) {
      let { role, icon } = infer(name);
      if (explicit && role !== explicit) {
        role = explicit;
        icon = roles[role].icon;
      }
      const o = observations.find((o) => normal(o.label) === key);
      t = node(name, role, o?.x * W || 720, o?.y * H || 360, icon, [], out);
      out.nodes.push(t);
      labels.set(key, t);
    } else if (explicit && t.role !== explicit) setType(out, t, explicit);
    if (variation) t.variant = variation;
    if (t.role === 'decision') question = t;
    return t;
  }
  function link(a, c, label) {
    if (a && c && a !== c && !used.has(a.id + c.id)) {
      out.edges.push(edge(a, c, label, 'auto', c.role === 'feedback'));
      used.add(a.id + c.id);
    }
  }
  const lines = text.replace(/\r/g, '').split(/\n|;\s*|\.\s+(?=[A-Z])/);
  for (let raw of lines) {
    if (out.nodes.length >= 100) break;
    let line = raw.trim();
    if (!line) continue;
    if (/^[-*•]\s+/.test(line) && last) {
      last.notes.push(line.slice(1).trim());
      continue;
    }
    let bullet = /^-|^\[/.test(line) ? null : line.match(/^(.+?):\s+(.+)/);
    if (
      bullet &&
      !/^(?:if )?(?:yes|no|true|false|pass|fail)$/i.test(bullet[1]) &&
      !/->|→|=>|\bthen\b/.test(line)
    ) {
      last = make(bullet[1]);
      if (last) last.notes.push(...bullet[2].split(/\s*\|\s*/));
      continue;
    }
    let parts =
      /^\[[^\]]+\]\s+/i.test(line) && !/(?:→|->|=>)/.test(line)
        ? [line]
        : line
            .replace(
              /\s*,?\s*\b(?:and then|then|goes to|leads to|flows (?:to|into)|moves to|connects? to|points? to|followed by|go to|sends? to|feeds into|returns? to|loops? back to)\b\s*,?\s*/gi,
              ' → ',
            )
            .replace(/^(?:from) (.+?) to (.+)$/i, '$1 → $2')
            .replace(/(?:-+>|=>|⟶|➜|➡|\s+>\s+)/g, '→')
            .split('→');
    let fromNode = /^\s*(?:then|next|after that|finally)\b/i.test(line) ? last : null;
    for (let part of parts) {
      let seg = part.trim();
      if (!seg) continue;
      let prefix = seg.match(/^(?:if\s+)?(yes|no|true|false|pass|fail)\s*[:,]\s*/i);
      let label = '';
      if (prefix) {
        label = prefix[1];
        seg = seg.slice(prefix[0].length);
        if (!fromNode) fromNode = question || last;
      }
      let custom = seg.match(/^\{(.{1,60})\}\s*/);
      if (custom) {
        label = custom[1];
        seg = seg.slice(custom[0].length);
      }
      let children = [];
      for (let branch of seg.split(/\s+(?:\+|&amp;|and also)\s+/i)) {
        if (out.nodes.length >= 100) break;
        let t = make(branch);
        if (!t) continue;
        for (let f of [fromNode].flat()) link(f, t, label);
        children.push(t);
        last = t;
      }
      if (children.length) fromNode = children;
    }
  }
  if (layout === 'photo' && out.nodes.length) {
    let placed = new Set();
    for (let n of out.nodes) {
      let o = observations.find((t) => normal(t.label) === normal(n.label));
      if (o) {
        n.x = 95 + o.x * 1250;
        n.y = 110 + o.y * 500;
        placed.add(n);
      }
    }
    let missing = out.nodes.filter((n) => !placed.has(n));
    missing.forEach((n, i) => {
      n.x = ((i + 0.5) * W) / missing.length;
      n.y = 590;
    });
    for (let a of out.nodes) {
      let scale = 0.96;
      for (let c of out.nodes)
        if (a !== c) scale = Math.min(scale, Math.max(Math.abs(c.x - a.x) / 265, Math.abs(c.y - a.y) / 210));
      a.scale = clamp(scale, 0.27, 0.96);
      keep(a, out);
    }
  } else {
    if (layout === 'none') out.edges = [];
    tidy(out, true);
  }
  out.description = text;
  return out;
}
// Propose reading order and branches. All proposals remain editable before saving.
function fromPhoto(results) {
  let candidates = [];
  for (let item of results) {
    let parts = item.label
      .replace(/\s+[-–—]+\s*$/, '')
      .split(/\s*(?:-+>|→|=>|➜)\s*/)
      .map(clean)
      .filter((t) => normal(t));
    parts.forEach((s, i) =>
      candidates.push({
        ...item,
        label: s,
        x: item.x - item.w / 2 + (item.w * (i + 0.5)) / parts.length,
        w: item.w / parts.length,
      }),
    );
  }
  candidates.sort((a, b) => a.y - b.y);
  const points = candidates.filter((o) => /^[-•*]\s+/.test(o.label)),
    branches = candidates.filter((o) => /^(yes|no|true|false)$/i.test(o.label));
  let items = candidates.filter((o) => !points.includes(o) && !branches.includes(o)).slice(0, 80);
  let title = '';
  if (
    items.length >= 3 &&
    items[0].y < 0.2 &&
    items[1].y - items[0].y > 0.12 &&
    (items[0].h > items[1].h * 1.25 || items[0].w > 0.29)
  )
    title = items.shift().label;
  let vertical =
    (Math.max(...items.map((o) => o.x)) - Math.min(...items.map((o) => o.x))) * 1.6 <
    Math.max(...items.map((o) => o.y)) - Math.min(...items.map((o) => o.y));
  let along = vertical ? 'y' : 'x',
    across = vertical ? 'x' : 'y';
  let cells = [];
  for (let o of [...items].sort((a, b) => a[along] - b[along])) {
    let prev = cells.at(-1);
    if (prev && o[along] - prev[0][along] < (vertical ? 0.072 : 0.091)) prev.push(o);
    else cells.push([o]);
  }
  let rows = [],
    paths = [];
  for (let cell of cells) cell.sort((a, b) => a[across] - b[across]);
  let near = (list, item) =>
    list.reduce((best, o) =>
      Math.abs(item[across] - o[across]) < Math.abs(item[across] - best[across]) ? o : best,
    );
  function pair(a, c) {
    if (paths.some(([f, t]) => f === a && t === c)) return;
    paths.push([a, c]);
    const dir = branches.find(
      (o) => o[along] >= a[along] && o[along] <= c[along] && Math.abs(o[across] - c[across]) < 0.2,
    );
    rows.push(a.label + ' → ' + (dir ? dir.label + ': ' : '') + c.label);
  }
  if (cells.length === 1) rows = cells[0].map((o) => o.label);
  else
    for (let i = 1; i < cells.length; i++) {
      let l = cells[i - 1],
        r = cells[i];
      for (let a of l) pair(a, near(r, a));
      for (let c of r) pair(near(l, c), c);
    }
  for (let p of points)
    if (items.length) {
      let a = items
        .filter((o) => o.y < p.y)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (a) rows.push(a.label + ': ' + p.label.slice(1).trim());
    }
  return { title, items, outline: rows.join('\n') };
}
function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}
function startScan(reference = false) {
  if (modal === 'agent') closeModal();
  if (agentState.scan) disconnectAgent('photo');
  closeReading();
  discardTransfer();
  stopCamera();
  scan = {
    edited: new WeakSet(),
    mode: reference && native ? 'ai' : 'text',
    version: ++scanVersion,
    photo: reference ? b.photo : '',
    items: [],
    reference,
    busy: false,
    outline: reference && !b.photoAnalysis ? b.description : '',
    title: reference ? b.title : '',
    camera: false,
    layout: 'flow',
    status: '',
  };
  openModal(
    'scan',
    reference ? 'Source photo' : 'Scan a whiteboard',
    `<div class="scanGrid">
 <div class="col scanLeft">
  <div id="photoBox"></div><div class="pair" id="photoTools"></div><div id="photoZoom" hidden></div>
  <div class="pair"><h3>Diagram preview</h3><span class="sub" id="totals"></span></div>
  <div id="draftPreview"></div><p id="overviewHint" class="sub" hidden></p>
 </div>
 <div class="scanRight">
  <label class="field" style="margin-top:0" for="scanTitle">Board name</label>
  <input id="scanTitle" maxlength="100" placeholder="Untitled board" value="${esc(scan.title)}">
  ${photoPanel()}<div id="textReview">
  <div class="pair" style="margin-top:12px"><h3>Editable flow</h3>${act('scanExample', 'Try example', null, 'link')}</div>
  <p class="sub">Use “then” or → between steps. Put each branch on a new line. Add points with a dash.</p>
  <textarea id="outline" rows="8" maxlength="12000" spellcheck="false" placeholder="Idea then Research then Ready?&#10;Ready? → Yes: Launch&#10;- Notify the team&#10;Ready? → No: Revise&#10;Revise → Research">${esc(scan.outline)}</textarea>
  <div id="scanMsg" class="sub"></div>
  <details><summary>Flow examples</summary><div class="sub">Use a label again to link to the same shape. Question marks create decisions. Use [type] or [type|variation] to apply a saved style.<br><br>Start → [process|Slate] Review → Approved?<br>Yes: Publish<br>No: Revise → Review<br>Review: Check spelling | Check prices<br><br>For a custom arrow label use<br>Review → {Approved} Publish</div></details>
  </div><label for="scanStyle" class="field">Diagram style</label><select id="scanStyle">${opt('base', 'Boardform', !scan.reference && !styleLibrary.current ? 'base' : '')}${opt('active', 'Current board', scan.reference ? 'active' : '')}${styleLibrary.list.map((p, i) => opt(String(i), p.name, !scan.reference && p.name === styleLibrary.current ? String(i) : '')).join('')}</select>
  <label for="arrange" class="field">Arrange shapes</label><select id="arrange"><option value="auto" hidden>Automatic</option><option value="overview" hidden>System overview</option><option value="flow" selected>Tidy flow</option><option value="photo" disabled>Follow photo positions</option><option value="none">Shapes only · skip arrows</option></select>
 </div></div>
 <div class="actions"><span class="sub grow row">${ic('HardDrive', 16)} <span id="scanSaveHint">Boards save on this Mac</span></span>${act('close', 'Cancel')}${act('generate', reference ? 'Create new copy' : 'Create diagram', 'WandSparkles', 'primary')}</div>`,
    true,
  );
  // Keep layout controls reachable even on a long list of handwriting corrections.
  $('.scanRight').append($('#visionReview'));
  setupVision();
  if (reference && b.photoAnalysis) {
    try {
      scan.graph = readGraph(b.photoAnalysis);
      scan.mode = 'ai';
      scan.context = b.photoContext || '';
      scan.graphLayout = b.photoLayout || null;
      if (b.photoBase) $('#scanStyle').value = 'base';
      $('#visionOptions').open = false;
    } catch {}
  }
  $('#scanStyle').onchange =
    $('#outline').oninput =
    $('#scanTitle').oninput =
    $('#arrange').onchange =
      updateDraft;
  let box = $('#photoBox');
  box.addEventListener('dragover', (e) => {
    e.preventDefault();
    box.classList.add('over');
  });
  box.ondragleave = () => box.classList.remove('over');
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    box.classList.remove('over');
    takeFile(e.dataTransfer.files[0]);
  });
  showPhoto();
  if (aiActive()) displayGraph();
  else updateDraft();
}
function updateDraft() {
  syncVision();
  scan.outline = $('#outline').value;
  scan.title = $('#scanTitle').value;
  const arrange = $('#arrange');
  for (let mode of ['auto', 'overview']) arrange.querySelector('[value="' + mode + '"]').hidden = !aiActive();
  if (aiActive() !== !!scan.showingGraph) {
    if (aiActive()) {
      scan.textLayout = arrange.value;
      arrange.value = scan.graphLayout || 'auto';
    } else {
      scan.graphLayout = scan.graph ? arrange.value : null;
      arrange.value = scan.textLayout || 'flow';
    }
    scan.showingGraph = aiActive();
  }
  scan.layout = arrange.value;
  let preset = $('#scanStyle').value,
    style =
      preset === 'active'
        ? b
        : preset === 'base'
          ? { style: 'neutral', guide: newGuide(), base: true }
          : styleLibrary.list[+preset];
  let out = awaitingVision()
    ? blank(scan.title)
    : aiActive()
      ? graphDraft(scan.graph, scan.title, scan.layout, style)
      : draft(scan.title, scan.outline, scan.items, scan.layout, style);
  scan.result = out;
  $('#draftPreview').innerHTML = out.nodes.length
    ? svgDoc(out)
    : '<span class="sub">Add a photo or describe your diagram</span>';
  $('#overviewHint').hidden = true;
  if (aiActive()) {
    arrange.querySelector('[value="auto"]').textContent =
      'Automatic · ' + (useOverview(scan.graph, 'auto') ? 'system overview' : 'tidy flow');
    if (useOverview(scan.graph, scan.layout)) {
      $('#overviewHint').hidden = false;
      $('#overviewHint').textContent = overviewSummary(out);
    }
  }
  $('#totals').textContent = out.nodes.length
    ? out.nodes.length + ' shapes · ' + out.edges.length + ' links'
    : '';
  const next = $('[data-act="generate"]');
  next.innerHTML = ic('WandSparkles') + (scan.reference ? 'Create new copy' : 'Create diagram');
  next.disabled =
    awaitingVision() ||
    !!scan.cropping ||
    !!scan.req ||
    !out.nodes.length ||
    scan.busy ||
    scan.camera ||
    !!scan.transfer;
  const missing = scan.items.filter((o) => !out.nodes.some((n) => normal(n.label) === normal(o.label)));
  $('#scanMsg').innerHTML =
    esc(scan.status) +
    (missing.length
      ? '<div class="smalltip">Other labels in photo · click to add</div>' +
        missing.map((o) => act('detected:' + scan.items.indexOf(o), esc(o.label), null, 'chip')).join(' ')
      : '') +
    (out.nodes.length >= 100 ? '<p>Preview limited to 100 shapes.</p>' : '');
  $('#arrange option[value="photo"]').disabled = scan.mode !== 'ai' && !scan.items.length;
}
function showPhoto() {
  scan.cropping = false;
  $('#phoneSetup')?.remove();
  let box = $('#photoBox'),
    tools = $('#photoTools');
  box.className = '';
  box.onpointerdown = null;
  box.onpointermove = null;
  box.onpointerup = null;
  box.onpointercancel = null;
  if (scan.camera) {
    box.innerHTML = '<video id="cameraPreview" autoplay muted playsinline></video>';
    tools.innerHTML = act('cancelCam', 'Cancel') + act('snap', 'Take photo', 'Camera', 'primary', 'disabled');
    const video = $('#cameraPreview'), shutter = tools.querySelector('[data-act=snap]');
    video.onloadeddata = () => { shutter.disabled = !video.videoWidth; };
    video.srcObject = stream;
  } else if (scan.photo) {
    box.className = 'filled';
    box.innerHTML =
      '<img alt="Original whiteboard" draggable="false" src="' +
      scan.photo +
      '">' +
      (scan.busy ? '<div class="reading">Reading labels on this Mac…</div>' : '');
    tools.innerHTML =
      act('browse', 'Replace', 'Image', 'line') +
      (native ? btn('iphone', 'Smartphone', 'Retake on iPhone') : '') +
      '<div class="row">' +
      btn('rotate', 'RotateCw', 'Rotate right') +
      btn('crop', 'Scan', 'Crop photo') +
      btn('largePhoto', 'Expand', 'Expand photo') +
      '</div>';
    if (scan.busy || scan.req)
      tools.querySelectorAll('button').forEach((t) => (t.disabled = t.dataset.act !== 'largePhoto'));
    if (aiActive() && scan.previewID != null) box.querySelector('img').onload = () => showInk(scan.previewID);
  } else {
    box.innerHTML = `<div class="uploadIcon">${ic('ScanLine', 34)}</div><h3>Drop a whiteboard photo here</h3><p class="sub">or paste an image with ⌘V</p><div class="row">${native ? act('iphone', 'From iPhone', 'Smartphone', 'primary') : ''}${act('browse', 'Choose file', 'ImagePlus', 'line')}${act('camera', 'Camera', 'Camera', 'line')}</div>`;
    tools.innerHTML =
      '<span class="sub">For a wide board, face it straight on and include all four corners.</span>';
  }
}
function scanError(err) {
  if (modal !== 'scan') return;
  scan.busy = false;
  scan.camera = false;
  stopCamera();
  showPhoto();
  scan.status = err?.message || String(err);
  if (scan.mode === 'ai') {
    scan.visionMessage = scan.status;
    scan.visionError = true;
  }
  updateDraft();
}
async function takeFile(f) {
  if (!f) return;
  if (modal !== 'scan') startScan();
  const ref = scan;
  try {
    if (f.size > 60e6) throw Error('Use an image smaller than 60 MB.');
    const url = await fileURL(f);
    if (!/^data:image\/(png|jpeg|webp|heic|heif|gif|tiff|bmp);/i.test(url))
      throw Error('Choose a HEIC, JPEG or PNG image.');
    let data = native ? await bridge('normalize', { data: url.split(',')[1] }) : url;
    if (ref === scan && modal === 'scan') await scanPhoto(data);
  } catch (e) {
    scanError(e);
  }
}
async function scanPhoto(data, forceText = false, adjusted = false) {
  if (!data || modal !== 'scan') return;
  const current = scan,
    version = ++scanVersion;
  const same = scan.photo === data;
  if (!same) {
    if (agentState.scan) disconnectAgent('photo');
    if ($('#scanTitle').value === scan.ocrTitle || $('#scanTitle').value === scan.graph?.title)
      $('#scanTitle').value = '';
    if (scan.photo && !adjusted) {
      $('#photoContext').value = '';
      if (scan.reference && $('#scanTitle').value === b.title) $('#scanTitle').value = '';
      if (scan.reference && $('#outline').value === b.description) $('#outline').value = '';
    }
    if ($('#outline').value === scan.lastRead) $('#outline').value = '';
    resetReading();
    scan.mode = native ? 'ai' : 'text';
    scan.context = '';
    scan.ocrTitle = '';
    scan.lastRead = null;
    $('.scanRight').scrollTop = 0;
  }
  if (forceText) {
    scan.mode = 'text';
    scan.visionError = false;
    scan.visionMessage = '';
  }
  discardTransfer();
  stopCamera();
  scan.camera = false;
  scan.photo = data;
  scan.items = [];
  const orient = native && !same && !adjusted && !forceText;
  scan.busy = orient || scan.mode === 'text';
  scan.status = '';
  showPhoto();
  updateDraft();
  if (orient) {
    const img = $('#photoBox img');
    await img.decode().catch(() => {});
    if (current !== scan || version !== scanVersion || modal !== 'scan') return;
    if (img.naturalHeight > img.naturalWidth) {
      const turn = await bridge('photoTurn', { data: data.split(',')[1] }).catch(() => 0);
      if (current !== scan || version !== scanVersion || modal !== 'scan') return;
      if (turn) {
        const area = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
        return scanPhoto(imagePart(img, area, turn), false, true);
      }
    }
    scan.busy = false;
    showPhoto();
    updateDraft();
  }
  if (!scan.busy) {
    if (aiActive()) displayGraph();
    return;
  }
  try {
    if (!native)
      throw Error('Use the Boardform Mac app for automatic reading. You can still type the labels here.');
    const results = await bridge('ocr', { data: data.split(',')[1] });
    if (current !== scan || modal !== 'scan' || version !== scanVersion) return;
    let { title, items, outline } = fromPhoto(results);
    scan.items = items;
    scan.busy = false;
    if (!$('#scanTitle').value && !scan.graph) {
      $('#scanTitle').value = title;
      scan.ocrTitle = title;
    }
    let existing = $('#outline').value.trim();
    if (!existing || existing === scan.lastRead) $('#outline').value = outline;
    scan.lastRead = outline;
    let count = items.length;
    scan.status = count
      ? count + ' labels found. Check the words and suggested connections against your photo.'
      : 'No clear labels found. Crop the photo or type the steps above.';
    showPhoto();
    updateDraft();
  } catch (e) {
    if (current === scan && version === scanVersion) scanError(e);
  }
}
function imagePart(img, r, turn) {
  let c = document.createElement('canvas');
  c.width = turn ? r.h : r.w;
  c.height = turn ? r.w : r.h;
  let g = c.getContext('2d');
  if (turn) {
    g.translate(turn < 0 ? 0 : c.width, turn < 0 ? c.height : 0);
    g.rotate(turn < 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return c.toDataURL('image/jpeg', 0.94);
}
function cropPhoto() {
  scan.cropping = true;
  updateDraft();
  $('#photoMarker')?.remove();
  $('#photoZoom').hidden = true;
  let box = $('#photoBox'),
    img = box.querySelector('img'),
    sel = document.createElement('div');
  sel.id = 'cropRect';
  box.appendChild(sel);
  box.classList.add('cropping');
  $('#photoTools').innerHTML =
    '<span class="sub">Drag across the area to keep</span>' + act('stopCrop', 'Cancel', null, 'line');
  let origin, region, r;
  function point(e) {
    return [clamp(e.clientX - r.left, 0, r.width), clamp(e.clientY - r.top, 0, r.height)];
  }
  box.onpointerdown = (e) => {
    r = img.getBoundingClientRect();
    region = null;
    origin = point(e);
    if (e.isTrusted) box.setPointerCapture(e.pointerId);
  };
  box.onpointermove = (e) => {
    if (!origin) return;
    let [x, y] = point(e),
      boxRect = box.getBoundingClientRect();
    region = {
      x: Math.min(x, origin[0]),
      y: Math.min(y, origin[1]),
      w: Math.abs(x - origin[0]),
      h: Math.abs(y - origin[1]),
    };
    Object.assign(sel.style, {
      left: r.left - boxRect.left + region.x + 'px',
      top: r.top - boxRect.top + region.y + 'px',
      width: region.w + 'px',
      height: region.h + 'px',
    });
  };
  box.onpointercancel = () => {
    showPhoto();
    updateDraft();
  };
  box.onpointerup = () => {
    if (!origin) return;
    origin = null;
    if (region && region.w > 20 && region.h > 20) {
      const f = img.naturalWidth / r.width;
      for (let k in region) region[k] = Math.round(region[k] * f);
      scanPhoto(imagePart(img, region, false), false, true);
    } else {
      showPhoto();
      updateDraft();
    }
  };
}
async function scanAction(a, v) {
  try {
    if (a.startsWith('ink')) return inkAction(a, v);
    switch (a) {
      case 'analyzePhoto':
        return analyzePhoto();
      case 'recheckPhoto':
        return recheckPhoto();
      case 'undoCheck':
        return undoCheck();
      case 'stopVision':
        closeReading();
        scan.visionError = false;
        scan.visionMessage = 'Stopped. A photo already sent cannot be recalled.';
        showPhoto();
        return updateDraft();
      case 'aiView':
        if (scan.req || scan.busy || scan.cropping || scan.mode === 'ai') return;
        scan.mode = 'ai';
        if (scan.title === scan.ocrTitle) $('#scanTitle').value = scan.graph?.title || '';
        return scan.graph ? displayGraph() : updateDraft();
      case 'ocrView':
        if (scan.req || scan.busy || scan.cropping) return;
        if (agentState.scan) disconnectAgent('photo');
        scan.mode = 'text';
        if (scan.lastRead == null) return scanPhoto(scan.photo, true);
        if (!scan.items.length && scan.layout === 'photo') $('#arrange').value = 'flow';
        return updateDraft();
      case 'undoVision':
        if (scan.previousGraph && !scan.req) {
          scan.check = scan.previousGraph.check;
          scan.visionMessage = '';
          scan.visionError = false;
          scan.graph = scan.previousGraph.graph;
          $('#scanTitle').value = scan.previousGraph.title;
          scan.context = scan.previousGraph.context;
          $('#photoContext').value = scan.context || '';
          scan.previousGraph = null;
          return displayGraph();
        }
        return;
      case 'startQR':
        return startTransfer();
      case 'stopQR':
        return endTransfer();
      case 'scanExample':
        $('#outline').value +=
          ($('#outline').value.trim() ? '\n' : '') +
          'Idea then Research then Ready?\nReady? → Yes: Launch\n- Notify the team\nReady? → No: Revise\nRevise → Research';
        return updateDraft();
      case 'browse': {
        if (!native) return $('#picture').click();
        const ref = scan, version = scanVersion;
        const photo = await bridge('photo');
        if (photo && ref === scan && version === scanVersion) await scanPhoto(photo);
        return;
      }
      case 'rotate': {
        let img = $('#photoBox img');
        return await scanPhoto(
          imagePart(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }, true),
          false,
          true,
        );
      }
      case 'largePhoto': {
        let viewer = document.createElement('div');
        viewer.id = 'largePhoto';
        viewer.innerHTML = '<img src="' + scan.photo + '"><span>Click to close</span>';
        viewer.onclick = () => viewer.remove();
        dialog.appendChild(viewer);
        return;
      }
      case 'crop':
        return cropPhoto();
      case 'stopCrop':
        showPhoto();
        return updateDraft();
      case 'camera': {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error('Camera unavailable. Choose a photo from your phone or Mac.');
        let ref = scan,
          s = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 3840 }, height: { ideal: 2160 } },
            audio: false,
          });
        if (modal !== 'scan' || scan !== ref) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        scan.camera = true;
        showPhoto();
        return updateDraft();
      }
      case 'cancelCam':
        stopCamera();
        scan.camera = false;
        showPhoto();
        return updateDraft();
      case 'snap': {
        let cam = $('#cameraPreview');
        if (!cam?.videoWidth) return;
        return await scanPhoto(imagePart(cam, { x: 0, y: 0, w: cam.videoWidth, h: cam.videoHeight }, false));
      }
      case 'detected':
        $('#outline').value += ($('#outline').value ? '\n' : '') + scan.items[+v].label;
        return updateDraft();
      case 'generate': {
        if (scan.req || scan.cropping || awaitingVision()) return;
        let out = scan.result;
        if (aiActive()) {
          out.photoBase = $('#scanStyle').value === 'base';
        }
        out.photoContext = aiActive() ? scan.context || '' : '';
        if (!out?.nodes.length || scan.busy) return;
        out.photo = scan.photo;
        await useBoard(out);
        return toast('Diagram created · click a shape or arrow to edit');
      }
    }
  } catch (err) {
    scanError(err);
  }
}
$('#picture').onchange = (e) => {
  takeFile(e.target.files[0]);
  e.target.value = '';
};
document.addEventListener('paste', (e) => {
  const f = [...e.clipboardData.files].find((f) => f.type.startsWith('image'));
  if (f && (!modal || modal === 'scan')) {
    e.preventDefault();
    takeFile(f);
  }
});
document.addEventListener('dragover', (e) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!modal || modal === 'scan') takeFile(e.dataTransfer.files[0]);
});

// Called by BoardView only after the user confirms a photo on their device.
async function receiveCapture(photo, caption = '') {
  if (!photo?.startsWith('data:image/jpeg;base64,')) throw Error('A JPEG photo is required.');
  if (document.body.classList.contains('focus')) focusMode(false);
  if (modal === 'agent') closeModal();
  if (modal !== 'scan') startScan();
  $('#phoneSetup')?.remove();
  $('#largePhoto')?.remove();
  let active = scan;
  await scanPhoto(photo);
  if (caption && active === scan && modal === 'scan') {
    scan.status = caption + ' ' + scan.status;
    updateDraft();
  }
}
function phoneHelp() {
  if (document.body.classList.contains('focus')) focusMode(false);
  if (modal !== 'scan') startScan();
  endTransfer();
  $('#phoneSetup')?.remove();
  $('#photoTools').insertAdjacentHTML(
    'afterend',
    `<div id="phoneSetup"><div class="pair"><h3>Take a photo on iPhone</h3>${btn('closePhoneHelp', 'X', 'Close setup')}</div>
 <p>Open <b>File → Import from iPhone or iPad</b> and choose <b>Take Photo</b>. Tap <b>Use Photo</b> on your phone to send it directly here.</p>
 <p>Keep your devices nearby with Wi-Fi and Bluetooth on. Both need the same Apple Account with two-factor authentication.</p>
 <p>If no phone appears, choose iPhone → Connect with QR Code. Both devices must be on the same trusted Wi-Fi network.</p></div>`,
  );
  $('#phoneSetup').scrollIntoView({ block: 'nearest' });
}
async function phoneMenu(el) {
  if (!native) return phoneHelp();
  let r = el.getBoundingClientRect();
  return bridge('iphone', { x: Math.round(r.left), y: Math.round(r.bottom + 4) });
}

// Each local Wi-Fi session is explicitly started and expires on the Mac.
function offerTransfer() {
  if (document.body.classList.contains('focus')) focusMode(false);
  if (modal !== 'scan') startScan();
  if (scan.busy || scan.req) return toast('Wait for the current scan to finish.');
  discardTransfer();
  stopCamera();
  scan.camera = false;
  $('#phoneSetup')?.remove();
  scan.transfer = 'offered';
  const box = $('#photoBox');
  box.className = 'codeBox';
  box.innerHTML = `<div class="qrIntro">${ic('Smartphone', 27)}<h3>Send a photo from your iPhone</h3>
 <p class="sub">Join the same trusted Wi-Fi network. A temporary, unencrypted HTTP link will accept one photo for up to three minutes.</p>
 <div class="row">${act('stopQR', 'Back', null, 'line')}${act('startQR', 'Show QR code', 'ScanLine', 'primary')}</div></div>`;
  $('#photoTools').innerHTML = '<span class="sub">Keep this window open until the photo arrives.</span>';
  updateDraft();
}
async function startTransfer() {
  const target = scan;
  if (scan.transfer !== 'offered') return;
  scan.transfer = 'opening';
  const start = $('[data-act="startQR"]');
  start.disabled = true;
  start.textContent = 'Connecting…';
  try {
    const { qr } = await bridge('beginTransfer');
    if (modal !== 'scan' || target !== scan || scan.transfer !== 'opening') return;
    scan.transfer = 'waiting';
    $('#photoBox').innerHTML = `<div class="qrPair"><img src="${qr}" alt="One-time transfer QR code"><div>
   <h3>Scan with iPhone Camera</h3>
   <p>Open the link, take a photo, then tap <b>Use Photo</b>.</p>
   <div id="countdown" role="timer"></div>${act('stopQR', 'Cancel transfer', null, 'line')}
  </div></div>`;
    $('#photoTools').innerHTML =
      '<span class="sub">One photo · trusted Wi-Fi only · unencrypted local link</span>';
    const until = Date.now() + 180000;
    function tick() {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      let label = $('#countdown');
      if (label)
        label.textContent =
          'Expires in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }
    tick();
    scan.clock = setInterval(tick, 1000);
  } catch (err) {
    if (scan === target && modal === 'scan' && scan.transfer === 'opening')
      endTransfer(err?.message || String(err));
  }
}
function discardTransfer() {
  if (!scan?.transfer) return;
  if (scan.transfer !== 'offered' && native) bridge('endTransfer').catch(() => {});
  clearInterval(scan.clock);
  scan.transfer = null;
}
function endTransfer(message = '') {
  if (modal !== 'scan' || !scan.transfer) return;
  discardTransfer();
  if (message) scan.status = message;
  showPhoto();
  updateDraft();
}
