'use strict';
// Coordinates are in the current working photo, before diagram layout. Bind
// each request to its own close-ups, including both ends of long connectors.
function checkTargets(graph, edited) {
  const eligible = (item) => !edited?.has(item);
  return {
    labels: graph.nodes.filter((n) => eligible(n) && (n.uncertain || !n.label.trim())),
    arrows: graph.arrows.filter((a) => eligible(a) && a.uncertain),
  };
}
function checkPlan(graph, context, edited) {
  const targets = checkTargets(graph, edited);
  const nodes = graph.nodes.map(({ id, label, x, y, section }) => ({ id, label, x, y, section }));
  const byID = new Map(nodes.map((n) => [n.id, n]));
  const cells = new Map();
  // Share nearby views. Even a very dense scan needs at most 4 x 3 crops.
  function include(x, y, target) {
    const key = Math.min(3, Math.floor(x / 250)) + 4 * Math.min(2, Math.floor(y * 3 / 1000));
    if (!cells.has(key)) cells.set(key, { image: cells.size + 2, xs: [], ys: [] });
    const cell = cells.get(key);
    cell.xs.push(x);
    cell.ys.push(y);
    if (!target.images.includes(cell.image)) target.images.push(cell.image);
  }
  const labels = targets.labels.map(({ id, label, x, y, alternatives }) => {
    const request = { id, label, alternatives, images: [] };
    include(x, y, request);
    return request;
  });
  const arrows = targets.arrows.map((a) => {
    const request = { id: graph.arrows.indexOf(a) + 1, from: a.from, to: a.to, label: a.label, images: [] };
    const start = byID.get(a.from), end = byID.get(a.to);
    const dx = end.x - start.x, dy = end.y - start.y;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 150));
    for (let i = 0; i <= steps; i++)
      include(start.x + dx * i / steps, start.y + dy * i / steps, request);
    return request;
  });
  function bounds(values, pad) {
    const left = Math.floor(Math.min(...values)) - pad;
    const size = Math.ceil(Math.max(...values)) + pad - left;
    return [clamp(left, 0, 1000 - size), size];
  }
  const views = Array.from(cells.values(), ({ image, xs, ys }) => {
    const [x, w] = bounds(xs, 130), [y, h] = bounds(ys, 110);
    return { image, x, y, w, h };
  });
  // Another view may be a better angle on the same ink. Accept it if
  // it also contains the label or an endpoint, with room around the mark.
  function includeOverlap(target, point) {
    for (const v of views) {
      if (point.x >= v.x + 30 && point.x <= v.x + v.w - 30 &&
          point.y >= v.y + 30 && point.y <= v.y + v.h - 30 &&
          !target.images.includes(v.image)) target.images.push(v.image);
    }
  }
  for (const t of labels) includeOverlap(t, byID.get(t.id));
  for (const t of arrows) {
    includeOverlap(t, byID.get(t.from));
    includeOverlap(t, byID.get(t.to));
  }
  return { context: context.slice(0, 2100), nodes, labels, arrows, views };
}

// Keep first-pass guesses on the Mac so they cannot anchor a second
// transcription. Send the location key and exact arrow candidates to trace.
function checkRequest(plan) {
  const disputed = new Set(plan.labels.map((t) => t.id));
  return JSON.stringify({
    ...plan,
    nodes: plan.nodes.map((n) => disputed.has(n.id) ? { ...n, label: '' } : n),
    labels: plan.labels.map(({ id, images }) => ({ id, images })),
  });
}

function applyCheck(graph, plan, raw) {
  const entries = [], pending = [];
  const ids = new Map(graph.nodes.map((n) => [n.id, n]));
  const wire = (a) => JSON.stringify([a.from, a.to, a.label]);
  const existing = new Set(graph.arrows.map(wire));
  const describe = (a) => a.from + ' → ' + a.to + (a.label ? ' · ' + a.label : '');
  for (const kind of ['labels', 'arrows']) {
    if (!Array.isArray(raw?.[kind])) throw Error('Incomplete close-up response.');
    const results = new Map();
    for (const r of raw[kind]) {
      if (Number.isSafeInteger(r?.id)) results.set(r.id, results.has(r.id) ? null : r);
    }
    for (const target of plan[kind]) {
      const id = target.id, r = results.get(id);
      if (!r || !target.images.includes(r.image)) continue;
      const view = plan.views.find((v) => v.image === r.image);
      const evidence = cleanInk(r.evidence, 320);
      const isName = kind === 'labels';
      const label = cleanInk(r.label, 181);
      const placeholder = /^(unknown|unreadable|illegible|unclear|n\/a)$/i.test(label);
      if (r.clear === false && evidence) {
        const title = isName ? 'Shape ' + id + ' · ' + (target.label || 'Unreadable') : 'Arrow ' + describe(target);
        const suggestion = isName && label !== target.label && label.length <= 180 &&
          !placeholder && !/[?？]/.test(label) ? label : '';
        pending.push({ title, view, evidence, suggestion, item: isName ? ids.get(id) : null });
      }
      if (r.clear !== true || !evidence || typeof r.label !== 'string' ||
          label.length > (isName ? 180 : 80) || placeholder) continue;
      // A literal question mark is sometimes drawn on a decision or wire.
      if (/[?？]/.test(label) && !(label === target.label && /question mark/i.test(evidence))) continue;
      const item = isName ? ids.get(id) : graph.arrows[id - 1];
      if (!item || item.label !== target.label) continue;
      let before, after, title;
      if (isName) {
        if (!label || (!item.uncertain && item.label.trim())) continue;
        before = { label: item.label, uncertain: item.uncertain, alternatives: item.alternatives };
        after = { label, uncertain: false, alternatives: [] };
        title = 'Shape ' + id + ' · ' + (item.label === label ? label : (item.label || 'Unreadable') + ' → ' + label);
      } else {
        if (!item.uncertain || wire(item) !== wire(target)) continue;
        const { from, to } = r;
        if (!ids.has(from) || !ids.has(to) || from === to ||
            ![from, to].some((n) => n === item.from || n === item.to)) continue;
        before = { ...item };
        after = { from, to, label, uncertain: false };
        if (wire(after) !== wire(item) && existing.has(wire(after))) continue;
        existing.add(wire(after));
        title = 'Arrow ' + describe(before) + (wire(before) === wire(after) ? '' : '  ⇒  ' + describe(after));
      }
      entries.push({ kind, id, item, before, after, title, evidence, view });
    }
  }
  // Validate both result sets before touching the first reading.
  for (const e of entries) Object.assign(e.item, e.after);
  const summary = ['labels', 'arrows'].filter((k) => plan[k].length).map((k) =>
    entries.filter((e) => e.kind === k).length + ' of ' + plan[k].length + ' ' +
      (plan[k].length === 1 ? k.slice(0, -1) : k)).join(' and ');
  return { entries, pending, summary: 'Codex cleared ' + summary };
}

function undoCheck() {
  if (!scan.check || scan.req) return;
  const g = scan.graph;
  for (const { item, before, kind } of scan.check.entries) {
    if (scan.edited?.has(item)) continue;
    if (kind === 'arrows' && (![before.from, before.to].every((id) => g.nodes.some((n) => n.id === id)) ||
        g.arrows.some((a) => a !== item && a.from === before.from && a.to === before.to && a.label === before.label)))
      continue;
    Object.assign(item, before);
  }
  scan.check = scan.check.previous;
  scan.visionMessage = 'Restored the earlier readings. Your edits were kept.';
  scan.visionError = false;
  displayGraph();
}
function checkAlternative(node) {
  return scan.check?.pending.find((e) => e.item === node)?.suggestion || '';
}
function checkReport() {
  const check = scan.check;
  if (!check) return '';
  let index = 0;
  const rows = (items) => items.map((e) =>
    '<details class="checkInk" data-proof="' + index++ + '"><summary>' + esc(e.title) +
    '</summary>' + (e.suggestion ? 'Possible reading · ' + esc(e.suggestion) + '<br>' : '') +
    esc(e.evidence) + '</details>').join('');
  return '<details id="checkReport"><summary>' + esc(check.summary) + '</summary>' +
    (check.entries.length ? act('undoCheck', 'Undo close-up changes', 'Undo2', 'link') + rows(check.entries) :
      '<div>The close-ups were inconclusive. The flagged readings are unchanged.</div>') +
    (check.pending.length ? '<div>Still uncertain</div>' + rows(check.pending) : '') + '</details>';
}

// Draw the cited region on demand. No extra photos are stored with the board.
async function showEvidence(event) {
  const el = event.target;
  if (!el.matches('.checkInk')) return;
  el.querySelector('canvas')?.remove();
  if (!el.open) return;
  const report = scan.check;
  const view = report && [...report.entries, ...report.pending][+el.dataset.proof]?.view;
  const img = $('#photoBox img');
  if (!view || !img) return;
  await img.decode().catch(() => {});
  if (!el.isConnected || !el.open || !img.naturalWidth || el.querySelector('canvas')) return;
  const sx = img.naturalWidth / 1000, sy = img.naturalHeight / 1000;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(view.w * sx);
  canvas.height = Math.ceil(view.h * sy);
  canvas.getContext('2d').drawImage(img, view.x*sx, view.y*sy, view.w*sx, view.h*sy,
    0, 0, canvas.width, canvas.height);
  el.appendChild(canvas);
}

async function recheckPhoto() {
  if (!native || provider !== 'codex' || !aiActive() || !scan.photo || scan.req ||
      scan.busy || scan.cropping || scan.transfer) return;
  const graph = scan.graph, pic = scan.photo, ref = scan, id = uid();
  const plan = checkPlan(graph, $('#photoContext').value.trim(), scan.edited);
  if (!plan.views.length) return;
  if (agentState.scan) disconnectAgent('photo');
  const active = () => scan === ref && modal === 'scan' && scan.req === id &&
    scan.photo === pic && scan.graph === graph;
  scan.req = id;
  scan.checking = true;
  scan.visionError = false;
  scan.visionMessage = 'Checking ' + (plan.labels.length + plan.arrows.length) +
    ' flagged readings in ' + plan.views.length + (plan.views.length === 1 ? ' close-up…' : ' close-ups…');
  $('#visionOptions').open = false;
  showPhoto();
  displayGraph();
  try {
    const raw = await bridge('checkPhoto', {
      id, provider: 'codex', context: checkRequest(plan), data: pic.split(',')[1],
    });
    if (!active()) return;
    const report = applyCheck(graph, plan, JSON.parse(raw));
    if (scan.check?.entries.length && !report.entries.length) {
      scan.check.pending = report.pending;
      scan.visionMessage = 'No additional readings cleared. Earlier changes kept.';
    } else {
      report.previous = scan.check?.entries.length ? scan.check : null;
      scan.check = report;
      scan.visionMessage = '';
    }
    scan.previewID = null;
  } catch (error) {
    if (!active()) return;
    scan.visionError = true;
    scan.visionMessage = 'Close-up check failed. Draft kept. ' +
      (error instanceof SyntaxError ? 'Incomplete response.' : error?.message || String(error));
  } finally {
    if (active()) {
      scan.req = null;
      scan.checking = false;
      showPhoto();
      displayGraph();
    }
  }
}
