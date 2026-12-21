// Exercise the real image and CLI boundary using synthetic pixels and the fixture.
const canvas = document.createElement('canvas');
canvas.width = 2400;
canvas.height = 1200;
startScan();
await scanPhoto(canvas.toDataURL('image/jpeg'));
const context = (suffix) => { $('#photoContext').value = 'Fixture vocabulary ' + suffix; };
const toggle = get('#zoomCheck');
verify(toggle.checked && !get('#zoomOption').hidden, 'Default enabled');
context('ZOOM_RESOLVE');
press('analyzePhoto');
await waitUntil(() => !scan.req, 'two passes');
verify(scan.check?.entries.length === 3 && !scan.visionError, 'Automatic check ' + scan.visionMessage);
verify(scan.result.nodes[1].label === 'Assess' && scan.result.nodes[3].label === 'Evidence' &&
  scan.result.nodes[1].notes[0] === 'Read the top line', 'Change only flagged names');
verify(scan.result.edges[2].from === scan.result.nodes[1].id &&
  scan.result.edges[2].to === scan.result.nodes[3].id, 'Reversed connection');
verify(get('#uncertainCount').hidden && get('[data-act=recheckPhoto]').hidden, 'All clear');
verify(get('#checkReport').textContent.includes('Visible <ink>') && !$('#checkReport ink'), 'Literal evidence');
get('#checkReport').open = true;
get('.checkInk').open = true;
await waitUntil(() => $('.checkInk canvas')?.width, 'cited close-up');
verify($('.checkInk canvas').width < canvas.width, 'Inspect the corresponding crop on demand');
fill('[data-ink="2"] input', 'My edit');
press('undoCheck');
verify(scan.result.nodes[1].label === 'My edit' && scan.graph.nodes[3].uncertain &&
  scan.graph.arrows[2].from === 4 && !scan.check, 'Undo preserves user edits');

toggle.checked = false;
await scanAction('analyzePhoto');
verify(!scan.check && !scan.visionError && scan.graph.nodes[1].uncertain, 'Opt out');
const before = JSON.stringify(scan.graph);
context('ZOOM_FAILURE');
await scanAction('recheckPhoto');
verify(scan.visionError && JSON.stringify(scan.graph) === before &&
  !get('[data-act=generate]').disabled, 'Failure preserves editable first draft');
context('ZOOM_DELAY');
press('recheckPhoto');
verify(scan.checking && get('#visionReview').inert && !get('[data-act=stopVision]').hidden &&
  get('[data-act=generate]').disabled, 'Show preview and Stop while checking');
await new Promise((r) => setTimeout(r, 230));
press('stopVision');
await new Promise((r) => setTimeout(r, 300));
verify(!scan.req && !scan.check && !scan.checking && JSON.stringify(scan.graph) === before &&
  !get('#visionReview').inert, 'Stop preserves the first draft');
context('ZOOM_RESOLVE');
await scanAction('recheckPhoto');
verify(scan.check?.entries.length === 3 && scan.graph.arrows[2].from === 2, 'Manual retry');
await scanAction('undoCheck');
verify(JSON.stringify(scan.graph) === before, 'Round-trip labels, flags, alternatives and links');
toggle.checked = true;
context('NO_FLAGS');
await scanAction('analyzePhoto');
verify(!scan.check && !scan.visionError && get('#uncertainCount').hidden, 'Skip second request when clear');
await scanAction('undoVision');
verify(JSON.stringify(scan.graph) === before, 'Independent draft restoration');

context('ZOOM_UNCLEAR');
await scanAction('recheckPhoto');
verify(scan.check.pending.length === 3 && scan.graph.nodes[3].uncertain &&
  !scan.graph.nodes[3].label, 'A tentative second reading stays out of the graph');
press('inkSuggestion:4');
verify(!scan.graph.nodes[3].uncertain && scan.result.nodes[3].label === 'Evidence',
  'Accept a close-up suggestion explicitly');
toggle.checked = false;
await scanAction('analyzePhoto');

// A missing, stale, ambiguous, duplicate or unsupported answer is never a patch.
const base = scan.graph, plan = checkPlan(base, '');
const result = { id: 2, label: 'Clear', clear: true, evidence: 'Lettering', image: plan.labels[0].images[0] };
const arrow = { ...result, id: 3, from: 2, to: 4, label: 'No', image: plan.arrows[0].images[0] };
for (const bad of [{id:1}, {id:99}, {label:''}, {label:'Unknown'}, {label:'A?'}, {clear:false},
  {clear:'true'}, {evidence:''}, {image:1}, {image:999}]) {
  applyCheck(base, plan, {labels:[{...result,...bad}], arrows:[]});
}
for (const bad of [{id:1}, {from:99}, {to:2}, {from:3,to:1}, {to:3,label:'Yes'}, {image:1}]) {
  applyCheck(base, plan, {labels:[], arrows:[{...arrow,...bad}]});
}
applyCheck(base, plan, {labels:[result,result], arrows:[arrow,arrow]});
let rejected = false;
try { applyCheck(base, plan, {labels:[result]}); } catch { rejected = true; }
verify(rejected && JSON.stringify(base) === before, 'Ignore invalid changes, even on a partial response');
fill('[data-ink="2"] input', 'User label');
fill('[data-wire="2"] [data-arrow-key=label]', 'User link');
const eligible = checkPlan(base, '', scan.edited);
verify(eligible.labels.length === 1 && !eligible.arrows.length, 'Protect typed changes before confirmation');

const shared = readGraph({
  nodes:[{id:1,x:490,y:200}, {id:2,x:510,y:200}, {id:3,x:950,y:800}], arrows:[],
});
const overlapPlan = checkPlan(shared,'');
applyCheck(shared, overlapPlan, {labels:[{...result, image:overlapPlan.labels[2].images[0]}], arrows:[]});
verify(shared.nodes[1].uncertain, 'Unrelated close-up is insufficient');
applyCheck(shared, overlapPlan, {labels:[{...result, image:overlapPlan.labels[0].images[0]}], arrows:[]});
verify(!shared.nodes[1].uncertain, 'Adjacent close-up covers the same label');

const dense = readGraph({
  nodes:Array.from({length:100},(_,i) => ({id:i,x:Math.round(i%10*1000/9),
    y:Math.round(Math.floor(i/10)*1000/9),label:'N',uncertain:true})),
  arrows:[{from:0,to:99,uncertain:true}],
});
const regions = checkPlan(dense, '');
verify(regions.views.length === 12 && regions.arrows[0].images.length >= 4 &&
  regions.views.every(v => v.x>=0 && v.y>=0 && v.x+v.w<=1000 && v.y+v.h<=1000) &&
  regions.labels.every(({id,images}) => {
    const n=dense.nodes[id], v=regions.views[images[0]-2];
    return n.x>=v.x && n.x<=v.x+v.w && n.y>=v.y && n.y<=v.y+v.h;
  }), 'Bounded close-ups include corners and span the long connector');
return report('recheck');
