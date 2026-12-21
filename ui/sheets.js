'use strict';
function dayNow() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
function readSheet(s) {
  const out = { enabled: s?.enabled === true };
  for (const k of ['project', 'reference', 'revision', 'date', 'author']) out[k] = shortText(s?.[k], 56);
  return out;
}
function sheetFields() {
  let m = readSheet(b.sheet);
  return `<label class="check"><input type="checkbox" id="titleBlock" ${m.enabled ? 'checked' : ''}> Include title block</label>
 <div id="sheetFields" ${m.enabled ? '' : 'hidden'}>
 ${field('Project', 'project', m.project || folderPath(folderOf(b.id)?.id), 56)}
 <div class="fields two"><div>${field('Drawing no.', 'reference', m.reference, 32)}</div><div>${field('Revision', 'revision', m.revision, 16)}</div>
 <div>${field('Issue date', 'date', m.date || dayNow(), 24)}</div><div>${field('Prepared by', 'author', m.author, 38)}</div></div>
 </div>${act('saveSheet', 'Save to board', 'Save', 'link')}`;
}
function currentSheet() {
  let m = { enabled: $('#titleBlock').checked };
  for (const k of ['project', 'reference', 'revision', 'date', 'author'])
    m[k] = $('#sheetFields #' + k).value.trim();
  return m;
}
function sheetBlock(doc, m, w, h, index, count) {
  const x = 33,
    y = h - 82,
    width = w - 66,
    face = faceOf(doc);
  const widths = [0.32, 0.18, 0.1, 0.15, 0.155, 0.095];
  const entries = [
    ['Project', m.project || doc.title],
    ['Drawing', m.reference],
    ['Rev', m.revision],
    ['Issue date', m.date],
    ['Prepared by', m.author],
    ['Sheet', index + ' / ' + count],
  ];
  let dx = 0;
  return `<g transform="translate(${x} ${y})"><rect width="${width}" height="46" fill="#fff" stroke="#6a747e" stroke-width=".85"/>${entries
    .map(([label, value], i) => {
      const len = width * widths[i],
        at = dx;
      dx += len;
      const { size, rows } = linesFor(value || '—', len - 16, i === 0 ? 12 : 11, face, 500, 2);
      return `<g transform="translate(${at} 0)">${i ? '<path d="M0 0V46" stroke="#96a1aa" stroke-width=".65"/>' : ''}<text x="8" y="13.5" font-size="7.5" letter-spacing=".65" font-weight="500" fill="#55616e">${label.toUpperCase()}</text>${rows.map((v, j) => `<text x="8" y="${rows.length === 1 ? 32 : 26 + j * size * 1.03}" font-weight="500" font-size="${size}">${esc(v)}</text>`).join('')}</g>`;
    })
    .join('')}</g>`;
}
function laneTemplate() {
  const doc = blank('Team workflow');
  doc.guide = newGuide();
  doc.style = 'neutral';
  doc.frames = ['Planning', 'Engineering', 'Operations'].map((name, i) => ({
    ...frame('lane', name, 56, 121 + 175 * i, 1328, 170),
    tone: ['slate', 'sand', 'sage'][i],
  }));
  return doc;
}
function handoff() {
  const d = laneTemplate();
  d.title = 'Release handoff';
  d.sheet = {
    enabled: true,
    project: 'Product engineering',
    reference: 'OPS-014',
    revision: 'C',
    date: dayNow(),
    author: 'Release team',
  };
  const [plan, eng, ops] = d.frames;
  const check = frame('process', 'Build & verification', 789, 301, 557, 159, eng.id);
  check.tone = 'stone';
  d.frames.push(check);
  for (const [id, name] of Object.entries({ slate: 'Planning', sand: 'Delivery', sage: 'Operations' }))
    d.guide.types.step.colors[id] = { ...colorEntry(d, 'step', id), name };
  function put(label, r, x, f, v, notes) {
    let n = node(label, r, x, f.y + f.h / 2 + (f === check ? 17 : 0), undefined, notes, d);
    n.parent = f.id;
    n.variant = v;
    n.scale = r === 'decision' ? 0.82 : 0.88;
    d.nodes.push(n);
    return n;
  }
  const a = put('Change request', 'document', 342, plan, 'paper', [
    'Name the requester and capture the expected outcome.',
  ]);
  const c = put('Define scope', 'step', 615, plan, 'slate', [
    'Agree on success criteria.',
    'Identify dependencies and exclusions.',
  ]);
  const q = put('Approved?', 'decision', 927, plan, 'paper', [
    'Confirm the owner has approved this release.',
  ]);
  const redo = put('Revise', 'feedback', 1210, plan, 'clay', [
    'Record the reason and return the request for review.',
  ]);
  const repo = put('Repository', 'store', 342, eng, 'paper', [
    'Confirm the target branch and current version.',
  ]);
  const branch = put('Prepare branch', 'step', 615, eng, 'sand', ['Pin the build inputs.']);
  const build = put('Build', 'step', 927, check, 'sand', ['Produce a versioned artifact.']);
  const verify = put('Verify', 'step', 1210, check, 'sand', [
    'Run regression checks.',
    'Confirm the rollback plan.',
  ]);
  const push = put('Deploy', 'step', 1210, ops, 'sage', ['Release to the first cohort.']);
  const watch = put('Monitor', 'step', 927, ops, 'sage', ['Watch error rate and latency.']);
  const ok = put('Stable?', 'decision', 615, ops, 'paper', ['Compare against the agreed baseline.']);
  const done = put('Released', 'outcome', 342, ops, 'ink', ['Publish release notes and archive the record.']);
  verify.depends = [build.id, q.id];
  verify.refs = 'Release checklist · Section 4';
  push.depends = [verify.id];
  push.details = 'Proceed only after the release owner confirms the checks.';
  d.edges = [
    edge(a, c),
    edge(c, q),
    edge(q, redo, 'No'),
    edge(q, build, 'Yes'),
    edge(repo, branch),
    edge(branch, build),
    edge(build, verify),
    edge(verify, push),
    edge(push, watch),
    edge(watch, ok),
    edge(ok, done, 'Yes'),
    edge(ok, branch, 'Retry', 'vertical', true),
  ];
  return d;
}
