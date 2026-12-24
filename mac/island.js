(function () {
  var pill = document.getElementById('pill'), $ = function (id) { return document.getElementById(id); };
  window.island.onShow(function (d) {
    pill.setAttribute('dir', d.dir); pill.style.setProperty('--c', d.color);
    $('title').textContent = d.title; $('sub').textContent = d.sub;
    var sum = d.kind === 'summary'; $('later').hidden = sum; $('ok').hidden = sum; $('open').hidden = !sum; $('open').textContent = d.open || '';
    $('later').textContent = d.later; $('ok').setAttribute('aria-label', d.done); $('ok').title = d.done; $('x').setAttribute('aria-label', d.close);
    pill.classList.remove('out', 'in'); void pill.offsetWidth; pill.classList.add('in');
    chime();
  });
  var ctx = null;
  function chime() {
    try {
      ctx = ctx || new AudioContext(); if (ctx.state === 'suspended') ctx.resume();
      var t = ctx.currentTime + 0.05;
      [[784, 0], [1175, 0.11]].forEach(function (n) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]); g.gain.exponentialRampToValueAtTime(0.12, t + n[1] + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.5);
        o.connect(g); g.connect(ctx.destination); o.start(t + n[1]); o.stop(t + n[1] + 0.55);
      });
    } catch (e) {}
  }
  window.island.onHide(function () { pill.classList.remove('in'); pill.classList.add('out'); });
  $('ok').addEventListener('click', function () { window.island.action('done'); });
  $('open').addEventListener('click', function () { window.island.action('open'); });
  $('later').addEventListener('click', function () { window.island.action('later'); });
  $('x').addEventListener('click', function () { window.island.action('close'); });
})();
