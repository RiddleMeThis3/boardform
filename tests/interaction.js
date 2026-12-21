await ready;
const failures = [];
let checks = 0;
function verify(ok, what) {
  checks++;
  if (!ok) failures.push(what);
}
const get = (selector, root = document) => {
  const el = root.querySelector(selector);
  if (!el) throw Error('Missing ' + selector + ' in ' + (modal || tool) + ' after ' + failures.join(', '));
  return el;
};
function press(id, root = modal ? dialog : document) {
  const el = get('[data-act="' + id + '"]', root);
  if (el.disabled) throw Error('Disabled ' + id);
  el.click();
}
function fill(selector, value, root = modal ? dialog : panel) {
  const t = get(selector, root);
  t.focus();
  t.value = value;
  t.dispatchEvent(new Event('input', { bubbles: true }));
  if (t.isConnected) t.dispatchEvent(new Event('change', { bubbles: true }));
  t.blur();
}
function keys(key, target = document.body, mods = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...mods }));
}
function point(target, kind, x, y, opts = {}) {
  const r = board.getBoundingClientRect();
  target.dispatchEvent(new PointerEvent('pointer' + kind, {
    bubbles: true, cancelable: true, pointerId: 19,
    clientX: r.left + x * unit, clientY: r.top + y * unit, ...opts,
  }));
}
const config = (key, value) => fill('[data-config="' + key + '"]', value);
const number = (key, value) => fill('[data-value="' + key + '"]', value);
const waitUntil = async (condition, why) => {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 20));
  if (!condition()) throw Error('Timeout ' + why + ' — ' + $('#toast').textContent);
};
function command(id) {
  const el = get('[data-act="' + id + '"]', !fly.hidden ? fly : modal ? dialog : document);
  if (el.disabled) throw Error('Disabled ' + id);
  return action(id, el);
}

function report(suite) {
  if (failures.length) throw Error(failures.join(' / '));
  return suite + ' passed (' + checks + ' checks)';
}
