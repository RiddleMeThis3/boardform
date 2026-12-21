await ready;
const n = b.nodes[0], size = bounds(n, b), e = b.edges[0];
if (b.title !== 'Size check' || n.label !== 'Proof' || n.notes[0] !== 'Check marks' ||
    n.role !== 'terminal' || n.variant !== 'sage' || n.fontSize * n.scale !== 25 ||
    size.w !== 300 || size.h !== 160 || n.scale !== 0.5 ||
    e.weight * lineScale(n, b.nodes[1]) !== 3.2 || e.pattern !== 'dot' || e.from !== n.id) {
  throw Error('Edits did not survive app relaunch');
}
return 'reopen passed';
