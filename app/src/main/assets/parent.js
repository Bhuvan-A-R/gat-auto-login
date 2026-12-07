(function () {
  var $ = function (id) { return document.getElementById(id); };
  var B = window.AndroidPanel || { storageGet: function () { return '{}'; }, storageSet: function () { }, engineStart: function () { },
    openReport: function () { }, openSite: function () { }, showSettings: function () { }, toast: function (m) { alert(m); } };
  var st = {}; try { st = JSON.parse(B.storageGet() || '{}'); } catch (e) { }
  var view = 'loading', data = null, timer = null, openIdx = -1, tab = 'present';
  var PAL = ['#c3a8bd', '#93a6ad', '#5f747a', '#8fcfd9', '#b8c0d0', '#738b6e', '#d9a566', '#8f86c2'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function inr(n) {
    var x = String(Math.round(n)), last = x.slice(-3), rest = x.slice(0, -3);
    rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return rest ? rest + ',' + last : last;
  }
  function show(v) {
    view = v;
    $('vLoading').classList.toggle('hide', v !== 'loading');
    $('vDash').classList.toggle('hide', v !== 'dash');
    $('vCourse').classList.toggle('hide', v !== 'course');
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

  // ---------- helpers on the data ----------
  function finalOf(c) {
    var q = c.cie; if (!q) return null;
    var f = (q.items || []).filter(function (x) { return /final/i.test(x.name); })[0];
    if (f) return { obt: f.obt, max: f.max };
    if (q.finalMarks != null) return { obt: q.finalMarks, max: 50 };
    return null;
  }
  function shortCode(code) { return code.replace(/^[A-Z]+\d{2}/, '') || code; }

  // ---------- charts (plain SVG) ----------
  function cieChart(list) {
    var rows = list.map(function (c, i) { var f = finalOf(c); return { code: c.code, v: f ? f.obt : 0, has: !!f, col: PAL[i % PAL.length] }; });
    if (!rows.length) return '<div class="msg">No CIE marks yet.</div>';
    var W = 340, H = 210, L = 30, R = 8, T = 22, Bm = 26, ph = H - T - Bm, pw = W - L - R;
    var maxV = Math.max(50, Math.ceil(Math.max.apply(null, rows.map(function (r) { return r.v; })) / 10) * 10);
    var step = maxV > 60 ? 20 : 10, svg = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
    for (var t = 0; t <= maxV; t += step) {
      var y = T + ph - ph * t / maxV;
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e6e5f2" stroke-width="1"/>' +
        '<text x="' + (L - 5) + '" y="' + (y + 3) + '" font-size="9" fill="#5e5c85" text-anchor="end">' + t + '</text>';
    }
    var slot = pw / rows.length, bw = Math.min(46, slot * 0.64);
    rows.forEach(function (r, i) {
      var h = ph * r.v / maxV, x = L + slot * i + (slot - bw) / 2, y0 = T + ph - h, rad = Math.min(bw / 2, 14, h);
      if (r.has && h > 0) {
        svg += '<path d="M' + x + ',' + (T + ph) + ' L' + x + ',' + (y0 + rad) + ' Q' + x + ',' + y0 + ' ' + (x + rad) + ',' + y0 +
          ' L' + (x + bw - rad) + ',' + y0 + ' Q' + (x + bw) + ',' + y0 + ' ' + (x + bw) + ',' + (y0 + rad) + ' L' + (x + bw) + ',' + (T + ph) + ' Z" fill="' + r.col + '"/>' +
          '<text x="' + (x + bw / 2) + '" y="' + (y0 - 5) + '" font-size="10" font-weight="bold" fill="#17163a" text-anchor="middle">' + r.v + '</text>';
      }
      svg += '<text x="' + (x + bw / 2) + '" y="' + (H - 9) + '" font-size="9.5" fill="#5e5c85" text-anchor="middle">' + esc(shortCode(r.code)) + '</text>';
    });
    svg += '</svg><div class="legend">' + rows.map(function (r) { return '<span><i style="background:' + r.col + '"></i>' + esc(r.code) + '</span>'; }).join('') + '</div>';
    return svg;
  }

  function attGauge(list, overall) {
    var rows = list.map(function (c, i) { return { code: c.code, p: c.att ? c.att.pct : null, col: PAL[i % PAL.length] }; });
    var W = 340, H = 196, cx = 170, cy = 168, R0 = 150, n = Math.max(rows.length, 1);
    var gap = Math.min(18, 92 / n), sw = gap * 0.78;
    function pt(r, a) { return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy - r * Math.sin(a)).toFixed(1); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
    rows.forEach(function (r, i) {
      var rad = R0 - i * gap;
      svg += '<path d="M' + (cx - rad) + ',' + cy + ' A' + rad + ',' + rad + ' 0 0 1 ' + (cx + rad) + ',' + cy + '" fill="none" stroke="#eeeef5" stroke-width="' + sw + '"/>';
      if (r.p != null && r.p > 0) {
        var a = Math.PI - Math.PI * Math.min(r.p, 99.99) / 100;
        svg += '<path d="M' + (cx - rad) + ',' + cy + ' A' + rad + ',' + rad + ' 0 0 1 ' + pt(rad, a) + '" fill="none" stroke="' + (r.p < 80 ? '#d6453d' : r.col) + '" stroke-width="' + sw + '"/>';
      }
    });
    svg += '<text x="' + cx + '" y="' + (cy - 16) + '" font-size="30" font-weight="bold" fill="#2e2c75" text-anchor="middle">' + (overall == null ? '-' : overall + '%') + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 2) + '" font-size="11" fill="#5e5c85" text-anchor="middle">overall</text>' +
      '<text x="' + (cx - R0) + '" y="' + (cy + 15) + '" font-size="9.5" fill="#5e5c85" text-anchor="middle">0</text>' +
      '<text x="' + (cx + R0) + '" y="' + (cy + 15) + '" font-size="9.5" fill="#5e5c85" text-anchor="middle">100</text></svg>';
    svg += '<div class="legend">' + rows.map(function (r) {
      return '<span><i style="background:' + (r.p != null && r.p < 80 ? '#d6453d' : r.col) + '"></i>' + esc(r.code) + ' <b>' + (r.p == null ? '-' : r.p + '%') + '</b></span>';
    }).join('') + '</div>';
    return svg;
  }

  function ring(pct) {
    var r = 40, c = 2 * Math.PI * r, v = Math.min(pct, 100) / 100 * c, col = pct < 80 ? '#d6453d' : '#2e9d57';
    return '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="' + r + '" fill="none" stroke="#eeeef5" stroke-width="10"/>' +
      '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + v + ' ' + c + '" transform="rotate(-90 50 50)"/>' +
      '<text x="50" y="56" font-size="20" font-weight="bold" fill="#17163a" text-anchor="middle">' + pct + '%</text></svg>';
  }

  // ---------- dashboard ----------
  function render() {
    var d = data, p = d.profile || {};
    var name = p.name || 'Student';
    var av = $('av');
    if (p.photo) { av.className = 'av ph'; av.style.backgroundImage = 'url("' + p.photo + '")'; av.textContent = ''; }
    else { av.className = 'av'; av.style.backgroundImage = ''; av.textContent = name.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase(); }
    $('name').textContent = name; $('usn').textContent = p.usn || st.usn || ''; $('cls').textContent = p.cls || '';
    $('upd').textContent = p.updated ? 'Last updated ' + p.updated : 'Parent portal';

    var withAtt = d.courses.filter(function (c) { return c.att && c.att.total; });
    var P = withAtt.reduce(function (x, c) { return x + c.att.present; }, 0);
    var Tt = withAtt.reduce(function (x, c) { return x + c.att.total; }, 0);
    var overall = Tt ? Math.round(P / Tt * 100) : null;
    var low = d.courses.filter(function (c) { return c.att && c.att.pct < 80; }).length;
    var fins = d.courses.map(finalOf).filter(Boolean);
    var avg = fins.length ? Math.round(fins.reduce(function (x, f) { return x + f.obt / f.max * 100; }, 0) / fins.length) : null;
    $('stats').innerHTML =
      '<div class="stat hl"><b>' + (overall == null ? '-' : overall + '%') + '</b><span>Overall attendance</span></div>' +
      '<div class="stat ' + (low ? 'bad' : '') + '"><b>' + low + '</b><span>Courses below 80%</span></div>';

    // fees: "853140 paid no pending"
    var f = String(p.fees || ''), paid = f.match(/(\d[\d,]*)\s*paid/i), pend = f.match(/(\d[\d,]*)\s*pending/i);
    if (paid) {
      var pv = pend ? parseInt(pend[1].replace(/,/g, ''), 10) : 0;
      $('fees').innerHTML = '<div><span>Fees paid</span><b>\u20B9 ' + inr(parseInt(paid[1].replace(/,/g, ''), 10)) + '</b></div>' +
        '<div><span>Pending</span><b class="' + (pv ? 'bad' : 'ok') + '">' + (pv ? '\u20B9 ' + inr(pv) : 'None') + '</b></div>';
    } else if (f) {
      $('fees').innerHTML = '<div style="grid-column:1 / span 2"><span>Fees status</span><b>' + esc(f) + '</b></div>';
    } else {
      $('fees').innerHTML = '<div style="grid-column:1 / span 2"><span>Fees status</span><b>Not available</b></div>';
    }

    $('cieChart').innerHTML = cieChart(d.courses);
    $('attChart').innerHTML = attGauge(d.courses, overall);
    $('attBadge').textContent = low ? low + ' BELOW 80%' : 'ALL ABOVE 80%';
    $('attBadge').className = 'badge' + (low ? '' : ' ok');

    $('courses').innerHTML = '<div class="card" style="margin-bottom:0"><h2>Courses' + (avg != null ? ' <span class="chip" style="margin-left:auto">avg CIE ' + avg + '%</span>' : '') + '</h2><div style="font-size:12.5px;color:var(--muted)">Tap a course to see every class and mark.</div></div>' +
      d.courses.map(function (c, i) {
        var a = c.att, fin = finalOf(c);
        var h = '<div class="crs" data-i="' + i + '"><div class="top"><span class="code">' + esc(c.code) + '</span>' +
          (a ? '<span class="gr ' + (a.pct < 80 ? 'g-f' : 'g-top') + '">' + a.pct + '%</span>' : '<span class="gr g-pp">-</span>') + '</div>' +
          '<div class="nm">' + esc(c.name) + '</div>' +
          (c.faculty && c.faculty.length ? '<div class="fac">' + esc(c.faculty.join(', ')) + '</div>' : '');
        h += a ? '<div class="row2"><span>Attendance</span><b>' + a.present + ' / ' + a.total + ' classes</b></div><div class="bar"><i class="' + (a.pct < 80 ? 'low' : '') + '" style="width:' + Math.min(100, a.pct) + '%"></i></div>'
               : '<div class="row2"><span>Attendance</span><b>Not available</b></div>';
        h += '<div class="row2"><span>Final CIE</span><b>' + (fin ? fin.obt + '/' + fin.max : '-') + '</b></div>';
        if (fin) h += '<div class="bar"><i class="navy" style="width:' + Math.min(100, Math.round(fin.obt / fin.max * 100)) + '%"></i></div>';
        return h + '<div class="go"><span>Classes &amp; marks</span><span>\u203A</span></div></div>';
      }).join('');
    Array.prototype.forEach.call($('courses').querySelectorAll('.crs'), function (el) {
      el.onclick = function () { openIdx = +el.getAttribute('data-i'); tab = 'present'; renderCourse(); show('course'); };
    });
  }

  // ---------- one course ----------
  function dayName(s) {
    var m = String(s).match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
    if (!m) return '';
    return new Date(+m[3], +m[2] - 1, +m[1]).toLocaleDateString('en-GB', { weekday: 'short' });
  }
  function dkey(s) { var m = String(s).match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; }

  function renderCourse() {
    var c = data.courses[openIdx], a = c.att, q = c.cie, fin = finalOf(c);
    var h = '<button class="crumb" id="crumb">\u2039 All courses</button>';
    h += '<div class="card" style="margin-top:0"><span class="code" style="font-size:12px;font-weight:bold;color:var(--navy);background:var(--tint);border-radius:8px;padding:3px 8px">' + esc(c.code) + '</span>' +
      '<div class="nm" style="font-size:16px;font-weight:bold;margin:8px 0 2px">' + esc(c.name) + '</div>' +
      (c.faculty && c.faculty.length ? '<div class="fac" style="font-size:12.5px;color:var(--muted)">' + esc(c.faculty.join(', ')) + '</div>' : '') + '</div>';

    if (a) {
      var adv;
      if (a.pct >= 80) {
        var miss = Math.floor(1.25 * a.present - a.total);
        adv = '<div class="advice">You can miss <b>' + Math.max(0, miss) + '</b> more class' + (miss === 1 ? '' : 'es') + ' and stay at 80% or above.</div>';
      } else {
        var need = Math.ceil(4 * a.total - 5 * a.present);
        adv = '<div class="advice bad">Attend the next <b>' + need + '</b> class' + (need === 1 ? '' : 'es') + ' in a row to reach 80%.</div>';
      }
      h += '<div class="card"><h2>Attendance</h2><div class="ring">' + ring(a.pct) + '<div class="chips">' +
        '<span class="chip2 g">Present <b>' + a.present + '</b></span><span class="chip2 r">Absent <b>' + a.absent + '</b></span>' +
        (a.still ? '<span class="chip2">Still to go <b>' + a.still + '</b></span>' : '') +
        '<span class="chip2">Total <b>' + a.total + '</b></span></div></div>' + adv;
      var cl = a.classes || { present: [], absent: [] };
      h += '<div class="tabs"><button data-t="present" class="' + (tab === 'present' ? 'on' : '') + '">Present (' + a.present + ')</button>' +
           '<button data-t="absent" class="' + (tab === 'absent' ? 'on' : '') + '">Absent (' + a.absent + ')</button></div>';
      var list = (tab === 'present' ? cl.present : cl.absent).slice().sort(function (x, y) { return dkey(y.d) - dkey(x.d); });
      if (!list.length) h += '<div class="msg" style="padding:10px 2px">No classes listed.</div>';
      else h += list.map(function (x, i) {
        return '<div class="cl"><span class="n">' + (i + 1) + '</span><span class="d"><b>' + esc(dayName(x.d) ? dayName(x.d) + ', ' + x.d : x.d) + '</b><span>' + esc(x.t) + '</span></span>' +
          '<span class="s ' + (tab === 'present' ? 'p' : 'a') + '">' + (tab === 'present' ? 'Present' : 'Absent') + '</span></div>';
      }).join('');
      h += '</div>';
    } else h += '<div class="card"><h2>Attendance</h2><div class="msg">Not available for this course.</div></div>';

    h += '<div class="card"><h2>Internal marks (CIE)</h2>';
    if (q && q.items && q.items.length) {
      h += q.items.map(function (x) {
        var isF = /final/i.test(x.name), pc = Math.min(100, Math.round(x.obt / x.max * 100));
        return '<div class="mrow ' + (isF ? 'fin' : '') + '"><div class="l"><span>' + esc(x.name) + '</span><b>' + x.obt + ' / ' + x.max + '</b></div>' +
          '<div class="bar"><i class="navy" style="width:' + pc + '%"></i></div></div>';
      }).join('');
      if (q.attendance) h += '<div class="row2" style="margin-top:12px"><span>Attendance on CIE sheet</span><b>' + esc(q.attendance) + '</b></div>';
    } else if (fin) h += '<div class="row2"><span>Final CIE</span><b>' + fin.obt + '</b></div>';
    else h += '<div class="msg">No marks published yet.</div>';
    h += '</div>';

    $('vCourse').innerHTML = h;
    $('crumb').onclick = function () { show('dash'); };
    Array.prototype.forEach.call($('vCourse').querySelectorAll('.tabs button'), function (b) {
      b.onclick = function () { tab = b.getAttribute('data-t'); renderCourse(); };
    });
  }

  // ---------- loading from the portal ----------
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
      var wasCourse = view === 'course', keep = openIdx;
      data = m.data; render(); $('refreshing').classList.add('hide');
      if (wasCourse && data.courses[keep]) { openIdx = keep; renderCourse(); show('course'); } else show('dash');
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
  window.onBack = function () { if (view === 'course') { show('dash'); return true; } return false; };
  window.onHome = function () { if (data) show('dash'); };
  window.onReload = function () { begin(); };

  if (st.parentCache && st.parentCache.courses) { data = st.parentCache; render(); show('dash'); }
  begin();
})();
