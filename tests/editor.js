await ready;
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
const near = (v, expected, tolerance = 0.01) => Math.abs(v - expected) < tolerance;
const control = (key) => panel.querySelector('[data-value="' + key + '"]');
const type = (el, value) => {
  el.focus();
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const enter = (el) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
function pointer(el, kind, x, y, keys = {}) {
  el.dispatchEvent(new PointerEvent('pointer' + kind, {
    bubbles: true, cancelable: true, pointerId: 42, clientX: x, clientY: y, ...keys,
  }));
}
function resizeBy(corner, x, y, keys = {}, cancel = false) {
  const handle = overlay.querySelector('[data-resize="' + corner + '"]');
  const rect = handle.getBoundingClientRect();
  const a = rect.left + rect.width / 2, c = rect.top + rect.height / 2;
  check(!overlay.hidden && document.elementFromPoint(a, c) === handle, 'Corner not reachable ' + corner);
  pointer(handle, 'down', a, c, keys);
  for (const f of [0.3, 0.75, 1]) pointer(view, 'move', a + x * unit * f, c + y * unit * f, keys);
  check(!overlay.querySelector('output').hidden, 'Missing dimensions during drag');
  pointer(view, cancel ? 'cancel' : 'up', a + x * unit, c + y * unit, keys);
  check(!drag, 'Pointer capture did not finish');
}
const boardTest = blank('Size check');
const first = node('Review', 'step', 480, 300, '', ['Review notes']);
const last = node('Approve?', 'decision', 920, 330);
boardTest.nodes = [first, last];
boardTest.edges = [edge(first, last, 'Ready')];
await useBoard(boardTest);
const current = () => b.nodes[0];
const size = () => bounds(current(), b);
choose(first.id);
check(!overlay.hidden && overlay.querySelectorAll('[data-resize]').length === 4, 'Selected corners');
for (const width of [2, 26, 260]) type(control('width'), width);
enter(control('width'));
check(size().w === 260 && past.length === 1, 'Width + Return should be one edit');
await flushEdits();
check((await readBoard(b.id)).nodes[0].width === 260, 'Return + save');
stepHistory(false);
check(size().w === 200 && selected === first.id, 'Undo without losing selection');
stepHistory(true);
check(size().w === 260, 'Redo size');
type(control('height'), 116);
choose(last.id);
check(size().h === 116, 'Click-away silently discarded an edit');
choose(first.id);
type(control('scale'), 50);
finishField();
check(size().w === 130 && +control('height').value === 58, 'Final displayed bounds');
type(control('width'), 180);
finishField();
check(size().w === 180 && current().scale === 0.5, 'Width on an already scaled shape');
type($('#size'), 125);
finishField();
check(near(size().w, 450) && +control('scale').value === 125, 'Scale slider');
await action('resetSize');
const firstHit = () => board.querySelector('[data-node]');
pointer(firstHit(), 'down', 350, 300);
pointer(view, 'up', 350, 300);
pointer(view, 'down', 350, 300);
check(document.activeElement === $('#label'), 'Double click should select the label across a redraw');
$('#label').blur();
const initial = rectBox(current());
const routeBefore = board.querySelector('.edge path').getAttribute('d');
const count = past.length;
resizeBy('se', 50, 22.5);
check(near(size().w, 250, 3) && near(rectBox(current()).x, initial.x), 'Anchored corner');
check(past.length === count + 1 && board.querySelector('.edge path').getAttribute('d') !== routeBefore,
  'Drag is one undo step and updates connectors');
stepHistory(false);
resizeBy('nw', -50, -22.5, {}, true);
check(size().w === 200 && future.length === 1, 'Canceled corner drag must preserve Redo');
resizeBy('ne', 48, 0, { shiftKey: true });
check(near(size().w, 248, 3) && near(size().h, 90), 'Shift stretches one axis');
stepHistory(false);
zoomBy(1.25);
resizeBy('sw', -25, 11.25, { altKey: true });
check(near(size().w, 250, 4) && near(current().x, 480) && near(current().y, 300), 'Centered resize at zoom');
stepHistory(false);
zoomSelection();
check(zoom > 1.25 && !overlay.hidden, 'Zoom to selection');
fit();
selectGroup(b.nodes.map((n) => n.id));
const original = measureSelection();
resizeBy('se', -original.w / 5, -original.h / 5);
check(near(measureSelection().w / original.w, 0.8) && near(+control('scale').value, 80, 1),
  'Group handles and percentage agree');
check(near((b.nodes[1].x - current().x) / 440, 0.8) && near(current().scale, b.nodes[1].scale),
  'Relative spacing and sizes');
stepHistory(false);
type(control('scale'), 60);
finishField();
check(near(size().w, 120) && near(b.nodes[1].scale, 0.6), 'Multi-select percent');
stepHistory(false);
await action('wrap:group');
const f = byFrame(selected);
check(f?.kind === 'group', 'Group created');
resizeBy('se', -f.w / 5, -f.h / 5);
check(near(current().scale, 0.8) && current().parent === f.id, 'Group scales contents');
stepHistory(false);
stepHistory(false);
check(!b.frames.length, 'Undo grouping');
choose(first.id);
type(control('scale'), 50);
finishField();
const ctx = boardContext();
check(ctx.shapes[0].width === 100 && ctx.shapes[0].height === 45, 'Agent sees effective dimensions');
const proposal = planChanges({
  revision, summary: 'Resize and organize',
  operations: [{ op: 'size', id: first.id, width: 300, height: 160 }, { op: 'arrange' }],
});
check(size().w === 100, 'Agent preview modified board');
check(bounds(proposal.doc.nodes[0], proposal.doc).w === 300, 'Agent sizing applied twice');
openAgent(proposal);
await agentAction('agentApply');
check(size().w === 300 && size().h === 160, 'Apply and Auto layout respect size');
choose(first.id);
type($('#shapeType'), 'terminal');
check(current().role === 'terminal' && size().w === 300, 'Type preserves explicit dimensions');
await action('tone:sage');
type(control('fontSize'), 25);
finishField();
type(panel.querySelector('[data-bullet]'), 'Check marks');
choose(b.edges[0].id);
type(control('weight'), 3.2);
type(panel.querySelector('[data-config=pattern]'), 'dot');
check(near(b.edges[0].weight * lineScale(current(), b.nodes[1]), 3.2) && b.edges[0].pattern === 'dot', 'Connector edits');
choose(first.id);
type($('#label'), 'Draft');
const pending = persist();
type($('#label'), 'Proof');
await pending;
check(edited, 'Older save must not mark a later edit saved');
check(await flushEdits(), 'Final flush');
check((await readBoard(b.id)).nodes[0].label === 'Proof', 'Latest edit reaches disk');
const imported = validate(copy(b));
check(bounds(imported.nodes[0], imported).w === 300 && imported.nodes[0].fontSize * imported.nodes[0].scale === 25,
  'Scaled override survived editable export');
const svg = svgDoc(b);
check(svg.includes('Proof') && !svg.includes('data-resize') && !svg.includes('data-port'),
  'Clean exported geometry');
printDialog();
check(pages[0].includes('Proof') && !pages[0].includes('data-resize'), 'Clean print preview');
await printAction('pdf');
return 'editor passed';
