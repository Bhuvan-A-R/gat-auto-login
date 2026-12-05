(function () {
  var $ = function (id) { return document.getElementById(id); };
  var B = window.AndroidPanel || { storageGet: function () { return '{}'; }, storageSet: function () { }, engineStart: function () { },
    openReport: function () { }, openSite: function () { }, showSettings: function () { }, toast: function (m) { alert(m); } };
  var st = {}; try { st = JSON.parse(B.storageGet() || '{}'); } catch (e) { }
  var view = 'loading', data = null, timer = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function show(v) {
    view = v;
    $('vLoading').classList.toggle('hide', v !== 'loading');
    $('vDash').classList.toggle('hide', v !== 'dash');
    window.scrollTo(0, 0);
  }
  function loading(msg) {
    $('spin').classList.remove('hide'); $('loadMsg').textContent = msg;
    $('loadErr').classList.add('hide'); $('pbar').classList.add('hide'); show('loading');
  }
  function fail(msg) {
    clearTimeout(timer);
    $('spin').classList.add('hide'); $('loadMsg').textContent = ''; $('pbar').classList.add('hide');
    $('loadErrMsg').textContent = msg; $('loadErr').classList.remove('hide'); show('loading');
  }
  function pctCls(p) { return p < 80 ? 'low' : ''; }

  function render() {
    var d = data, p = d.profile || {};
    var name = p.name || 'Student';
    $('av').textContent = name.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    $('name').textContent = name; $('usn').textContent = p.usn || st.usn || ''; $('cls').textContent = p.cls || '';
    $('upd').textContent = p.updated ? 'Last updated ' + p.updated : 'Parent portal';

    var withAtt = d.courses.filter(function (c) { return c.att && c.att.total; });
    var P = withAtt.reduce(function (x, c) { return x + c.att.present; }, 0);
    var Tt = withAtt.reduce(function (x, c) { return x + c.att.total; }, 0);
    var overall = Tt ? Math.round(P / Tt * 100) : null;
    var low = d.courses.filter(function (c) { return c.att && c.att.pct < 80; }).length;
    $('stats').innerHTML =
      '<div class="stat hl"><b>' + (overall == null ? '-' : overall + '%') + '</b><span>Overall attendance</span></div>' +
      '<div class="stat ' + (low ? 'bad' : '') + '"><b>' + low + '</b><span>Courses below 80%</span></div>' +
      '<div class="stat" style="grid-column:1 / span 2"><b style="font-size:15px">' + esc(p.fees || 'Not available') + '</b><span>Fees status</span></div>';

    $('courses').innerHTML = d.courses.map(function (c, i) {
      var a = c.att, q = c.cie;
      var fin = q ? (q.items.filter(function (x) { return /final/i.test(x.name); })[0] || null) : null;
      var finTxt = fin ? fin.obt + '/' + fin.max : (q && q.finalMarks != null ? String(q.finalMarks) : '-');
      var finPct = fin ? Math.round(fin.obt / fin.max * 100) : null;
      var h = '<div class="crs" data-i="' + i + '"><div class="top"><span class="code">' + esc(c.code) + '</span>' +
        (a ? '<span class="gr ' + (a.pct < 80 ? 'g-f' : 'g-top') + '">' + a.pct + '%</span>' : '<span class="gr g-pp">-</span>') + '</div>' +
        '<div class="nm">' + esc(c.name) + '</div>' +
        (c.faculty && c.faculty.length ? '<div class="fac">' + esc(c.faculty.join(', ')) + '</div>' : '');
      if (a) {
        h += '<div class="row2"><span>Attendance</span><b>' + a.present + ' / ' + a.total + ' classes</b></div>' +
          '<div class="bar"><i class="' + pctCls(a.pct) + '" style="width:' + Math.min(100, a.pct) + '%"></i></div>';
      } else h += '<div class="row2"><span>Attendance</span><b>Not available</b></div>';
      h += '<div class="row2"><span>Final CIE</span><b>' + esc(finTxt) + '</b></div>';
      if (finPct != null) h += '<div class="bar"><i class="navy" style="width:' + finPct + '%"></i></div>';
      if (q && q.items && q.items.length) {
        h += '<div class="cie-items hide">' + q.items.map(function (x) {
          return '<div class="it"><span>' + esc(x.name) + '</span><b>' + x.obt + ' / ' + x.max + '</b></div>';
        }).join('') + '</div><div class="fac" style="text-align:center;margin-top:6px">Tap to see all CIE marks</div>';
      }
      return h + '</div>';
    }).join('');
    Array.prototype.forEach.call($('courses').querySelectorAll('.crs'), function (el) {
      el.onclick = function () {
        var box = el.querySelector('.cie-items');
        if (box) box.classList.toggle('hide');
      };
    });
  }

  function begin() {
    if (!st.usn || !st.dob) { fail('Please add your USN and date of birth in Settings first.'); return; }
    clearTimeout(timer);
    if (data) { $('refreshing').classList.remove('hide'); } else loading('Signing in to the Parent portal…');
    timer = setTimeout(function () {
      if (!data) fail('The Parent portal is taking too long. Check your internet and try again.');
      else $('refreshing').classList.add('hide');
    }, 60000);
    B.engineStart('parent');
  }

  window.onNative = function (m) {
    if (!m || !m.type) return;
    if (m.type === 'prProgress') {
      if (!data) {
        $('spin').classList.remove('hide'); $('loadErr').classList.add('hide');
        $('loadMsg').textContent = 'Fetching attendance and CIE… ' + m.done + '/' + m.total;
        $('pbar').classList.remove('hide'); $('pfill').style.width = (m.total ? m.done / m.total * 100 : 0) + '%';
        show('loading');
      }
    } else if (m.type === 'prData') {
      clearTimeout(timer);
      data = m.data; render(); $('refreshing').classList.add('hide'); show('dash');
      try { B.storageSet(JSON.stringify({ parentCache: data })); } catch (e) { }
    } else if (m.type === 'prError' || m.type === 'engineError') {
      clearTimeout(timer);
      if (data) { $('refreshing').classList.add('hide'); B.toast(m.message || 'Could not refresh.'); }
      else fail(m.message || 'Something went wrong.');
    }
  };

  $('retry').onclick = function () { data = null; begin(); };
  $('edit').onclick = function () { B.showSettings(); };
  $('openSite').onclick = function () { B.openSite('parent'); };
  $('report').onclick = function () { B.openReport(); };
  $('refresh').onclick = function () { begin(); };
  window.onBack = function () { return false; };
  window.onHome = function () { if (data) { show('dash'); } };
  window.onReload = function () { begin(); };

  // show what we had last time straight away, then refresh in the background
  if (st.parentCache && st.parentCache.courses) { data = st.parentCache; render(); show('dash'); }
  begin();
})();
