'use strict';
// The source graph stays intact. Only the projection on the canvas is grouped,
// so changing the layout or a review decision never requires a second request.
function useOverview(g, layout) {
  return layout === 'overview' || (layout === 'auto' &&
    (g.kind === 'architecture' || g.nodes.some(n => n.section) || g.nodes.length > 16));
}

function overviewBlocks(graph, map) {
  const groups = new Map();
  for (const t of graph.nodes) {
    const key = t.section || t.id;
    if (!groups.has(key)) groups.set(key, { name: t.section, items: [] });
    groups.get(key).items.push({ ...t, node: map.get(t.id) });
  }
  const blocks = [...groups.values()];
  for (const b of blocks) {
    if (b.name && b.items.length === 1) {
      b.items[0].node.notes.unshift(b.name);
      b.name = '';
    }
    const mean = key => b.items.reduce((sum, n) => sum + n[key], 0) / b.items.length;
    b.x = mean('x');
    b.y = b.items.length === 1 && b.items[0].shape === 'note' ? 0 : mean('y');
    // Subdivide very large sections internally instead of creating a tall stack.
    const spread = key => Math.max(...b.items.map(t => t[key])) - Math.min(...b.items.map(t => t[key]));
    const wide = b.items.length >= 3 && spread('x') > .7 * spread('y');
    b.cols = Math.max(wide ? 2 : 1, b.items.length <= 6 ? 1 : Math.min(8, Math.ceil(Math.sqrt(b.items.length * .7))));
    b.rows = Math.ceil(b.items.length / b.cols);
    b.load = b.rows + (b.name ? 0.55 : 0);
    b.items.sort((a, c) => a.y - c.y || a.x - c.x);
    if (b.cols > 1) {
      const items = [];
      for (let i = 0; i < b.items.length; i += b.cols)
        items.push(...b.items.slice(i, i + b.cols).sort((a, c) => a.x - c.x));
      b.items = items;
    }
  }
  return blocks.sort((a, c) => a.x - c.x || a.y - c.y);
}

// For each possible column count, find balanced breaks in photo order.
// The extra term keeps items written at the same x coordinate together.
function overviewColumns(blocks, count) {
  const target = blocks.reduce((s, b) => s + b.load, 0) / count;
  let prev = [{ cost: 0, columns: [] }];
  for (let col = 1; col <= count; col++) {
    const next = [];
    for (let end = col; end <= blocks.length - count + col; end++) {
      let load = 0;
      for (let i = end - 1; i >= col - 1; i--) {
        load += blocks[i].load;
        if (!prev[i]) continue;
        const spread = (blocks[end - 1].x - blocks[i].x) / 100;
        const split = i ? Math.max(0, 55 - blocks[i].x + blocks[i - 1].x) * .25 : 0;
        const cost = prev[i].cost + (load - target) ** 2 + spread ** 2 * 1.4 + split;
        if (!next[end] || cost < next[end].cost) {
          next[end] = { cost, columns: [...prev[i].columns, blocks.slice(i, end)] };
        }
      }
    }
    prev = next;
  }
  return prev[blocks.length].columns.map(list => list.sort((a, c) => a.y - c.y));
}

function overviewPlan(doc, columns) {
  const top = doc.showTitle ? 112 : 36, bottom = doc.showKey ? 651 : 684;
  const weights = columns.map(col => Math.max(...col.map(b => b.cols)));
  const unit = (W - 64) / weights.reduce((s, w) => s + w, 0);
  if (unit < 94) return { cost: Infinity };
  const slots = new Map(), sections = [];
  let left = 32, cost = 0;
  for (const [i, col] of columns.entries()) {
    const width = weights[i] * unit;
    cost += (weights[i] - 1) * col.filter(b => b.cols === 1).length;
    const headers = col.filter(b => b.name).length * 44;
    const rows = col.reduce((s, b) => s + b.rows, 0);
    const pitch = (bottom - top - headers) / rows;
    // Reserve the editor's minimum frame dimensions even in very dense scans.
    if (pitch < 20) cost += 100000;
    if (pitch < 40) cost += 1000 * (40 - pitch);
    if (pitch < 14) return { cost: Infinity };
    let y = top;
    for (const block of col) {
      const header = block.name ? 44 : 0;
      const step = width / block.cols;
      if (block.name && (width < 156 || pitch * block.rows + header < 76)) cost += 100000;
      if (block.load >= 3 && block.cols === 1 && pitch > 105) cost += 5;
      if (header) sections.push({
        block, x: left + 9, y, w: width - 18, h: pitch * block.rows + header - 4,
      });
      y += header;
      for (const [j, item] of block.items.entries()) {
        const n = item.node;
        const x = left + (j % block.cols + .5) * step;
        const cy = y + (Math.floor(j / block.cols) + .5) * pitch;
        const w = Math.min(step - 46, n.role === 'store' ? 180 : 240);
        const h = Math.min(pitch - Math.min(36, pitch * .39),
          n.role === 'store' || n.role === 'decision' ? 90 : 70);
        // At Letter scale, 18 drawing units give about 9 points of printed type.
        const narrow = Math.max(0, 182 - w);
        const short = Math.max(0, 60 - h);
        cost += narrow * narrow / 200 + short * short / 26;
        if (n.label.length > 14 && h < 54) cost += (54 - h) * .55;
        slots.set(n.id, { x, y: cy, width: w, height: h });
      }
      y += pitch * block.rows;
    }
    left += width;
  }
  for (const e of doc.edges) {
    const a = slots.get(e.from), c = slots.get(e.to);
    const dx = Math.abs(a.x - c.x), dy = Math.abs(a.y - c.y);
    cost += (dx + dy) / 210 + (dx && dy > 24 ? 1 : 0);
  }
  return { slots, sections, cost };
}

// Only exact reciprocal readings can be represented by a two-headed line.
// Preserve different captions and review states as independent connections.
function combineDirections(edges) {
  const pairs = new Map(), kept = [];
  for (const e of edges) {
    const key = (a, b) => JSON.stringify([a, b, e.label, e.dash]);
    const reverse = pairs.get(key(e.to, e.from));
    if (reverse) {
      reverse.ends = 'both';
      pairs.delete(key(e.to, e.from));
    } else {
      kept.push(e);
      pairs.set(key(e.from, e.to), e);
    }
  }
  return kept;
}

function arrangeOverview(doc, graph, map, base) {
  const blocks = overviewBlocks(graph, map);
  doc.edges = combineDirections(doc.edges);
  if (base) {
    Object.assign(doc.guide, { label: 20, outline: 1.6, line: 1.7, variants: false });
    doc.guide.types.step.name = 'Component';
    doc.guide.types.data.name = 'Interface';
    doc.guide.types.store.name = 'Data store';
  }
  const links = new Map();
  for (const e of doc.edges)
    for (const id of [e.from, e.to]) links.set(id, (links.get(id) || 0) + 1);
  for (const item of graph.nodes) {
    const n = map.get(item.id);
    if (item.uncertain && !n.label.endsWith('?') && n.label.length <= 178) n.label += ' ?';
    if (base)
      n.variant = item.uncertain ? 'sand' :
        ({ store: 'stone', data: 'slate', note: 'stone' }[n.role] || (links.get(n.id) >= 5 ? 'slate' : 'paper'));
  }
  let best;
  const limit = Math.min(8, blocks.length);
  for (let count = 1; count <= limit; count++) {
    const plan = overviewPlan(doc, overviewColumns(blocks, count));
    if (!best || plan.cost < best.cost) best = plan;
  }
  if (!best?.slots) return tidy(doc, true);
  for (let n of doc.nodes) {
    Object.assign(n, best.slots.get(n.id), { sized: true });
    if (base) {
      const area = { diamond: .63, slant: .68, drum: .84, circle: .75 }[n.shape] || .84;
      const max = n.role === 'note' ? 18 : doc.guide.label;
      n.fontSize = linesFor(n.label, n.width * area, max, faceOf(doc), doc.guide.weight, 1).size;
      // Allow a second line rather than shrinking an entire phrase.
      if (n.fontSize < 16) n.fontSize = max;
    }
  }
  for (const [i, s] of best.sections.entries()) {
    const f = frame('section', s.block.name, s.x, s.y, s.w, s.h);
    f.tone = ['slate', 'sage', 'stone'][i % 3];
    for (const item of s.block.items) item.node.parent = f.id;
    doc.frames.push(f);
  }
  const byID = new Map(doc.nodes.map(n => [n.id, n]));
  for (const e of doc.edges) {
    // Uncertain callouts belong in editable notes. The source review retains
    // the exact label and restores it on the wire when its direction is confirmed.
    if (e.dash && e.label) {
      if (e.label !== '?') {
        const from = byID.get(e.from);
        if (from.notes.length >= 120) continue;
        from.notes.push((e.ends === 'both' ? '↔ ' : '→ ') + byID.get(e.to).label + ' · ' + e.label);
      }
      e.label = '';
    }
  }
  routeOverview(doc);
}

function overviewSummary(doc) {
  const notes = doc.nodes.reduce((s, n) => s + n.notes.length, 0);
  const count = doc.edges.filter(e => e.dash).length;
  const parts = [[doc.frames.length, 'section'], [notes, 'note'], [count, 'dashed link']];
  const text = parts.filter(([n]) => n).map(([n, unit]) => n + ' ' + unit + (n === 1 ? '' : 's')).join(' · ');
  const small = $$('#draftPreview .bodyShape + g text').some(el => +el.getAttribute('font-size') < 16);
  return (text || 'System overview') + (small ? ' · Small labels on Letter. Try poster printing.' : '');
}

// Give each wire its own port. Compare the paths after routing, including
// shared stretches of line that would obscure arrowheads.
function routeOverview(doc) {
  const { map } = scene(doc);
  const tracks = [], used = new Map(), obstacles = routeBoxes(doc, map, 1);
  map.obstacles = new Map();
  const length = e => travel([map.get(e.from).x, map.get(e.from).y], [map.get(e.to).x, map.get(e.to).y]);
  for (const e of [...doc.edges].sort((a,c) => length(a) - length(c))) {
    const a = map.get(e.from), b = map.get(e.to);
    const x = b.x - a.x, y = b.y - a.y;
    const h = x > 0 ? 'right' : 'left', v = y > 0 ? 'bottom' : 'top';
    const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
    const pairs = [];
    if (x) pairs.push([h, opposite[h]]);
    if (y) pairs.push([v, opposite[v]]);
    if (x && y) pairs.push([h, opposite[v]], [v, opposite[h]]);
    if (Math.abs(y) > 150) pairs.push(['left','left'], ['right','right']);
    if (Math.abs(x) > 350) pairs.push(['top','top'], ['bottom','bottom']);
    const port = (n, side, toward) => {
      const key = n.id + side, taken = used.get(key) || [];
      const first = toward < 0 ? 23 : 77;
      const at = [50, first, 100 - first, 36, 64, 15, 85].find(k => !taken.includes(k)) ?? 50;
      return { key, at, penalty: taken.length * 25 };
    };
    const others = obstacles.filter(o => o.id !== a.id && o.id !== b.id);
    let best;
    for (const [s,t] of pairs) {
      const p = port(a, s, sideVector[s][0] ? y : x), q = port(b, t, sideVector[t][0] ? -y : -x);
      const choice = { startSide: s, endSide: t, startAt: p.at, endAt: q.at };
      const points = intelligentRoute({ ...e, ...choice }, a, b, doc, map).points;
      if (!points) continue;
      const segments = points.slice(1).map((pt,i) => [points[i], pt]);
      const clear = validLine(points, others);
      let score = (clear ? 0 : 100000) + p.penalty + q.penalty + segments.length * 20;
      for (const [u,w] of segments) {
        score += travel(u,w);
        for (const [r,l] of tracks) {
          const overlap = k => Math.min(Math.max(u[k],w[k]), Math.max(r[k],l[k])) -
            Math.max(Math.min(u[k],w[k]), Math.min(r[k],l[k]));
          if (overlap(0) >= 0 && overlap(1) >= 0) score += 12 + 4 * (overlap(0) + overlap(1));
        }
      }
      if (!best || score < best.score) best = { choice, score, segments, ports: [p,q] };
      if (doc.edges.length > 75 && clear) break;
    }
    if (!best) continue;
    Object.assign(e, best.choice);
    tracks.push(...best.segments);
    for (const p of best.ports) used.set(p.key, [...(used.get(p.key) || []), p.at]);
  }
}
