// Better Fly: the working first version. Items, daily check, streaks, one-day repair, locks, stars, celebration.
// Data lives per person in db at data/users/<id>/<itemId>; settings in the document _meta beside them.
(function () {
  var L = window.BFLogic;
  var COLORS = {
    violet: ['#8B7CFF', '#5B4BD6', '#32258F', '#130E38'], orange: ['#FF7A45', '#C4501C', '#7A2A0B', '#2E0F05'],
    pink: ['#E056B4', '#B03A8C', '#6A1D58', '#280A22'], blue: ['#3B8BFF', '#3550E0', '#22299A', '#0D1036'],
    green: ['#35D0A2', '#1F9E7A', '#0F5F4A', '#062820'], gold: ['#E3B341', '#A8811F', '#5E470E', '#241B05']
  };
  var STAR = 'M100.0 12.0L122.9 74.4L189.4 76.9L137.1 118.1L155.3 182.1L100.0 145.0L44.7 182.1L62.9 118.1L10.6 76.9L77.1 74.4Z';

  var S = { ready: false, mode: 'cloud', note: '', habits: [], boxes: [], growth: { source: '', uses: {}, tests: [], softStart: '', attempts: [] }, chat: null, meta: { lang: 'ar', name: '' }, tab: 'today', detail: null,
    sheet: null, draft: null, edit: false, car: 0, confirmDelete: false, opening: false, prevTab: 'today', pop: null };
  var TABS = ['today', 'money', 'growth', 'trend'];
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var col = null, writing = {}, carTimer = null, carPausedUntil = 0, desk = null;
  var app = document.getElementById('app');

  // ---------- haptics ----------
  // Short taps that go with a visible change, never on their own. Android uses the Vibration API.
  // iPhone has no such API on the web, so a hidden switch control is toggled: Safari plays one system tick for it.
  var hapOn = true, hapEl = null;
  try { hapOn = localStorage.getItem('bf-haptics') !== 'off'; } catch (e) {}
  function tick() {
    if (!hapEl) {
      hapEl = document.createElement('label'); hapEl.setAttribute('aria-hidden', 'true');
      hapEl.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      var i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; hapEl.appendChild(i); document.body.appendChild(hapEl);
    }
    hapEl.click();
  }
  // Small synthesized sounds: no audio files, so nothing to load or license.
  var sndOn = true, actx = null;
  try { sndOn = localStorage.getItem('bf-sound') !== 'off'; } catch (e) {}
  function tone(f, at, dur, vol, type, to) {
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at + dur + 0.02);
  }
  function sound(kind) {
    if (!sndOn) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      actx = actx || new AC(); if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime + 0.01;
      if (kind === 'check') { tone(587, t, 0.10, 0.08, 'sine'); tone(880, t + 0.075, 0.20, 0.07, 'sine'); }
      else if (kind === 'uncheck') tone(392, t, 0.12, 0.05, 'sine', 262);
      else if (kind === 'lock') [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, t + i * 0.085, 0.5, 0.06, 'triangle'); tone(f * 2, t + i * 0.085, 0.3, 0.015, 'sine'); });
      else if (kind === 'tab') tone(1100, t, 0.045, 0.02, 'sine', 820);
      else if (kind === 'warn') tone(300, t, 0.14, 0.05, 'triangle', 220);
    } catch (e) {}
  }
  function haptic(kind) {
    sound(kind === 'success' ? 'lock' : kind === 'warning' ? 'warn' : kind === 'tab' ? 'tab' : '');
    if (kind === 'tab') kind = 'selection';
    if (!hapOn) return;
    try {
      if (navigator.vibrate) { navigator.vibrate(kind === 'success' ? [14, 60, 22] : kind === 'warning' ? [20, 80, 20] : kind === 'impact' ? 14 : 8); return; }
      var n = kind === 'success' ? 3 : kind === 'warning' ? 2 : 1; tick();
      for (var k = 1; k < n; k++) setTimeout(tick, k * 90);
    } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t || !e.isTrusted) return;
    if (t.closest('.danger')) haptic('warning');
    else if (t.closest('.check, [data-submit], .acts .pill, .hero .pill, .repair .pill')) haptic('impact');
    else if (t.closest('.tabs button')) haptic('tab');
    else if (t.closest('.chips button, .step button, .swatches button, .pager button, .link')) haptic('selection');
  }, true);

  // ---------- small helpers ----------
  function T(ar, en) { return S.meta.lang === 'en' ? en : ar; }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.setAttribute('style', v); else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function num(text, cls) { return h('span', { class: 'num' + (cls ? ' ' + cls : ''), text: String(text) }); }
  function icon(path, size) { return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>'; }
  var IC = { plus: '<path d="M10 4v12M4 10h12"/>', check: '<path d="M4.5 10.5l3.5 3.5 7.5-8"/>', gear: '<path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/>',
    back: '<path d="M12 4L6 10l6 6"/>', x: '<path d="M5 5l10 10M15 5L5 15"/>', lock: '<path d="M6.5 9V7a3.5 3.5 0 017 0v2M5 9h10v7.5H5z"/>', up: '<path d="M5 12l5-5 5 5"/>', down: '<path d="M5 8l5 5 5-5"/>' };
  function starIcon(on, size) {
    return '<svg width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="-10 -10 220 220" aria-hidden="true" style="flex-shrink:0' + (on ? ';filter:drop-shadow(0 0 4px #BFD0FFB3)' : '') + '"><path d="' + STAR + '" fill="' + (on ? '#FFFFFF' : 'none') + '" stroke="' + (on ? '#FFFFFF' : '#FFFFFF73') + '" stroke-width="14" stroke-linejoin="round"/></svg>';
  }
  function bigStar() {
    return '<svg width="260" height="260" viewBox="0 0 300 300" aria-hidden="true" style="overflow:visible"><defs>' +
      '<linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.35" stop-color="#DCE5FF"/><stop offset="0.55" stop-color="#9DB0E6"/><stop offset="0.75" stop-color="#E6EDFF"/><stop offset="1" stop-color="#FFFFFF"/>' +
      '<animateTransform attributeName="gradientTransform" type="rotate" values="0 0.5 0.5;360 0.5 0.5" dur="8s" repeatCount="indefinite"/></linearGradient>' +
      '<filter id="m3d" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="4" result="bump"/>' +
      '<feSpecularLighting in="bump" surfaceScale="5" specularConstant="0.7" specularExponent="24" lighting-color="#FFFFFF" result="s1"><fePointLight x="50" y="30" z="120"><animate attributeName="x" values="30;170;30" dur="5s" repeatCount="indefinite"/></fePointLight></feSpecularLighting>' +
      '<feDiffuseLighting in="bump" surfaceScale="5" diffuseConstant="1" lighting-color="#FFFFFF" result="diff"><feDistantLight azimuth="235" elevation="62"/></feDiffuseLighting>' +
      '<feComposite in="diff" in2="SourceGraphic" operator="arithmetic" k1="1" k2="0" k3="0.1" k4="0" result="lit"/><feComposite in="s1" in2="lit" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="a"/><feComposite in="a" in2="SourceAlpha" operator="in"/></filter></defs>' +
      '<g transform="translate(34 22) scale(1.16)"><g filter="url(#m3d)"><path d="' + STAR + '" fill="url(#sg)" stroke="url(#sg)" stroke-width="12" stroke-linejoin="round"/></g></g></svg>';
  }
  function grad(c) { var p = COLORS[c] || COLORS.violet; return '--tint:' + p[0] + '8C;background:radial-gradient(130% 100% at 50% -10%, ' + p[1] + ' 0%, ' + p[2] + ' 36%, ' + p[3] + ' 70%, #08080C 100%)'; }
  function main(c) { return (COLORS[c] || COLORS.violet)[0]; }
  function today() { return L.todayKey(new Date()); }
  function sorted() { return S.habits.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); }
  function byId(id) { return S.habits.filter(function (x) { return x.id === id; })[0]; }
  function allStars() { var t = today(); return S.habits.reduce(function (n, x) { return n + L.stars(x, t); }, 0) + S.boxes.reduce(function (n, b) { return n + boxStars(b); }, 0) + Math.floor((S.growth.attempts || []).length / 3); }
  // ---------- money: saving boxes ----------
  var BOX_LOCKS = [[25, 1], [50, 2], [75, 3], [100, 5]];
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function toNum(v) { v = String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, function (d) { return d.charCodeAt(0) - 0x660; }).replace(/[^\d.]/g, ''); var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function boxInfo(b) {
    var t = today(), pays = b.pays || {}, saved = 0, month = 0, pre = t.slice(0, 7);
    Object.keys(pays).forEach(function (k) { saved += pays[k]; if (k.slice(0, 7) === pre) month += pays[k]; });
    var c = L.parse(b.created || t), n = L.parse(t), months = b.months || 12;
    var elapsed = (n.getFullYear() - c.getFullYear()) * 12 + (n.getMonth() - c.getMonth()), left = Math.max(1, months - elapsed);
    var remain = Math.max(0, (b.target || 0) - saved);
    return { saved: saved, month: month, remain: remain, need: Math.ceil(remain / left), plan: Math.ceil((remain + month) / left),
      end: new Date(c.getFullYear(), c.getMonth() + months, 1), pct: b.target > 0 ? Math.min(100, Math.floor(saved / b.target * 100)) : 0 };
  }
  function boxStars(b) { var p = boxInfo(b).pct; return BOX_LOCKS.reduce(function (s, l) { return s + (p >= l[0] ? l[1] : 0); }, 0); }
  function boxById(id) { return S.boxes.filter(function (b) { return b.id === id; })[0]; }
  function monthName(d) { try { return d.toLocaleDateString(S.meta.lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
  function openBox(b) { S.sheet = 'box'; S.draft = b ? { id: b.id, name: b.name, target: String(b.target), months: b.months || 12, color: b.color || 'green', err: '', sure: false } : { name: '', target: '', months: 12, color: 'green', err: '', sure: false }; renderSheet(); if (!b) { var f = document.getElementById('f-bname'); if (f) f.focus(); } }
  function saveBox() {
    var d = S.draft, name = (d.name || '').trim(), target = toNum(d.target);
    if (!name) { d.err = T('اكتب الصندوق ده لإيه.', 'Say what this box is for.'); renderSheet(); return; }
    if (target <= 0) { d.err = T('اكتب المبلغ اللي عايز توصله.', 'Enter the amount you want to reach.'); renderSheet(); return; }
    var b = d.id ? boxById(d.id) : null;
    if (!b) { b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind: 'box', created: today(), pays: {}, order: S.boxes.length }; S.boxes.push(b); }
    b.name = name.slice(0, 60); b.target = target; b.months = d.months; b.color = d.color;
    S.sheet = null; S.draft = null; renderSheet(); save(b);
  }
  function removeBox(b) { S.boxes = S.boxes.filter(function (y) { return y.id !== b.id; }); if (S.mode === 'cloud' && col) col.doc(b.id).delete().catch(function () {}); S.sheet = null; S.draft = null; renderSheet(); render(); }
  function pay() {
    var d = S.draft, b = boxById(d.id), n = toNum(d.amount); if (!b) { closeSheet(); return; }
    if (n <= 0) { d.err = T('اكتب مبلغ الدفعة.', 'Enter the payment amount.'); renderSheet(); return; }
    var before = boxStars(b), starsBefore = allStars(), t = today();
    b.pays = Object.assign({}, b.pays); b.pays[t] = (b.pays[t] || 0) + n;
    S.sheet = null; S.draft = null; renderSheet(); save(b);
    if (boxStars(b) > before) { var p = boxInfo(b).pct, hit = BOX_LOCKS.filter(function (l) { return p >= l[0]; }).pop();
      celebrate(b, { at: hit[0] }, starsBefore, allStars(), { big: hit[0] + '%', line: T('من هدف الصندوق', 'of the box target') }); }
  }
  function undoPay() {
    var d = S.draft, b = boxById(d.id); if (!b) { closeSheet(); return; }
    var keys = Object.keys(b.pays || {}).sort(); if (!keys.length) return;
    b.pays = Object.assign({}, b.pays); delete b.pays[keys[keys.length - 1]];
    S.sheet = null; S.draft = null; renderSheet(); save(b);
  }
  function moneyView() {
    var kids = [h('div', { class: 'head' }, [h('h1', { text: T('الفلوس', 'Money') })])];
    if (S.note) kids.push(h('div', { class: 'banner', role: 'status', text: S.note }));
    var list = S.boxes.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    if (!list.length) {
      kids.push(h('div', { class: 'empty' }, [h('h2', { text: T('اعمل أول صندوق', 'Make your first box') }),
        h('span', { class: 'note', text: T('كل صندوق ليه غرض ومبلغ ومدة. تسجّل اللي بتحطه، والأبلكيشن يقول لك محتاج كام في الشهر وهتخلّص إمتى.', 'Each box has a purpose, an amount and a duration. Log what you put in, and the app tells you what you need each month and when you will finish.') }),
        h('button', { class: 'pill white', text: T('ضيف صندوق', 'Add a box'), onclick: function () { openBox(null); } })]));
      return kids;
    }
    var paid = 0, plan = 0;
    list.forEach(function (b) {
      var i = boxInfo(b), on = Math.round(i.pct / 5), dots = [];
      paid += i.month; plan += i.plan;
      for (var k = 0; k < 20; k++) dots.push(h('i', { class: 'd ' + (k < on ? 'w' : 'e'), style: 'width:8px;height:8px' }));
      kids.push(h('div', { class: 'hero', style: 'flex:0 0 auto;border-radius:40px;' + grad(b.color) }, [
        h('span', { class: 'top' }, [h('span', { text: b.name }), h('span', { class: 'tag', text: T(b.months + ' شهر', b.months + ' months') })]),
        h('span', { class: 'big' }, [num(i.pct + '%', 'pct'), h('span', { text: T('من الهدف', 'of target') })]),
        h('span', { class: 'stats' }, [h('span', { class: 'stat' }, [h('span', { text: T('اتحوّش', 'Saved') }), num(fmt(i.saved))]), h('span', { class: 'stat' }, [h('span', { text: T('الهدف', 'Target') }), num(fmt(b.target))])]),
        h('span', { class: 'dots', style: 'gap:6px', role: 'img', 'aria-label': T(i.pct + ' في المية من الهدف', i.pct + ' percent of the target') }, dots),
        h('span', { class: 'foot' }, [h('span', { text: i.remain <= 0 ? T('الصندوق اتملى', 'The box is full') : T('محتاج ' + fmt(i.need) + ' في الشهر', 'Needs ' + fmt(i.need) + ' a month') }), h('span', { style: 'font-weight:300;color:#E6E8F0', text: T('يخلص ' + monthName(i.end), 'Done ' + monthName(i.end)) })]),
        h('span', { style: 'display:flex;gap:8px;align-items:center' }, [
          h('button', { class: 'pill white', style: 'flex:1 1 auto;height:48px;font-size:15px', text: T('سجّل دفعة', 'Log a payment'), onclick: function () { S.sheet = 'pay'; S.draft = { id: b.id, amount: '', err: '' }; renderSheet(); var f = document.getElementById('f-amount'); if (f) f.focus(); } }),
          h('button', { class: 'round flat', 'aria-label': T('عدّل ' + b.name, 'Edit ' + b.name), html: icon(IC.gear, 18), onclick: function () { openBox(b); } })])]));
    });
    kids.push(h('div', { class: 'card' }, [h('div', { class: 'ttl' }, [h('span', { text: T('الشهر ده', 'This month') }), h('span', { class: 'num', style: 'font-size:15px', text: fmt(paid) + ' / ' + fmt(plan) })]),
      h('div', { class: 'meter', role: 'img', 'aria-label': T('اتحوّش ' + fmt(paid) + ' من ' + fmt(plan) + ' الشهر ده', fmt(paid) + ' of ' + fmt(plan) + ' saved this month') }, [h('i', { style: 'background:#FFFFFF;width:' + (plan > 0 ? Math.min(100, Math.round(paid / plan * 100)) : 0) + '%' })])]));
    kids.push(h('button', { class: 'pill ghost flat', text: T('ضيف صندوق', 'Add a box'), onclick: function () { openBox(null); } }));
    return kids;
  }
  function fmtDay(k) { try { return L.parse(k).toLocaleDateString(S.meta.lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return k; } }
  var WORDS = { strict: ['يوم', 'يومين', 'أيام', 'day', 'days'], flex: ['أسبوع', 'أسبوعين', 'أسابيع', 'week', 'weeks'], growth: ['مرة', 'مرتين', 'مرات', 'time', 'times'] };
  function words(x) { return WORDS[x.strict === 'flex' ? 'flex' : x.strict === 'growth' ? 'growth' : 'strict']; }
  // The unit word that sits beside a number shown on its own.
  function unitFor(x, n) { var w = words(x); return T(n >= 3 && n <= 10 ? w[2] : w[0], n === 1 ? w[3] : w[4]); }
  // A whole count as text: Arabic uses the dual for two and drops the digit for one and two.
  function count(x, n) { var w = words(x); return T(n === 1 ? w[0] : n === 2 ? w[1] : n + ' ' + unitFor(x, n), n + ' ' + (n === 1 ? w[3] : w[4])); }
  function starsText(n) { return T(n === 1 ? 'نجمة واحدة' : n === 2 ? 'نجمتين' : n >= 3 && n <= 10 ? n + ' نجوم' : n === 0 ? 'لسه مفيش نجوم' : n + ' نجمة', n + (n === 1 ? ' star' : ' stars')); }
  function strictName(x) { return x.strict === 'flex' ? T('مرنة', 'Flexible') : x.strict === 'growth' ? T('تطور', 'Growth') : T('ما تتفوتش', 'Never miss'); }
  function lockName(x, at) {
    if (x.strict === 'flex') return T(at + ' أسابيع ورا بعض', at + ' weeks in a row');
    if (x.strict === 'growth') return T(at + ' مرة', at + ' times');
    return at === 365 ? T('سنة كاملة', 'A full year') : T(at + ' يوم ورا بعض', at + ' days in a row');
  }

  // ---------- saving ----------
  function save(x) {
    if (S.mode !== 'cloud' || !col) { render(); return Promise.resolve(); }
    var id = x.id, body = Object.assign({}, x); delete body.id;
    writing[id] = (writing[id] || Promise.resolve()).then(function () { return col.doc(id).set(body); })
      .catch(function () { S.note = T('الحفظ ما تمّش. اتأكد إنك داخل بحسابك وجرّب تاني.', 'That did not save. Check you are signed in and try again.'); render(); });
    render();
    return writing[id];
  }
  function saveMeta() {
    try { localStorage.setItem('bf-lang', S.meta.lang); } catch (e) {}
    if (S.mode !== 'cloud' || !col) return;
    writing._meta = (writing._meta || Promise.resolve()).then(function () { return col.doc('_meta').set({ lang: S.meta.lang, name: S.meta.name || '' }); }).catch(function () {});
  }

  // ---------- actions ----------
  function toggle(x) {
    var t = today(), before = L.locks(x, t).filter(function (l) { return l.open; }).length, starsBefore = allStars();
    x.log = Object.assign({}, x.log);
    if (x.log[t]) { delete x.log[t]; sound('uncheck'); } else { x.log[t] = 1; S.pop = x.id; sound('check'); }
    afterChange(x, before, starsBefore);
  }
  function repair(x) {
    var t = today(), st = L.status(x, t); if (!st.gap) return;
    var before = L.locks(x, t).filter(function (l) { return l.open; }).length, starsBefore = allStars();
    x.log = Object.assign({}, x.log); x.log[st.gapDay] = 'r';
    afterChange(x, before, starsBefore);
  }
  function afterChange(x, before, starsBefore) {
    var t = today(), lk = L.locks(x, t), open = lk.filter(function (l) { return l.open; });
    save(x);
    if (open.length > before) celebrate(x, open[open.length - 1], starsBefore, allStars());
  }
  function move(id, by) {
    var list = sorted(), i = list.findIndex(function (x) { return x.id === id; }), j = i + by;
    if (j < 0 || j >= list.length) return;
    var a = list[i], b = list[j], oa = a.order || 0, ob = b.order || 0;
    if (oa === ob) { ob = oa + by; }
    a.order = ob; b.order = oa; save(a); save(b);
  }
  function okTime(v) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : ''; }
  function seedGoals() {
    if (S.habits.length) return;
    [['h-prayer', T('الصلاة', 'Prayer'), 'strict', 3, 'violet'], ['h-gym', T('الجيم', 'Gym'), 'flex', 3, 'orange'], ['h-reading', T('القراية', 'Reading'), 'flex', 5, 'pink'], ['h-english', T('الإنجليزي', 'English'), 'growth', 3, 'blue']]
      .forEach(function (g, i) { var x = { id: g[0], name: g[1], strict: g[2], target: g[3], cue: '', color: g[4], order: i, created: today(), log: {} }; S.habits.push(x); save(x); });
    render();
  }
  function addItem() {
    var d = S.draft, name = (d.name || '').trim();
    if (!name) { d.err = T('اكتب اسم الحاجة الأول.', 'Give it a name first.'); renderSheet(); return; }
    var list = sorted(), id = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var x = { id: id, name: name.slice(0, 60), strict: d.strict, target: d.target, cue: (d.cue || '').trim().slice(0, 60), time: okTime(d.time), color: d.color,
      order: list.length ? (list[list.length - 1].order || 0) + 1 : 0, created: today(), log: {} };
    S.habits.push(x); S.sheet = null; S.draft = null; renderSheet(); save(x);
  }
  function editItem() {
    var d = S.draft, name = (d.name || '').trim(), x = byId(d.id);
    if (!name) { d.err = T('اكتب اسم الحاجة الأول.', 'Give it a name first.'); renderSheet(); return; }
    if (!x) { closeSheet(); return; }
    x.name = name.slice(0, 60); x.strict = d.strict; x.target = d.target; x.cue = (d.cue || '').trim().slice(0, 60); x.time = okTime(d.time); x.color = d.color;
    S.sheet = null; S.draft = null; renderSheet(); save(x);
  }
  function removeItem(x) {
    S.habits = S.habits.filter(function (y) { return y.id !== x.id; }); S.detail = null; S.confirmDelete = false;
    if (S.mode === 'cloud' && col) col.doc(x.id).delete().catch(function () {});
    render();
  }

  // ---------- views ----------
  function header() {
    var n = allStars(), lv = L.level(n);
    var sub = h('span', { class: 'sub' }, [h('span', { html: starIcon(true, 14) }), h('b', { text: starsText(n) }), h('span', { text: '· ' + T('المستوى ' + lv.level, 'Level ' + lv.level) })]);
    sub.id = 'starchip';
    return h('div', { class: 'head' }, [
      h('img', { src: 'logo.png', alt: 'Better Fly', width: '44', height: '44' }),
      h('div', { class: 'who' }, [h('span', { class: 'hello', text: S.meta.name ? T('أهلاً، ' + S.meta.name, 'Hi, ' + S.meta.name) : T('أهلاً', 'Hi') }), sub]),
      h('button', { class: 'round glass', 'aria-label': T('الإعدادات', 'Settings'), html: icon(IC.gear), onclick: function () { S.sheet = 'settings'; S.draft = { name: S.meta.name || '', lang: S.meta.lang, hap: hapOn, snd: sndOn, nudge: nudgeH() }; renderSheet(); } })
    ]);
  }
  // Summary tiles shown above the list on a wide screen.
  function deskStats(list, t) {
    var done = list.filter(function (x) { return (x.log || {})[t]; }).length, n = list.length, R = 34, C = 2 * Math.PI * R;
    var ring = '<svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true"><circle cx="44" cy="44" r="' + R + '" fill="none" stroke="#FFFFFF1F" stroke-width="8"/>' +
      '<circle cx="44" cy="44" r="' + R + '" fill="none" stroke="#D7F25A" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - (n ? done / n : 0))).toFixed(1) + '" transform="rotate(-90 44 44)"/></svg>';
    var st = allStars(), lv = L.level(st);
    var days = [], best = 0, sum = 0;
    for (var i = 6; i >= 0; i--) { var k = L.shift(t, -i), c = list.filter(function (x) { return (x.log || {})[k]; }).length; days.push({ k: k, c: c }); sum += c; if (c > best) best = c; }
    var names = S.meta.lang === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
    var next = null;
    list.forEach(function (x) { var l = L.locks(x, t).filter(function (q) { return !q.open; })[0]; if (l && (!next || l.left < next.l.left)) next = { x: x, l: l }; });
    return h('div', { class: 'tiles' }, [
      h('div', { class: 'tile' }, [h('span', { class: 'cap', text: T('النهارده', 'Today') }), h('div', { class: 'ringrow' }, [h('span', { class: 'ring', html: ring }),
        h('span', { class: 'col' }, [h('span', { class: 'bignum' }, [num(done), h('i', { text: '/' }), num(n)]), h('span', { class: 'hint', text: done === n ? T('خلصت كله', 'All done') : T('فاضل ' + (n - done), (n - done) + ' left') })])])]),
      h('div', { class: 'tile' }, [h('span', { class: 'cap', text: T('المستوى', 'Level') }), h('span', { class: 'bignum' }, [num(lv.level)]),
        h('span', { class: 'meter' }, [h('i', { style: 'width:' + Math.round(lv.into / lv.need * 100) + '%' })]), h('span', { class: 'hint', text: starsText(st) + ' · ' + T('فاضل ' + (lv.need - lv.into) + ' للمستوى الجاي', (lv.need - lv.into) + ' to the next level') })]),
      h('div', { class: 'tile' }, [h('span', { class: 'cap', text: T('آخر 7 أيام', 'Last 7 days') }), h('div', { class: 'bars', 'aria-hidden': 'true' }, days.map(function (d) {
        return h('span', { class: 'bar' + (d.k === t ? ' now' : '') }, [h('i', { style: 'height:' + (best ? Math.max(8, Math.round(d.c / Math.max(n, best) * 100)) : 8) + '%' + (d.c ? '' : ';opacity:.25') }), h('b', { text: names[L.parse(d.k).getDay()] })]); })),
        h('span', { class: 'hint', text: T('علامات الأسبوع: ' + sum, 'Checks this week: ' + sum) })]),
      h('div', { class: 'tile' }, [h('span', { class: 'cap', text: T('القفل الجاي', 'Next lock') })].concat(next ? [
        h('span', { class: 'bignum' }, [num(next.l.left), h('small', { text: unitFor(next.x, next.l.left) })]),
        h('span', { class: 'lockline' }, [h('span', { class: 'bar', style: 'background:' + main(next.x.color) }), h('span', { text: next.x.name + ' · ' + lockName(next.x, next.l.at) })]),
        h('span', { class: 'hint', text: T('بيفتح ' + starsText(next.l.stars), 'Opens ' + starsText(next.l.stars)) })] : [h('span', { class: 'hint', text: T('كل الأقفال اتفتحت', 'Every lock is open') })]))
    ]);
  }
  function dotsFor(x, t) {
    var out = [], log = x.log || {}, i;
    if (x.strict === 'flex') {
      var ws = L.weekStart(t);
      for (i = 6; i >= 0; i--) { var k = L.shift(ws, -7 * i), ok = L.weekCount(log, k) >= (x.target || 3); out.push(i === 0 && !ok ? 'n' : ok ? 'w' : 'e'); }
      return out;
    }
    if (x.strict === 'growth') { var lk = L.locks(x, t), c = L.total(x); return lk.map(function (l) { return c >= l.at ? 'w' : 'e'; }); }
    var st = L.status(x, t);
    for (i = 13; i >= 0; i--) { var d = L.shift(t, -i), v = log[d]; out.push(v === 'r' ? 'g' : v ? 'w' : i === 0 ? 'n' : (st.gap && d === st.gapDay) ? 'x' : 'e'); }
    return out;
  }
  function heroCard(x, t) {
    var st = L.status(x, t), big, a, b, foot;
    if (st.kind === 'flex') { big = st.streak; a = [T('الأسبوع ده', 'This week'), st.cur + '/' + st.target]; b = [T('الإجمالي', 'Total'), L.total(x)]; foot = T('آخر 7 أسابيع', 'Last 7 weeks'); }
    else if (st.kind === 'growth') { big = L.total(x); var nx = L.locks(x, t).filter(function (l) { return !l.open; })[0]; a = [T('القفل الجاي', 'Next lock'), nx ? nx.at : '-']; b = [T('النجوم', 'Stars'), L.stars(x, t)]; foot = T('الأقفال', 'Locks'); }
    else { big = st.gap && !st.doneToday ? st.paused : st.streak; a = [T('الإجمالي', 'Total'), L.total(x)]; b = [T('الرقم القياسي', 'Best'), L.best(x, t)]; foot = T('آخر 14 يوم', 'Last 14 days'); }
    return h('button', { class: 'hero', style: grad(x.color), 'aria-label': T('تفاصيل ' + x.name, x.name + ' details'), onclick: function () { S.detail = x.id; S.confirmDelete = false; render(); } }, [
      h('span', { class: 'top' }, [h('span', { text: x.name }), h('span', { class: 'tag', text: st.kind === 'strict' && st.gap ? T('واقفة', 'Paused') : strictName(x) })]),
      h('span', { class: 'big' + (S.pop === x.id ? ' roll' : '') }, [num(big), h('span', { text: unitFor(x, big) })]),
      h('span', { class: 'stats' }, [h('span', { class: 'stat' }, [h('span', { text: a[0] }), num(a[1])]), h('span', { class: 'stat' }, [h('span', { text: b[0] }), num(b[1])])]),
      h('span', { class: 'dots', 'aria-hidden': 'true' }, dotsFor(x, t).map(function (c) { return h('i', { class: 'd ' + c }); })),
      h('span', { class: 'foot' }, [h('span', { text: foot }), h('span', { text: T('التفاصيل', 'Details') })])
    ]);
  }
  function rowFor(x, t) {
    var st = L.status(x, t), meta = strictName(x), warn = false;
    if (st.kind === 'flex') meta += ' · ' + T(st.cur + ' من ' + st.target + ' الأسبوع ده', st.cur + ' of ' + st.target + ' this week');
    else if (x.cue) meta += ' · ' + x.cue;
    if (st.kind === 'strict' && st.gap) { meta = T('امبارح فايت · وصّله النهارده', 'Yesterday missed · repair it today'); warn = true; }
    var txt = h('button', { class: 'txt', 'aria-label': T('تفاصيل ' + x.name, x.name + ' details'), onclick: function () { S.detail = x.id; S.confirmDelete = false; render(); } },
      [h('span', { text: x.name }), h('span', { class: warn ? 'warn' : '', text: meta })]);
    var end;
    if (S.edit) end = h('span', { style: 'display:flex;gap:4px;direction:ltr' }, [
      h('button', { class: 'round flat', 'aria-label': T('طلّع ' + x.name, 'Move ' + x.name + ' up'), html: icon(IC.up, 16), onclick: function () { move(x.id, -1); } }),
      h('button', { class: 'round flat', 'aria-label': T('نزّل ' + x.name, 'Move ' + x.name + ' down'), html: icon(IC.down, 16), onclick: function () { move(x.id, 1); } })]);
    else end = h('button', { class: 'round check ' + (st.doneToday ? 'on' : 'flat') + (S.pop === x.id ? ' pop' : ''), style: st.doneToday ? 'background:' + main(x.color) : '', 'aria-pressed': st.doneToday ? 'true' : 'false',
      'aria-label': x.name + (st.doneToday ? T(': اتعملت', ': done') : T(': علّم إنها اتعملت', ': mark as done')), html: st.doneToday ? icon(IC.check, 18) : '', onclick: function () { toggle(x); } });
    return h('div', { class: 'row' + (S.pop === x.id ? ' hit' : ''), style: '--c:' + main(x.color) }, [h('span', { class: 'bar', style: 'background:' + main(x.color) }), txt,
      h('span', { class: 'mini', 'aria-hidden': 'true' }, [num(st.kind === 'growth' ? L.total(x) : st.streak), h('small', { text: unitFor(x, st.kind === 'growth' ? L.total(x) : st.streak) })]), end]);
  }
  function homeView() {
    var t = today(), list = sorted(), kids = [header()];
    if (S.note) kids.push(h('div', { class: 'banner', role: 'status', text: S.note }));
    if (!S.ready) { kids.push(h('div', { class: 'empty' }, [h('span', { class: 'note', text: T('بنحمّل حاجاتك…', 'Loading your items…') })])); return kids; }
    if (!list.length) {
      kids.push(h('div', { class: 'empty' }, [h('h2', { text: T('ابدأ بأول حاجة', 'Start with your first item') }),
        h('span', { class: 'note', text: T('ضيف عادة واحدة أو اتنين بس في الأول. كل يوم تعلّم عليها بدوسة، والأبلكيشن يحسب السلسلة والأقفال والنجوم.', 'Add just one or two habits to begin. Mark each one with a tap every day, and the app keeps the streak, locks and stars.') }),
        h('button', { class: 'pill white', text: T('ضيف حاجة', 'Add an item'), onclick: openAdd }),
        h('button', { class: 'pill ghost flat', text: T('ضيف أهدافي الأربعة', 'Add my four goals'), onclick: seedGoals })]));
      return kids;
    }
    if (S.car >= list.length) S.car = 0;
    var car = h('div', { class: 'car', id: 'car', tabindex: '0', 'aria-label': T('حاجاتك', 'Your items') }, list.map(function (x) { return heroCard(x, t); }));
    car.addEventListener('scroll', onCarScroll, { passive: true });
    car.addEventListener('pointerdown', pauseCar); car.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { pauseCar(); goCar(S.car + ((e.key === 'ArrowRight') === (S.meta.lang === 'en') ? 1 : -1), true); e.preventDefault(); }
    });
    var colA = [car], colB = [];
    if (list.length > 1) colA.push(h('div', { class: 'pager', id: 'pager' }, list.map(function (x, i) {
      return h('button', { 'aria-label': T('اعرض ' + x.name, 'Show ' + x.name), 'aria-current': i === S.car ? 'true' : 'false', onclick: function () { pauseCar(); goCar(i, true); } }, [h('i')]);
    })));
    var done = list.filter(function (x) { return (x.log || {})[t]; }).length;
    colB.push(h('div', { class: 'sec' }, [h('h2', { text: T('النهارده', 'Today') }), h('span', { class: 'count', text: T(done + ' من ' + list.length, done + ' of ' + list.length) }),
      list.length > 1 ? h('button', { class: 'link', 'aria-pressed': S.edit ? 'true' : 'false', text: S.edit ? T('تمام', 'Done') : T('رتّب', 'Reorder'), onclick: function () { S.edit = !S.edit; render(); } }) : null]));
    colB.push(h('div', { class: 'rows' }, list.map(function (x) { return rowFor(x, t); })));
    kids.push(deskStats(list, t));
    kids.push(h('div', { class: 'split' }, [h('div', { class: 'col a' }, colA), h('div', { class: 'col b' }, colB)]));
    return kids;
  }
  function soonView(title, text) {
    return [h('div', { class: 'head' }, [h('h1', { text: title })]), h('div', { class: 'empty' }, [h('h2', { text: T('لسه جاية', 'Coming next') }), h('span', { class: 'note', text: text })])];
  }
  function detailView(x) {
    var t = today(), st = L.status(x, t), log = x.log || {}, kids = [];
    kids.push(h('div', { class: 'head' }, [
      h('button', { class: 'round glass', 'aria-label': T('رجوع', 'Back'), html: icon(IC.back, 18), style: S.meta.lang === 'en' ? '' : 'transform:scaleX(-1)', onclick: function () { S.detail = null; render(); } }),
      h('h1', { text: x.name }), h('span', { class: 'tag', text: strictName(x) })]));
    var big = st.kind === 'growth' ? L.total(x) : (st.kind === 'strict' && st.gap && !st.doneToday) ? st.paused : st.streak;
    var label = st.kind === 'growth' ? unitFor(x, big) : (st.kind === 'strict' && st.gap) ? T(unitFor(x, big) + ' · واقفة لحد ما توصّل', unitFor(x, big) + ' · paused until repaired') : T(unitFor(x, big) + ' ورا بعض', unitFor(x, big) + ' in a row');
    var repairs = Object.keys(log).filter(function (k) { return log[k] === 'r'; }).length;
    var stats = st.kind === 'flex'
      ? [[T('الأسبوع ده', 'This week'), st.cur + '/' + st.target], [T('الإجمالي', 'Total'), L.total(x)], [T('الرقم القياسي', 'Best'), L.best(x, t)]]
      : st.kind === 'growth' ? [[T('الإجمالي', 'Total'), L.total(x)], [T('النجوم', 'Stars'), L.stars(x, t)]]
      : [[T('الإجمالي', 'Total'), L.total(x)], [T('وصلات', 'Repairs'), repairs], [T('الرقم القياسي', 'Best'), L.best(x, t)]];
    kids.push(h('div', { class: 'hero', style: 'flex:0 0 auto;border-radius:40px;' + grad(x.color) }, [
      h('span', { class: 'big' }, [num(big), h('span', { text: label })]),
      h('span', { class: 'stats' }, stats.map(function (s, i) { return h('span', { class: 'stat', style: i === 1 && stats.length === 3 ? 'align-items:center' : '' }, [h('span', { text: s[0] }), num(s[1])]); }))]));
    if (st.kind === 'strict' && st.gap) kids.push(h('div', { class: 'repair' }, [
      h('div', { class: 'ttl' }, [h('span', { text: T('امبارح فات', 'Yesterday was missed') }), h('span', { class: 'tag', text: T('لحد آخر النهارده', 'Until end of today') })]),
      h('span', { class: 'note', text: fmtDay(st.gapDay) + '. ' + T('اقضي اللي فاتك وعلّم هنا، والسلسلة ترجع متصلة واليوم يبان دهبي.', 'Make up what you missed and mark it here. The streak reconnects and the day shows in gold.') }),
      h('button', { class: 'pill gold', text: T('قضيت اللي فاتني', 'I made it up'), onclick: function () { repair(x); } }),
      h('span', { class: 'note', style: 'font-size:12px;color:#C4C8D0', text: T('لو النهارده عدّى من غير ما توصّله، السلسلة تبدأ من 1 وأيامك كلها تفضل في الإجمالي.', 'If today passes without repairing it, the streak restarts from 1 and all your days stay in the total.') })]));
    // last 5 weeks
    var ws = L.weekStart(t), start = L.shift(ws, -28), cells = [];
    (S.meta.lang === 'en' ? ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'] : ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج']).forEach(function (w) { cells.push(h('span', { class: 'wd', text: w })); });
    for (var i = 0; i < 35; i++) {
      var k = L.shift(start, i), v = log[k], c = k > t ? 'o' : v === 'r' ? 'g' : v ? 'w' : k === t ? 'n' : (st.kind === 'strict' && st.gap && k === st.gapDay) ? 'x' : (x.created && k < x.created) ? 'o' : 'e';
      cells.push(h('span', { class: 'd ' + c }));
    }
    var leg = function (c, s) { return h('span', {}, [h('i', { class: 'd ' + c }), h('span', { text: s })]); };
    kids.push(h('div', { class: 'card' }, [h('div', { class: 'ttl' }, [h('span', { text: T('آخر 5 أسابيع', 'Last 5 weeks') }),
      h('span', { class: 'legend' }, [leg('w', T('اتعمل', 'Done')), leg('g', T('اتوصّل', 'Repaired')), leg('n', T('النهارده', 'Today'))])]), h('div', { class: 'cal', role: 'img', 'aria-label': T('آخر 5 أسابيع يوم بيوم', 'The last 5 weeks, day by day') }, cells)]));
    // locks
    var lk = L.locks(x, t), openN = lk.filter(function (l) { return l.open; }).length, nextSeen = false;
    kids.push(h('div', { class: 'sec' }, [h('h2', { text: T('الأقفال', 'Locks') }), h('span', { class: 'count', text: T(openN + ' من ' + lk.length + ' اتفتحوا', openN + ' of ' + lk.length + ' open') })]));
    var cur = L.current(x, t);
    kids.push(h('div', { class: 'rows' }, lk.map(function (l) {
      var st2 = h('span', { class: 'st' }, [h('span', { html: starIcon(l.open) }), num(l.stars)]);
      if (l.open) return h('div', { class: 'lock' }, [h('span', { class: 'ic', style: 'background:' + main(x.color), html: icon(IC.check, 14) }), h('span', { class: 'txt' }, [h('span', { text: lockName(x, l.at) }), h('span', { text: T('اتفتح', 'Open') })]), st2]);
      var leftTxt = T('فاضل ' + count(x, l.left), count(x, l.left) + ' left');
      if (!nextSeen) { nextSeen = true;
        return h('div', { class: 'lock next' }, [h('div', { class: 'line' }, [num(l.at, 'at'), h('span', { class: 'txt' }, [h('span', { text: T('القفل الجاي', 'Next lock') }), h('span', { text: leftTxt })]), st2]),
          h('div', { class: 'meter', role: 'img', 'aria-label': T(cur + ' من ' + l.at, cur + ' of ' + l.at) }, [h('i', { style: 'width:' + Math.min(100, Math.round(cur / l.at * 100)) + '%' })])]);
      }
      return h('div', { class: 'lock shut' }, [h('span', { class: 'ic', html: icon(IC.lock, 14) }), h('span', { class: 'txt' }, [h('span', { text: lockName(x, l.at) }), h('span', { text: leftTxt })]), st2]);
    })));
    kids.push(h('button', { class: 'pill ' + (st.doneToday ? 'ghost flat' : 'white'), text: st.doneToday ? T('شيل علامة النهارده', 'Unmark today') : T('علّم النهارده', 'Mark today'), onclick: function () { toggle(x); } }));
    kids.push(h('button', { class: 'pill ghost flat', text: T('عدّل الحاجة دي', 'Edit this item'), onclick: function () { S.sheet = 'edit'; S.draft = { id: x.id, name: x.name, strict: x.strict || 'strict', target: x.target || 3, cue: x.cue || '', time: x.time || '', color: x.color || 'violet', err: '' }; renderSheet(); } }));
    kids.push(h('button', { class: 'danger', text: S.confirmDelete ? T('متأكد؟ دوس تاني عشان تمسحها بكل أيامها', 'Sure? Tap again to delete it with all its days') : T('امسح الحاجة دي', 'Delete this item'),
      onclick: function () { if (S.confirmDelete) removeItem(x); else { S.confirmDelete = true; render(); } } }));
    return kids;
  }

  // ---------- growth: English, soft skills, and Claude on the side ----------
  // Twelve weekly principles drawn from Dale Carnegie's "How to Win Friends and Influence People", restated in our own words, each with one mission.
  var PRINCIPLES = [
    ['ما تنتقدش', 'Hold back criticism', 'النقد بيخلّي التاني يدافع عن نفسه بدل ما يسمعك.', 'Criticism makes people defend themselves instead of listening.', 'عدّي يوم كامل من غير ما تنتقد أو تشتكي من حد، حتى لو عندك حق تتضايق.', 'Go one full day without criticising or complaining about anyone, even when you have a reason to.'],
    ['قدّر بصدق', 'Appreciate sincerely', 'الناس بتفتكر اللي قدّر شغلها بتفاصيله، مش اللي جاملها.', 'People remember specific appreciation, not flattery.', 'قول لحد على حاجة محددة عملها كويس، وقول ليه عجبتك.', 'Tell someone one specific thing they did well, and why it mattered.'],
    ['ابدأ من اللي هو عايزه', 'Start from what they want', 'قبل ما تطلب، اسأل نفسك: هو هيستفيد إيه؟', 'Before you ask, work out what is in it for them.', 'اطلب طلب واحد وابدأ كلامك بفايدته هو، مش بحاجتك إنت.', 'Make one request and open with their benefit, not your need.'],
    ['اهتم بالناس بجد', 'Be genuinely interested', 'الاهتمام الحقيقي بيفتح أبواب الشطارة ما بتفتحهاش.', 'Real interest opens doors that cleverness does not.', 'اسأل حد تلات أسئلة عن حاجة تهمّه هو، واسمع الإجابة للآخر.', 'Ask someone three questions about something they care about, and hear each answer out.'],
    ['ابتسم وابدأ إنت', 'Smile and go first', 'أول ثواني بتحدد شكل الكلام كله.', 'The first seconds set the tone of the whole exchange.', 'ابدأ إنت بالسلام والابتسامة مع حد عادة ما بتبدأش معاه.', 'Be the one to greet and smile first with someone you usually do not start with.'],
    ['افتكر الاسم', 'Remember the name', 'اسم الشخص أهم كلمة عنده.', 'A person\'s name is the word they care about most.', 'استخدم اسم الشخص مرتين في الكلام، وافتكر اسم حد جديد قابلته.', 'Use a person\'s name twice in conversation, and remember the name of someone new.'],
    ['اسمع أكتر ما تتكلم', 'Listen more than you talk', 'اللي بيسمع كويس بيتشاف إنه بيتكلم كويس.', 'A good listener is remembered as a good talker.', 'في مناقشة واحدة، ما تقاطعش، ولخّص كلامه قبل ما ترد.', 'In one conversation, do not interrupt, and sum up what they said before you reply.'],
    ['اتكلم في اللي يهمّه', 'Talk about their interests', 'الطريق لأي حد بيعدّي من الحاجة اللي بيحبها.', 'The way to anyone runs through what they love.', 'اعرف حاجة واحدة بيحبها زميل أو عميل، وافتح الكلام بيها.', 'Find one thing a colleague or client loves and open with it.'],
    ['حسّسه بقيمته', 'Make them feel they matter', 'كل واحد عايز يحس إن وجوده فارق.', 'Everyone wants to feel they make a difference.', 'قول لحد إزاي شغله أو مساعدته فرقت معاك فعلًا.', 'Tell someone how their work or help really made a difference to you.'],
    ['سيب الجدال', 'Skip the argument', 'الجدال حتى لو كسبته بتخسر صاحبه.', 'Win the argument and you still lose the person.', 'في خلاف واحد، ما تحاولش تكسب. اسأل: إيه اللي مخلّيك شايفها كده؟', 'In one disagreement, do not try to win. Ask what makes them see it that way.'],
    ['ما تقولش إنت غلطان', 'Never say you are wrong', 'ابدأ باحتمال إنك إنت اللي فاتتك حاجة.', 'Open with the chance that you are the one who missed something.', 'لما تختلف مع حد، ابدأ بـ"يمكن أنا فاهم غلط، بس..." وكمّل رأيك.', 'When you disagree, open with "I may have this wrong, but..." and then give your view.'],
    ['اعترف بغلطتك بسرعة', 'Own your mistake fast', 'الاعتراف السريع بيقفل الموضوع قبل ما يكبر.', 'A quick admission closes the matter before it grows.', 'أول غلطة تعملها الأسبوع ده، قولها إنت قبل ما حد يكتشفها، ومعاها الحل.', 'The first mistake you make this week, say it yourself before anyone finds it, with the fix.']
  ];
  var LEVELS = [['مع حد قريب', 'With someone close'], ['مع زميل', 'With a colleague'], ['مع عميل أو مدير', 'With a client or manager']];
  function saveGrowth() {
    render();
    if (S.mode !== 'cloud' || !col) return;
    var body = JSON.parse(JSON.stringify(S.growth));
    writing._growth = (writing._growth || Promise.resolve()).then(function () { return col.doc('_growth').set(body); })
      .catch(function () { S.note = T('الحفظ ما تمّش. جرّب تاني.', 'That did not save. Try again.'); render(); });
  }
  function weekOf() { var g = S.growth; if (!g.softStart) return -1; var d = Math.round((L.parse(today()) - L.parse(g.softStart)) / 86400000); return Math.max(0, Math.floor(d / 7)); }
  function english() { return byId('h-english'); }
  function toggleEnglish() {
    var x = english();
    if (!x) { x = { id: 'h-english', name: T('الإنجليزي', 'English'), strict: 'growth', target: 3, cue: '', color: 'blue', order: sorted().length, created: today(), log: {} }; S.habits.push(x); }
    toggle(x);
  }
  function saveTest() {
    var d = S.draft, n = toNum(d.score);
    if (n <= 0 || n > 100) { d.err = T('اكتب درجة من 1 لـ100.', 'Enter a score from 1 to 100.'); renderSheet(); return; }
    S.growth.tests = (S.growth.tests || []).concat([{ d: today(), score: Math.round(n) }]).slice(-20);
    closeSheet(); saveGrowth();
  }
  function saveAttempt() {
    var d = S.draft, said = (d.said || '').trim();
    if (!said) { d.err = T('اكتب قلت إيه، ولو في سطر.', 'Write what you said, even in one line.'); renderSheet(); return; }
    var sb = allStars();
    S.growth.attempts = (S.growth.attempts || []).concat([{ d: today(), p: d.p, level: d.level, hard: d.hard, said: said.slice(0, 240), got: (d.got || '').trim().slice(0, 240), next: (d.next || '').trim().slice(0, 240) }]).slice(-120);
    closeSheet(); saveGrowth();
    var n = S.growth.attempts.length;
    if (n % 3 === 0) celebrate({ name: T('السوفت سكيلز', 'Soft skills'), color: 'pink' }, { at: n }, sb, allStars(), { big: n, line: T(n + ' محاولات حقيقية', n + ' real attempts') });
  }
  function growthView() {
    var t = today(), g = S.growth, kids = [h('div', { class: 'head' }, [h('h1', { text: T('التطور', 'Growth') })])];
    if (S.note) kids.push(h('div', { class: 'banner', role: 'status', text: S.note }));
    // English
    var x = english(), done = !!(x && (x.log || {})[t]), uses = Object.keys(g.uses || {}).reduce(function (n, k) { return n + g.uses[k]; }, 0), last = (g.tests || [])[(g.tests || []).length - 1];
    kids.push(h('div', { class: 'hero', style: 'flex:0 0 auto;border-radius:40px;' + grad('blue') }, [
      h('span', { class: 'top' }, [h('span', { text: T('الإنجليزي', 'English') }), h('button', { class: 'tag', style: 'min-height:32px', text: g.source ? g.source : T('بتتعلم منين؟', 'Where do you learn?'), onclick: function () { S.sheet = 'source'; S.draft = { source: g.source || '' }; renderSheet(); } })]),
      h('span', { class: 'big' }, [num(x ? L.total(x) : 0), h('span', { text: T('يوم مذاكرة', 'study days') })]),
      h('span', { class: 'stats' }, [h('span', { class: 'stat' }, [h('span', { text: T('استخدمته في الشغل', 'Used at work') }), num(uses)]), h('span', { class: 'stat' }, [h('span', { text: T('آخر اختبار', 'Last test') }), num(last ? last.score : '-')])]),
      h('span', { class: 'acts' }, [
        h('button', { class: 'pill ' + (done ? 'ghost flat' : 'white'), text: done ? T('ذاكرت النهارده ✓', 'Studied today ✓') : T('ذاكرت النهارده', 'I studied today'), 'aria-pressed': done ? 'true' : 'false', onclick: toggleEnglish }),
        h('button', { class: 'pill ghost flat', text: T('+ استخدمته في الشغل', '+ Used it at work'), onclick: function () { g.uses = Object.assign({}, g.uses); g.uses[t] = (g.uses[t] || 0) + 1; saveGrowth(); } }),
        h('button', { class: 'pill ghost flat', text: T('درجة اختبار', 'Test score'), onclick: function () { S.sheet = 'test'; S.draft = { score: '', err: '' }; renderSheet(); var f = document.getElementById('f-score'); if (f) f.focus(); } }),
        h('button', { class: 'pill ghost flat', text: T('اسأل كلود', 'Ask Claude'), onclick: function () { openChat('english'); } })]),
      h('span', { class: 'note', style: 'font-size:12px', text: T('المذاكرة نفسها من مصدرك برّه. هنا بتسجّل، وكلود على جنب لو عايز تسأل أو تتمرن.', 'The studying itself happens with your own source. Here you log it, and Claude is on the side if you want to ask or practise.') })]));
    // soft skills
    var w = weekOf(), n = (g.attempts || []).length, lvl = Math.min(2, Math.floor(n / 3));
    if (w < 0) {
      kids.push(h('div', { class: 'empty' }, [h('h2', { text: T('السوفت سكيلز', 'Soft skills') }),
        h('span', { class: 'note', text: T('كل أسبوع مبدأ واحد من كتاب كارنيجي ومعاه مهمة حقيقية. تتمرن عليها مع كلود، تجرّبها في موقف حقيقي، وتسجّل اللي حصل.', 'One principle from Carnegie\'s book each week, with a real mission. Rehearse it with Claude, try it in a real situation, and log what happened.') }),
        h('button', { class: 'pill white', text: T('ابدأ أول مبدأ', 'Start the first principle'), onclick: function () { g.softStart = t; saveGrowth(); } })]));
    } else {
      var pi = w % PRINCIPLES.length, p = PRINCIPLES[pi], pick = S.softLevel == null ? lvl : S.softLevel, mine = (g.attempts || []).filter(function (a) { return a.p === pi; }).length;
      kids.push(h('div', { class: 'hero', style: 'flex:0 0 auto;border-radius:40px;' + grad('pink') }, [
        h('span', { class: 'top' }, [h('span', { text: T('السوفت سكيلز', 'Soft skills') }), h('span', { class: 'tag', text: T('الأسبوع ' + (pi + 1) + ' من ' + PRINCIPLES.length, 'Week ' + (pi + 1) + ' of ' + PRINCIPLES.length) })]),
        h('span', { style: 'display:flex;flex-direction:column;gap:6px' }, [h('span', { style: 'font-size:22px;font-weight:400', text: T(p[0], p[1]) }), h('span', { class: 'note', text: T(p[2], p[3]) })]),
        h('span', { style: 'display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:20px;background:#00000040' }, [h('span', { style: 'font-size:12px;color:#E6E8F0', text: T('مهمة الأسبوع', 'This week\'s mission') }), h('span', { style: 'font-size:15px;line-height:1.6', text: T(p[4], p[5]) })]),
        h('span', { class: 'chips' }, LEVELS.map(function (l, k) { return h('button', { class: k === pick ? '' : 'flat', 'aria-pressed': k === pick ? 'true' : 'false', text: T(l[0], l[1]), onclick: function () { S.softLevel = k; render(); } }); })),
        h('span', { class: 'acts' }, [
          h('button', { class: 'pill white', text: T('بروفة مع كلود', 'Rehearse with Claude'), onclick: function () { openChat('rehearse', { p: pi, level: pick }); } }),
          h('button', { class: 'pill ghost flat', text: T('سجّل اللي حصل', 'Log what happened'), onclick: function () { S.sheet = 'attempt'; S.draft = { p: pi, level: pick, hard: 5, said: '', got: '', next: '', err: '' }; renderSheet(); } })]),
        h('span', { class: 'foot' }, [h('span', { text: T('محاولات الأسبوع ده: ' + mine, 'Attempts this week: ' + mine) }), h('span', { style: 'font-weight:300;color:#E6E8F0', text: T('الإجمالي ' + n + ' · نجمة كل 3', 'Total ' + n + ' · a star every 3') })])]));
      (g.attempts || []).slice(-3).reverse().forEach(function (a) {
        var pp = PRINCIPLES[a.p] || PRINCIPLES[0];
        kids.push(h('div', { class: 'card' }, [h('div', { class: 'ttl' }, [h('span', { text: T(pp[0], pp[1]) }), h('span', { class: 'legend', text: T((LEVELS[a.level] || LEVELS[0])[0], (LEVELS[a.level] || LEVELS[0])[1]) + ' · ' + T('صعوبة ' + a.hard, 'difficulty ' + a.hard) })]),
          h('span', { class: 'note', text: T('قلت: ', 'Said: ') + a.said }), a.got ? h('span', { class: 'note', text: T('حصل: ', 'Result: ') + a.got }) : null, a.next ? h('span', { class: 'note', style: 'color:#D7F25A', text: T('المرة الجاية: ', 'Next time: ') + a.next }) : null]));
      });
    }
    return kids;
  }

  // Claude inside the page. Nothing here is saved: a chat lives only while it is open.
  var sampler = null, chatAbort = null;
  function openChat(mode, ctx) {
    if (window.BF && window.BF.standalone) {
      S.chat = { mode: mode, ctx: ctx || {} }; var brief = chatBrief(); S.chat = null;
      try { window.open('https://claude.ai/new?q=' + encodeURIComponent(brief + (mode === 'rehearse' ? '\n\nStart the scene.' : '')), '_blank', 'noopener'); } catch (e) {}
      return;
    }
    if (chatAbort) { try { chatAbort.abort(); } catch (e) {} }
    S.chat = { mode: mode, ctx: ctx || {}, msgs: [], busy: false, err: '', draft: '' };
    renderChat();
    if (mode === 'rehearse') ask(T('ابدأ المشهد.', 'Start the scene.'), true);
  }
  function chatBrief() {
    var c = S.chat;
    if (c.mode === 'rehearse') { var p = PRINCIPLES[c.ctx.p], l = LEVELS[c.ctx.level];
      return 'You are a rehearsal partner inside a personal growth app. The user is practising one people-skill before trying it in real life.\nPrinciple: ' + p[1] + ' (' + p[0] + '). Mission: ' + p[5] + '\nSetting: ' + l[1] + '. The user works as a graphic designer.\n' +
        'Play the OTHER person in a realistic, short everyday scene where this mission would come up. Reply in ' + (S.meta.lang === 'en' ? 'English' : 'Egyptian Arabic, everyday spoken style') + ' (switch language if the user does). Keep each turn to one to three short sentences. Be realistic, not easy: push back a little the way a real person would. Stay in character and do not coach or explain until the user asks for feedback. On your first turn, set the scene in one short line in brackets, then speak first as the other person.'; }
    return 'You are a side assistant for English inside a personal growth app. The user is an Egyptian graphic designer who studies English mainly with another source' + (S.growth.source ? ' (' + S.growth.source + ')' : '') + ', so do not run a course. Help with what they ask: explain something, practise a short work conversation, or correct a sentence. If they write in English, reply in clear simple English and, only when needed, end with one line starting "Fix:" that corrects their single most useful mistake. If they write in Arabic, explain in Egyptian Arabic with English examples. Keep replies short.';
  }
  function ask(text, hidden) {
    var c = S.chat; if (!c || c.busy) return;
    text = (text || '').trim(); if (!text) return;
    c.msgs.push({ role: 'user', content: text, hidden: !!hidden }); c.draft = ''; c.err = ''; c.busy = true;
    var reply = { role: 'assistant', content: '' }; c.msgs.push(reply); renderChat();
    var use = window.claude && window.claude.use;
    var fail = function (m) { c.busy = false; c.msgs.pop(); c.err = m; renderChat(); };
    if (!use) { fail(T('كلود مش متاح في العرض ده. افتح الأبلكيشن من حسابك.', 'Claude is not available in this view. Open the app from your account.')); return; }
    (sampler ? Promise.resolve(sampler) : use('sample').then(function (f) { sampler = f; return f; })).then(function (sample) {
      if (!sample) { fail(T('كلود مش متاح في العرض ده. افتح الأبلكيشن من حسابك.', 'Claude is not available in this view. Open the app from your account.')); return; }
      var hist = c.msgs.slice(0, -1).map(function (m) { return { role: m.role, content: m.content }; });
      hist[0] = { role: 'user', content: chatBrief() + '\n\n' + hist[0].content };
      chatAbort = new AbortController();
      return sample(hist, { cache: false, signal: chatAbort.signal, onText: function (e) { reply.content = e.text; var b = document.getElementById('chat-live'); if (b) { b.textContent = e.text; var box = document.getElementById('chat-box'); if (box) box.scrollTop = box.scrollHeight; } } })
        .then(function (r) { if (S.chat !== c) return; reply.content = (r && r.text) || reply.content; c.busy = false; renderChat(); });
    }).catch(function (e) {
      if (S.chat !== c) return;
      var code = e && e.code;
      fail(code === 'not_granted' ? T('كلود محتاج إذنك عشان يشتغل هنا.', 'Claude needs your permission to work here.') : code === 'rate_limited' ? T('وصلت للحد دلوقتي. جرّب بعد شوية.', 'You have hit the limit for now. Try again in a while.') : T('الرد ما وصلش. جرّب تاني.', 'The reply did not arrive. Try again.'));
    });
  }
  function closeChat() { if (chatAbort) { try { chatAbort.abort(); } catch (e) {} } S.chat = null; renderChat(); }
  function renderChat() {
    var old = app.querySelector(':scope > .chat'); if (old) old.remove();
    var c = S.chat; if (!c) return;
    var shown = c.msgs.filter(function (m) { return !m.hidden; });
    var box = h('div', { class: 'chat-box', id: 'chat-box', 'aria-live': 'polite' }, shown.map(function (m, i) {
      var live = c.busy && i === shown.length - 1 && m.role === 'assistant';
      return h('div', { class: 'bub ' + (m.role === 'user' ? 'me' : 'ai'), id: live ? 'chat-live' : null, dir: 'auto', text: m.content || (live ? T('بيفكّر…', 'Thinking…') : '') });
    }));
    if (!shown.length && c.mode === 'english') box.appendChild(h('div', { class: 'chips', style: 'flex-direction:column' }, [
      [T('نتكلم 5 دقايق عن شغلي', 'Let us talk about my work for 5 minutes'), 'Let\'s have a short conversation in English about my design work. Ask me one question at a time.'],
      [T('صحّح لي جملة', 'Correct a sentence for me'), ''], [T('اشرح لي حاجة مش فاهمها', 'Explain something I do not get'), '']].map(function (q) {
      return h('button', { class: 'flat', style: 'flex:0 0 auto', text: q[0], onclick: function () { if (q[1]) ask(q[1]); else { var f = document.getElementById('chat-in'); if (f) f.focus(); } } }); })));
    var inp = h('input', { id: 'chat-in', type: 'text', maxlength: '600', autocomplete: 'off', dir: 'auto', placeholder: c.mode === 'rehearse' ? T('ردّك…', 'Your reply…') : T('اكتب سؤالك…', 'Type your question…'), value: c.draft || '' });
    inp.addEventListener('input', function () { c.draft = inp.value; });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(inp.value); } });
    var el = h('div', { class: 'chat', dir: S.meta.lang === 'en' ? 'ltr' : 'rtl', role: 'dialog', 'aria-label': T('كلود', 'Claude') }, [
      h('div', { class: 'head' }, [h('h1', { style: 'font-size:18px', text: c.mode === 'rehearse' ? T('بروفة: ', 'Rehearsal: ') + T(PRINCIPLES[c.ctx.p][0], PRINCIPLES[c.ctx.p][1]) : T('كلود للإنجليزي', 'Claude for English') }),
        h('button', { class: 'round glass', 'aria-label': T('إغلاق', 'Close'), html: icon(IC.x, 16), onclick: closeChat })]),
      box,
      c.err ? h('span', { class: 'err', role: 'alert', text: c.err }) : null,
      c.mode === 'rehearse' && shown.length > 1 ? h('button', { class: 'pill ghost flat', disabled: c.busy ? '' : null, text: T('خلّصت، قيّمني', 'I am done, give me feedback'), onclick: function () {
        ask(S.meta.lang === 'en' ? 'Step out of the role now. Give me feedback on how I handled it: two things I did well, one thing to change, and one sentence I could have said instead. Keep it short.' : 'اخرج من الدور دلوقتي. قيّمني: حاجتين عملتهم صح، حاجة واحدة أغيّرها، وجملة بديلة كنت أقدر أقولها. باختصار.'); } }) : null,
      h('div', { class: 'chat-row' }, [inp, h('button', { class: 'round glass', 'aria-label': T('ابعت', 'Send'), disabled: c.busy ? '' : null, html: icon(IC.up, 18), onclick: function () { ask(inp.value); } })]),
      h('span', { class: 'note', style: 'font-size:12px;color:#9AA0AA;text-align:center', text: T('الشات ده مش بيتحفظ، وبيتحسب من استخدام حسابك في كلود.', 'This chat is not saved, and it counts against your Claude usage.') })]);
    app.appendChild(el); box.scrollTop = box.scrollHeight;
    if (!c.busy) inp.focus();
  }

  // ---------- render ----------
  function render() {
    var top = (document.getElementById('scroll') || {}).scrollTop || 0, sameView = app.getAttribute('data-view');
    var x = S.detail ? byId(S.detail) : null; if (S.detail && !x) S.detail = null;
    var viewKey = x ? 'd:' + x.id : S.tab, kids;
    if (x) kids = detailView(x);
    else if (S.tab === 'money') kids = moneyView();
    else if (S.tab === 'growth') kids = growthView();
    else if (S.tab === 'trend') kids = soonView(T('المنحنى', 'Trend'), T('التزامك أسبوع بأسبوع مقارنة بمتوسطك. هيظهر لما يبقى فيه كام أسبوع من البيانات.', 'Your commitment week by week against your own average. It appears once there are a few weeks of data.'));
    else kids = homeView();
    var scroll = h('div', { class: 'scroll', id: 'scroll' }, kids);
    var glowC = x ? main(x.color) : S.tab === 'today' ? main((sorted()[S.car] || {}).color) : S.tab === 'money' ? main((S.boxes[0] || { color: 'green' }).color) : S.tab === 'growth' ? main('blue') : '#5B4BD6';
    var keep = ['veil', 'full', 'cel', 'chat'].map(function (c) { return app.querySelector(':scope > .' + c); }).filter(Boolean);
    app.textContent = '';
    app.setAttribute('data-view', viewKey); app.setAttribute('dir', S.meta.lang === 'en' ? 'ltr' : 'rtl'); document.documentElement.lang = S.meta.lang;
    app.appendChild(scroll);
    app.appendChild(h('div', { class: 'glow', id: 'glow', 'aria-hidden': 'true', style: 'background:radial-gradient(closest-side, ' + glowC + ' 0%, transparent 100%)' }));
    if (!x) {
      var tabs = [['today', T('اليوم', 'Today')], ['money', T('الفلوس', 'Money')], ['growth', T('التطور', 'Growth')], ['trend', T('المنحنى', 'Trend')]];
      app.appendChild(h('div', { class: 'dock' }, [
        h('div', { class: 'tabs glass' }, [h('span', { class: 'blob', 'aria-hidden': 'true' })].concat(tabs.map(function (p) { return h('button', { 'aria-current': S.tab === p[0] ? 'page' : null, text: p[1], onclick: function () { if (S.tab === p[0]) return; S.tab = p[0]; S.edit = false; render(); } }); }))),
        h('button', { class: 'round glass add', 'aria-label': S.tab === 'money' ? T('إضافة صندوق', 'Add a box') : T('إضافة حاجة', 'Add an item'), html: icon(IC.plus, 22), onclick: function () { if (S.tab === 'money') openBox(null); else openAdd(); } })]));
    }
    keep.forEach(function (k) { app.appendChild(k); });
    if (sameView === viewKey) scroll.scrollTop = top;
    else if (sameView && !calm && scroll.animate) {
      var from, a = TABS.indexOf(sameView), b = TABS.indexOf(viewKey);
      if (a >= 0 && b >= 0) from = 'translateX(' + ((b > a ? 1 : -1) * (S.meta.lang === 'en' ? 1 : -1) * 28) + 'px)';
      else from = x ? 'translateY(26px) scale(.985)' : 'translateY(-14px)';
      scroll.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
      scroll.classList.add('arrive');
    }
    placeBlob(); S.pop = null;
    var car = document.getElementById('car');
    if (car && car.children[S.car]) car.scrollLeft = car.children[S.car].offsetLeft - car.offsetLeft - (car.clientWidth - car.children[S.car].clientWidth) / 2;
  }

  // The glass bubble under the active tab. It stretches across to the new tab, then settles, like liquid.
  function placeBlob() {
    var bar = app.querySelector('.tabs'); if (!bar) return;
    var blob = bar.querySelector('.blob'), btns = bar.querySelectorAll('button'), i = TABS.indexOf(S.tab), p = TABS.indexOf(S.prevTab);
    var box = function (k) { return { l: btns[k].offsetLeft, w: btns[k].offsetWidth }; }, to = box(i);
    blob.style.left = to.l + 'px'; blob.style.width = to.w + 'px';
    if (p >= 0 && p !== i && !calm && blob.animate) {
      var fr = box(p), l = Math.min(fr.l, to.l), w = Math.max(fr.l + fr.w, to.l + to.w) - l;
      blob.animate([
        { left: fr.l + 'px', width: fr.w + 'px', transform: 'scale(1, 1)' },
        { left: l + 'px', width: w + 'px', transform: 'scale(1, .8)', offset: 0.42 },
        { left: to.l + 'px', width: to.w + 'px', transform: 'scale(1.07, 1.1)', offset: 0.78 },
        { left: to.l + 'px', width: to.w + 'px', transform: 'scale(1, 1)' }], { duration: 560, easing: 'cubic-bezier(.3,.7,.2,1)' });
    }
    S.prevTab = S.tab;
  }

  // carousel: native scroller, moves on its own every 5 s until touched
  function goCar(i, smooth) {
    var car = document.getElementById('car'); if (!car) return;
    var n = car.children.length; i = ((i % n) + n) % n;
    var c = car.children[i]; car.scrollTo({ left: c.offsetLeft - car.offsetLeft - (car.clientWidth - c.clientWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
  function onCarScroll() {
    var car = document.getElementById('car'); if (!car) return;
    var mid = car.scrollLeft + car.clientWidth / 2, bestI = 0, bestD = 1e9;
    for (var i = 0; i < car.children.length; i++) { var c = car.children[i], d = Math.abs(c.offsetLeft - car.offsetLeft + c.clientWidth / 2 - mid); if (d < bestD) { bestD = d; bestI = i; } }
    if (bestI === S.car) return;
    S.car = bestI;
    var pg = document.getElementById('pager'); if (pg) Array.prototype.forEach.call(pg.children, function (b, i) { b.setAttribute('aria-current', i === bestI ? 'true' : 'false'); });
    var g = document.getElementById('glow'), x = sorted()[bestI]; if (g && x) g.style.background = 'radial-gradient(closest-side, ' + main(x.color) + ' 0%, transparent 100%)';
  }
  function pauseCar() { carPausedUntil = Date.now() + 20000; }
  function startCar() {
    if (carTimer) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    carTimer = setInterval(function () {
      if (Date.now() < carPausedUntil || S.detail || S.tab !== 'today' || S.sheet || app.querySelector(':scope > .full, :scope > .cel')) return;
      var car = document.getElementById('car'); if (car && car.children.length > 1) goCar(S.car + 1, true);
    }, 5000);
  }

  // ---------- sheets ----------
  function openAdd() { S.sheet = 'add'; S.draft = { name: '', strict: 'strict', target: 3, cue: '', time: '', color: 'violet', err: '' }; renderSheet(); var f = document.getElementById('f-name'); if (f) f.focus(); }
  function closeSheet() { S.sheet = null; S.draft = null; renderSheet(); }
  function chips(items, value, onPick) {
    return h('div', { class: 'chips' }, items.map(function (p) { return h('button', { type: 'button', class: p[0] === value ? '' : 'flat', 'aria-pressed': p[0] === value ? 'true' : 'false', text: p[1], onclick: function () { onPick(p[0]); } }); }));
  }
  function renderSheet() {
    var old = app.querySelector(':scope > .veil'), fresh = !old; if (old) old.remove();
    if (!S.sheet) return;
    var d = S.draft, kids = [];
    var head = function (title) { return h('div', { class: 'head' }, [h('h1', { text: title }), h('button', { type: 'button', class: 'round glass', 'aria-label': T('إغلاق', 'Close'), html: icon(IC.x, 16), onclick: closeSheet })]); };
    var input = function (id, label, value, ph, on) { var i = h('input', { id: id, type: 'text', maxlength: (id === 'f-said' || id === 'f-got' || id === 'f-next') ? '240' : '60', autocomplete: 'off', placeholder: ph, value: value }); i.addEventListener('input', function () { on(i.value); }); return h('div', { class: 'field' }, [h('label', { for: id, text: label }), i]); };
    if (S.sheet === 'add' || S.sheet === 'edit') {
      kids.push(head(S.sheet === 'edit' ? T('تعديل', 'Edit item') : T('حاجة جديدة', 'New item')));
      kids.push(input('f-name', T('الاسم', 'Name'), d.name, T('مثلاً: القراية', 'For example: Reading'), function (v) { d.name = v; }));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('الصرامة', 'Strictness') }),
        chips([['strict', T('ما تتفوتش', 'Never miss')], ['flex', T('مرنة', 'Flexible')], ['growth', T('تطور', 'Growth')]], d.strict, function (v) { d.strict = v; renderSheet(); }),
        h('span', { class: 'note', style: 'padding:0 6px;font-size:12px;color:#9AA0AA', text: d.strict === 'strict' ? T('كل يوم. يوم فايت يتوصّل في اليوم اللي بعده بس.', 'Every day. A missed day can be repaired the next day only.')
          : d.strict === 'flex' ? T('هدف في الأسبوع، والسلسلة بالأسابيع.', 'A weekly target, with the streak counted in weeks.') : T('من غير سلسلة. عدّاد بيكبر بس.', 'No streak. Just a counter that grows.') })]));
      if (d.strict === 'flex') kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('الهدف', 'Target') }), h('div', { class: 'step' }, [h('span', { text: T('أيام في الأسبوع', 'days a week') }),
        h('button', { type: 'button', 'aria-label': T('قلّل', 'Decrease'), text: '−', onclick: function () { d.target = Math.max(1, d.target - 1); renderSheet(); } }), num(d.target),
        h('button', { type: 'button', 'aria-label': T('زوّد', 'Increase'), text: '+', onclick: function () { d.target = Math.min(7, d.target + 1); renderSheet(); } })])]));
      kids.push(input('f-cue', T('بعد إيه (اختياري)', 'After what (optional)'), d.cue, T('مثلاً: بعد العشا', 'For example: after dinner'), function (v) { d.cue = v; }));
      var tm = h('input', { id: 'f-time', type: 'time', value: d.time || '' }); tm.addEventListener('input', function () { d.time = tm.value; });
      kids.push(h('div', { class: 'field' }, [h('label', { for: 'f-time', text: T('ميعاد التذكير (اختياري)', 'Reminder time (optional)') }), tm,
        h('span', { class: 'note', style: 'padding:0 6px;font-size:12px;color:#9AA0AA', text: T('التنبيه بيطلع من أبلكيشن الماك لو الحاجة لسه ما اتعلّمتش.', 'The reminder comes from the Mac app if the item is still not marked.') })]));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('اللون', 'Colour') }), h('div', { class: 'swatches' }, Object.keys(COLORS).map(function (c) {
        return h('button', { type: 'button', 'aria-label': c, 'aria-pressed': d.color === c ? 'true' : 'false', onclick: function () { d.color = c; renderSheet(); } }, [h('i', { style: 'background:' + main(c) })]); }))]));
      if (d.err) kids.push(h('span', { class: 'err', role: 'alert', text: d.err }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: S.sheet === 'edit' ? T('احفظ', 'Save') : T('ضيف', 'Add') }));
    } else if (S.sheet === 'box') {
      kids.push(head(d.id ? T('تعديل الصندوق', 'Edit box') : T('صندوق جديد', 'New box')));
      kids.push(input('f-bname', T('الصندوق ده لإيه', 'What is this box for'), d.name, T('مثلاً: العربية', 'For example: the car'), function (v) { d.name = v; }));
      var amt = input('f-target', T('المبلغ اللي عايز توصله', 'The amount you want to reach'), d.target, '200000', function (v) { d.target = v; }); amt.querySelector('input').setAttribute('inputmode', 'decimal'); kids.push(amt);
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('المدة', 'Duration') }), h('div', { class: 'step' }, [h('span', { text: T('شهر', 'months') }),
        h('button', { type: 'button', 'aria-label': T('قلّل', 'Decrease'), text: '−', onclick: function () { d.months = Math.max(1, d.months - (d.months > 12 ? 6 : 1)); renderSheet(); } }), h('span', { class: 'num', style: 'width:34px', text: String(d.months) }),
        h('button', { type: 'button', 'aria-label': T('زوّد', 'Increase'), text: '+', onclick: function () { d.months = Math.min(120, d.months + (d.months >= 12 ? 6 : 1)); renderSheet(); } })])]));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('اللون', 'Colour') }), h('div', { class: 'swatches' }, Object.keys(COLORS).map(function (c) {
        return h('button', { type: 'button', 'aria-label': c, 'aria-pressed': d.color === c ? 'true' : 'false', onclick: function () { d.color = c; renderSheet(); } }, [h('i', { style: 'background:' + main(c) })]); }))]));
      if (d.err) kids.push(h('span', { class: 'err', role: 'alert', text: d.err }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: d.id ? T('احفظ', 'Save') : T('ضيف', 'Add') }));
      if (d.id) kids.push(h('button', { type: 'button', class: 'danger', text: d.sure ? T('متأكد؟ دوس تاني عشان تمسحه بكل دفعاته', 'Sure? Tap again to delete it with all its payments') : T('امسح الصندوق ده', 'Delete this box'),
        onclick: function () { var b = boxById(d.id); if (d.sure && b) removeBox(b); else { d.sure = true; renderSheet(); } } }));
    } else if (S.sheet === 'pay') {
      var pb = boxById(d.id) || { name: '', pays: {} };
      kids.push(head(T('دفعة في ' + pb.name, 'Payment to ' + pb.name)));
      var pa = input('f-amount', T('المبلغ', 'Amount'), d.amount, '1000', function (v) { d.amount = v; }); pa.querySelector('input').setAttribute('inputmode', 'decimal'); kids.push(pa);
      if (d.err) kids.push(h('span', { class: 'err', role: 'alert', text: d.err }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: T('سجّل', 'Log it') }));
      var pk = Object.keys(pb.pays || {}).sort();
      if (pk.length) kids.push(h('button', { type: 'button', class: 'danger', style: 'color:#C4C8D0', text: T('امسح آخر دفعة (' + fmt(pb.pays[pk[pk.length - 1]]) + ')', 'Remove the last payment (' + fmt(pb.pays[pk[pk.length - 1]]) + ')'), onclick: undoPay }));
    } else if (S.sheet === 'test') {
      kids.push(head(T('درجة اختبار', 'Test score')));
      var ts = input('f-score', T('الدرجة (EF SET من 100)', 'Score (EF SET, out of 100)'), d.score, '52', function (v) { d.score = v; }); ts.querySelector('input').setAttribute('inputmode', 'numeric'); kids.push(ts);
      if (d.err) kids.push(h('span', { class: 'err', role: 'alert', text: d.err }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: T('سجّل', 'Log it') }));
    } else if (S.sheet === 'source') {
      kids.push(head(T('بتتعلم منين', 'Where you learn')));
      kids.push(input('f-source', T('الكورس أو التطبيق أو المدرّس', 'The course, app or teacher'), d.source, T('مثلاً: كورس أونلاين', 'For example: an online course'), function (v) { d.source = v; }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: T('احفظ', 'Save') }));
    } else if (S.sheet === 'attempt') {
      kids.push(head(T('اللي حصل', 'What happened')));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('كانت صعبة عليك قد إيه قبلها', 'How hard it felt beforehand') }), h('div', { class: 'step' }, [h('span', { text: T('من 10', 'out of 10') }),
        h('button', { type: 'button', 'aria-label': T('قلّل', 'Decrease'), text: '−', onclick: function () { d.hard = Math.max(1, d.hard - 1); renderSheet(); } }), h('span', { class: 'num', style: 'width:26px', text: String(d.hard) }),
        h('button', { type: 'button', 'aria-label': T('زوّد', 'Increase'), text: '+', onclick: function () { d.hard = Math.min(10, d.hard + 1); renderSheet(); } })])]));
      kids.push(input('f-said', T('قلت إيه', 'What you said'), d.said, '', function (v) { d.said = v; }));
      kids.push(input('f-got', T('حصل إيه', 'What happened'), d.got, '', function (v) { d.got = v; }));
      kids.push(input('f-next', T('هتغيّر إيه المرة الجاية', 'What you will change next time'), d.next, '', function (v) { d.next = v; }));
      kids.push(h('span', { class: 'note', style: 'padding:0 6px;font-size:12px;color:#9AA0AA', text: T('المحاولة بتتحسب حتى لو اترفضت أو ما مشيتش زي ما كنت عايز.', 'The attempt counts even if you were turned down or it did not go your way.') }));
      if (d.err) kids.push(h('span', { class: 'err', role: 'alert', text: d.err }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: T('سجّل المحاولة', 'Log the attempt') }));
    } else {
      kids.push(head(T('الإعدادات', 'Settings')));
      kids.push(input('f-me', T('اسمك', 'Your name'), d.name, T('اللي يتكتب بعد أهلاً', 'Shown after Hi'), function (v) { d.name = v; }));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('اللغة', 'Language') }), chips([['ar', 'العربية'], ['en', 'English']], d.lang, function (v) { d.lang = v; renderSheet(); })]));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('الاهتزاز', 'Haptics') }), chips([['on', T('شغّال', 'On')], ['off', T('مقفول', 'Off')]], d.hap ? 'on' : 'off', function (v) { d.hap = v === 'on'; renderSheet(); })]));
      kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('الصوت', 'Sound') }), chips([['on', T('شغّال', 'On')], ['off', T('مقفول', 'Off')]], d.snd ? 'on' : 'off', function (v) { d.snd = v === 'on'; renderSheet(); })]));
      if (window.bfDesktop) kids.push(h('div', { class: 'field' }, [h('span', { class: 'lab', text: T('فكّرني باللي فاضل كل', 'Remind me of what is left every') }),
        chips([['0', T('لا', 'Off')], ['1', T('ساعة', '1 h')], ['2', T('ساعتين', '2 h')], ['3', T('3 ساعات', '3 h')]], String(d.nudge), function (v) { d.nudge = +v; renderSheet(); })]));
      if (S.install === 'available' || S.install === 'installed') kids.push(h('button', { type: 'button', class: 'pill ghost flat', text: S.install === 'installed' ? T('افتح تطبيق الكمبيوتر', 'Open the desktop app') : T('ثبّته كتطبيق على الكمبيوتر', 'Install as a desktop app'),
        onclick: function () { if (desk && desk.install) { try { (S.install === 'installed' && desk.install.open ? desk.install.open() : desk.install.request()); } catch (e) {} } } }));
      kids.push(h('span', { class: 'note', style: 'padding:0 6px;font-size:12px;color:#9AA0AA', text: T('اليوم بيخلص الساعة 2 الصبح. حاجاتك محفوظة على حسابك ومحدش غيرك يشوفها.', 'The day ends at 2 AM. Your items are saved to your account and only you can see them.') }));
      kids.push(h('button', { type: 'button', 'data-submit': '', class: 'pill white', text: T('احفظ', 'Save') }));
      if (window.BF && window.BF.signOut) { if (window.BF.email) kids.push(h('span', { class: 'note', dir: 'ltr', style: 'padding:0 6px;font-size:12px;color:#9AA0AA;text-align:center', text: window.BF.email }));
        kids.push(h('button', { type: 'button', class: 'pill ghost flat', text: T('تسجيل الخروج', 'Sign out'), onclick: function () { window.BF.signOut(); } })); }
    }
    // The page runs in a sandboxed frame where a form's submit event never fires, so the button and the Enter key call this directly.
    var submit = function () { if (S.sheet === 'add') addItem(); else if (S.sheet === 'edit') editItem(); else if (S.sheet === 'box') saveBox(); else if (S.sheet === 'pay') pay(); else if (S.sheet === 'test') saveTest(); else if (S.sheet === 'source') { S.growth.source = (d.source || '').trim().slice(0, 60); closeSheet(); saveGrowth(); } else if (S.sheet === 'attempt') saveAttempt(); else { S.meta.name = (d.name || '').trim().slice(0, 40); S.meta.lang = d.lang; hapOn = !!d.hap; sndOn = !!d.snd; try { localStorage.setItem('bf-sound', sndOn ? 'on' : 'off'); localStorage.setItem('bf-haptics', hapOn ? 'on' : 'off'); if (d.nudge != null) localStorage.setItem('bf-nudge-h', String(d.nudge)); } catch (e) {} saveMeta(); closeSheet(); render(); } };
    var form = h('div', { class: 'sheet', role: 'dialog', 'aria-label': T('نافذة', 'Dialog') }, kids);
    form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } else if (e.key === 'Escape') closeSheet(); });
    form.querySelector('[data-submit]').addEventListener('click', submit);
    var keepFocus = document.activeElement && document.activeElement.id;
    var veil = h('div', { class: 'veil' + (fresh ? ' enter' : ''), dir: S.meta.lang === 'en' ? 'ltr' : 'rtl' }, [form]);
    veil.addEventListener('click', function (e) { if (e.target === veil) closeSheet(); });
    app.appendChild(veil);
    if (keepFocus && document.getElementById(keepFocus)) document.getElementById(keepFocus).focus();
  }

  // ---------- opening (first open of the day) and celebration ----------
  function maybeOpening() {
    var t = today(), seen = ''; try { seen = localStorage.getItem('bf-open') || ''; } catch (e) {}
    if (seen === t || !S.habits.length || app.querySelector(':scope > .full')) return;
    try { localStorage.setItem('bf-open', t); } catch (e) {}
    var pick = null, pickLeft = 1e9;
    sorted().forEach(function (x) { var nx = L.locks(x, t).filter(function (l) { return !l.open; })[0]; if (nx && nx.left < pickLeft) { pickLeft = nx.left; pick = x; } });
    if (!pick) pick = sorted()[0];
    var lk = L.locks(pick, t), cur = L.current(pick, t), nextSeen = false, next = lk.filter(function (l) { return !l.open; })[0];
    var ladder = h('div', { class: 'ladder', 'aria-hidden': 'true' }, lk.slice(0, 6).map(function (l) { var c = l.open ? 'w' : !nextSeen ? (nextSeen = true, 'n') : 'e'; return h('div', {}, [h('i', { class: 'd ' + c }), num(l.at)]); }));
    var lines = [];
    if (next) lines.push(h('div', {}, [h('i', { style: 'background:#D7F25A' }), h('span', { text: T('فاضل ' + count(pick, next.left) + ' وتفتح قفل ' + next.at, count(pick, next.left) + ' to open the ' + next.at + ' lock') })]));
    var bst = L.best(pick, t); if (pick.strict !== 'growth' && bst > cur) lines.push(h('div', {}, [h('i', { style: 'background:#E3B341' }), h('span', { text: T('فاضل ' + (bst - cur + 1) + ' وتكسر رقمك ' + bst, (bst - cur + 1) + ' to beat your record of ' + bst) })]));
    var el = h('div', { class: 'full', dir: S.meta.lang === 'en' ? 'ltr' : 'rtl', role: 'dialog', 'aria-label': T('افتتاحية اليوم', 'Today\'s opening') }, [
      h('div', { class: 'halo', 'aria-hidden': 'true', style: 'background:radial-gradient(closest-side, ' + (COLORS[pick.color] || COLORS.violet)[1] + ' 0%, transparent 100%)' }),
      h('div', { class: 'center' }, [h('img', { src: 'logo.png', alt: 'Better Fly', width: '56', height: '56', style: 'object-fit:contain;filter:drop-shadow(0 0 14px #2F7BFF99)' }),
        h('span', { style: 'font-size:17px;font-weight:400;padding-top:6px', text: S.meta.name ? T('أهلاً يا ' + S.meta.name, 'Hello, ' + S.meta.name) : T('أهلاً', 'Hello') }), h('span', { style: 'font-size:12px;color:#E6E8F0', text: fmtDay(t) })]),
      h('div', { class: 'center' }, [h('span', { class: 'tag', text: pick.name }), num(cur, 'huge'), h('span', { style: 'font-size:17px', text: pick.strict === 'growth' ? unitFor(pick, cur) : T(unitFor(pick, cur) + ' ورا بعض', unitFor(pick, cur) + ' in a row') })]),
      ladder, lines.length ? h('div', { class: 'lines glass' }, lines) : null,
      h('button', { class: 'pill white', text: T('يلا نبدأ اليوم', 'Start today'), onclick: function () { el.remove(); } })]);
    app.appendChild(el);
  }
  function celebrate(x, lock, starsBefore, starsAfter, opts) {
    setTimeout(function () { haptic('success'); }, 1000);
    var old = app.querySelector(':scope > .cel'); if (old) old.remove();
    var lvA = L.level(starsBefore).level, lvB = L.level(starsAfter).level, fd = [];
    for (var k = 0; k < 22; k++) fd.push(h('span', { class: 'fd', style: '--mx:' + Math.round(Math.random() * 300 - 150) + 'px;--my:' + Math.round(-180 - Math.random() * 200) + 'px;--up:-' + Math.max(380, app.clientHeight - 230) + 'px;--d:' + (0.15 + k * 0.012).toFixed(2) + 's' }));
    var kv = function (a, b) { return h('div', { class: 'kv' }, [h('span', { text: a }), b]); };
    var el = h('div', { class: 'cel', dir: S.meta.lang === 'en' ? 'ltr' : 'rtl', role: 'dialog', 'aria-label': T('مبروك', 'Congratulations') }, [
      h('div', { class: 'aura', 'aria-hidden': 'true' }, [h('div', { class: 'blob', style: 'left:8%;top:36%;width:84%;height:40%;background:' + (COLORS[x.color] || COLORS.violet)[1] + ';opacity:.9' }),
        h('div', { class: 'blob', style: 'left:-15%;top:56%;width:60%;height:30%;background:#2F7BFF;opacity:.7;animation-direction:alternate-reverse' }), h('div', { class: 'blob', style: 'left:60%;top:60%;width:50%;height:24%;background:#FF8A5C;opacity:.45' })]),
      h('div', { 'aria-hidden': 'true', style: 'position:absolute;inset:0;pointer-events:none' }, fd.concat([h('span', { class: 'ring' })])),
      h('div', { class: 'stage', 'aria-hidden': 'true' }, [h('div', { class: 'star' }, [h('div', { class: 'wob' }, [h('div', { class: 'shine', html: bigStar() })])])]),
      h('div', { class: 'tile' }, [h('div', { class: 'center' }, [h('span', { text: S.meta.name ? T('مبروك يا ' + S.meta.name, 'Congratulations, ' + S.meta.name) : T('مبروك', 'Congratulations') }), num(opts ? opts.big : lock.at, 'big'),
        h('span', { style: 'font-size:15px', text: x.name + ' · ' + (opts ? opts.line : lockName(x, lock.at)) })]), h('hr'),
        kv(T('اتفتح قفل جديد', 'A new lock is open'), h('span', { class: 'st' }, [h('span', { html: starIcon(true) }), num('+' + (starsAfter - starsBefore))])),
        kv(lvB > lvA ? T('طلعت المستوى ' + lvB, 'You reached level ' + lvB) : T('المستوى ' + lvB, 'Level ' + lvB), h('span', { style: 'font-size:12px;font-weight:400;color:#E8FF8A', text: starsText(starsAfter) }))]),
      h('div', { class: 'btns' }, [h('button', { class: 'pill white', text: T('كمّل', 'Continue'), onclick: function () {
        el.classList.add('out'); var chip = document.getElementById('starchip');
        setTimeout(function () { if (chip) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); } }, 850);
        setTimeout(function () { el.remove(); }, 1150);
      } })])]);
    app.appendChild(el);
  }

  // ---------- reminders (shown by the Mac app as a capsule at the top of the screen) ----------
  var bridge = window.bfDesktop || null;
  function remAll() { try { var o = JSON.parse(localStorage.getItem('bf-rem') || '{}'); return o.day === today() ? o : { day: today(), seen: {} }; } catch (e) { return { day: today(), seen: {} }; } }
  function remSet(k, v) { var o = remAll(); o.seen[k] = v; try { localStorage.setItem('bf-rem', JSON.stringify(o)); } catch (e) {} }
  function dayMin(v) { return v < 120 ? v + 1440 : v; }
  function nudgeH() { var v = 2; try { var r = localStorage.getItem('bf-nudge-h'); if (r !== null && r !== '') v = +r; } catch (e) {} return v >= 0 && v <= 3 ? v : 2; }
  function checkReminders() {
    if (!bridge || !S.ready) return;
    var t = today(), seen = remAll().seen, d = new Date(), m = dayMin(d.getHours() * 60 + d.getMinutes()), now = Date.now();
    var show = function (x, key, title, sub) {
      var s = seen[key]; if (s === 'shown' || (typeof s === 'number' && now < s)) return;
      remSet(key, 'shown');
      bridge.island({ id: x.id, key: key, color: main(x.color), title: title, sub: sub, done: T('علّمت', 'Done'), later: T('بعد ربع ساعة', 'In 15 min'), close: T('إغلاق', 'Close'), dir: S.meta.lang === 'en' ? 'ltr' : 'rtl' });
    };
    sorted().forEach(function (x) {
      if ((x.log || {})[t]) return;
      var kind = x.strict || 'strict';
      if (kind === 'flex' && L.weekCount(x.log || {}, L.weekStart(t)) >= (x.target || 3)) return;
      if (x.time) { var p = x.time.split(':'); if (m >= dayMin(+p[0] * 60 + +p[1])) show(x, x.id, T('ميعاد ' + x.name, 'Time for ' + x.name), x.cue || T('لسه ما اتعلّمتش النهارده', 'Not marked yet today')); }
      if (kind === 'strict' && m >= 23 * 60) show(x, x.id + ':eod', T('ما تنساش ' + x.name, 'Do not forget ' + x.name), T('اليوم بيخلص الساعة 2 الصبح', 'The day ends at 2 AM'));
    });
    // every few hours: what is still left today
    var hrs = nudgeH(), left = sorted().filter(function (x) {
      if ((x.log || {})[t]) return false;
      return !((x.strict || 'strict') === 'flex' && L.weekCount(x.log || {}, L.weekStart(t)) >= (x.target || 3));
    });
    if (hrs > 0 && left.length && m >= 10 * 60) {
      var last = 0; try { last = +localStorage.getItem('bf-nudge-at') || 0; } catch (e) {}
      if (now - last >= hrs * 3600000) {
        try { localStorage.setItem('bf-nudge-at', String(now)); } catch (e) {}
        bridge.island({ id: 'summary', key: 'summary:' + now, kind: 'summary', color: main(left[0].color),
          title: left.length === 1 ? T('فاضلك حاجة واحدة النهارده', 'One thing left today') : T('فاضلك ' + left.length + ' حاجات النهارده', left.length + ' things left today'),
          sub: left.map(function (x) { return x.name; }).join(S.meta.lang === 'en' ? ', ' : '، '), open: T('افتح', 'Open'), done: '', later: '', close: T('إغلاق', 'Close'), dir: S.meta.lang === 'en' ? 'ltr' : 'rtl' });
      }
    }
  }
  if (bridge) {
    bridge.onAction(function (a) {
      if (!a || typeof a.id !== 'string') return;
      var x = byId(a.id);
      if (a.action === 'done') { if (x && !(x.log || {})[today()]) toggle(x); }
      else if (a.action === 'later' && typeof a.key === 'string') remSet(a.key, Date.now() + 15 * 60000);
    });
    bridge.onShow(function () { if (S.ready) render(); });
    document.documentElement.classList.add('desk');
    // Update offer, progress and restart notice, shown inside the app.
    if (bridge.onUpdate) bridge.onUpdate(function (u) {
      var old = document.getElementById('upd'); if (old) old.remove();
      if (!u || !u.state) return;
      var close = function () { var n = document.getElementById('upd'); if (n) n.remove(); };
      var kids = [], bar = null;
      if (u.state === 'available') {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('تحديث جديد', 'Update available') }), h('span', { text: T('النسخة ' + u.version + ' جاهزة', 'Version ' + u.version + ' is ready') })]),
          h('button', { class: 'pill white', text: T('حدّث دلوقتي', 'Update now'), onclick: function () { bridge.startUpdate(); } }),
          h('button', { class: 'round flat', 'aria-label': T('بعدين', 'Later'), html: icon(IC.x, 14), onclick: close })];
      } else if (u.state === 'progress') {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('بينزّل التحديث', 'Downloading the update') }), h('span', { class: 'num', text: (u.pct || 0) + '%' })])];
        bar = h('span', { class: 'prog' }, [h('i', { style: 'width:' + (u.pct || 0) + '%' })]);
      } else if (u.state === 'restarting') {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('بيعيد التشغيل', 'Restarting') }), h('span', { text: T('ثواني ويفتح لوحده', 'It reopens by itself in a moment') })])];
        bar = h('span', { class: 'prog' }, [h('i', { style: 'width:100%' })]);
      } else if (u.state === 'latest') {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('أنت على آخر نسخة', 'You are on the latest version') }), h('span', { class: 'num', text: String(u.version || '') })]), h('button', { class: 'round flat', 'aria-label': T('إغلاق', 'Close'), html: icon(IC.x, 14), onclick: close })];
        setTimeout(close, 5000);
      } else if (u.state === 'move') {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('انقل الأبلكيشن لفولدر Applications', 'Move the app to the Applications folder') }), h('span', { text: T('وبعدين جرّب التحديث تاني', 'Then try the update again') })]), h('button', { class: 'round flat', 'aria-label': T('إغلاق', 'Close'), html: icon(IC.x, 14), onclick: close })];
      } else {
        kids = [h('span', { class: 'txt' }, [h('b', { text: T('التحديث ما كملش', 'The update did not finish') }), h('span', { text: T('جرّب تاني أو حمّله بإيدك', 'Try again or download it yourself') })]),
          h('button', { class: 'pill ghost flat', text: T('حمّله', 'Download'), onclick: function () { bridge.downloadUpdate(); close(); } }),
          h('button', { class: 'round flat', 'aria-label': T('إغلاق', 'Close'), html: icon(IC.x, 14), onclick: close })];
      }
      var box = h('div', { id: 'upd', class: 'upd glass', role: 'status', dir: S.meta.lang === 'en' ? 'ltr' : 'rtl' }, [h('div', { class: 'line' }, kids), bar]);
      document.body.appendChild(box);
    });
    setInterval(checkReminders, 20000);
  }

  // ---------- boot ----------
  function applySnapshot(snap) {
    var list = [], boxes = [], meta = null;
    snap.docs.forEach(function (d) { var b = d.data(); if (!b) return; if (d.id === '_meta') meta = b; else if (d.id === '_growth') S.growth = Object.assign({ source: '', uses: {}, tests: [], softStart: '', attempts: [] }, JSON.parse(JSON.stringify(b))); else if (b.kind === 'box') boxes.push(Object.assign({ pays: {} }, JSON.parse(JSON.stringify(b)), { id: d.id })); else list.push(Object.assign({ log: {} }, JSON.parse(JSON.stringify(b)), { id: d.id })); });
    S.habits = list; S.boxes = boxes;
    if (meta && !S.sheet) { S.meta.lang = meta.lang === 'en' ? 'en' : 'ar'; S.meta.name = typeof meta.name === 'string' ? meta.name : ''; }
  }
  function boot() {
    try { var l = localStorage.getItem('bf-lang'); if (l === 'en' || l === 'ar') S.meta.lang = l; } catch (e) {}
    render(); startCar();
    var use = window.claude && window.claude.use;
    var memory = function () { S.mode = 'memory'; S.ready = true; S.note = T('إنت مش داخل بحسابك هنا، فاللي هتعمله مش هيتحفظ. افتح الصفحة من حسابك عشان بياناتك تفضل.', 'You are not signed in here, so nothing you do will be saved. Open the page from your account to keep your data.'); render(); };
    if (!use) { memory(); return; }
    use('desktop').then(function (d) { desk = d; return d && d.install && d.install.state ? d.install.state() : null; }).then(function (st) { S.install = st; }).catch(function () {});
    var slow = setTimeout(function () { if (!S.ready) { S.note = T('لسه مش قادرين نوصل لبياناتك. هنفضل نحاول.', 'Your data cannot be reached yet. Still trying.'); render(); } }, 10000);
    Promise.all([use('db'), use('user')]).then(function (r) {
      var db = r[0], user = r[1]; if (!db || !user) { clearTimeout(slow); memory(); return; }
      return user.id().then(function (id) {
        if (!id) { clearTimeout(slow); memory(); return; }
        col = db.collection('data/users/' + id);
        col.onSnapshot(function (snap) {
          if (snap.metadata && snap.metadata.fromCache && snap.empty && !S.ready) return;
          applySnapshot(snap);
          if (!snap.metadata || !snap.metadata.fromCache) { clearTimeout(slow); if (S.note && S.mode === 'cloud') S.note = ''; }
          var first = !S.ready; S.ready = true; render(); if (first) maybeOpening(); checkReminders();
        }, function () { clearTimeout(slow); S.ready = true; S.note = T('الاتصال ببياناتك اتقطع. اقفل الصفحة وافتحها تاني.', 'The connection to your data was lost. Close the page and open it again.'); render(); });
      });
    }).catch(function () { clearTimeout(slow); memory(); });
  }
  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(function () { return { tab: S.tab, detail: S.detail, sheet: S.sheet, draft: S.draft }; });
  function start(d) {
    if (d) { if (d.tab) S.tab = d.tab; if (d.detail) S.detail = d.detail; if (d.sheet && d.draft) { S.sheet = d.sheet; S.draft = d.draft; } }
    boot(); if (S.sheet) renderSheet();
  }
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || null);
})();
