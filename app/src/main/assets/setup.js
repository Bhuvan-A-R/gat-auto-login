(function () {
  var $ = function (id) { return document.getElementById(id); };
  var FIRST = /[?&]first=1/.test(location.search);

  // Same list as MainActivity.PORTALS
  var PORTALS = [
    { key: 'student',  icon: '\uD83C\uDF93', name: 'Student Portal', sub: 'Attendance, marks, feedback' },
    { key: 'parent',   icon: '\uD83D\uDC6A', name: 'Parent Portal',  sub: 'Attendance, CIE, fees' },
    { key: 'oe',       icon: '\uD83D\uDCDA', name: 'OE Portal',      sub: 'Open elective' },
    { key: 'eresults', icon: '\uD83D\uDCC4', name: 'E-Results',      sub: 'Results and marksheet' }
  ];

  // Outside the app (for a quick look in a browser) there is no bridge, so use a stand-in.
  var B = window.AndroidPanel || (function () {
    var s = {};
    return {
      storageGet: function () { return JSON.stringify(s); },
      storageSet: function (j) { Object.assign(s, JSON.parse(j)); },
      openPortal: function (k) { alert('open ' + k); }, saveAndReload: function () { alert('saved'); },
      clearAll: function () { s = {}; }, checkUpdate: function () { }, appVersion: function () { return 'v1.0.0'; },
      toast: function (m) { alert(m); }
    };
  })();

  var st = {};
  try { st = JSON.parse(B.storageGet() || '{}'); } catch (e) { }
  var selected = st.lastPortal || 'student';

  function drawTiles() {
    $('tiles').innerHTML = '';
    PORTALS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile' + (p.key === selected ? ' on' : '');
      b.innerHTML = '<div class="ic">' + p.icon + '</div><b>' + p.name + '</b><span>' + p.sub + '</span>';
      b.onclick = function () { selected = p.key; drawTiles(); updateButton(); };
      $('tiles').appendChild(b);
    });
  }
  function nameOf(k) { return PORTALS.filter(function (p) { return p.key === k; })[0].name; }
  function updateButton() {
    $('save').textContent = FIRST ? 'Save & open ' + nameOf(selected) : 'Save';
  }

  // ---- fill the form ----
  $('usn').value = st.usn || '';
  $('dob').value = st.dob || '';
  $('pwd').value = st.studentPwd || '';
  $('auto').checked = st.autoStudent !== false;
  $('ask').checked = !!st.askEveryTime;
  $('dob').max = new Date().toISOString().slice(0, 10);
  $('dob').min = '1980-01-01';

  if (FIRST) {
    $('skip').classList.remove('hide');
  } else {
    $('title').textContent = 'Settings';
    $('sub').textContent = 'Change your details, default website and preferences.';
    ['prefs', 'more', 'about'].forEach(function (id) { $(id).classList.remove('hide'); });
    var v = B.appVersion();
    $('ver').textContent = v; $('fver').textContent = v;
  }
  drawTiles(); updateButton();

  // ---- save ----
  function validate() {
    var usn = $('usn').value.trim().toUpperCase();
    var dob = $('dob').value;
    ['usn', 'dob'].forEach(function (i) { $(i).classList.remove('bad'); });
    if (!/^[A-Z0-9]{6,20}$/.test(usn)) { $('usn').classList.add('bad'); return 'Enter your USN, for example 1GA23AI009.'; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { $('dob').classList.add('bad'); return 'Choose your date of birth.'; }
    if (selected === 'student' && !$('pwd').value) {
      $('pwd').classList.add('bad');
      return 'The Student portal needs your password. Add it, or pick another website.';
    }
    return '';
  }

  $('save').onclick = function () {
    var msg = validate();
    $('err').textContent = msg;
    if (msg) return;
    var auto = FIRST ? true : $('auto').checked;
    B.storageSet(JSON.stringify({
      usn: $('usn').value.trim().toUpperCase(),
      dob: $('dob').value,
      studentPwd: $('pwd').value,
      autoStudent: auto, autoParent: auto, autoEresults: auto,
      askEveryTime: FIRST ? false : $('ask').checked,
      lastPortal: selected,
      setupDone: true
    }));
    if (FIRST || selected !== st.lastPortal) B.openPortal(selected); else B.saveAndReload();
  };

  $('skip').onclick = function () { B.storageSet(JSON.stringify({ setupDone: true, lastPortal: selected })); B.openPortal(selected); };
  $('clear').onclick = function () {
    if (confirm('Clear your saved USN, date of birth and password, and sign out of the websites?')) B.clearAll();
  };
  $('upd').onclick = function () { B.checkUpdate(); };
})();
