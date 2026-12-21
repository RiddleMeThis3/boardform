'use strict';
// Orthogonal router. Try a shared elbow first, then search only the channels
// through the two endpoints and the edges of padded obstacles.
const sideVector = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const shifted = (p, v, by) => [p[0] + v[0] * by, p[1] + v[1] * by];
const travel = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
function portPoint(n, side, doc, pad = 0, at = 50) {
  const { w, h } = bounds(n, doc),
    v = sideVector[side],
    q = (at - 50) / 50,
    d = Math.abs(q);
  const horiz = !!v[0],
    cut = Math.min(w * 0.14, h * 0.26);
  let depth = horiz ? w / 2 : h / 2,
    offset = (horiz ? h / 2 : w / 2) * q;
  if (n.shape === 'circle') depth *= Math.sqrt(1 - d * d);
  if (n.shape === 'diamond') depth *= 1 - d;
  if (n.shape === 'hex') {
    if (horiz) depth -= cut * d;
    else offset = (w / 2 - cut) * q;
  }
  if (n.shape === 'slant') {
    if (horiz) depth -= (cut * (1 + q * v[0])) / 2;
    else offset = ((w - cut) * q) / 2 - (cut * v[1]) / 2;
  }
  if (n.shape === 'pill') {
    const r = Math.min(w, h) / 2,
      gap = Math.max(0, Math.abs(offset) - (horiz ? h / 2 : w / 2) + r);
    depth -= r - Math.sqrt(Math.max(0, r * r - gap * gap));
  }
  if (n.shape === 'drum' && !horiz) depth -= h * 0.118 * (1 - Math.sqrt(1 - q * q));
  if (n.shape === 'page' && side === 'bottom') {
    // Evaluate the cubic lower edge, which runs from the right to the left.
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 15; i++) {
      const t = (lo + hi) / 2,
        r = 1 - t;
      if (r * r * r + 1.2 * r * r * t - 1.08 * r * t * t - t * t * t > q) lo = t;
      else hi = t;
    }
    const t = (lo + hi) / 2,
      r = 1 - t;
    depth *= 0.82 * r * r * r + 0.87 * r * r * t + 4.02 * r * t * t + 0.82 * t * t * t;
  }
  const base = horiz ? [n.x, n.y + offset] : [n.x + offset, n.y];
  return shifted(base, v, depth + pad);
}
function simplifyPath(points) {
  const out = [];
  for (let p of points) {
    if (out.length && !travel(p, out.at(-1))) continue;
    if (out.length >= 2) {
      const a = out.at(-2),
        c = out.at(-1);
      if (
        ((a[0] === c[0] && c[0] === p[0]) || (a[1] === c[1] && c[1] === p[1])) &&
        travel(a, c) + travel(c, p) <= travel(a, p) + 0.01
      )
        out.pop();
    }
    out.push(p);
  }
  return out;
}
function clearRun(a, c, boxes) {
  const x = Math.min(a[0], c[0]),
    y = Math.min(a[1], c[1]),
    r = Math.max(a[0], c[0]),
    d = Math.max(a[1], c[1]);
  for (const box of boxes)
    if (x < box.r - 0.001 && r > box.x + 0.001 && y < box.d - 0.001 && d > box.y + 0.001) return false;
  return true;
}
function validLine(p, boxes) {
  return p.every((q, i) => !i || clearRun(p[i - 1], q, boxes));
}
function searchChannels(start, end, boxes) {
  const coords = (a, k, l, max) =>
    [
      ...new Set([
        start[a],
        end[a],
        ...boxes.flatMap((o) => [o[k], o[l]]).filter((t) => t >= 3 && t <= max - 3),
      ]),
    ].sort((a, b) => a - b);
  const xs = coords(0, 'x', 'r', W),
    ys = coords(1, 'y', 'd', H),
    queue = [],
    seen = new Map();
  function push(i, j, dir, prev) {
    const p = [xs[i], ys[j]],
      key = (i * ys.length + j) * 3 + dir;
    const cost = prev ? prev.cost + travel(p, prev.p) + (prev.dir && dir !== prev.dir ? 27 : 0) : 0;
    if ((seen.get(key) ?? Infinity) <= cost || (prev && !clearRun(prev.p, p, boxes))) return;
    seen.set(key, cost);
    const next = { i, j, prev, p, dir, cost, key, score: cost + travel(p, end) };
    let a = 0,
      c = queue.length;
    while (a < c) {
      const mid = (a + c) >> 1;
      if (queue[mid].score < next.score) c = mid;
      else a = mid + 1;
    }
    queue.splice(a, 0, next);
  }
  push(xs.indexOf(start[0]), ys.indexOf(start[1]), 0, null);
  let budget = 4500;
  while (queue.length && --budget) {
    let t = queue.pop();
    if (seen.get(t.key) !== t.cost) continue;
    if (!travel(t.p, end)) {
      let p = [];
      for (; t; t = t.prev) p.push(t.p);
      return p.reverse();
    }
    const { i, j } = t;
    if (i) push(i - 1, j, 1, t);
    if (i + 1 < xs.length) push(i + 1, j, 1, t);
    if (j) push(i, j - 1, 2, t);
    if (j + 1 < ys.length) push(i, j + 1, 2, t);
  }
}
function routeBoxes(doc, map, pad) {
  return [...map.values()].map((n) => {
    const { x, y, w, h } = rectBox(n, doc);
    return { id: n.id, x: x - pad, y: y - pad, r: x + w + pad, d: y + h + pad };
  });
}
function pathLabel(path) {
  const lengths = path.slice(1).map((p, i) => travel(path[i], p));
  let best = 0;
  for (let i = 1; i < lengths.length; i++) if (lengths[i] > lengths[best]) best = i;
  const a = path[best],
    c = path[best + 1] || a;
  return [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
}
function intelligentRoute(e, a, c, doc, map) {
  const dx = c.x - a.x,
    dy = c.y - a.y,
    A = bounds(a, doc),
    B = bounds(c, doc);
  const vert =
    e.route === 'vertical' || (Math.abs(dx) < (A.w + B.w) / 2 + 15 && Math.abs(dy) > Math.abs(dx) * 0.55);
  const from =
    e.startSide in sideVector ? e.startSide : vert ? (dy < 0 ? 'top' : 'bottom') : dx < 0 ? 'left' : 'right';
  const to =
    e.endSide in sideVector ? e.endSide : vert ? (dy < 0 ? 'bottom' : 'top') : dx < 0 ? 'right' : 'left';
  const s = portPoint(a, from, doc, e.ends === 'both' ? 5 : 2, e.startAt),
    t = portPoint(c, to, doc, e.ends === 'none' ? 2 : 5, e.endAt);
  const src = sideVector[from],
    dst = sideVector[to],
    bend = e.bend ?? doc.guide.bend;
  if (e.route === 'straight') return { points: [s, t], path: rounded([s, t], 0), l: pathLabel([s, t]) };
  const pad = clamp(bend + 6, 10, 19),
    u = shifted(s, src, pad + 2),
    v = shifted(t, dst, pad + 2);
  const boxes = map.obstacles?.get(pad) || routeBoxes(doc, map, pad);
  map.obstacles?.set(pad, boxes);
  const others = boxes.filter((o) => o.id !== a.id && o.id !== c.id);
  const f = (e.trunk ?? 50) / 100;
  let mx = u[0] + (v[0] - u[0]) * f,
    my = u[1] + (v[1] - u[1]) * f;
  // Share a split when outgoing branches have the same port but different spans.
  if (
    !e.trunk &&
    e.route === 'auto' &&
    !e.startAt &&
    !e.endAt &&
    !sideVector[e.startSide] &&
    !sideVector[e.endSide]
  ) {
    const siblings = map.branches?.get(e.from) || [];
    const axis = vert ? 1 : 0,
      sign = src[axis];
    let reach = (v[axis] - u[axis]) * sign;
    for (let other of siblings) {
      if (other === e) continue;
      let n = map.get(other.to),
        box = bounds(n, doc);
      let vertical =
        Math.abs(n.x - a.x) < (A.w + box.w) / 2 + 15 && Math.abs(n.y - a.y) > Math.abs(n.x - a.x) * 0.55;
      if (vertical !== vert) continue;
      let distance = (portPoint(n, to, doc, 5 + pad + 2)[axis] - u[axis]) * sign;
      if (distance > 10) reach = Math.min(reach, distance);
    }
    if (vert) my = u[1] + sign * reach * f;
    else mx = u[0] + sign * reach * f;
  }
  const plan =
    src[0] && dst[0]
      ? [u, [mx, u[1]], [mx, v[1]], v]
      : src[1] && dst[1]
        ? [u, [u[0], my], [v[0], my], v]
        : [u, src[0] ? [v[0], u[1]] : [u[0], v[1]], v];
  let middle = plan;
  if (!validLine(plan, boxes)) {
    // A short clear gap between facing ports needs no extra lead-in.
    if (
      (s[0] === t[0] || s[1] === t[1]) &&
      src[0] === -dst[0] &&
      src[1] === -dst[1] &&
      dx * src[0] + dy * src[1] > 0 &&
      clearRun(s, t, others)
    )
      middle = [];
    else {
      middle = searchChannels(u, v, boxes);
      // On dense boards full-size gutters may overlap. Try a tighter channel
      // before falling back to a path that could pass through another shape.
      if (!middle) {
        const tight = map.obstacles?.get(2) || routeBoxes(doc, map, 2);
        map.obstacles?.set(2, tight);
        middle = searchChannels(shifted(s, src, 3), shifted(t, dst, 3), tight) || plan;
      }
    }
  }
  const p = simplifyPath([s, ...middle, t]);
  if (p.length < 2) return { path: 'M' + s, l: s };
  return { points: p, path: rounded(p, bend), l: pathLabel(p) };
}
function connectionRoute(doc, e, a, c, map) {
  if (
    e.route === 'auto' ||
    e.route === 'vertical' ||
    (e.route === 'straight' && (e.startSide in sideVector || e.endSide in sideVector || e.startAt || e.endAt))
  )
    return intelligentRoute(e, a, c, doc, map);
  return route(e, a, c, e.bend ?? doc.guide.bend, doc);
}

// Route once per render, recording space taken by connectors where they pass
// through a frame header. Prefer its left margin unless another gap fits better.
function prepareLines(doc, edges, map) {
  const paths = new Map();
  map.obstacles = new Map();
  map.branches = new Map();
  for (let e of edges)
    if (
      e.route === 'auto' &&
      !e.trunk &&
      !e.startAt &&
      !e.endAt &&
      !sideVector[e.startSide] &&
      !sideVector[e.endSide]
    ) {
      if (!map.branches.has(e.from)) map.branches.set(e.from, []);
      map.branches.get(e.from).push(e);
    }
  for (let e of edges)
    paths.set(e.id, { ...connectionRoute(doc, e, map.get(e.from), map.get(e.to), map), label: e.label });
  map.paths = paths;
}
function headingArea(f, map) {
  const left = f.x + 14,
    right = f.x + f.w - 36;
  let ranges = [[left, right]];
  const avoid = (a, c) => {
    ranges = ranges.flatMap(([l, r]) =>
      a >= r || c <= l
        ? [[l, r]]
        : [
            [l, a],
            [c, r],
          ].filter(([x, y]) => y - x >= 28),
    );
  };
  for (let route of map.paths.values()) {
    const pts = route.points || [];
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i],
        [a, c] = pts[i - 1];
      if (Math.min(y, c) > f.y + 34 || Math.max(y, c) < f.y) continue;
      avoid(Math.min(x, a) - 12, Math.max(x, a) + 12);
    }
    const [x, y] = route.l;
    if (route.label && y > f.y - 10 && y < f.y + 43) avoid(x - 44, x + 44);
  }
  return ranges.sort((a, c) => c[1] - c[0] - (a[1] - a[0]))[0] || [left, right];
}
