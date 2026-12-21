'use strict';

// Clipboard snapshots contain only the selection and its internal connections.
// Every paste, including into a different board, gets fresh IDs.
let clipboardSelection;
function selectedItems() {
  const f = byFrame(selected);
  const frames = f ? [f, ...b.frames.filter(t => descendant(t, f.id))] : [];
  const nodes = f ? b.nodes.filter(t => descendant(t, f.id)) : selection();
  if (!frames.length && !nodes.length) return null;
  const ids = new Set(nodes.map(n => n.id));
  const edges = b.edges.filter(e => ids.has(e.from) && ids.has(e.to));
  return copy({ id: uid(), board: b.id, nodes, frames, edges });
}
function pasteItems(clip) {
  const { nodes, frames, edges } = copy(clip);
  if (nodes.length + b.nodes.length > 240 || edges.length + b.edges.length > 600 ||
      frames.length + b.frames.length > 160) return toast('This selection would exceed the board size limit.');
  const items = [...frames, ...nodes];
  const ids = new Map(items.map(t => [t.id, uid()]));
  const local = clip.board === b.id;
  for (const t of items) {
    t.id = ids.get(t.id);
    t.parent = ids.get(t.parent) || (local && byFrame(t.parent) && !hiddenBy(t) ? t.parent : '');
  }
  for (const n of nodes) {
    n.depends = (n.depends || []).map(id => ids.get(id) || (local && getNode(id)?.id)).filter(Boolean);
    if (n.linked === b.id) delete n.linked;
    keep(n, b);
  }
  for (const e of edges) Object.assign(e, { id: uid(), from: ids.get(e.from), to: ids.get(e.to) });
  const boxes = items.map(t => ({ t, ...rectBox(t), ox: t.x, oy: t.y }));
  const box = spanBox(boxes);
  const offset = (lo, len, max, step) => max - lo - len >= lo ? step : -step;
  // A cut can paste back in place. Repeated pastes step away from the original.
  const occupied = [...b.nodes, ...b.frames];
  const overlap = () => occupied.some(t => t.x === items[0].x && t.y === items[0].y);
  for (let i = 1; overlap() && i <= 12; i++) {
    translateFrame(boxes, offset(box.x, box.w, W, i * 36), offset(box.y, box.h, H, i * 38));
    nodes.forEach(n => keep(n, b));
  }
  record();
  b.frames.push(...frames);
  b.nodes.push(...nodes);
  b.edges.push(...edges);
  changed();
  if (frames.length) choose(frames[0].id);
  else selectGroup(nodes.map(n => n.id));
}
function duplicate() {
  const clip = selectedItems();
  if (clip) pasteItems(clip);
}
async function editSelection(command) {
  if (!b || modal || drag || document.body.classList.contains('focus') ||
      document.activeElement.matches('textarea,input:not([type=range])') ||
      !window.getSelection().isCollapsed) return false;
  const current = revision;
  const unchanged = () => current === revision && !drag && !modal &&
    !document.body.classList.contains('focus');
  try {
    if (command === 'paste') {
      const clip = clipboardSelection;
      if (!clip || !(await bridge('hasSelection', { id: clip.id }))) return false;
      if (unchanged()) pasteItems(clip);
    } else {
      const clip = selectedItems();
      if (!clip) return false;
      if (!(await bridge('copySelection', { id: clip.id }))) throw Error('Copy failed');
      clipboardSelection = clip;
      if (command === 'cut' && unchanged())
        removeItems(new Set([...clip.nodes, ...clip.frames].map(t => t.id)));
      else toast('Selection copied');
    }
  } catch (err) {
    toast(err.message || String(err));
  }
  return true;
}
