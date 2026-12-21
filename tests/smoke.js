await ready;
const image = await new Promise(async (ok) => {
  let c = document.createElement('canvas');
  c.width = 1600;
  c.height = 800;
  let g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1600, 800);
  g.font = '60px Bradley Hand';
  g.fillStyle = '#113366';
  g.strokeStyle = '#113366';
  g.lineWidth = 5;
  ['Start', 'Research', 'Launch'].forEach((t, i) => {
    let x = 280 + i * 500;
    g.textAlign = 'center';
    g.fillText(t, x, 420);
    g.strokeRect(x - 180, 320, 360, 160);
    if (i < 2) {
      g.beginPath();
      g.moveTo(x + 180, 400);
      g.lineTo(x + 320, 400);
      g.lineTo(x + 297, 382);
      g.moveTo(x + 320, 400);
      g.lineTo(x + 297, 418);
      g.stroke();
    }
  });
  ok(c.toDataURL('image/jpeg', 0.93).split(',')[1]);
});
await bridge('export', { data: image, name: 'photo.jpg' });

expect(await bridge('testReceive', { image }), 'Continuity Camera menu or image responder failed');
for (let t = 0; t < 300 && (modal !== 'scan' || scan.busy || !scan.photo); t++)
  await new Promise((resolve) => setTimeout(resolve, 100));
expect(modal === 'scan' && scan.photo?.startsWith('data:image/jpeg'), 'Expected capture to open review');

function expect(truth, msg) {
  if (!truth) throw Error(msg);
}
expect(awaitingVision() && !scan.req && scan.lastRead == null, 'Photo review waits for a choice');
await scanAction('ocrView');
expect(
  scan.result.nodes.length === 3 && scan.result.edges.length === 2,
  'Expected 3 labels and 2 suggested arrows',
);
document.querySelector('#scanTitle').value = 'Test scan';
updateDraft();
await scanAction('generate');
expect((await readBoard(b.id)).photo === b.photo, 'The photo should survive save and restore');
await exportFile('svg');
let flow = draft(
  'Branches',
  'Start → Review?\nReview? → Yes: Launch\n- Publish\nReview? → No: Revise\nRevise → Review?',
);
expect(
  flow.nodes.length === 4 && flow.edges.length === 4 && flow.nodes[2].notes[0] === 'Publish',
  'Expected two branches, a note and a loop',
);
expect(validate(JSON.parse(JSON.stringify(flow))).edges.length === 4, 'Editable export round trip');
await useBoard(sample());
expect(
  themeOf(b) === 'neutral' && svgDoc(b).includes('Helvetica Neue') && !svgDoc(b).includes('Bradley Hand'),
  'Professional defaults',
);
expect(
  types.length === 9 && new Set(types.map((k) => roles[k].shape)).size === 9,
  'Every type has its own shape',
);
expect(validate(copy(b)).style === 'neutral' && svgDoc(b).includes(swatches.slate[1]), 'Neutral export');
await action('look:mono');
expect(!svgDoc(b).includes(swatches.slate[1]), 'Monochrome export');
await action('look:neutral');
let prior = copy(b);
delete prior.guide;
prior.version = 2;
prior.style = 'muted';
prior.nodes[1].color = 'blue';
prior.nodes[5].shape = 'pill';
expect(
  validate(prior).nodes[5].shape === 'double' && validate(prior).nodes[1].variant === 'slate',
  'Legacy style migration',
);
choose(b.nodes[1].id);
await action('guide');
const fill = (sel, value) => {
  let t = $(sel);
  t.value = value;
  t.dispatchEvent(new Event('input', { bubbles: true }));
};
fill('[data-config=typeName]', 'Task');
fill('[aria-label="slate name"]', 'In review');
fill('[aria-label="slate fill"]', '#aec1d0');
$('[data-default=slate]').click();
await action('guideTab:defaults');
fill('#dialog [data-value=width]', '242');
fill('#dialog [data-value=border]', '2.6');
fill('#dialog [data-config=outline]', 'dot');
await action('guideTab:type');
fill('#dialog [data-value=radius]', '0');
await action('guideTab:profiles');
$('#saveName').value = 'Engineering';
$('#futureStyle').checked = true;
await action('saveProfile');
await readProfiles();
expect(
  styleLibrary.current === 'Engineering' && defaultProfile().guide.radius === 0,
  'Native saved profiles',
);
await action('applyGuide');
expect(
  bounds(b.nodes[1], b).w === 242 && bounds(b.nodes[4], b).w === 212,
  'Default width scoped by shape type',
);
expect(
  nodeSVG(b, b.nodes[1]).includes('stroke-dasharray') &&
    nodeSVG(b, b.nodes[1]).includes('stroke-width="2.6"'),
  'Default outline',
);
expect(
  typeName(b, 'step') === 'Task' &&
    paint(b, b.nodes[1]).name === 'In review' &&
    colorEntry(b, 'decision', 'slate').name === 'Slate',
  'Variation scoped to type',
);
let custom = draft(
  'Review',
  '[Task|In review] Define → [Task] Analyze → [Storage|Ink] Save → [Document] Report',
);
expect(
  custom.nodes.map((n) => n.variant).join(',') === 'slate,slate,ink,paper' &&
    custom.nodes[2].shape === 'drum',
  'Named variations and shape defaults',
);
custom.nodes[0].width = 186;
const roundTrip = validate(copy(custom));
expect(
  baseSize(roundTrip.nodes[0], roundTrip)[0] === 186 && baseSize(roundTrip.nodes[1], roundTrip)[0] === 242,
  'Individual override preserved in editable file',
);
expect(svgDoc(validate(copy(custom))).includes('#aec1d0'), 'Custom style in editable copy');
await action('same');
expect(multi.size === 3, 'Select matching types');
await action('tone:sand');
expect(
  selection().every((n) => n.variant === 'sand'),
  'Bulk variations',
);
await action('arrange:center');
expect(
  selection().every((n) => n.x === selection()[0].x),
  'Batch alignment',
);
await action('duplicate');
expect(b.nodes.length === 10 && b.edges.length === 10, 'Duplicate shapes with internal edges');
await action('undo');
expect(b.nodes.length === 7 && b.edges.length === 8, 'Group undo');
await useBoard(sample());
printDialog();
$('#printMode').value = 'mono';
buildPages();
expect(!pages[0].includes(swatches.slate[1]) && themeOf(b) === 'neutral', 'Print-only grayscale');
$('#printCaptions').checked = true;
buildPages();
expect(pages[0].includes('DISCOVERY') && !b.guide.captions, 'Print-only captions');
$('#printCaptions').checked = false;
$('#printMode').value = 'neutral';
document.querySelector('#notes').checked = true;
buildPages();
expect(pages.length === 2, 'Expected a diagram and a single notes page');
await printAction('pdf');

// Studio features must survive native storage and editable-file import.
const oldBoard = sample();
oldBoard.version = 3;
delete oldBoard.frames;
delete oldBoard.sheet;
expect(
  validate(oldBoard).frames.length === 0 && validate(oldBoard).nodes[1].variant === 'slate',
  '1.2 compatibility',
);
const demo = handoff();
await useBoard(validate(demo));
expect(
  b.frames.length === 4 && scene(b).nodes.length === 12 && b.nodes[7].depends.length === 2,
  'Structure import',
);
const subprocess = b.frames.at(-1);
await action('fold:' + subprocess.id);
let collapsed = scene(b);
expect(
  collapsed.nodes.length === 10 &&
    collapsed.edges.some((e) => e.to === subprocess.id) &&
    collapsed.edges.every((e) => e.from !== e.to),
  'Collapsed links',
);
await action('fold:' + subprocess.id);
clearSelection();
expect(
  appendDetails(b.nodes[7]).some((t) => t.includes('Depends on Build')),
  'Dependency import',
);
await persist();
expect((await sideRead('versions', b.id)).length === 1, 'Autosnapshot');
await captureVersions(b, 'Before editing');
change(() => (b.title = 'Edited board'));
await persist();
await historyDialog();
expect(historyItems[0].title === 'Before editing', 'Version title');
await action('restoreVersion:0');
expect(b.title === 'Release handoff' && b.frames.length === 4, 'Version restore');
const id = b.id;
await workspaceAction('addProject');
$('#folderName').value = 'Test project';
await workspaceAction('commitFolder', '');
await workspaceAction('addFolder');
$('#folderName').value = 'Test folder';
await workspaceAction('commitFolder', '');
await workspaceAction('move', id);
$('#moveTo').value = scope;
await workspaceAction('applyMove', id);
await workspaceAction('saveTemplate');
await workspaceAction('commitTemplate');
await loadWorkspace();
expect(folderPath(workspace.locations[id]) === 'Test project / Test folder', 'Workspace hierarchy');
expect(
  workspace.templates.length === 1 && !workspace.templates[0].doc.photo,
  'Native template without photos',
);
closeModal();
await useBoard(await readBoard(id), false);
let obstacle = blank('Route');
obstacle.nodes = [
  node('Start', 'step', 210, 320),
  node('Block', 'step', 650, 320),
  node('End', 'step', 1020, 320),
];
let [aa, bb, cc] = obstacle.nodes;
obstacle.edges = [edge(aa, cc)];
const graph = scene(obstacle);
let path = connectionRoute(obstacle, obstacle.edges[0], aa, cc, graph.map);
expect(
  path.points.length > 2 && validLine(path.points, routeBoxes(obstacle, new Map([[bb.id, bb]]), 0)),
  'Route must miss the middle block',
);
obstacle.edges[0].startSide = 'top';
obstacle.edges[0].endSide = 'left';
obstacle.edges[0].trunk = 28;
obstacle.edges[0].startAt = 25;
obstacle.edges[0].endAt = 70;
let customLine = validate(obstacle).edges[0];
expect(
  customLine.startSide === 'top' &&
    customLine.endSide === 'left' &&
    customLine.trunk === 28 &&
    customLine.startAt === 25 &&
    customLine.endAt === 70,
  'Port round trip',
);
printDialog();
$('#tiles').value = '2';
buildPages();
expect(
  pages.length === 4 && pages[3].includes('4 / 4') && pages[0].includes('OPS-014'),
  'Tiled drawing references',
);
$('#tiles').value = '1';
$('#notes').checked = true;
buildPages();
expect(pages.length === 2 && pages.join('').includes('Release checklist'), 'Reference appendix');
await printAction('pdf');
await exportFile('json');
await exportFile('svg');

offerTransfer();
await action('startQR');
expect(
  scan.transfer === 'waiting' && $('#photoBox img')?.src.startsWith('data:image/png'),
  'Expected a QR code',
);
await action('stopQR');
expect(!scan.transfer, 'Transfer cancellation');
closeModal();
const info = await bridge('beginTransfer');
expect(info.testURL.startsWith('http://127.0.0.1:'), 'Tests must use the loopback interface');
expect(
  await bridge('testTransfer', { address: info.testURL, code: info.qr, image }),
  'Local upload and QR parsing',
);
for (let i = 0; i < 300 && (modal !== 'scan' || scan.busy || !scan.photo); i++)
  await new Promise((resolve) => setTimeout(resolve, 100));
expect(awaitingVision() && !scan.req && scan.lastRead == null, 'Photo review waits for a choice');
await scanAction('ocrView');
expect(
  scan.result.nodes.length === 3 && scan.result.edges.length === 2,
  'Expected photo from the test sender',
);

// Exercise actual native subprocess, argument construction, crops, sanitization,
// graph review, local and AI drafts and failure paths without sending an image.
const wide = document.createElement('canvas');
wide.width = 2400;
wide.height = 1200;
const wg = wide.getContext('2d'),
  sourceImg = new Image();
sourceImg.src = 'data:image/jpeg;base64,' + image;
await sourceImg.decode();
expect(await bridge('testPhotoInput', { image }), 'File validation and conservative rotation');
wg.drawImage(sourceImg, 0, 0, wide.width, wide.height);
startScan();
await scanPhoto(wide.toDataURL('image/jpeg'));
await scanAction('ocrView');
await scanAction('aiView');
$('#photoContext').value = 'Fixture vocabulary';
$('#outline').value = 'Noisy OCR draft';
updateDraft();
await scanAction('analyzePhoto');
expect(aiActive(), 'Expected direct photo analysis. ' + scan.visionMessage);
expect(
  scan.result.nodes.length === 4 && scan.result.edges.length === 3,
  'Retain two nodes with identical names',
);
expect(
  scan.result.nodes[1].role === 'decision' && scan.result.nodes[1].notes[0] === 'Read the top line',
  'Shape and bullet mapping',
);
expect(scan.result.edges[1].to === scan.result.nodes[2].id, 'Link to second identically named shape');
expect(
  $('#photoZoom canvas') && $('#uncertainCount').textContent === '3 to check',
  'Uncertain handwriting with crop',
);
expect(scan.check?.entries.length === 0 && !scan.visionError,
  'Inconclusive close-ups keep all flags. ' + scan.visionMessage);
// Drive the same controls used to repair a missed word and an arrow.
await scanAction('inkAdd');
const extraInk = scan.graph.nodes.at(-1).id;
const row = '[data-ink="' + extraInk + '"] ';
fill(row + 'input', 'Annotated test');
fill(row + 'select', 'document');
await scanAction('inkNotes', String(extraInk));
fill(row + 'textarea', 'One\n\nTwo');
expect($(row + '.inkNotes').textContent === '2 notes' &&
  scan.result.nodes.at(-1).role === 'document' && scan.result.nodes.at(-1).notes.length === 2,
  'Reviewed type and note count');
await scanAction('inkConfirm', String(extraInk));
await scanAction('inkConnect');
fill('[data-wire="3"] [data-arrow-key=to]', String(extraInk));
fill('[data-wire="3"] [data-arrow-key=label]', 'Proceed');
await scanAction('inkCheck', '3');
expect(scan.result.edges.at(-1).label === 'Proceed' &&
  scan.result.edges.at(-1).to === scan.result.nodes.at(-1).id, 'Add and confirm arrow');
await scanAction('inkCut', '3');
await scanAction('inkRemove', String(extraInk));
expect(scan.result.nodes.length === 4 && scan.result.edges.length === 3, 'Remove added items');
await scanAction('inkAlt', '2-0');
expect(scan.result.nodes[1].label === 'Access?', 'Alternative reading');
await scanAction('inkReverse', '2');
expect(scan.result.edges[2].from === scan.result.nodes[1].id, 'Reverse ambiguous arrow');
const lastInk = $('[data-ink="4"] input');
lastInk.value = 'Evidence + exhibits';
lastInk.dispatchEvent(new Event('input', { bubbles: true }));
await scanAction('inkConfirm', '4');
expect(scan.result.nodes[3].label === 'Evidence + exhibits', 'Literal punctuation stays in one label');
await scanAction('ocrView');
expect(scan.result.nodes[0].label === 'Noisy OCR draft', 'Restore OCR draft');
await scanAction('aiView');
$('#arrange').value = 'photo';
updateDraft();
expect(scan.result.nodes[0].x < scan.result.nodes[2].x, 'Photo positions');
$('#photoContext').value = 'Fixture vocabulary SIMULATE_FAILURE';
await scanAction('analyzePhoto');
expect(
  scan.visionError && scan.visionMessage.includes('usage limit') && scan.result.nodes[1].label === 'Access?',
  'Keep edits after failed reanalysis',
);
$('#photoContext').value = 'Fixture vocabulary SIMULATE_DELAY';
let pendingRead = scanAction('analyzePhoto');
await new Promise((r) => setTimeout(r, 260));
await scanAction('stopVision');
await pendingRead;
expect(!scan.req && scan.result.nodes[1].label === 'Access?', 'Cancellation preserves draft');
$('#photoContext').value = 'Fixture vocabulary retry';
await scanAction('analyzePhoto');
expect(scan.result.nodes[1].label === 'Assess?' && scan.previousGraph, 'Reanalyze into a fresh draft');
await scanAction('undoVision');
expect(
  scan.result.nodes[1].label === 'Access?' &&
    !scan.previousGraph &&
    $('#photoContext').value === 'Fixture vocabulary',
  'Restore corrected graph and matching context',
);
await scanAction('generate');
let savedScan = await readBoard(b.id);
expect(
  savedScan.photoAnalysis.nodes[1].label === 'Access?' && savedScan.photoContext === 'Fixture vocabulary',
  'Reviewed readings saved locally',
);
expect(validate(savedScan).photoAnalysis.nodes.length === 4, 'AI data import');
startScan(true);
expect(aiActive() && scan.result.nodes[3].label === 'Evidence + exhibits', 'Reopen analysis');
await scanPhoto('data:image/jpeg;base64,' + image);
expect(
  awaitingVision() && !scan.graph && !$('#photoContext').value && !scan.result.nodes.length,
  'Fresh photo starts without previous context or OCR',
);
closeModal();

// Provider adapters are tested with a local executable, never a real account.
await agentReady;
await useBoard(sample());
b.nodes[0].refs = 'https://example.test/private';
b.photo = 'data:image/jpeg;base64,' + image;
b.photoContext = 'private context';
b.nodes[0].details = 'Active details';
choose(b.nodes[0].id);
for (const providerName of ['codex', 'claude']) {
  choose(b.nodes[0].id);
  const initialBoard = JSON.stringify(b);
  provider = providerName;
  openAgent();
  await agentAction('agentSetup');
  expect(!$('#mcpSetup').hidden, 'MCP setup visibility');
  await agentAction('agentCopy', '0');
  await agentAction('agentDirect');
  $('[data-act="agentExample:0"]').click();
  expect($('#agentPrompt').value && !$('[data-act=agentRun]').disabled, 'Example agent request');
  $('#agentPrompt').value = 'Test the selection';
  await askAgent();
  expect(
    agentState.plan?.log.length === 3,
    'Expected agent plan from ' + provider + ' ' + $('#agentHint').textContent,
  );
  expect(JSON.stringify(b) === initialBoard, 'Preview cannot mutate live board');
  await agentAction('agentBefore');
  await agentAction('agentAfter');
  expect($('#agentPreview').textContent.replace(/\s/g, '').includes('Discoveryphase'), 'After preview');
  await agentAction('agentRevise');
  expect($('#includePrevious input').checked && !agentState.plan && JSON.stringify(b) === initialBoard,
    'Revision starts from unchanged board with follow-up enabled');
  await agentAction('agentRun');
  await agentAction('agentApply');
  expect(
    b.nodes[0].label === 'Discovery phase' &&
      b.nodes[0].notes[0] === 'Priorities' &&
      b.nodes[0].variant === 'slate',
    'Atomic proposal',
  );
  expect(b.photoContext === 'private context' && b.photo?.length > 100, 'Photo retained locally');
  stepHistory(false);
  expect(b.nodes[0].label === 'Idea', 'All agent changes undo together');
}
const badPlan = {
  revision,
  summary: 'Invalid',
  operations: [
    { op: 'title', text: 'Mutate' },
    { op: 'arrow', id: 'z', from: 'missing', to: b.nodes[1].id, label: '' },
  ],
};
let rejected = false;
try {
  planChanges(badPlan);
} catch {
  rejected = true;
}
expect(rejected && b.title === 'Product launch', 'Reject the entire invalid transaction');
const structure = planChanges({
  revision,
  summary: 'Add an editable branch',
  operations: [
    { op: 'shape', role: 'decision', id: 'new', label: 'Approve?' },
    { op: 'shape', role: 'step', id: 'alt', label: 'Idea' },
    { op: 'arrow', id: 'e', from: 'new', to: 'alt', label: 'No' },
    { op: 'line', id: 'e', ends: 'arrow', pattern: 'dot' },
    { op: 'frame', id: 'f', label: 'Review', kind: 'section', x: 100, y: 100, width: 400, height: 220 },
    { op: 'parent', id: 'alt', frame: 'f' },
    { op: 'theme', value: 'mono' },
    { op: 'type', id: 'alt', role: 'document' },
    { op: 'details', id: 'alt', text: 'Checked' },
    { op: 'collapse', id: 'f', value: true },
    { op: 'depends', id: 'alt', items: ['new'] },
    { op: 'move', id: 'alt', x: 328, y: 198 },
  ],
}).doc;
expect(
  structure.style === 'mono' && structure.frames[0].collapsed &&
    structure.nodes.at(-1).role === 'document' && structure.nodes.at(-1).details === 'Checked' &&
    structure.nodes.at(-1).parent === structure.frames[0].id &&
    structure.edges.at(-1).to === structure.nodes.at(-1).id &&
    structure.edges.at(-1).pattern === 'dot',
  'New IDs resolve in order',
);
startScan();
await scanPhoto(wide.toDataURL('image/jpeg'));
$('#photoContext').value = 'Fixture vocabulary';
await scanAction('analyzePhoto');
expect(!scan.check && $('#zoomOption').hidden, 'Claude scans never request Codex close-ups');
expect(aiActive(), 'Claude Code image blocks ' + scan.visionMessage);
closeModal();
provider = 'codex';
// tests/mcp.py now connects to this running window via a second process.
async function waitUntil(fn, message) {
  for (let i = 0; i < 500 && !fn(); i++) await new Promise((ok) => setTimeout(ok, 50));
  expect(fn(), message);
}
expect(boardTool({ name: 'board_read' }).error, 'No default sharing');
openAgent();
await agentAction('agentSetup');
await agentAction('agentShare');
closeModal();
await waitUntil(() => !!agentState.plan?.external, 'Waiting for MCP proposal');
expect(b.title === 'Product launch' && agentState.plan.doc.title === 'Via MCP', 'MCP edits require approval');
await agentAction('agentApply');
expect(b.title === 'Via MCP', 'MCP apply');
await waitUntil(() => !!agentState.plan?.external, 'Waiting for second MCP proposal');
closeModal();
expect(agentState.status === 'Dismissed' && b.title === 'Via MCP', 'Dismiss leaves the board unchanged');
startScan();
await scanPhoto('data:image/jpeg;base64,' + image);
await agentAction('agentPhoto');
await waitUntil(() => !!scan.graph, 'Waiting for external transcription');
expect(!agentState.scan && scan.graph.nodes[0].label === 'Test page', 'One-shot external scan submission');
closeModal();
await useBoard(sample());
expect(!agentState.board, 'Switching boards ends sharing');
// A scan-only share must send the receipt before its final port closes.
startScan();
await scanPhoto('data:image/jpeg;base64,' + image);
await agentAction('agentPhoto');
await waitUntil(() => !!scan.graph, 'Waiting for a photo-only agent');
expect(!agentState.scan && !agentState.board, 'Scan-only access ends on submission');
closeModal();
await new Promise((ok) => setTimeout(ok, 500));
return 'Checks passed';
