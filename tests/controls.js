const shape = (n) => get('[data-node="' + n.id + '"]', board);
const tap = (n, opts = {}) => {
  point(shape(n), 'down', n.x, n.y, opts);
  point(view, 'up', n.x, n.y, opts);
};
const near = (x, y) => Math.abs(x - y) < 0.05;
function accessibleToolbar() {
  for (const el of $$('#bar button, #tools button, #bottom button')) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    verify(r.left >= 0 && r.right <= innerWidth && (el.disabled || el.contains(top)), 'Unreachable ' + el.dataset.act);
    verify(el.ariaLabel || el.innerText.trim(), 'Missing label for ' + el.dataset.act);
  }
  verify($('#status').offsetWidth > 0, 'Hidden save status');
}
const fixture = blank('Controls');
fixture.nodes = [node('One', 'step', 220, 198, '', ['A', 'B']), node('Two', 'step', 615, 390),
  node('Three', 'step', 1110, 495)];
await useBoard(fixture);
const item = (i = 0) => b.nodes[i];
const wire = () => b.edges[0];
const first = () => item().id;
shape(item()).dispatchEvent(new MouseEvent('click', { bubbles:true }));
verify(selected === first(), 'Accessibility activation');
keys(' ', shape(item(1)));
verify(selected === item(1).id, 'Space activation');
tap(item());
accessibleToolbar();
press('zoom');
press('fitSelection', fly);
verify(zoom > 1, 'Fit selection menu');
keys('0');
press('deselect', panel);
verify(panel.hidden && !selected, 'Close inspector');
get('.legend', board).dispatchEvent(new MouseEvent('click', {bubbles:true}));
verify(modal === 'guide', 'Legend opens styles');
press('close');
tap(item());
number('width', 252);
number('scale', 125);
number('fontSize', 24);
config('weight', '700');
config('align', 'end');
config('outline', 'dash');
number('radius', 9);
number('border', 3);
press('tone:clay', panel);
verify(near(bounds(item(), b).w, 315) && item().weight === 700 && item().align === 'end' &&
  item().outline === 'dash' && near(item().border * item().scale, 3) &&
  near(item().radius * item().scale, 9) && near(item().fontSize * item().scale, 24), 'Typography');
press('copyStyle', panel);
tap(item(1));
press('pasteStyle', panel);
verify(item(1).weight === 700 && near(item(1).fontSize, 24) && near(item(1).border, 3) &&
  item(1).variant === 'clay' && bounds(item(1), b).w === 200,
  'Paste style resized its target');
tap(item());
press('reset', panel);
verify(near(bounds(item(), b).w, 315) && !item().weight, 'Reset style reset size');
press('resetSize', panel);
verify(near(bounds(item(), b).w, 200), 'Reset size');
press('connect', $('#tools'));
tap(item());
tap(item(1));
verify(wire()?.id === selected && tool === 'select', 'Two-click connect');
config('route', 'straight');
config('pattern', 'dot');
config('ends', 'both');
press('tidy');
verify(wire().route === 'straight' && wire().pattern === 'dot', 'Layout lost direct route');
press('undo');
press('connect', $('#tools'));
tap(item());
tap(item(1));
verify(selected === wire().id && tool === 'select' && b.edges.length === 1, 'Duplicate link trapped in Connect');
tap(item());
const bulletAt = (i) => get('[data-bullet="' + i + '"]', panel);
bulletAt(0).focus();
bulletAt(0).setSelectionRange(1, 1);
keys('Enter', bulletAt(0));
verify(item().notes.join('|') === 'A||B', 'Return inserted point out of order');
keys('Backspace', document.activeElement);
verify(item().notes.join('|') === 'A|B', 'Backspace kept empty point');
press('duplicate', panel);
press('undo');
verify(selected === first() && b.nodes.length === 3, 'Undo duplicate lost selection');
press('settings', $('#bottom'));
get('#grid').click();
await command('applySettings');
verify((await sideRead('workspace'))?.aids.grid === false, 'Dot grid setting forgotten');

// Inspector and detail dialogs share point editing but Cancel must discard drafts.
press('redo');
verify(b.nodes.length === 4 && selected === item(3).id, 'Redo duplicate selection');
press('remove', panel);
press('undo');
verify(selected === item(3).id, 'Undo delete selection');
press('redo');
tap(item());
press('bullet', panel);
fill('[data-bullet="2"]', 'Third');
press('cut:1', panel);
verify(item().notes.join('|') === 'A|Third', 'Remove middle note');
press('info:' + first(), panel);
press('editInfo:' + first());
fill('#infoPoints textarea', 'Discard');
press('close', dialog);
verify(item().notes[0] === 'A', 'Cancel detail edits');
const badge = get('[data-details]', shape(item()));
point(badge, 'down', 0, 0);
press('editInfo:' + first());
fill('#infoText', 'Review packet');
fill('#references', 'Drawing manual\nhttps://example.com/');
get('[data-dep="' + item(1).id + '"]').click();
press('bullet');
fill('#infoPoints [data-bullet="2"]', 'Filed');
press('applyInfo');
verify(item().notes[2] === 'Filed' && dependents(item(1))[0] === item() &&
  appendDetails(item()).includes('Drawing manual'), 'Save points, dependencies and references');
press('info:' + first(), panel);
press('jump:' + item(1).id);
verify(!modal && selected === item(1).id, 'Follow dependency');
tap(item());
for (const tone of variantIds) {
  press('tone:' + tone, panel);
  verify(item().variant === tone && get('[data-act="tone:' + tone + '"]', panel).ariaPressed === 'true', tone);
}
for (const icon of symbols) {
  press('symbol', panel);
  press('icon:' + icon, fly);
  verify(item().icon === icon && item().showIcon === !!icon, 'Symbol ' + icon);
}
for (const k of roleKeys) {
  fill('#shapeType', k);
  verify(item().shape === roles[k].shape && item().notes[0] === 'A', 'Change type ' + k);
}
fill('#shapeType', 'step');
number('x', 225);
number('y', 198);
keys('ArrowRight', document.body, { shiftKey: true });
keys('ArrowDown');
verify(item().x === 235 && item().y === 199, 'Position and nudge');
press('link', panel);
tap(item(2));
verify(b.edges.length === 2 && getEdge(selected).to === item(2).id, 'Connect from inspector');
press('remove', panel);
point(get('[data-edge]', board), 'down', 510, 380);
fill('#label', 'Approved');
for (const mode of ['vertical', 'back', 'bottom', 'straight', 'auto']) {
  config('route', mode);
  verify(wire().route === mode && !!panel.querySelector('[data-value=trunk]') ===
    ['auto', 'vertical'].includes(mode), 'Route ' + mode);
}
for (const k of ['none', 'arrow', 'both']) {
  config('ends', k);
  verify(wire().ends === k, 'Arrowheads ' + k);
}
for (const k of Object.keys(patterns)) {
  config('pattern', k);
  verify(wire().pattern === k, 'Pattern ' + k);
}
config('to', item(2).id);
config('from', item(1).id);
number('weight', 4);
number('bend', 14);
number('trunk', 34);
config('startSide', 'top');
config('endSide', 'left');
number('startAt', 30);
number('endAt', 45);
press('reverse', panel);
verify(wire().label === 'Approved' && wire().to === item(1).id && wire().from === item(2).id &&
  wire().trunk === 66 && wire().weight === 4 && wire().bend === 14 &&
  wire().startSide === 'left' && wire().endSide === 'top' && wire().startAt === 45 &&
  wire().endAt === 30 && !board.innerHTML.includes('NaN'), 'Reverse with custom attachments');
config('route', 'bottom');
press('reset', panel);
verify(wire().route === 'auto' && !wire().weight && !wire().trunk && wire().label === 'Approved', 'Reset line');
press('remove', panel);
const port = get('[data-side=right]', shape(item()));
point(port, 'down', 335, 199);
point(view, 'move', 400, 202);
verify(!!$('#temp'), 'Port preview');
point(view, 'up', item(1).x, item(1).y);
verify(wire()?.from === first() && wire().to === item(1).id && wire().startSide === 'right', 'Port drag');
tap(item());
tap(item(1), { shiftKey: true });
verify(multi.size === 2 && get('[data-act="arrange:x"]', panel).disabled, 'Two-item selection');
tap(item(2), { shiftKey: true });
for (const [k, axis, offset] of [
  ['left','x',0], ['center','x',0.5], ['right','x',1],
  ['top','y',0], ['middle','y',0.5], ['bottom','y',1], ['x','x'], ['y','y'],
]) {
  press('arrange:' + k, panel);
  const boxes = b.nodes.map((n) => rectBox(n)).sort((a, c) => a[axis] - c[axis]);
  const size = axis === 'x' ? 'w' : 'h';
  const values = boxes.map(t => t[axis] + t[size] * (offset || 0));
  verify(offset == null ? near(values[1] - values[0] - boxes[0][size], values[2] - values[1] - boxes[1][size])
    : values.every(v => near(v, values[0])), 'Align ' + k);
  press('undo');
}
const beforeMove = item().x;
point(shape(item()), 'down', item().x, item().y);
point(view, 'move', item().x + 40, item().y + 20, { altKey:true });
point(view, 'up', 0, 0);
verify(multi.size === 3 && Math.abs(item().x - beforeMove - 40) < 3 && near(item(1).x - item().x, 380), 'Multi drag');
press('undo');
press('wrap:process', panel);
verify(byFrame(selected)?.kind === 'process' && b.nodes.every(t => t.parent === selected), 'Wrap process');
fill('#label', 'Development');
config('kind', 'section');
config('tone', 'sand');
number('x', 12);
number('y', 67);
number('w', 1260);
number('h', 525);
const parentID = selected;
const parentFrame = () => byFrame(parentID);
verify(parentFrame().w === 1260 && parentFrame().x === 12 && parentFrame().tone === 'sand' &&
  parentFrame().kind === 'section' && parentFrame().label === 'Development', 'Frame properties');
const frameEnd = parentFrame().x + parentFrame().w;
point(get('[data-stretch]', board), 'down', frameEnd, 592);
point(view, 'move', frameEnd + 40, 620);
point(view, 'up', frameEnd + 40, 620);
verify(Math.abs(parentFrame().w - 1300) < 4, 'Frame resize');
press('fitFrame', panel);
press('wrap:group', panel);
verify(parentFrame().parent === selected, 'Nest group');
$('#label').blur();
verify(await editSelection('copy'), 'Copy a nested selection');
const copyID = selected;
verify(await editSelection('cut') && !b.frames.length && !b.nodes.length, 'Cut group and contents');
press('undo');
verify(selected === copyID && b.nodes.length === 3, 'Undo group cut');
verify(await editSelection('paste') && b.frames.length === 4 && b.nodes.length === 6 &&
  b.edges.length === 2 && b.edges[1].from === item(3).id && item(3).depends[0] === item(4).id &&
  descendant(item(3), selected) && selected !== copyID, 'Paste group, dependencies, links and children');
press('undo');
press('fold:' + selected, panel);
verify(scene(b).nodes.length === 0, 'Fold nested shapes');
press('layers');
press('outline', fly);
press('jump:' + first());
verify(selected === first() && scene(b).nodes.length === 3, 'Reveal in outline');
const outer = parentFrame().parent;
config('parent', outer);
verify(item().parent === outer, 'Move to another container');
config('parent', parentID);
point(get('[data-fold="' + outer + '"]', board), 'down', 0, 0);
keys('l');
press('outline', fly);
press('unfold');
verify(scene(b).nodes.length === 3, 'Expand all');
press('unpack', panel);
verify(!parentFrame().parent && b.frames.length === 1, 'Unpack retains children');
press('tidy');
verify(b.nodes.every(n => inside(parentFrame(), n.x, n.y)), 'Layout inside section');
for (const kind of Object.keys(frameNames)) {
  press('layers');
  press('putFrame:' + kind, fly);
  point(board, 'down', 1050, 495);
  point(view, 'move', 1290, 599);
  point(view, 'up', 1290, 599);
  verify(byFrame(selected)?.kind === kind, 'Draw ' + kind);
  press('undo');
}
press('layers');
press('lanes', fly);
fill('#rows', 'First\nSecond\nThird');
press('stackLanes');
verify(b.frames.filter(f => f.kind === 'lane').length === 3, 'Create lanes');
press('undo');
for (const id of ['rulers','measure','snap','guides','inches']) {
  const prev = aids[id];
  press('aids');
  press('aid:' + id, fly);
  verify(aids[id] !== prev, 'Precision ' + id);
}
verify(!$('#rulers').hidden && $('#rulers').textContent.includes('″'), 'Inch rulers');
keys('r');
for (const z of [50,75,100,150,200,300]) {
  press('zoom');
  press('z:' + z, fly);
  verify(near(zoom, z / 100), 'Zoom ' + z);
}
press('fit');
press('plus');
verify(zoom > 1, 'Zoom in');
press('minus');
verify(near(zoom, 1), 'Zoom out');
press('hand');
point(view, 'down', 300, 225);
point(view, 'move', 560, 305);
point(view, 'up', 560, 305);
verify(pan[0] > 50 && pan[1] > 10, 'Pan');
press('select');
keys('0');
keys('f');
verify(document.body.classList.contains('focus') && panel.hidden, 'Enter focus');
nativeMenu('all');
verify(panel.hidden, 'Select All leaked through focus');
keys('Escape');
press('help', $('#bottom'));
verify(modal === 'help' && $('#space').inert, 'Shortcut sheet');
keys('Escape');
await useBoard(blank('Toolbox'));
verify(await editSelection('paste') && b.nodes.length === 3 && b.frames.length === 2 &&
  descendant(item(), selected) && b.edges.length === 1, 'Paste on another board');
keys('z', document.body, { metaKey:true });
verify(!b.nodes.length && !b.frames.length, 'Undo paste');
await bridge('copySelection', { id:uid() });
verify(!await editSelection('paste') && !b.nodes.length, 'Other clipboard data takes priority');
for (const [i, k] of roleKeys.entries()) {
  if (types.includes(k)) {
    press('shape', $('#tools'));
    press('add:' + k, fly);
  } else press(k, $('#tools'));
  point(board, 'down', 200 + (i % 4) * 333, 180 + Math.floor(i / 4) * 172);
  verify(getNode(selected)?.role === k && document.activeElement === $('#label'), 'Place ' + k);
  verify(!await editSelection('copy'), 'Text field keeps native copy');
  fill('#label', 'Tool ' + i);
}
verify(b.nodes.length === roleKeys.length && !board.innerHTML.includes('NaN'), 'All tools placed');
await flushEdits();
return report('controls');
