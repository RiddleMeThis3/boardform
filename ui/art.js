'use strict';
const ink = '#222a34';
// Older files store mnemonic keys. If an icon is enabled, draw it using the
// same single-weight symbol set as the rest of the app.
const drawings = {
  bulb: 'Lightbulb',
  lens: 'Search',
  pen: 'Pencil',
  code: 'CodeXml',
  fork: 'GitBranch',
  cycle: 'RefreshCw',
  rocket: 'Rocket',
  tasks: 'ListChecks',
};
const symbols = [
  '',
  ...Object.keys(drawings),
  'Target',
  'Star',
  'Flag',
  'Heart',
  'Zap',
  'Calendar',
  'Clock',
  'Users',
  'MessageCircle',
  'Box',
  'Mail',
  'Database',
  'Server',
  'Globe',
  'Package',
  'ChartNoAxesCombined',
  'Gauge',
  'Laptop',
  'Smartphone',
  'Bookmark',
  'KeyRound',
  'Cloud',
  'ShieldCheck',
  'Folder',
  'Kanban',
  'Bell',
  'ShoppingCart',
  'Truck',
  'Megaphone',
  'GitBranch',
  'Pin',
  'Image',
  'Settings2',
  'ListChecks',
  'Printer',
  'FileText',
  'Check',
];
function artwork(key, color = ink, z = 24, x = 0, y = 0) {
  if (!key || !symbols.includes(key)) return '';
  return `<svg x="${x}" y="${y}" width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[drawings[key] || key]}</svg>`;
}
function figure(s, colors, w, h, sw = 1.8, radius = 2, pattern = 'solid') {
  const { fill, stroke } = colors,
    a = w / 2,
    b = h / 2,
    cut = Math.min(w * 0.14, h * 0.26);
  const attr = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="miter" ${dashAttr(pattern, sw)}`;
  if (s === 'circle') return `<ellipse cx="0" cy="0" rx="${a}" ry="${b}" ${attr}/>`;
  if (s === 'diamond') return `<path d="M0 ${-b}L${a} 0 0 ${b} ${-a} 0Z" ${attr}/>`;
  if (s === 'hex')
    return `<path d="M${-a + cut} ${-b}H${a - cut}L${a} 0 ${a - cut} ${b}H${-a + cut}L${-a} 0Z" ${attr}/>`;
  if (s === 'slant') return `<path d="M${-a + cut} ${-b}H${a}L${a - cut} ${b}H${-a}Z" ${attr}/>`;
  if (s === 'page')
    return `<path d="M${-a} ${-b}H${a}V${b * 0.82}C${a * 0.4} ${b * 0.29} ${-a * 0.36} ${b * 1.34} ${-a} ${b * 0.82}Z" ${attr}/>`;
  if (s === 'drum') {
    const v = h * 0.118;
    return `<path d="M${-a} ${-b + v}a${a} ${v} 0 0 1 ${w} 0 V${b - v}a${a} ${v} 0 0 1 ${-w} 0Z" ${attr}/><path d="M${-a} ${-b + v}a${a} ${v} 0 0 0 ${w} 0" fill="none" stroke="${colors.text === '#ffffff' ? '#ffffff' : stroke}" stroke-width="${sw}"/>`;
  }
  if (s === 'text') return `<rect x="${-a}" y="${-b}" width="${w}" height="${h}" fill="transparent"/>`;
  if (s === 'note')
    return `<rect x="${-a}" y="${-b}" width="${w}" height="${h}" fill="${fill === '#ffffff' ? '#f2f3f4' : fill}"/><path d="M${-a} ${-b}v${h}" stroke="${stroke}" stroke-width="${sw + 1}"/>`;
  let outer = `<rect x="${-a}" y="${-b}" width="${w}" height="${h}" rx="${s === 'pill' ? b : radius}" ${attr}/>`;
  if (s === 'double') {
    let k = Math.min(w, h) * 0.068;
    outer += `<rect x="${-a + k}" y="${-b + k}" width="${w - 2 * k}" height="${h - 2 * k}" rx="${Math.max(0, radius - k)}" stroke="${colors.text || stroke}" stroke-opacity=".72" stroke-width="${sw * 0.7}" fill="none"/>`;
  }
  return outer;
}
function dashAttr(pattern, width) {
  return pattern === 'dash'
    ? `stroke-dasharray="${width * 4} ${width * 2.7}"`
    : pattern === 'dot'
      ? `stroke-dasharray="${width * 0.25} ${width * 2.6}" stroke-linecap="round"`
      : '';
}
const keyPaint = { fill: '#fff', stroke: '#495767', text: '#495767' };
function glyph(role, z = 24, colors = keyPaint) {
  const s = roles[role].shape,
    [w, h] = sizes[s],
    k = 20 / Math.max(w, h);
  if (s === 'text') return ic('Type', z);
  if (s === 'note') return ic('StickyNote', z);
  if (s === 'double')
    return `<svg width="${z}" height="${z}" viewBox="-12 -12 24 24"><rect x="-10" y="-5.5" width="20" height="11" stroke="${colors.stroke}" stroke-width="1.2" fill="${colors.fill}"/><rect x="-7.6" y="-3.1" width="15.2" height="6.2" fill="none" stroke="${colors.text}" stroke-width="1"/></svg>`;
  return `<svg width="${z}" height="${z}" viewBox="-12 -12 24 24"><g transform="scale(${k})">${figure(s, colors, w, h, 1.4 / k)}</g></svg>`;
}
