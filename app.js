(() => {
  'use strict';

  const F = window.ITACHI_FIXTURES || { approvals: [], priorities: [], deadlines: [], blockers: [], pipeline: [], demo: true };
  const KEY = 'itachi-mobile-v1';
  const TZ = 'Asia/Kolkata';
  const STAGES = ['IDEA', 'RESEARCH', 'SCRIPT', 'RECORDING', 'EDITING', 'THUMBNAIL', 'SEO', 'APPROVAL', 'SCHEDULED', 'PUBLISHED'];

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const now = () => Date.now();

  // Stable hash of a flat params object. Used to bind an approval to the exact details shown.
  function hash(obj) {
    const s = JSON.stringify(Object.keys(obj).sort().map((k) => [k, obj[k]]));
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  // ---------- Owner time (Asia/Kolkata) ----------
  const fmtParts = (d) =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
        .formatToParts(d)
        .map((p) => [p.type, p.value])
    );
  const hm = (d = new Date()) => {
    const p = fmtParts(d);
    return `${p.hour}:${p.minute}`;
  };
  const toMin = (s) => {
    const [h, m] = String(s || '0:0').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const ownerDate = (d) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(d);
  const inQuiet = (d = new Date()) => {
    if (!S.settings.quietStart || !S.settings.quietEnd) return false;
    const m = toMin(hm(d));
    const a = toMin(S.settings.quietStart);
    const b = toMin(S.settings.quietEnd);
    return a <= b ? m >= a && m < b : m >= a || m < b;
  };
  const inPersonal = (d = new Date()) => {
    const m = toMin(hm(d));
    return m >= 13 * 60 && m < 15 * 60;
  };
  const greeting = () => {
    const h = Math.floor(toMin(hm()) / 60);
    return h < 12 ? 'Good morning.' : h < 17 ? 'Good afternoon.' : 'Good evening.';
  };

  // ---------- State ----------
  let route = 'today';
  let draft = '';
  let toastTimer = null;

  function defaults() {
    return {
      settings: {
        notify: 'important',
        quietStart: '22:30',
        quietEnd: '07:00',
        dataMode: 'wifi',
        motion: 'system',
        desktopOnline: true,
        sysNotify: false
      },
      approvals: clone(F.approvals || []),
      log: [],
      deferred: [],
      snapshotAt: F.snapshotAt || null
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        const d = defaults();
        return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
      }
    } catch (e) {
      // Corrupt or unavailable storage: start from defaults.
    }
    return defaults();
  }

  let S = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch (e) {
      toast('Storage is unavailable. Changes will not persist.');
    }
  }

  function initApprovals() {
    S.approvals.forEach((a) => {
      a.status = a.status || 'pending';
      a.serverParams = a.serverParams || clone(a.params);
      a.boundHash = a.boundHash || hash(a.params);
      a.expiresAt = a.expiresAt || now() + (a.expiresInH || 24) * 3600e3;
    });
  }

  const find = (id) => S.approvals.find((a) => a.id === id);

  // pending | changed | expired | approved | declined
  function approvalState(a) {
    if (a.status === 'approved' || a.status === 'declined') return a.status;
    if (now() > a.expiresAt) return 'expired';
    if (hash(a.serverParams) !== a.boundHash) return 'changed';
    return 'pending';
  }

  // ---------- Notifications ----------
  function toast(msg) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  // Non-urgent items are held on Today when notifications are silent or important-only,
  // during quiet hours, or during personal time. Held items are never dropped.
  function notify(text, { urgent = false } = {}) {
    const lvl = S.settings.notify;
    const held = lvl === 'silent' || (!urgent && (lvl === 'important' || inQuiet() || inPersonal()));
    if (held) {
      S.deferred.unshift({ id: uid(), text, at: now() });
      S.deferred = S.deferred.slice(0, 20);
      save();
      return;
    }
    toast(text);
    if (document.hidden && S.settings.sysNotify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification('ITACHI', { body: text });
      } catch (e) {
        /* system notifications are optional */
      }
    }
  }

  // ---------- Approvals ----------
  function approve(id) {
    const a = find(id);
    if (!a) return;
    const st = approvalState(a);
    if (st !== 'pending') {
      toast(st === 'changed' ? 'The details changed. Review them before approving.' : `This approval is ${st}.`);
      render();
      return;
    }
    a.status = 'approved';
    a.decidedAt = now();
    S.log.unshift({
      id: uid(),
      text: 'Approved: ' + a.action,
      at: now(),
      state: 'SUCCEEDED',
      reply: 'Decision recorded on this device.',
      verified: 'Demo build: no external action was run.'
    });
    save();
    toast('Approved. Demo build: nothing was sent.');
    render();
  }

  function decline(id) {
    const a = find(id);
    if (!a || approvalState(a) !== 'pending') return;
    a.status = 'declined';
    a.decidedAt = now();
    save();
    toast('Declined.');
    render();
  }

  function rebind(id) {
    const a = find(id);
    if (!a) return;
    a.params = clone(a.serverParams);
    a.boundHash = hash(a.params);
    save();
    toast('New details loaded. Review them, then approve.');
    render();
  }

  // Demo only: the "server" changes an approval's parameters after the owner has seen it.
  function simulateChange() {
    const a = S.approvals.find((x) => approvalState(x) === 'pending');
    if (!a) {
      toast('No pending approval to change.');
      return;
    }
    const k = Object.keys(a.serverParams)[0];
    const v = a.serverParams[k];
    a.serverParams = { ...a.serverParams, [k]: typeof v === 'number' ? v + 1 : String(v) + ' (edited on server)' };
    save();
    notify('An approval changed on the server. Review it again before approving.', { urgent: true });
    render();
  }

  // ---------- Ask and request queue ----------
  // Demo responder only. It answers from the local fixtures, never from the cloud.
  function demoAnswer(q) {
    const t = q.toLowerCase();
    if (/approv/.test(t)) {
      const n = S.approvals.filter((a) => approvalState(a) === 'pending' || approvalState(a) === 'changed').length;
      return `${n} approval${n === 1 ? '' : 's'} waiting. Open the Approvals tab to review each one.`;
    }
    if (/sponsor|deliverable|invoice|payment/.test(t)) return F.sponsorSummary || 'No sponsor records in this sample.';
    if (/deadline|due|when/.test(t)) {
      return (F.deadlines || []).map((d) => `${d.when}: ${d.text}`).join('\n') || 'No deadlines in this sample.';
    }
    if (/today|priorit|plan|focus/.test(t)) {
      return (F.priorities || []).map((p) => `${p.text} (${p.kind})`).join('\n') || 'Nothing urgent in this sample.';
    }
    return "This demo build has no cloud connection, so I can't answer that yet. Once the mobile API is connected, I'll answer from your shared records.";
  }

  function complete(item) {
    if (item.state === 'SUCCEEDED') return; // idempotent: never run a request twice
    item.reply = demoAnswer(item.text);
    item.state = 'SUCCEEDED';
    item.verified = 'Answered by the demo responder from sample data. Not checked against the cloud.';
  }

  function submitAsk(text) {
    text = String(text || '').trim();
    if (!text) return;
    const online = S.settings.desktopOnline;
    const item = {
      id: uid(),
      text,
      at: now(),
      idem: uid(),
      state: online ? 'RUNNING' : 'DESKTOP_OFFLINE',
      reply: null,
      verified: null
    };
    S.log.unshift(item);
    S.log = S.log.slice(0, 50);
    if (online) complete(item);
    draft = '';
    save();
    render();
  }

  function setDesktop(on) {
    S.settings.desktopOnline = on;
    if (on) {
      const queued = S.log.filter((i) => i.state === 'DESKTOP_OFFLINE');
      queued.forEach(complete);
      if (queued.length) notify(`${queued.length} queued request${queued.length > 1 ? 's' : ''} ran once after the desktop reconnected.`, { urgent: true });
    }
    save();
    render();
  }

  // ---------- Voice (push-to-talk, browser speech APIs) ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let listening = false;

  function updateMic() {
    const b = $('#micBtn');
    if (!b) return;
    b.classList.toggle('live', listening);
    b.setAttribute('aria-pressed', String(listening));
    b.textContent = listening ? 'Listening. Release to stop' : 'Hold to talk';
  }

  function startListen() {
    if (!SR) {
      toast('Voice input is not supported in this browser. Please type.');
      return;
    }
    if (listening) return;
    rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results).map((r) => r[0].transcript).join(' ');
      draft = text;
      const ta = $('#askText');
      if (ta) ta.value = text;
    };
    rec.onerror = (e) => {
      listening = false;
      updateMic();
      if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Voice input stopped: ' + e.error);
    };
    rec.onend = () => {
      listening = false;
      updateMic();
    };
    try {
      rec.start();
      listening = true;
      updateMic();
    } catch (err) {
      toast('Could not start the microphone.');
    }
  }

  function stopListen() {
    if (rec && listening) {
      try {
        rec.stop();
      } catch (e) {
        /* already stopped */
      }
    }
  }

  // Spoken replies are short: first two sentences. The full text stays on screen.
  function speak(text) {
    if (!('speechSynthesis' in window)) {
      toast('Spoken replies are not supported in this browser.');
      return;
    }
    const short = String(text).replace(/\s+/g, ' ').split('. ').slice(0, 2).join('. ');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(short);
    u.lang = 'en-IN';
    speechSynthesis.speak(u);
  }

  function stopSpeak() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  // ---------- Rendering helpers ----------
  const tag = (kind) => `<span class="tag">${esc(kind)}</span>`;
  const chip = (cls, label) => `<span class="chip ${esc(cls)}">${esc(label)}</span>`;
  const stateClass = (s) => String(s).toLowerCase();
  const stateLabel = (s) => String(s).replace(/_/g, ' ');

  function motionReduced() {
    const m = S.settings.motion;
    return m === 'reduce' || (m === 'system' && !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function renderTop() {
    const net = navigator.onLine === false ? 'Network offline' : S.settings.desktopOnline ? 'Desktop online' : 'Desktop offline, requests queue';
    const upd = S.snapshotAt ? `Updated ${ownerDate(new Date(S.snapshotAt))}` : '';
    $('#sync').textContent = [net, upd].filter(Boolean).join(' · ');
    const b = $('#banner');
    b.hidden = !F.demo;
    b.textContent = 'Demo build: sample data only. Not connected to the cloud or your desktop.';
  }

  function renderNav() {
    document.querySelectorAll('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === route;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  // ---------- Views ----------
  function viewToday() {
    const pend = S.approvals.filter((a) => ['pending', 'changed'].includes(approvalState(a))).length;
    const priorities = (F.priorities || []).map((p) => `<li>${esc(p.text)} ${tag(p.kind)}<div class="src">${esc(p.src)}</div></li>`).join('');
    const deadlines = (F.deadlines || []).map((d) => `<li><strong>${esc(d.when)}</strong>: ${esc(d.text)}</li>`).join('');
    const blockers = (F.blockers || []).map((b) => `<li>${esc(b.text)} ${tag(b.kind)}<div class="src">${esc(b.src)}</div></li>`).join('');
    const held = S.deferred.slice(0, 5).map((d) => `<li>${esc(d.text)} <span class="src">${esc(hm(new Date(d.at)))}</span></li>`).join('');

    return `
      <p class="greet">${greeting()}</p>
      <p class="muted small">${esc(ownerDate(new Date()))} (owner time)</p>

      ${pend ? `<button class="wide" data-go="approvals">${pend} decision${pend > 1 ? 's' : ''} waiting</button>` : ''}

      <section class="card">
        <h2>Today's priorities</h2>
        ${priorities ? `<ol class="list">${priorities}</ol>` : '<p class="muted">Nothing urgent. ITACHI will tell you when something changes.</p>'}
      </section>

      <section class="card">
        <h2>Deadlines</h2>
        ${deadlines ? `<ul class="list">${deadlines}</ul>` : '<p class="muted">No deadlines in the current window.</p>'}
      </section>

      <section class="card">
        <h2>Blockers</h2>
        ${blockers ? `<ul class="list">${blockers}</ul>` : '<p class="muted">No blockers.</p>'}
      </section>

      ${held ? `
      <section class="card">
        <h2>Held for later</h2>
        <ul class="list">${held}</ul>
        <div class="row"><button class="ghost small-btn" data-action="clear-deferred">Mark as seen</button></div>
      </section>` : ''}

      <p class="footnote">
        Snapshot ${S.snapshotAt ? esc(ownerDate(new Date(S.snapshotAt))) : 'not available'}.
        ${S.settings.desktopOnline ? '' : 'Desktop offline. New requests will queue.'}
      </p>`;
  }

  function renderItem(i) {
    let body = '';
    if (i.state === 'DESKTOP_OFFLINE') {
      body = '<p class="small">Will run when the desktop reconnects.</p>';
    } else if (i.reply) {
      body = `
        <p class="reply">${esc(i.reply)}</p>
        <div class="row">
          <button class="ghost small-btn" data-speak="${esc(i.id)}">Read aloud</button>
          <button class="ghost small-btn" data-stop>Stop</button>
        </div>
        <p class="src">${esc(i.verified)}</p>`;
    }
    return `<article class="card"><div class="qhead"><strong>${esc(i.text)}</strong>${chip(stateClass(i.state), stateLabel(i.state))}</div>${body}</article>`;
  }

  function viewAsk() {
    const items = S.log.slice(0, 15).map(renderItem).join('');
    const hint = SR
      ? 'Hold the button and speak. Your words appear here so you can review them before sending.'
      : 'Voice input is not available in this browser. Type your request instead.';
    return `
      <h1 class="title">Ask</h1>
      <section class="card">
        <label class="sr" for="askText">Ask ITACHI</label>
        <textarea id="askText" rows="3" placeholder="Ask about today, deadlines, sponsors or approvals">${esc(draft)}</textarea>
        <div class="row">
          <button id="micBtn" class="mic" aria-pressed="false">Hold to talk</button>
          <button class="primary" data-action="send">Send</button>
        </div>
        <p class="muted small">${hint}</p>
      </section>
      ${items || '<p class="muted">No requests yet.</p>'}`;
  }

  function viewApprovals() {
    if (!S.approvals.length) return '<h1 class="title">Approvals</h1><p class="muted">Nothing needs your decision.</p>';
    const cards = S.approvals.map((a) => {
      const st = approvalState(a);
      const details = Object.entries(a.params).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
      const expires = st === 'expired' ? 'Expired' : esc(ownerDate(new Date(a.expiresAt)));
      let actions = '';
      if (st === 'pending') {
        actions = `
          <button class="hold" data-hold="${esc(a.id)}" aria-describedby="hint-${esc(a.id)}">
            <span>Hold 1.5 seconds to approve</span>
          </button>
          <p id="hint-${esc(a.id)}" class="src">Keyboard: press Enter or Space to approve with a confirmation prompt.</p>
          <div class="row"><button class="ghost" data-action="decline" data-id="${esc(a.id)}">Decline</button></div>`;
      } else if (st === 'changed') {
        actions = `
          <p class="warn">The server changed this action after you opened it. Review the new details before approving.</p>
          <div class="row"><button class="ghost" data-action="rebind" data-id="${esc(a.id)}">Review new details</button></div>`;
      } else if (st === 'approved') {
        actions = '<p class="ok">Approved on this device.</p>';
      } else if (st === 'declined') {
        actions = '<p class="muted">Declined.</p>';
      } else if (st === 'expired') {
        actions = '<p class="muted">This approval expired. Ask ITACHI to request it again.</p>';
      }
      return `
        <article class="card">
          <div class="qhead"><strong>${esc(a.action)}</strong>${chip(stateClass(st), stateLabel(st))}</div>
          <dl class="kv">
            <dt>Target</dt><dd>${esc(a.target)}</dd>
            <dt>Scope</dt><dd>${esc(a.scope)}</dd>
            <dt>Limits</dt><dd>${esc(a.limits)}</dd>
            <dt>Expires</dt><dd>${expires}</dd>
            ${details}
          </dl>
          ${actions}
        </article>`;
    }).join('');
    return `<h1 class="title">Approvals</h1>${cards}`;
  }

  function viewPipeline() {
    const items = (F.pipeline || []).map((p) => {
      const idx = STAGES.indexOf(p.stage) + 1;
      return `
        <article class="card">
          <div class="qhead"><strong>${esc(p.title)}</strong>${chip('stage', p.stage)}</div>
          <p class="small">Stage ${idx} of ${STAGES.length}. Due ${esc(p.due)}.</p>
          <p class="small">Next: ${esc(p.next)}</p>
          <p class="src">${esc(p.src)}</p>
        </article>`;
    }).join('');
    return `<h1 class="title">Pipeline</h1>${items || '<p class="muted">No items in the pipeline.</p>'}`;
  }

  function viewSettings() {
    const s = S.settings;
    const sel = (key, opts) =>
      `<select data-setting="${key}" aria-label="${key}">${opts.map(([v, l]) => `<option value="${v}" ${s[key] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    const log = S.log.slice(0, 10).map((i) => `<li>${chip(stateClass(i.state), stateLabel(i.state))} ${esc(i.text)}</li>`).join('');
    const kb = Math.max(1, Math.round(JSON.stringify(S).length / 1024));

    return `
      <div class="row between">
        <button class="ghost" data-action="back">Back</button>
        <h1 class="title" style="margin:0">Control Center</h1>
      </div>

      <section class="card">
        <h2>Notifications</h2>
        <label class="field">Level ${sel('notify', [['silent', 'Silent'], ['important', 'Important only'], ['standard', 'Standard']])}</label>
        <label class="field">Quiet hours from <input type="time" data-setting="quietStart" value="${esc(s.quietStart)}"></label>
        <label class="field">Quiet hours until <input type="time" data-setting="quietEnd" value="${esc(s.quietEnd)}"></label>
        <p class="small muted">Personal time 13:00 to 15:00 also holds non-urgent items.</p>
        <div class="row"><button class="ghost" data-action="sysnotify">Allow system notifications</button><span class="src">Permission: ${esc(perm)}</span></div>
        <p class="src">On iPhone, system notifications work only after you add ITACHI to the Home Screen. In this demo build, push is not connected.</p>
      </section>

      <section class="card">
        <h2>Voice and data</h2>
        <p class="small">Voice: hold to talk is available. Live session is not in this build.</p>
        <label class="field">Data mode ${sel('dataMode', [['wifi', 'Wi-Fi preferred'], ['cellular', 'Cellular allowed'], ['low', 'Low data']])}</label>
        <label class="field">Motion ${sel('motion', [['system', 'Follow device'], ['reduce', 'Reduced'], ['full', 'Full']])}</label>
      </section>

      <section class="card">
        <h2>Demo controls</h2>
        <label class="check"><input type="checkbox" data-setting="desktopOnline" ${s.desktopOnline ? 'checked' : ''}> Desktop online</label>
        <div class="row">
          <button class="ghost" data-action="simulate-change">Simulate a server change to an approval</button>
          <button class="ghost danger" data-action="reset">Erase local data on this device</button>
        </div>
      </section>

      <section class="card">
        <h2>Sync log</h2>
        ${log ? `<ul class="list">${log}</ul>` : '<p class="muted">No activity yet.</p>'}
        <p class="src">Local storage in use: about ${kb} KB.</p>
      </section>

      <section class="card">
        <h2>About</h2>
        <p class="small">ITACHI Mobile, demo build 1.0. Connected features: none yet. See README.md for setup and what is still missing.</p>
      </section>`;
  }

  // ---------- Render loop ----------
  function bindHolds() {
    document.querySelectorAll('[data-hold]').forEach((btn) => {
      const HOLD = 1500;
      const id = btn.dataset.hold;
      let raf = null;
      let t0 = 0;
      const stop = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = null;
        btn.style.setProperty('--p', 0);
      };
      const tick = () => {
        const p = Math.min(1, (now() - t0) / HOLD);
        btn.style.setProperty('--p', p);
        if (p >= 1) {
          stop();
          approve(id);
        } else {
          raf = requestAnimationFrame(tick);
        }
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        t0 = now();
        stop();
        raf = requestAnimationFrame(tick);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
      // Keyboard and switch-access users get a confirmation prompt instead of a hold.
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (window.confirm('Approve this action? In this demo build, nothing is sent.')) approve(id);
        }
      });
    });
  }

  function render() {
    document.body.classList.toggle('reduce-motion', motionReduced());
    renderTop();
    renderNav();
    const views = { today: viewToday, ask: viewAsk, approvals: viewApprovals, pipeline: viewPipeline, settings: viewSettings };
    $('#view').innerHTML = (views[route] || viewToday)();
    bindHolds();
  }

  // ---------- Events ----------
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      route = tab.dataset.tab;
      render();
      return;
    }
    if (e.target.closest('#settingsBtn')) {
      route = 'settings';
      render();
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) {
      route = go.dataset.go;
      render();
      return;
    }
    const sp = e.target.closest('[data-speak]');
    if (sp) {
      const item = S.log.find((i) => i.id === sp.dataset.speak);
      if (item && item.reply) speak(item.reply);
      return;
    }
    if (e.target.closest('[data-stop]')) {
      stopSpeak();
      return;
    }
    const act = e.target.closest('[data-action]');
    if (!act) return;
    const id = act.dataset.id;
    switch (act.dataset.action) {
      case 'send': {
        const ta = $('#askText');
        submitAsk(ta ? ta.value : draft);
        break;
      }
      case 'decline':
        decline(id);
        break;
      case 'rebind':
        rebind(id);
        break;
      case 'clear-deferred':
        S.deferred = [];
        save();
        render();
        break;
      case 'simulate-change':
        simulateChange();
        break;
      case 'back':
        route = 'today';
        render();
        break;
      case 'sysnotify': {
        if (typeof Notification === 'undefined') {
          toast('Not supported here. On iPhone, add ITACHI to the Home Screen first.');
          break;
        }
        Notification.requestPermission().then((p) => {
          S.settings.sysNotify = p === 'granted';
          save();
          toast(p === 'granted' ? 'System notifications allowed.' : 'Permission not granted.');
          render();
        });
        break;
      }
      case 'reset':
        if (window.confirm('Erase all ITACHI data stored on this device?')) {
          localStorage.removeItem(KEY);
          S = defaults();
          initApprovals();
          draft = '';
          save();
          toast('Local data erased.');
          render();
        }
        break;
      default:
        break;
    }
  });

  // Push-to-talk: start on press over the mic, stop on release anywhere.
  document.addEventListener('pointerdown', (e) => {
    stopSpeak();
    if (e.target.closest('#micBtn')) {
      e.preventDefault();
      startListen();
    }
  });
  ['pointerup', 'pointercancel'].forEach((ev) => window.addEventListener(ev, stopListen));

  document.addEventListener('input', (e) => {
    if (e.target.id === 'askText') draft = e.target.value;
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const k = el.dataset && el.dataset.setting;
    if (!k) return;
    if (k === 'desktopOnline') {
      setDesktop(el.checked);
      return;
    }
    S.settings[k] = el.type === 'checkbox' ? el.checked : el.value;
    save();
    if (k === 'motion') render();
  });

  window.addEventListener('online', renderTop);
  window.addEventListener('offline', renderTop);

  // ---------- Boot ----------
  initApprovals();
  save();
  render();

  // Refresh only the clock on Today. Other views are not re-rendered on a timer,
  // so typed text and hold-to-approve gestures are never interrupted.
  setInterval(() => {
    if (route === 'today') render();
  }, 60000);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
