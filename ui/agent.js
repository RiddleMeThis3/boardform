'use strict';
const providers = { codex: 'Codex', claude: 'Claude Code' };
let agentInfo = { path: '', codex: false, claude: false },
  provider = 'codex';
const agentState = {
  board: '',
  scan: '',
  expires: 0,
  status: 'Idle',
  request: '',
  plan: null,
  previous: null,
  timer: null,
};
const agentReady = (async () => {
  if (!native) return;
  try {
    agentInfo = await bridge('agentInfo');
    const saved = localStorage.getItem('boardform-provider');
    provider = Object.hasOwn(providers, saved)
      ? saved
      : agentInfo.codex
        ? 'codex'
        : agentInfo.claude
          ? 'claude'
          : 'codex';
  } catch {}
})();
function providerSelect() {
  return (
    '<select aria-label="Agent provider" id="providerChoice">' +
    Object.entries(providers)
      .map(([v, label]) => opt(v, label + (agentInfo[v] ? '' : ' · not found'), provider))
      .join('') +
    '</select>'
  );
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'providerChoice') return;
  provider = e.target.value;
  try {
    localStorage.setItem('boardform-provider', provider);
  } catch {}
  agentState.previous = null;
  if (modal === 'agent') syncAgent();
  if (modal === 'scan') syncVision();
});
function refreshConnection() {
  const a = agentState;
  const button = $('#askAgent');
  if (button) {
    button.classList.toggle('sharing', !!a.board);
    const hint = $('#agentSharing');
    if (hint) hint.textContent = a.board ? ' · MCP on' : '';
    button.dataset.tip = a.board ? 'MCP sharing on · manage access' : 'Ask an agent  ⌘K';
    button.setAttribute('aria-label', a.board ? 'Agent · MCP sharing on' : 'Agent');
  }
  if (modal === 'scan') {
    const t = $('[data-act="agentPhoto"]');
    if (t) {
      t.classList.toggle('sharing', !!a.scan);
      t.textContent = a.scan ? 'Stop sharing photo' : 'Share scan via MCP';
    }
    if (a.scan && $('#scanSaveHint'))
      $('#scanSaveHint').textContent = 'This photo and its context are shared over MCP.';
  }
}
function disconnectAgent(scope = 'all') {
  const a = agentState;
  if (scope !== 'photo') a.board = '';
  if (scope !== 'board') a.scan = '';
  if (!a.board && !a.scan) {
    clearTimeout(a.timer);
    a.expires = 0;
    if (native) bridge('mcp', { enabled: false }).catch(() => {});
  }
  refreshConnection();
}
async function shareAgent(what) {
  const a = agentState,
    key = what === 'board' ? 'board' : 'scan',
    origin = modal,
    active = b.id,
    picture = scan?.photo;
  if (a[key]) {
    disconnectAgent(what);
    return;
  }
  if (!native) throw Error('Open the Mac app to share with an MCP client.');
  await bridge('mcp', { enabled: true });
  if (origin !== modal || b.id !== active || (what === 'photo' && picture !== scan?.photo)) {
    disconnectAgent(what);
    return;
  }
  a[key] = what === 'board' ? b.id : uid();
  a.status = 'Idle';
  a.expires = Date.now() + 30 * 60 * 1000;
  clearTimeout(a.timer);
  a.timer = setTimeout(
    () => {
      disconnectAgent();
      if (modal === 'agent') syncAgent();
      toast('MCP sharing ended.');
    },
    30 * 60 * 1000,
  );
  refreshConnection();
}
function endAgentReview() {
  const a = agentState;
  if (a.request) bridge('stopAnalysis', { id: a.request }).catch(() => {});
  if (a.plan?.external) a.status = 'Dismissed';
  a.request = '';
  a.plan = null;
}
function changeAgentBoard() {
  if (agentState.board || agentState.scan) disconnectAgent();
  endAgentReview();
  revision = uid();
  agentState.previous = null;
  agentState.status = 'Idle';
}
function boardTool({ name, args = {} }) {
  try {
    const a = agentState;
    if (Date.now() >= a.expires) {
      disconnectAgent();
      throw Error('Sharing expired.');
    }
    if (name === 'board_status') return { status: a.status, boardShared: !!a.board, photoShared: !!a.scan };
    if (name === 'board_photo' || name === 'board_transcribe') {
      requireEdit(
        a.scan &&
          modal === 'scan' &&
          scan.photo &&
          scan.mode === 'ai' &&
          !scan.cropping &&
          !scan.camera &&
          !scan.transfer,
        'Share the current photo from the Photo tab first.',
      );
      if (name === 'board_photo')
        return { scanID: a.scan, context: $('#photoContext').value.trim(), jpeg: scan.photo.split(',')[1] };
      requireEdit(
        a.scan === args.scanID && !scan.req,
        'This scan changed or is busy. Read the current photo first.',
      );
      reviewReading(args.graph, $('#photoContext').value.trim());
      displayGraph();
      disconnectAgent('photo');
      a.status = 'Scan in review';
      return { status: a.status };
    }
    requireEdit(a.board && a.board === b.id, 'Share the current board from the Agent window first.');
    if (name === 'board_read') return boardContext();
    requireEdit(name === 'board_propose', 'Unknown Boardform tool.');
    requireEdit(
      !drag &&
        !a.request &&
        !a.plan &&
        (!modal || modal === 'agent') &&
        !document.body.classList.contains('focus'),
      'Boardform is busy. Wait for the current review or dialog to close.',
    );
    requireEdit(
      modal !== 'agent' || !$('#agentPrompt').value.trim(),
      'A request is being composed. Finish it first.',
    );
    const plan = planChanges(args);
    plan.external = true;
    a.status = 'In review';
    openAgent(plan);
    return { status: a.status, changes: plan.log.length };
  } catch (err) {
    return { error: String(err.message || err) };
  }
}
function connectionHelp() {
  const exe = "'" + agentInfo.path.replaceAll("'", "'\\''") + "'";
  const cli = (key) =>
    agentInfo[key + 'Path'] ? "'" + agentInfo[key + 'Path'].replaceAll("'", "'\\''") + "'" : key;
  const commands = [
    cli('codex') + ' mcp add boardform -- ' + exe + ' --mcp',
    cli('claude') + ' mcp add --transport stdio --scope user boardform -- ' + exe + ' --mcp',
  ];
  return (
    '<p class="sub">Register once in Terminal, then start a new agent session. Use the command for your client.</p>' +
    commands
      .map(
        (cmd, i) =>
          '<div class="command"><div class="pair"><label>' +
          ['Codex', 'Claude Code'][i] +
          '</label>' +
          act('agentCopy:' + i, 'Copy', 'Copy', 'link') +
          '</div><code>' +
          esc(cmd) +
          '</code></div>',
      )
      .join('') +
    '<p class="sub">Ask your connected agent to read the board and propose changes. Sharing ends in 30 minutes or when you switch boards.</p>'
  );
}
function openAgent(plan = null) {
  const a = agentState;
  if (modal && modal !== 'agent') return;
  if (modal === 'agent' && !plan) return;
  a.plan = plan;
  const choices = b.nodes.length
    ? [
        'Check this board for missing steps. Explain only.',
        'Simplify these labels and put supporting details in notes.',
        'Give each decision clear branch labels.',
        'Add a review step before the final outcome.',
      ]
    : [
        'Map a release process with a review and a revision loop.',
        'Build a decision tree for triaging incoming requests.',
        'Diagram a customer journey from discovery to renewal.',
      ];
  openModal(
    'agent',
    'Boardform Agent',
    `<div class="agentLayout">
  <section class="agentLeft">
   <div class="pair"><h3 class="cut">${esc(b.title)}</h3><div id="compareAgent">${act('agentBefore', 'Current') + act('agentAfter', 'Proposed')}</div></div>
   <div id="agentPreview"></div>
   <div class="pair sub"><span id="agentStats"></span><span>8 × 4 ft</span></div>
  </section>
  <section class="agentRight">
   <div class="pair agentHeading"><div id="agentTabs">${act('agentDirect', 'Ask an agent') + act('agentSetup', 'Connect MCP')}</div><h3 id="agentHeading" hidden></h3>${providerSelect()}</div>
   <div id="agentComposer">
    <p id="agentPrivacy" class="sub"></p>
    <textarea id="agentPrompt" maxlength="6000" rows="5" aria-label="Request" placeholder="Describe a diagram, ask a question, or request changes…"></textarea>
    <label class="check" id="includePrevious" hidden><input type="checkbox">Include the last request and reply</label>
    <div class="pair sendRow"><span id="agentTarget" class="sub"></span>${act('agentRun', 'Send  ⌘↵', 'ArrowUpRight', 'primary') + act('agentStop', 'Stop', null, 'line', 'hidden')}</div>
    <div id="agentHint" role="status" hidden></div>
    <div id="agentIdeas"><div class="miniLabel">Try a request</div>
    ${choices.map((q, i) => act('agentExample:' + i, esc(q), null, 'suggestion')).join('')}</div>
   </div>
   <div id="mcpSetup" hidden>
     <h3>Work from an existing session</h3>
     <p class="sub">While shared, local clients on this Mac can read this board and its notes and propose edits. Source photos are separate.</p>
     ${act('agentShare', 'Share this board', 'Link2', 'line')}
     ${connectionHelp()}
   </div>
   <div id="agentReview" hidden><div id="agentSummary"></div><div id="agentLog"></div></div>
  </section></div>
  <div class="actions"><span id="agentFoot" class="sub grow"></span>${act('agentRevise', 'Revise', 'Pencil', 'line', 'hidden') + act('close', 'Close', null, '', 'id="agentCancel"') + act('agentApply', 'Apply changes', 'Check', 'primary', 'hidden')}</div>`,
    true,
  );
  $('#agentPrompt').oninput = syncAgent;
  $('#agentTabs button').classList.add('current');
  $('#agentPrompt').onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      run('agentRun');
    }
  };
  syncAgent();
  showAgentPreview(!!plan);
  if (!plan) $('#agentPrompt').focus();
}
function showAgentPreview(after) {
  const doc = after && agentState.plan ? agentState.plan.doc : b;
  $('#agentPreview').innerHTML = svgDoc(doc);
  $('#agentStats').textContent = doc.nodes.length + ' shapes · ' + doc.edges.length + ' links';
  $('#compareAgent').hidden = !agentState.plan?.log.length;
  for (const t of $$('#compareAgent button'))
    t.classList.toggle('current', after === (t.dataset.act === 'agentAfter'));
}
function syncAgent() {
  if (modal !== 'agent') return;
  const a = agentState,
    plan = a.plan,
    busy = !!a.request,
    changes = !!plan?.log.length,
    available = !!agentInfo[provider];
  const setup = $('[data-act="agentSetup"]').classList.contains('current') && !plan;
  $('#agentTabs').hidden = !!plan;
  $('#agentHeading').hidden = !plan;
  $('#agentTabs [data-act="agentSetup"]').disabled = busy;
  $('#providerChoice').disabled = busy;
  $('#providerChoice').hidden = !!plan || setup;
  $('#agentComposer').hidden = !!plan || setup;
  $('#agentReview').hidden = !plan;
  $('#mcpSetup').hidden = !setup;
  $('#includePrevious').hidden = !a.previous;
  if (!a.previous) $('#includePrevious input').checked = false;
  $('#agentHeading').textContent = plan
    ? plan.external
      ? 'MCP proposal'
      : providers[provider] + (changes ? ' proposal' : ' response')
    : 'Ask an agent';
  $('#agentPrivacy').textContent = available
    ? 'Sends your request, diagram and notes to ' +
      providers[provider] +
      '. Photos and linked boards stay out of the request. Uses your account.'
    : 'Install and sign in to ' +
      providers[provider] +
      ', select another provider or connect an existing session via MCP.';
  const focused = [...multi].length || Number(!!selected);
  $('#agentTarget').textContent = busy
    ? 'Waiting for ' + providers[provider] + '…'
    : focused
      ? focused + ' selected · board included'
      : 'Current board';
  $('#agentPrompt').disabled = busy;
  $('[data-act="agentRun"]').disabled = !available || !$('#agentPrompt').value.trim();
  $('[data-act="agentRun"]').hidden = busy;
  $('[data-act="agentStop"]').hidden = !busy;
  $('#agentIdeas').hidden = busy;
  $('#agentFoot').textContent = changes
    ? plan.destructive
      ? 'Includes removals. Review the change list before applying.'
      : 'Review the preview. Apply as one undoable change.'
    : a.board
      ? 'MCP sharing on · current board'
      : 'Changes require your approval.';
  $('#agentCancel').textContent = changes ? 'Discard' : 'Close';
  $('[data-act="agentApply"]').hidden = !changes;
  $('[data-act="agentRevise"]').hidden = !plan || plan.external;
  const share = $('[data-act="agentShare"]');
  share.textContent = a.board ? 'Stop sharing board' : 'Share this board';
  share.disabled = busy;
  share.classList.toggle('sharing', !!a.board);
  $('[data-act="agentSetup"]').textContent = a.board ? 'MCP on' : 'Connect MCP';
  if (plan) {
    $('#agentSummary').textContent = plan.summary;
    $('#agentLog').innerHTML = changes
      ? '<div class="miniLabel">' +
        plan.log.length +
        ' proposed changes</div>' +
        plan.log.map((s) => '<div>' + esc(s) + '</div>').join('')
      : '';
  }
}
function agentMessage(msg) {
  $('#agentHint').hidden = !msg;
  $('#agentHint').textContent = msg;
}
async function askAgent() {
  const a = agentState,
    request = $('#agentPrompt').value.trim();
  if (!request || a.request || a.plan || !agentInfo[provider]) return;
  const id = uid(),
    current = revision;
  const context = JSON.stringify({
    request,
    board: boardContext(),
    previous: $('#includePrevious input').checked ? a.previous : null,
  });
  a.request = id;
  agentMessage('');
  syncAgent();
  try {
    const result = await bridge('agentEdit', { id, provider, context });
    if (a.request !== id || modal !== 'agent') return;
    requireEdit(current === revision, 'The board changed. Send your request again.');
    const plan = planChanges(JSON.parse(result));
    a.plan = plan;
    showAgentPreview(true);
  } catch (err) {
    if (id === a.request && modal === 'agent') agentMessage(err.message || String(err));
  } finally {
    if (a.request === id) {
      a.request = '';
      syncAgent();
    }
  }
}
async function agentAction(key, v, el) {
  const a = agentState;
  if (key === 'agent') {
    await agentReady;
    return openAgent();
  }
  if (key === 'agentPhoto') {
    if (modal !== 'scan' || scan.req || !scan.photo) return;
    await shareAgent('photo');
    return syncVision();
  }
  if (modal !== 'agent') return;
  switch (key) {
    case 'agentSetup':
    case 'agentDirect':
      for (const tab of $$('#agentTabs button')) tab.classList.toggle('current', key === tab.dataset.act);
      syncAgent();
      if (key === 'agentDirect') $('#agentPrompt').focus();
      return;
    case 'agentCopy': {
      const command = $$('.command code')[Number(v)].textContent;
      await bridge('copyCommand', { command });
      toast('Setup command copied');
      return;
    }
    case 'agentShare':
      await shareAgent('board');
      return syncAgent();
    case 'agentBefore':
    case 'agentAfter':
      return showAgentPreview(key === 'agentAfter');
    case 'agentExample':
      $('#agentPrompt').value = el.textContent;
      $('#agentPrompt').focus();
      return syncAgent();
    case 'agentRun':
      return askAgent();
    case 'agentStop':
      endAgentReview();
      agentMessage('Stopped. A request already sent cannot be recalled.');
      return syncAgent();
    case 'agentRevise':
      a.previous = { request: $('#agentPrompt').value, reply: a.plan.summary, applied: false };
      a.plan = null;
      $('#includePrevious input').checked = true;
      showAgentPreview(false);
      syncAgent();
      $('#agentPrompt').focus();
      return;
    case 'agentApply': {
      const plan = a.plan;
      requireEdit(
        plan && plan.revision === revision,
        'This board changed. Discard the proposal and try again.',
      );
      if (!plan.external)
        a.previous = { request: $('#agentPrompt').value, reply: plan.summary, applied: true };
      if (plan.external) a.status = 'Applied';
      a.plan = null;
      record();
      b = plan.doc;
      changed();
      closeModal();
      renderTitle();
      clearSelection();
      fit();
      return toast('Changes applied · ⌘Z to undo');
    }
  }
}
