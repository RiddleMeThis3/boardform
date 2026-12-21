// Generated data only. A crowded system map with one-way and reciprocal
// links, overlapping photo coordinates and two named containers.
const part = (id, x, y, section = '') => ({
  id, label: 'Unit ' + id, x, y, section, notes: ['Field ' + id],
  shape: id === 1 ? 'note' : id === 2 ? 'data' : id % 6 === 0 ? 'store' : 'process',
  uncertain: id === 4, alternatives: id === 4 ? ['Unit IV'] : [],
});
const wire = (from, to, label = '', uncertain = false) => ({ from, to, label, uncertain });
const raw = {
  kind: 'architecture', title: 'System test',
  nodes: Array.from({length: 24}, (_, i) => part(i + 1, 100 + 150 * Math.floor(i / 4),
    200 + 110 * (i % 4), i >= 8 && i < 12 ? 'Processing' : i >= 16 && i < 20 ? 'Delivery' : '')),
  arrows: [wire(2,5), wire(5,2), wire(5,6), wire(6,10), wire(10,11), wire(11,14),
    wire(14,18), wire(16,20), wire(18,14,'verify',true), wire(24,4), wire(11,15)],
};
raw.nodes[1].label = raw.nodes[2].label;
const img = document.createElement('canvas');
img.width = 960; img.height = 480;
startScan();
await scanPhoto(img.toDataURL('image/jpeg'));
reviewReading(raw,'');
displayGraph();
const first = scan.result;
verify(scan.layout === 'auto' && !get('#overviewHint').hidden, 'Automatic overview');
verify(first.nodes.length === 24 && first.frames.length === 2 && first.edges.length === 10,
  'Sections preserve shapes and combine one exact pair');
verify(first.edges[0].ends === 'both' && first.edges[0].from === first.nodes[1].id,
  'Two-way arrow with repeated label');
verify(first.nodes[3].label.endsWith('?') && first.nodes[3].variant === 'sand', 'Review marking');
verify(first.nodes[17].notes.some(n => n.includes('verify')) && first.edges.some(e => e.dash),
  'Tentative caption included in notes');
verify(first.photoAnalysis.arrows[8].label === 'verify' && first.photoAnalysis.nodes[3].label === 'Unit 4',
  'Preserve original reading');
verify(first.nodes.every(n => n.sized && n.scale === 1 && n.fontSize >= 16), 'Legible base style');
function separated(doc) {
  const rects = doc.nodes.map(n => rectBox(n,doc));
  return rects.every((r,i) => r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= W &&
    r.y + r.h <= H && rects.slice(0,i).every(s => r.x >= s.x+s.w || s.x >= r.x+r.w ||
      r.y >= s.y+s.h || s.y >= r.y+r.h));
}
verify(separated(first),'No overlaps');
const { map, edges } = scene(first);
prepareLines(first,edges,map);
const obstacles = routeBoxes(first,map,0);
verify(edges.every(e => validLine(map.paths.get(e.id).points, obstacles.filter(r => r.id !== e.from && r.id !== e.to))),
  'Wires avoid unrelated boxes');
fill('#arrange', 'flow');
verify(!scan.result.frames.length && scan.result.edges.length === 11 && scan.result.edges[8].label === 'verify',
  'Literal flow preserves individual arrows');
fill('#arrange','none');
verify(!scan.result.edges.length, 'Skip arrows');
fill('#arrange','auto');
verify(scan.result.nodes[17].notes.length === 2, 'Reprojection does not duplicate notes');
press('inkFilter');
verify(get('#uncertainCount').getAttribute('aria-pressed') === 'true' &&
  !get('[data-ink="2"]').offsetHeight, 'Review flagged only');
press('inkAlt:4-0');
verify(scan.result.nodes[3].label === 'Unit IV' && scan.result.nodes[3].variant !== 'sand',
  'Confirmed alternative clears marker');
press('inkCheck:8');
verify(get('#uncertainCount').hidden && get('[data-ink="2"]').offsetHeight > 0 &&
  scan.result.edges.some(e => e.label === 'verify' && !e.dash), 'Last item restores all and caption');
press('inkGroup:9');
fill('[data-ink="9"] [data-ink-key="section"]','Delivery');
verify(scan.result.nodes[8].parent === scan.result.nodes[16].parent, 'Reassign section');
fill('#arrange','overview');
await scanAction('generate');
await flushEdits();
const saved = validate(await readBoard(b.id));
verify(saved.photoLayout === 'overview' && saved.frames.length === 2 &&
  saved.nodes[8].parent === saved.nodes[16].parent && saved.photoAnalysis.nodes[8].section === 'Delivery',
  'Save and import section membership');
startScan(true);
verify(scan.layout === 'overview' && scan.result.frames.length === 2,'Reopen source');
closeModal();
const legacy = readGraph({title:'Short flow',nodes:[part(1,0,0),part(2,0,0)],arrows:[wire(1,2)]});
verify(!useOverview(legacy,'auto') && !graphDraft(legacy,'Short','auto').nodes[0].sized,'Simple flow');
const large = readGraph({title:'Stack',nodes:Array.from({length:54},(_,i)=>part(i+1,500,500)),arrows:[]});
const dense = graphDraft(large,'Stack','auto');
verify(separated(dense) && dense.nodes.every(n => n.height >= 35), 'Dense single-column source');
const custom = { guide:newGuide(), style:'mono' };
custom.guide.types.step.initial = 'sage';
const styled = graphDraft(readGraph(raw),'Custom','auto',custom);
verify(styled.style === 'mono' && styled.nodes[2].variant === 'sage', 'Saved style respected');
const crowded = readGraph({
  title:'Channels', kind:'architecture',
  nodes:Array.from({length:55},(_,i)=>({
    ...part(i+1, i*973%929, i*449%970, 'Block ' + Math.floor(i/4)),shape:'process'
  })),
  arrows:Array.from({length:75},(_,i)=>wire(i%55+1,(i*719+8)%55+1))
});
const packed = graphDraft(crowded,'Channels','auto');
verify(separated(packed),'Crowded groups have separate boxes');
const packedScene = scene(packed);
prepareLines(packed, packedScene.edges, packedScene.map);
const boxes = routeBoxes(packed,packedScene.map,0);
verify(packedScene.edges.every(e => validLine(packedScene.map.paths.get(e.id).points,
  boxes.filter(r => r.id !== e.from && r.id !== e.to))), 'Narrow channels keep links outside shapes');
return report('overview');
