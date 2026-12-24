(function () {
  var pill = document.getElementById('pill'), $ = function (id) { return document.getElementById(id); };
  window.island.onShow(function (d) {
    pill.setAttribute('dir', d.dir); pill.style.setProperty('--c', d.color);
    $('title').textContent = d.title; $('sub').textContent = d.sub;
    var sum = d.kind === 'summary'; $('later').hidden = sum; $('ok').hidden = sum; $('open').hidden = !sum; $('open').textContent = d.open || '';
    $('later').textContent = d.later; $('ok').setAttribute('aria-label', d.done); $('ok').title = d.done; $('x').setAttribute('aria-label', d.close);
    pill.classList.remove('out', 'in'); void pill.offsetWidth; pill.classList.add('in');
  });
  window.island.onHide(function () { pill.classList.remove('in'); pill.classList.add('out'); });
  $('ok').addEventListener('click', function () { window.island.action('done'); });
  $('open').addEventListener('click', function () { window.island.action('open'); });
  $('later').addEventListener('click', function () { window.island.action('later'); });
  $('x').addEventListener('click', function () { window.island.action('close'); });
})();
