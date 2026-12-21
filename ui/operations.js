'use strict';
// The external MCP tools and both in-app providers use the same model and edit protocol.
// Send a deliberate projection. Exclude source photos, file references, linked boards,
// previous prompts, print metadata, library paths and revision history.
let revision = uid();
function boardContext() {
  const pick = (obj, keys) =>
    Object.fromEntries(
      keys
        .split(' ')
        .filter((k) => obj[k] != null)
        .map((k) => [k, obj[k]]),
    );
  return {
    revision,
    title: b.title,
    theme: themeOf(b),
    canvas: { width: W, height: H },
    selection: multi.size ? [...multi] : selected ? [selected] : [],
    shapes: b.nodes.map((n) => {
      const { w, h } = bounds(n, b);
      return {
        ...pick(n, 'id label role variant x y parent notes details depends'),
        width: +w.toFixed(2),
        height: +h.toFixed(2),
        scale: n.scale,
      };
    }),
    frames: b.frames.map((f) => pick(f, 'id label kind tone x y w h parent collapsed')),
    arrows: b.edges.map((e) => pick(e, 'id from to label pattern dash ends')),
    types: roleKeys.map((role) => ({
      role,
      name: typeName(b, role),
      tones: Object.fromEntries(variantIds.map((v) => [v, colorEntry(b, role, v).name])),
    })),
  };
}
function requireEdit(ok, message) {
  if (!ok) throw Error(message);
}
function planChanges(proposal) {
  requireEdit(proposal?.revision === revision, 'This board changed. Read the current version and try again.');
  const { summary, operations } = proposal;
  requireEdit(
    typeof summary === 'string' &&
      summary.length <= 6000 &&
      Array.isArray(operations) &&
      operations.length <= 500,
    'Invalid response or too many changes.',
  );
  // Work on an isolated copy. No operation is executed against the live document.
  const doc = copy({ ...b, photo: undefined }),
    ids = new Map(),
    log = [];
  const find = (list, id) => list.find((item) => item.id === id);
  const get = (id) => ids.get(id) || id;
  const shape = (id) => find(doc.nodes, get(id)),
    link = (id) => find(doc.edges, get(id)),
    group = (id) => find(doc.frames, get(id));
  const object = (id) => shape(id) || link(id) || group(id);
  const name = (x) => x?.label || 'Untitled';
  const check = (v, values) => requireEdit(values.includes(v), 'Unknown style or shape type.');
  const str = (t, max = 180, empty = false) => {
    requireEdit(
      typeof t === 'string' && t.length <= max && (empty || t.trim()),
      'A label or note is missing or too long.',
    );
    return t.trim();
  };
  function number(i, l, h) {
    requireEdit(Number.isFinite(i) && i >= l && i <= h, 'An item is outside the allowed range.');
    return Math.round(i);
  }
  function add(t, list, item) {
    requireEdit(!object(t.id) && !ids.has(t.id), 'An ID is already in use.');
    ids.set(t.id, item.id);
    list.push(item);
    return item;
  }
  for (const t of operations) {
    requireEdit(t && typeof t.op === 'string', 'Invalid edit.');
    const op = t.op;
    if (!['title', 'theme', 'arrange'].includes(op)) {
      requireEdit(typeof t.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(t.id), 'Invalid item ID.');
      requireEdit(
        object(t.id) || ['shape', 'arrow', 'frame'].includes(op),
        'A referenced item no longer exists.',
      );
    }
    let n = shape(t.id),
      e = link(t.id),
      f = group(t.id),
      item = n || e || f;
    if (['type', 'notes', 'details', 'move', 'size', 'parent', 'depends'].includes(op))
      requireEdit(n, 'Choose a shape for this change.');
    switch (op) {
      case 'title':
        doc.title = str(t.text, 100);
        log.push('Rename board to “' + doc.title + '”');
        break;
      case 'theme':
        check(t.value, ['mono', 'neutral']);
        doc.style = t.value;
        log.push('Use ' + (t.value === 'mono' ? 'monochrome' : 'neutral tones'));
        break;
      case 'shape': {
        check(t.role, roleKeys);
        const label = str(t.label);
        if (n) {
          log.push('Update “' + name(n) + '” to “' + label + '” · ' + roles[t.role].label);
          n.label = label;
          if (n.role !== t.role) setType(doc, n, t.role);
        } else {
          const index = doc.nodes.length;
          add(
            t,
            doc.nodes,
            node(
              label,
              t.role,
              155 + (index % 5) * 280,
              160 + (Math.floor(index / 5) % 3) * 196,
              undefined,
              [],
              doc,
            ),
          );
          log.push('Add ' + roles[t.role].label.toLowerCase() + ' · ' + label);
        }
        break;
      }
      case 'label': {
        const label = str(t.text, e || f ? 80 : 180, !!e);
        log.push('Rename “' + name(item) + '” to “' + label + '”');
        item.label = label;
        break;
      }
      case 'type':
        check(t.role, roleKeys);
        setType(doc, n, t.role);
        log.push(name(n) + ' → ' + roles[t.role].label);
        break;
      case 'tone':
        check(t.value, variantIds);
        requireEdit(n || f, 'Select a shape or frame.');
        if (n) {
          n.variant = t.value;
          delete n.color;
        } else f.tone = t.value;
        log.push(name(item) + ' · ' + t.value);
        break;
      case 'notes':
        requireEdit(Array.isArray(t.items) && t.items.length <= 120, 'Invalid bullet points.');
        n.notes = t.items.map((line) => str(line, 2000));
        log.push('Replace notes for ' + name(n) + ' · ' + (n.notes.join(' • ') || 'clear all'));
        break;
      case 'details':
        n.details = str(t.text, 6000, true);
        log.push(name(n) + ' · ' + (n.details || 'clear details'));
        break;
      case 'depends':
        requireEdit(
          Array.isArray(t.items) &&
            t.items.length <= 240 &&
            t.items.every((id) => shape(id) && shape(id) !== n),
          'Invalid dependency.',
        );
        n.depends = [...new Set(t.items.map(get))];
        log.push(name(n) + ' depends on ' + (n.depends.map((id) => name(shape(id))).join(', ') || 'nothing'));
        break;
      case 'move':
        n.x = number(t.x, 0, W);
        n.y = number(t.y, 0, H);
        keep(n, doc);
        log.push('Move ' + name(n) + ' · ' + n.x + ', ' + n.y);
        break;
      case 'size':
        for (const key of ['width', 'height'])
          setDimension(n, key, number(t[key], ...dimensionRange(n, key)));
        n.sized = true;
        keep(n, doc);
        log.push('Resize ' + name(n) + ' · ' + Math.round(t.width) + ' × ' + Math.round(t.height));
        break;
      case 'frame': {
        check(t.kind, Object.keys(frameNames));
        const label = str(t.label, 80),
          x = number(t.x, 0, W),
          y = number(t.y, 0, H),
          w = number(t.width, 138, W),
          h = number(t.height, 72, H);
        if (!f) f = add(t, doc.frames, frame(t.kind, label, x, y, w, h));
        safeFrame(Object.assign(f, { kind: t.kind, label, x, y, w, h }));
        log.push(frameNames[t.kind] + ' · ' + label);
        break;
      }
      case 'parent':
        requireEdit(t.frame === '' || group(t.frame), 'Unknown parent frame.');
        n.parent = get(t.frame);
        log.push(name(n) + (n.parent ? ' in ' + name(group(n.parent)) + '' : ' outside frames'));
        break;
      case 'collapse':
        requireEdit(f && typeof t.value === 'boolean', 'Invalid frame.');
        f.collapsed = t.value;
        log.push((t.value ? 'Collapse ' : 'Expand ') + f.label);
        break;
      case 'arrow': {
        const from = shape(t.from),
          to = shape(t.to),
          label = str(t.label, 80, true);
        requireEdit(from && to && from !== to, 'A connector needs two distinct shapes.');
        if (e) Object.assign(e, { from: from.id, to: to.id, label });
        else add(t, doc.edges, edge(from, to, label));
        log.push(name(from) + ' → ' + name(to) + (label ? ' · ' + label : ''));
        break;
      }
      case 'line':
        requireEdit(e, 'Missing arrow.');
        check(t.pattern, ['solid', 'dash', 'dot']);
        check(t.ends, ['arrow', 'both', 'none']);
        e.pattern = t.pattern;
        e.dash = t.pattern === 'dash';
        e.ends = t.ends;
        log.push(name(shape(e.from)) + ' → ' + name(shape(e.to)) + ' · ' + t.pattern + ' / ' + t.ends);
        break;
      case 'remove': {
        const id = item.id;
        const related = doc.edges.filter((l) => l.to === id || l.from === id).length;
        log.push(
          'Remove ' +
            (e ? name(shape(e.from)) + ' → ' + name(shape(e.to)) : name(item)) +
            (related ? ' and ' + related + ' attached links' : ''),
        );
        doc.nodes = doc.nodes.filter((s) => s !== n);
        doc.frames = doc.frames.filter((g) => g !== f);
        doc.edges = doc.edges.filter((s) => s !== e && s.to !== id && s.from !== id);
        for (const s of [...doc.nodes, ...doc.frames]) {
          if (s.parent === id) s.parent = f?.parent || '';
          if (s.depends) s.depends = s.depends.filter((q) => q !== id);
        }
        break;
      }
      case 'arrange':
        requireEdit(!doc.frames.length, 'Use move on boards with frames.');
        tidy(doc);
        log.push('Arrange shapes and reroute arrows');
        break;
      default:
        throw Error('Unsupported operation. No edits were applied.');
    }
    requireEdit(
      doc.nodes.length <= 240 && doc.frames.length <= 100 && doc.edges.length <= 600,
      'This board has too many items.',
    );
  }
  doc.photo = b.photo;
  return {
    doc,
    revision,
    summary: summary.trim(),
    log,
    destructive: operations.some((t) => t.op === 'remove'),
  };
}
