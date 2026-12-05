(function () {
  var $ = function (id) { return document.getElementById(id); };
  var B = window.AndroidPanel || { storageGet: function () { return '{}'; }, engineStart: function () { }, engineCall: function () { },
    makePdf: function () { }, openSite: function () { }, toast: function (m) { alert(m); } };
  var st = {}; try { st = JSON.parse(B.storageGet() || '{}'); } catch (e) { }
  var view = 'loading', list = null, detail = null, pending = '', timer = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { var n = parseFloat(v); if (isNaN(n)) return v || '-'; return n % 1 === 0 ? String(n) : n.toFixed(2); }
  function show(v) {
    view = v;
    ['Loading', 'Form', 'List', 'Detail'].forEach(function (n) { $('v' + n).classList.toggle('hide', n.toLowerCase() !== v); });
    window.scrollTo(0, 0);
  }
  function loading(msg) {
    $('loadMsg').textContent = msg; $('loadErr').classList.add('hide'); $('vLoading').querySelector('.spin').classList.remove('hide');
    show('loading');
  }
  function loadFail(msg) {
    clearTimeout(timer);
    $('vLoading').querySelector('.spin').classList.add('hide');
    $('loadMsg').textContent = '';
    $('loadErrMsg').textContent = msg; $('loadErr').classList.remove('hide'); show('loading');
  }
  function initials(n) { return (n || '?').split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); }

  function start() {
    pending = 'captcha';
    loading('Connecting to GAT results…');
    clearTimeout(timer);
    timer = setTimeout(function () { if (view === 'loading') loadFail('The results website is not responding. Check your internet and try again.'); }, 30000);
    B.engineStart('eresults');
  }
  function newCaptcha(msg) {
    pending = 'captcha'; $('cap').style.opacity = '.35';
    if (msg) loading(msg);
    B.engineCall('erCaptcha', '[]');
  }

  function renderList() {
    var s = list.student;
    $('lAv').textContent = initials(s.name); $('lName').textContent = s.name || 'Student';
    $('lUsn').textContent = s.usn; $('lProg').textContent = s.program || '';
    $('exams').innerHTML = list.exams.map(function (e, i) {
      return '<div class="exam"><div><b>' + esc(e.title) + '</b><span>' + esc(e.semester) +
        (e.updated ? ' &middot; Last updated ' + esc(e.updated) : '') + '</span></div>' +
        '<button data-i="' + i + '">View result</button></div>';
    }).join('');
    Array.prototype.forEach.call($('exams').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        pending = 'view'; loading('Opening result…');
        B.engineCall('erView', JSON.stringify([list.exams[+b.getAttribute('data-i')].action]));
      };
    });
  }

  function gcls(g) {
    g = (g || '').toUpperCase();
    if (g === 'O' || g === 'A+') return 'g-top';
    if (g === 'A' || g === 'B+') return 'g-mid';
    if (g === 'B' || g === 'C' || g === 'P') return 'g-low';
    if (g === 'PP') return 'g-pp';
    return 'g-f';
  }
  function renderDetail() {
    var d = detail, s = d.student || {}, m = d.summary || {};
    $('dAv').textContent = initials(s.name); $('dName').textContent = s.name || 'Student';
    $('dUsn').textContent = s.usn || ''; $('dProg').textContent = s.program || '';
    $('dTitle').textContent = (d.title || 'Result') + ' \u2022 Provisional';
    $('tiles').innerHTML =
      '<div class="stat hl"><b>' + esc(m.sgpa || '-') + '</b><span>SGPA</span></div>' +
      '<div class="stat hl"><b>' + esc(m.cgpa || '-') + '</b><span>CGPA</span></div>' +
      '<div class="stat"><b>' + esc(num(m.creditsRegistered)) + '</b><span>Credits registered</span></div>' +
      '<div class="stat"><b>' + esc(num(m.creditsEarned)) + '</b><span>Credits earned</span></div>';
    $('courses').innerHTML = d.courses.map(function (c) {
      return '<div class="crs"><div class="top"><span class="code">' + esc(c.code) + '</span><span class="gr ' + gcls(c.grade) + '">' + esc(c.grade || '-') + '</span></div>' +
        '<div class="nm">' + esc(c.name) + '</div>' +
        '<div class="mk"><div><b>' + esc(num(c.cie)) + '</b><span>CIE</span></div><div><b>' + esc(num(c.see)) + '</b><span>SEE</span></div>' +
        '<div><b>' + esc(num(c.total)) + '</b><span>Total</span></div><div><b>' + esc(num(c.earned || c.reg)) + '</b><span>Credits</span></div></div></div>';
    }).join('');
    $('official').classList.toggle('hide', !d.printUrl);
  }

  window.onNative = function (m) {
    if (!m || !m.type) return;
    switch (m.type) {
      case 'erReady': break;
      case 'captcha':
        clearTimeout(timer);
        $('cap').src = m.dataUrl; $('cap').style.opacity = '1'; $('code').value = '';
        $('usn').value = $('usn').value || st.usn || '';
        pending = ''; show('form'); break;
      case 'erList': list = m.data; renderList(); $('listErr').textContent = ''; pending = ''; show('list'); break;
      case 'erDetail': detail = m.data; renderDetail(); $('detErr').textContent = ''; pending = ''; show('detail'); break;
      case 'erError':
        if (m.where === 'official') { B.toast('Could not download the official copy: ' + m.message); break; }
        if (m.where === 'view' && list) { $('listErr').textContent = m.message; show('list'); break; }
        if (m.where === 'captcha') { loadFail('Could not load the security code: ' + m.message); break; }
        // wrong code / SRN: show the form again with a new code
        $('formErr').textContent = m.message + (m.snippet ? '' : '');
        newCaptcha(); break;
      case 'engineError': loadFail(m.message || 'Could not reach the website.'); break;
    }
  };

  $('go').onclick = function () {
    var usn = $('usn').value.trim().toUpperCase(), code = $('code').value.trim();
    $('formErr').textContent = '';
    if (!/^[A-Z0-9]{6,20}$/.test(usn)) { $('formErr').textContent = 'Enter your SRN / USN.'; return; }
    if (!code) { $('formErr').textContent = 'Type the security code shown in the picture.'; return; }
    pending = 'submit'; loading('Fetching your result…');
    B.engineCall('erSubmit', JSON.stringify([usn, code]));
  };
  $('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('go').click(); });
  $('recap').onclick = function () { newCaptcha(); };
  $('retry').onclick = start;
  $('openSite').onclick = function () { B.openSite('eresults'); };
  $('again1').onclick = function () { list = null; newCaptcha('Loading a new security code…'); };
  $('back').onclick = function () { show(list ? 'list' : 'form'); };
  $('pdf').onclick = function () { B.makePdf(JSON.stringify(detail)); };
  $('official').onclick = function () {
    var n = ((detail.student && detail.student.usn) || 'Result') + '_Provisional_Grade_Card.pdf';
    B.toast('Downloading official copy…');
    B.engineCall('erOfficial', JSON.stringify([detail.printUrl, n]));
  };

  // back / home / reload from the app header
  window.onBack = function () {
    if (view === 'detail' && list) { show('list'); return true; }
    if (view === 'detail' || view === 'list') { list = null; newCaptcha('Loading a new security code…'); return true; }
    return false;
  };
  window.onHome = function () { start(); };
  window.onReload = function () { start(); };

  $('usn').value = st.usn || '';
  start();
})();
