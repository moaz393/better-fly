// Better Fly: pure date, streak and lock logic. No DOM here, so it can be tested on its own.
(function (root) {
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var key = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

  // The day ends at 2 AM: anything before that still counts for yesterday.
  function todayKey(now) { return key(new Date(now.getTime() - 2 * 3600 * 1000)); }
  function parse(k) { var p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
  function shift(k, n) { var d = parse(k); d.setDate(d.getDate() + n); return key(d); }
  // Weeks run Saturday to Friday.
  function weekStart(k) { var d = parse(k); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return key(d); }

  function runBack(log, k) { var n = 0; while (log[k]) { n++; k = shift(k, -1); } return n; }
  function weekCount(log, ws) { var c = 0; for (var i = 0; i < 7; i++) if (log[shift(ws, i)]) c++; return c; }
  function total(h) { return Object.keys(h.log || {}).length; }

  // Never-miss items: a daily streak. A missed yesterday can be repaired today only.
  function strictStatus(h, today) {
    var log = h.log || {}, y = shift(today, -1);
    var streak = log[today] ? runBack(log, today) : runBack(log, y);
    var gap = false, paused = 0;
    if (!log[y] && h.created && h.created < y) {
      var before = runBack(log, shift(y, -1));
      if (before > 0) { gap = true; paused = before; }
    }
    return { kind: 'strict', streak: streak, gap: gap, paused: paused, gapDay: y, doneToday: !!log[today] };
  }
  function strictBest(h) {
    var keys = Object.keys(h.log || {}).sort(), best = 0, run = 0, prev = null;
    keys.forEach(function (k) { run = (prev && shift(prev, 1) === k) ? run + 1 : 1; if (run > best) best = run; prev = k; });
    return best;
  }

  // Flexible items: a weekly target, streak counted in weeks.
  function flexStatus(h, today) {
    var log = h.log || {}, N = h.target || 3, ws = weekStart(today), cur = weekCount(log, ws);
    var streak = 0, k = shift(ws, -7);
    while (weekCount(log, k) >= N) { streak++; k = shift(k, -7); }
    if (cur >= N) streak++;
    return { kind: 'flex', streak: streak, cur: cur, target: N, doneToday: !!log[today] };
  }
  function flexBest(h, today) {
    var log = h.log || {}, N = h.target || 3, keys = Object.keys(log).sort();
    if (!keys.length) return 0;
    var k = weekStart(keys[0]), end = weekStart(today), best = 0, run = 0;
    while (k <= end) { if (weekCount(log, k) >= N) { run++; if (run > best) best = run; } else if (k !== end) run = 0; k = shift(k, 7); }
    return best;
  }

  function status(h, today) {
    if (h.strict === 'flex') return flexStatus(h, today);
    if (h.strict === 'growth') return { kind: 'growth', streak: 0, doneToday: !!(h.log || {})[today] };
    return strictStatus(h, today);
  }
  function best(h, today) {
    if (h.strict === 'flex') return flexBest(h, today);
    if (h.strict === 'growth') return total(h);
    return strictBest(h);
  }
  // What the next lock is measured against right now.
  function current(h, today) {
    var s = status(h, today);
    if (s.kind === 'growth') return total(h);
    if (s.kind === 'strict' && s.gap && !s.doneToday) return s.paused;
    return s.streak;
  }

  var LOCKS = {
    strict: [[7, 1], [14, 1], [30, 2], [50, 3], [100, 5], [200, 8], [365, 10]],
    flex: [[2, 1], [4, 1], [8, 2], [12, 3], [26, 5], [52, 8]],
    growth: [[5, 1], [10, 1], [25, 2], [50, 3], [100, 5]]
  };
  function locks(h, today) {
    var kind = h.strict === 'flex' ? 'flex' : h.strict === 'growth' ? 'growth' : 'strict';
    var b = best(h, today), c = current(h, today);
    return LOCKS[kind].map(function (l) { return { at: l[0], stars: l[1], open: b >= l[0], left: Math.max(0, l[0] - c) }; });
  }
  function stars(h, today) { return locks(h, today).reduce(function (s, l) { return s + (l.open ? l.stars : 0); }, 0); }
  var PER_LEVEL = 6;
  function level(n) { return { level: 1 + Math.floor(n / PER_LEVEL), into: n % PER_LEVEL, need: PER_LEVEL }; }

  var api = { key: key, todayKey: todayKey, parse: parse, shift: shift, weekStart: weekStart, weekCount: weekCount, total: total,
    status: status, best: best, current: current, locks: locks, stars: stars, level: level, LOCKS: LOCKS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BFLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
