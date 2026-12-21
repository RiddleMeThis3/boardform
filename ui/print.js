'use strict';
const cleanName = () =>
  b.title
    .replace(/[/\\:*?"<>|]/g, '-')
    .trim()
    .slice(0, 76) || 'Boardform';
const fileURL = (f) =>
  new Promise((ok, no) => {
    let r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(Error('Unable to read file'));
    r.readAsDataURL(f);
  });
async function exportFile(mode) {
  let blob,
    name = cleanName() + '.' + mode;
  if (mode === 'json')
    blob = new Blob([JSON.stringify({ ...b, format: 'Boardform-4' }, null, 2)], { type: 'application/json' });
  else {
    let svg = svgDoc(b, 4800, 2400);
    blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    if (mode === 'png') {
      const img = new Image();
      img.src = await fileURL(blob);
      await img.decode();
      let c = document.createElement('canvas');
      c.width = 4800;
      c.height = 2400;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
      if (!blob) throw Error('PNG conversion failed. Try SVG.');
    }
  }
  if (native) {
    const saved = await bridge('export', { name, data: (await fileURL(blob)).split(',')[1] });
    if (saved) toast('Saved ' + name);
  } else {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }
}
const papers = {
  letter: [792, 612, 'US Letter · 11 × 8.5 in'],
  a4: [842, 595, 'A4 · 297 × 210 mm'],
  tabloid: [1224, 792, 'Tabloid · 17 × 11 in'],
  a3: [1191, 842, 'A3 · 420 × 297 mm'],
};
let pages = [],
  pageNo = 0,
  printW,
  printH;
function printDialog() {
  pageNo = 0;
  openModal(
    'print',
    'Print diagram',
    `<div class="printGrid"><div class="printPreview"><div id="sheet"></div><div class="row">${btn('prev', 'ChevronLeft', 'Previous page')}<span class="sub" id="count"></span>${btn('next', 'ChevronRight', 'Next page')}</div></div>
 <div class="printControls"><h3>${esc(b.title)}</h3><p class="sub" style="margin-top:4px">Landscape · 2:1 diagram</p>
 <label for="printMode" class="field">Print colors</label><select id="printMode">${styleOptions()}</select>
 <label for="paper" class="field">Paper</label><select id="paper">${Object.entries(papers)
   .map(([k, p]) => opt(k, p[2], 'letter'))
   .join('')}</select>
 <label for="tiles" class="field">Layout</label><select id="tiles"><option value="1">Fit on one sheet</option><option value="2">Poster · 2 × 2 sheets</option><option value="3">Poster · 3 × 3 sheets</option><option value="4">Poster · 4 × 4 sheets</option></select>
 <p class="sub" id="measure" style="margin-top:8px"></p>
 <label class="check"><input type="checkbox" id="notes" ${b.nodes.some(hasDetails) ? '' : 'disabled'}> Append notes & references</label>
 <label class="check"><input type="checkbox" id="key" ${b.showKey ? 'checked' : ''}> Include shape key</label>
 <label class="check"><input type="checkbox" id="printCaptions" ${b.guide.captions ? 'checked' : ''}> Label variations in shapes</label>
 ${sheetFields()}<p class="sub" id="printHint"></p></div></div>
 <div class="actions">${native ? act('pdf', 'Save PDF', 'Download', 'line') : ''}${act('send', native ? 'Print…' : 'Print or save PDF', 'Printer', 'primary')}</div>`,
    true,
  );
  $$('#dialog select,#dialog input').forEach((t) => (t.onchange = buildPages));
  $$('#sheetFields input').forEach((t) => (t.oninput = buildPages));
  buildPages();
}
function buildPages() {
  let [w, h] = papers[$('#paper').value],
    n = +$('#tiles').value;
  printW = w;
  printH = h;
  pages = [];
  const m = currentSheet(),
    room = h - (m.enabled ? 69 : 0);
  $('#sheetFields').hidden = !m.enabled;
  const save = $('#dialog [data-act=saveSheet]');
  save.hidden = !m.enabled && !b.sheet?.enabled;
  save.innerHTML = ic('Save') + (m.enabled ? 'Save to board' : 'Keep title block off');
  const bw = Math.min(w - 66, (room - 66) * 2),
    bh = bw / 2,
    x = (w - bw) / 2,
    y = (room - bh) / 2;
  const doc = {
      ...b,
      guide: { ...b.guide, captions: $('#printCaptions').checked },
      style: $('#printMode').value,
      showKey: $('#key').checked,
    },
    face = faceOf(doc);
  const start = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${face}" fill="${ink}"><rect width="${w}" height="${h}" fill="white"/>`;
  let art = diagram(doc);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s =
        start +
        `<svg x="${x}" y="${y}" width="${bw}" height="${bh}" viewBox="${(W * i) / n} ${(H * j) / n} ${W / n} ${H / n}" overflow="hidden">${art}</svg>`;
      if (n > 1) {
        for (let col = 0; col < 2; col++)
          for (let row = 0; row < 2; row++)
            s += `<path transform="translate(${x + col * bw} ${y + row * bh}) scale(${col ? 1 : -1} ${row ? 1 : -1})" d="M2 0h9M0 2v9" stroke="#778195" stroke-width=".65"/>`;
        s += `<text x="${x}" y="${room - 25}" font-size="10" fill="#637187">Row ${j + 1} · Column ${i + 1}   /   ${n} × ${n}</text>`;
      }
      if (m.enabled) s += sheetBlock(doc, m, w, h, j * n + i + 1, n * n);
      pages.push(s + '</svg>');
    }
  if ($('#notes').checked) {
    const col = (w - 110) / 2;
    let s = '',
      cy = 96,
      c = 0,
      cx = 42;
    function nextColumn() {
      if (s && cx === 42) {
        cx = w / 2 + 13;
        cy = 96;
        return;
      }
      if (s) pages.push(s + '</svg>');
      cx = 42;
      cy = 96;
      s =
        start +
        `<text x="42" y="49" font-size="20" font-weight="700">Diagram notes</text><text x="${w - 42}" y="48" font-size="11" text-anchor="end" fill="#657180">${esc(b.title.slice(0, 58))} · ${++c}</text><path d="M42 64H${w - 42}" stroke="#dde2eb"/>`;
    }
    for (let n of b.nodes) {
      let bullets = appendDetails(n)
        .filter((x) => x.trim())
        .map((t) => linesFor(t, col - 32, 12.5, face, 400, 300).rows);
      if (!bullets.length) continue;
      let tone = paint(doc, n);
      let title = linesFor(
        n.label + (tone.name !== swatches[n.variant][0] || doc.guide.captions ? ' · ' + tone.name : ''),
        col - 33,
        15,
        face,
        600,
        2,
      );
      let total = title.rows.length * 19 + 6 + bullets.reduce((v, r) => v + 18 * r.length + 4, 0);
      function heading() {
        s += `<g transform="translate(${cx} ${cy - 15})">${glyph(n.role, 19, tone)}</g>`;
        for (let line of title.rows) {
          s += `<text x="${cx + 25}" y="${cy}" font-size="${title.size}" font-weight="600">${esc(line)}</text>`;
          cy += 19;
        }
        cy += 6;
      }
      if (!s || cy + Math.min(total, h - 140) > h - 40) nextColumn();
      heading();
      for (let rows of bullets) {
        rows.forEach((line, i) => {
          if (cy > h - 40) {
            nextColumn();
            heading();
          }
          s +=
            `<text x="${cx + 26}" y="${cy}" font-size="12.5" fill="#334053">${esc(line)}</text>` +
            (i ? '' : `<circle cx="${cx + 9}" cy="${cy - 4}" r="2.1" fill="#627388"/>`);
          cy += 18;
        });
        cy += 4;
      }
      cy += 15;
    }
    if (s) pages.push(s + '</svg>');
  }
  $('#measure').textContent =
    'Diagram size at 100% · ' + ((bw * n) / 72).toFixed(1) + ' × ' + ((bh * n) / 72).toFixed(1) + ' in';
  $('#printHint').textContent =
    n === 1
      ? 'The photo, grid and editor controls stay off the page.'
      : 'Use matching paper and scale throughout. Trim at the marks, then join in row order.';
  pageNo = Math.min(pageNo, pages.length - 1);
  pagePreview();
}
function pagePreview() {
  $('#sheet').innerHTML = pages[pageNo];
  $('#count').textContent = 'Page ' + (pageNo + 1) + ' of ' + pages.length;
  $('[data-act=prev]').disabled = pageNo === 0;
  $('[data-act=next]').disabled = pageNo === pages.length - 1;
}
async function printAction(actId) {
  if (actId === 'saveSheet') {
    change(() => (b.sheet = currentSheet()));
    buildPages();
    return toast(b.sheet.enabled ? 'Title block saved to this board' : 'Title block turned off for this board');
  }
  if (['next', 'prev'].includes(actId)) {
    pageNo += actId === 'next' ? 1 : -1;
    return pagePreview();
  }
  if (!['send', 'pdf'].includes(actId)) return;
  if (native) {
    const actions = $$('#dialog button');
    actions.forEach((t) => (t.disabled = true));
    try {
      let done = await bridge(actId === 'pdf' ? 'pdf' : 'print', {
        name: cleanName() + '.pdf',
        pages,
        width: printW,
        height: printH,
      });
      if (done && modal === 'print') {
        closeModal();
        toast(actId === 'pdf' ? 'PDF saved' : 'Print job submitted');
      }
    } finally {
      actions.forEach((t) => (t.disabled = false));
      if (modal === 'print') pagePreview();
    }
  } else {
    $('#printRoot').innerHTML =
      `<style>@page{size:${printW}pt ${printH}pt;margin:0}</style>` +
      pages.map((s) => '<div>' + s + '</div>').join('');
    window.print();
  }
}
function nativeMenu(a) {
  const active = document.activeElement;
  if (a === 'all' && active.matches('input:not([type=range]),textarea')) return active.select();
  if (['undo', 'redo'].includes(a) && active.matches('input:not([type=number]):not([type=range]),textarea'))
    return document.execCommand(a);
  if (modal) return;
  if (document.body.classList.contains('focus') && ['all', 'undo', 'redo'].includes(a)) return;
  if (a === 'save') return flushEdits();
  run(a);
}
if (native) document.body.classList.add('mac');
const ready = boot().then(() => (window.appReady = true));
