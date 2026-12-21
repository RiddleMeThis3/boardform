'use strict';

let measurer = document.createElement('canvas').getContext('2d');
function linesFor(text, width, size, face = font, weight = 600, max = 3) {
  let rows = [];
  do {
    rows = [];
    measurer.font = weight + ' ' + size + 'px ' + face;
    let line = '';
    for (let part of text.trim().split(/\s+/)) {
      if (line && measurer.measureText(line + ' ' + part).width > width) {
        rows.push(line);
        line = '';
      }
      while (measurer.measureText(part).width > width && part.length > 1) {
        let i = 1;
        while (i < part.length && measurer.measureText(part.slice(0, i + 1)).width <= width) i++;
        rows.push(part.slice(0, i));
        part = part.slice(i);
      }
      line += (line ? ' ' : '') + part;
    }
    if (line) rows.push(line);
    if (rows.length <= max || size <= 5) break;
    size -= 0.5;
  } while (true);
  return { rows, size };
}
function titleSVG(doc, edit) {
  if (!doc.showTitle) return '';
  const { rows, size } = linesFor(doc.title || 'Untitled board', 890, doc.guide.title, faceOf(doc), 600, 1);
  const review = doc.photoLayout && doc.photoAnalysis && useOverview(doc.photoAnalysis, doc.photoLayout)
    ? [doc.nodes.some(n => n.label.endsWith(' ?')) && 'labels with ?', doc.edges.some(e => e.dash) && 'dashed links']
        .filter(Boolean).join(' and ')
    : '';
  const hint = review
    ? `<text x="1378" y="76" font-size="17" text-anchor="end" fill="#526576">Check ${review}</text>`
    : '';
  return `${hint}<g ${edit ? 'class="boardname" data-act="rename"' : ''} transform="translate(62 82)"><text fill="${ink}" font-size="${size}" letter-spacing="-.85" font-weight="600">${esc(rows.join(' '))}</text></g>`;
}
function nodeSVG(doc, n, edit = false, selected = false, ports = false) {
  n = { ...typeDefaults(doc, n.role), ...n };
  const guide = doc.guide,
    { shape: s, x, y, scale: k } = n,
    [w, h] = baseSize(n),
    col = paint(doc, n),
    note = s === 'note',
    plain = s === 'text';
  const has = n.showIcon && !!n.icon && !note && !plain;
  const caption = guide.captions && !plain && !note;
  const color = plain ? (luminance(col.stroke) < 0.3 ? col.stroke : ink) : col.text;
  let width =
    w *
    {
      diamond: 0.63,
      circle: 0.755,
      rect: 0.86,
      pill: 0.75,
      hex: 0.7,
      double: 0.8,
      slant: 0.68,
      page: 0.84,
      drum: 0.84,
      note: 0.85,
      text: 0.96,
    }[s];
  const safeHeight = h * ({ diamond: 0.52, circle: 0.64, page: 0.65, drum: 0.56, double: 0.71 }[s] || 0.8);
  let z = has ? Math.min(21, safeHeight * 0.25) : 0,
    extra = has ? z + 5 : 0;
  const face = faceOf(doc),
    weight = n.weight || guide.weight;
  let maxSize = n.fontSize || (note ? 18 : plain ? 26 : guide.label);
  const sub = caption
    ? linesFor(
        col.name.toUpperCase(),
        Math.max(10, width - col.name.length * 0.35),
        Math.min(12, safeHeight * 0.22),
        face,
        500,
        1,
      )
    : null;
  const subH = caption ? sub.size + 5 : 0;
  let title = linesFor(n.label || 'Untitled', width, maxSize, face, weight, s === 'diamond' ? 2 : 3);
  while (title.size > 5 && title.rows.length * title.size * 1.14 + extra + subH > safeHeight)
    title = linesFor(n.label || 'Untitled', width, title.size - 1, face, weight, 5);
  const { rows, size } = title;
  const contentScale = Math.min(1, safeHeight / Math.max(1, rows.length * size * 1.14 + extra + subH));
  let cy =
    -(rows.length * size * 1.14 + extra + subH) / 2 +
    (s === 'page' ? -h * 0.092 : s === 'drum' ? h * 0.056 : 0);
  let icon = has ? artwork(n.icon, color, z, -z / 2, cy) : '';
  const align = n.align || (note ? 'start' : 'middle'),
    tx = align === 'start' ? -width / 2 : align === 'end' ? width / 2 : 0;
  const label = rows
    .map(
      (r, i) =>
        `<text x="${tx}" y="${cy + extra + subH + size * (0.905 + 1.14 * i)}" font-weight="${weight}" font-size="${size}" text-anchor="${align}" fill="${color}" letter-spacing="-.2">${esc(r)}</text>`,
    )
    .join('');
  const subtitle = caption
    ? `<text x="${tx}" y="${cy + extra + sub.size}" fill="${color}" opacity=".78" font-weight="500" text-anchor="${align}" font-size="${sub.size}" letter-spacing=".35" ${sub.rows.length > 1 ? 'textLength="' + width + '" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(sub.rows.join(' '))}</text>`
    : '';
  let marker = '';
  if (edit && hasDetails(n)) {
    const px = w * ({ circle: 0.31, pill: 0.32, diamond: 0.25, hex: 0.35, drum: 0.34 }[s] ?? 0.41),
      py = -h * ({ circle: 0.392, diamond: 0.25, drum: 0.466 }[s] ?? 0.5);
    marker = `<g transform="translate(${px} ${py})" class="bubble" data-details="${n.id}"><rect x="-13" y="-9" width="26" height="18" rx="1.8" fill="white" stroke="${col.stroke}" stroke-width="1.15"/><path d="M-8-3h6M-8 0h6M-8 3h4" stroke="#4e5966" stroke-width="1.25"/><text fill="#414c57" x="5" y="4.2" text-anchor="middle" font-size="11.5" font-weight="500">${n.notes.filter((v) => v.trim()).length || '+'}</text></g>`;
  }
  let select = selected && !ports
    ? `<rect x="${-w / 2 - 4}" y="${-h / 2 - 4}" width="${w + 8}" height="${h + 8}" fill="none" stroke="#527797" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`
    : '';
  let anchors = ports
    ? `<g class="ports">${[
        [w / 2, 0],
        [-w / 2, 0],
        [0, h / 2],
        [0, -h / 2],
      ]
        .map(
          ([a, b], i) =>
            `<g data-port="${n.id}" data-side="${['right', 'left', 'bottom', 'top'][i]}" transform="translate(${a} ${b})"><circle r="15" fill="transparent"/><circle r="5.5" fill="white" stroke="#326390" stroke-width="2.2"/></g>`,
        )
        .join('')}</g>`
    : '';
  return `<g transform="translate(${x} ${y}) scale(${k})" ${edit ? `class="node${selected ? ' selected' : ''}" data-node="${n.id}" tabindex="0" role="button" aria-label="${esc(n.label)}"` : ''}>${select}<g class="bodyShape">${figure(s, col, w, h, n.border ?? guide.outline, n.radius ?? guide.radius, n.outline)}</g><g transform="scale(${contentScale})">${icon}${label}${subtitle}</g>${marker}${anchors}</g>`;
}
function rounded(p, radius) {
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const near = (a, b, r) => a.map((n, i) => n + ((b[i] - n) * r) / (dist(a, b) || 1));
  let d = 'M' + p[0];
  for (let i = 1; i < p.length - 1; i++) {
    let [a, b, c] = p.slice(i - 1, i + 2),
      r = Math.min(radius, dist(a, b) / 2, dist(b, c) / 2);
    d += 'L' + near(b, a, r) + 'Q' + b + ' ' + near(b, c, r);
  }
  return d + 'L' + p.at(-1);
}
function route(e, a, b, bend, doc) {
  let A = bounds(a, doc),
    B = bounds(b, doc);
  function midWidth(node, box) {
    if (node.shape === 'slant') box.w -= Math.min(box.w * 0.14, box.h * 0.26);
  }
  midWidth(a, A);
  midWidth(b, B);
  let dx = b.x - a.x,
    dy = b.y - a.y,
    sign = Math.sign(dx) || 1,
    vsign = Math.sign(dy) || 1;
  let s = [a.x + sign * (A.w / 2 + 2), a.y],
    t = [b.x - sign * (B.w / 2 + 6), b.y],
    p,
    l;
  if (e.route === 'straight') {
    function rim(n, d, h, pad) {
      let { w, h: k } = bounds(n, doc),
        X = Math.abs((2 * d) / w),
        Y = Math.abs((2 * h) / k),
        u = n.shape === 'diamond' ? X + Y : n.shape === 'circle' ? Math.hypot(X, Y) : Math.max(X, Y);
      let f = 1 / (u || 1) + pad / (Math.hypot(d, h) || 1);
      return [n.x + d * f, n.y + h * f];
    }
    s = rim(a, dx, dy, 2);
    t = rim(b, -dx, -dy, 6);
    p = [s, t];
    l = [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2];
  } else if (e.route === 'bottom') {
    let y = Math.min(703, Math.max(a.y + A.h / 2, b.y + B.h / 2) + 46);
    p = [
      [a.x, a.y + A.h / 2 + 2],
      [a.x, y],
      [b.x, y],
      [b.x, b.y + B.h / 2 + 5],
    ];
    l = [(a.x + b.x) / 2, y];
  } else if (e.route === 'back') {
    p = [s, [b.x, s[1]], [b.x, b.y - vsign * (B.h / 2 + 6)]];
    l = [(s[0] + b.x) / 2, s[1]];
  } else if (
    e.route === 'vertical' ||
    (Math.abs(dx) < (A.w + B.w) / 2 + 12 && Math.abs(dy) > Math.abs(dx) * 0.65)
  ) {
    s = [a.x, a.y + vsign * (A.h / 2 + 2)];
    t = [b.x, b.y - vsign * (B.h / 2 + 6)];
    let my = (s[1] + t[1]) / 2;
    p = [s, [s[0], my], [t[0], my], t];
    l = [(s[0] + t[0]) / 2, my];
  } else {
    let mx = (s[0] + t[0]) / 2;
    p = [s, [mx, s[1]], [mx, t[1]], t];
    l = [mx, (s[1] + t[1]) / 2];
  }
  return { points: p, path: rounded(p, bend), l };
}
const lineScale = (a, c) => clamp(Math.min(a.scale, c.scale), 0.45, 1);
function edgeSVG(doc, e, map, edit, selected) {
  let a = map.get(e.from),
    b = map.get(e.to);
  if (!a || !b) return '';
  let { path, l } = map.paths?.get(e.id) || connectionRoute(doc, e, a, b, map),
    c = selected ? '#326390' : '#545f6b',
    stroke = e.weight ?? doc.guide.line;
  const marker = 'url(#arrow' + (selected ? 'Sel' : '') + ')';
  if (e.label && e.route !== 'bottom' && Math.abs(a.y - b.y) < 10) l[1] -= 19;
  let label = '',
    z = lineScale(a, b);
  if (e.label?.trim()) {
    let { rows, size } = linesFor(e.label, 126, 17, faceOf(doc), 500, 2),
      width = Math.max(...rows.map((r) => measurer.measureText(r).width)) + 18,
      h = rows.length * size * 1.18 + 6;
    label = `<g transform="translate(${l}) scale(${z})"><rect x="${-width / 2}" y="${-h / 2}" width="${width}" height="${h}" rx="1" fill="#fff"/>${rows.map((r, i) => `<text text-anchor="middle" y="${-h / 2 + 3 + size * (i * 1.18 + 0.91)}" font-size="${size}" font-weight="500" fill="${c}">${esc(r)}</text>`).join('')}</g>`;
  }
  return `<g ${edit ? `data-edge="${e.id}" class="edge"` : ''}>${edit ? `<path d="${path}" fill="none" stroke="transparent" stroke-width="19"/>` : ''}<path d="${path}" fill="none" stroke="${c}" stroke-width="${stroke * z}" ${dashAttr(e.pattern || (e.dash ? 'dash' : 'solid'), stroke * z)} stroke-linejoin="miter" marker-start="${e.ends === 'both' ? marker : 'none'}" marker-end="${e.ends === 'none' ? 'none' : marker}"/>${label}</g>`;
}
function legendSVG(doc, edit) {
  if (!doc.showKey) return '';
  const items = types.filter((role) => doc.nodes.some((n) => n.role === role));
  if (!items.length) return '';
  const face = faceOf(doc);
  let segments = [];
  measurer.font = '500 17px ' + face;
  for (let role of items) {
    let list = doc.nodes.filter((n) => n.role === role),
      keys = [...new Set(list.map((n) => n.variant))];
    const name = typeName(doc, role),
      w = measurer.measureText(name).width;
    let art = `<g transform="translate(12 0)"><g transform="translate(-13 -13)">${glyph(role, 26)}</g></g><text x="34" y="6" fill="#374555" font-size="17" font-weight="500">${esc(name)}</text>`;
    let end = 34 + w;
    if (
      doc.guide.variants &&
      (keys.length > 1 || keys.some((id) => colorEntry(doc, role, id).name !== swatches[id][0]))
    ) {
      art += `<path d="M${end + 13} -9 V9" stroke="#abb3bb" stroke-width="1"/>`;
      end += 13;
      for (let key of keys) {
        let c = paint(doc, { role, variant: key });
        end += 15;
        art += `<rect x="${end}" y="-7" width="14" height="14" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.2"/><text x="${end + 21}" y="5.5" font-size="16" fill="#4a5562">${esc(c.name)}</text>`;
        end += 21 + measurer.measureText(c.name).width;
      }
    }
    segments.push({ art, width: end });
  }
  const total = segments.reduce((sum, e) => sum + e.width + 38, 0) - 38;
  let lines = [[]],
    lineLen = 0;
  for (let item of segments) {
    if (total > 1490 && lineLen > 0 && lineLen + item.width > total * 0.57 && lines.length === 1) {
      lines.push([]);
      lineLen = 0;
    }
    lines.at(-1).push(item);
    lineLen += item.width + 38;
  }
  const rowWidth = (row) => row.reduce((sum, v) => sum + v.width + 38, 0) - 38;
  let sc = Math.min(1, 1320 / Math.max(...lines.map(rowWidth)));
  return `<g ${edit ? 'data-act="key" class="legend"' : ''} transform="translate(720 ${lines.length > 1 ? 679 : 682}) scale(${sc})">${lines
    .map((row, j) => {
      let p = -rowWidth(row) / 2;
      return row
        .map((item) => {
          const v = `<g transform="translate(${p} ${(j - (lines.length - 1) / 2) * 35})">${item.art}</g>`;
          p += item.width + 38;
          return v;
        })
        .join('');
    })
    .join('')}</g>`;
}
function diagram(doc, edit = false, sel = '', ports = false) {
  const b = doc.guide ? doc : upgradeBoard(copy(doc));
  const { frames, map, nodes, edges } = scene(b);
  prepareLines(b, edges, map);
  const ids = sel instanceof Set ? sel : new Set([sel]);
  let defs = ['', 'Sel']
    .map(
      (s, i) =>
        `<marker id="arrow${s}" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="5.7" markerHeight="5.7" orient="auto-start-reverse"><path d="M0 .6L11 6L0 11.4Z" fill="${i ? '#326390' : '#545f6b'}"/></marker>`,
    )
    .join('');
  return `<defs>${defs}</defs><g font-family="${faceOf(b)}">${titleSVG(b, edit)}${legendSVG({ ...b, nodes }, edit)}${frames.map((f) => frameSVG(b, f, edit, ids, map)).join('')}${edges.map((e) => edgeSVG(b, e, map, edit, ids.has(e.id))).join('')}${nodes.map((n) => nodeSVG(b, n, edit, ids.has(n.id), ports && ids.size < 2)).join('')}</g>`;
}
function svgDoc(b, width = W, height = H) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 720" width="${width}" height="${height}"><rect width="1440" height="720" fill="white"/>${diagram(b)}</svg>`;
}
