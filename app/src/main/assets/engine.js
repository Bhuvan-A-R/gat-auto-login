// engine.js: runs inside the app's hidden browser (never shown). It reads the portal pages
// and sends clean data to the app's own screens through AndroidEngine.post().
(function () {
  var host = location.hostname;
  var ER_HOST = "eresultsglobal.contineo.in";
  var PARENT_HOST = "globalparents.contineo.in";
  var USN_RE = /^[0-9][A-Z]{2}\d{2}[A-Z]{2,3}\d{3}$/;
  var CODE_RE = /^[A-Z]{2,6}\d{2,}[A-Z]?$/;

  function send(o) { try { AndroidEngine.post(JSON.stringify(o)); } catch (e) { } }
  function T(el) { return (el.textContent || "").replace(/\s+/g, " ").trim(); }
  function parseHtml(h) { return new DOMParser().parseFromString(h, "text/html"); }

  function nodesOf(doc) {
    var out = [], w = doc.createTreeWalker(doc.body || doc.documentElement, 4), n;
    while ((n = w.nextNode())) {
      var p = n.parentElement;
      if (p && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName)) continue;
      var t = n.nodeValue.replace(/\s+/g, " ").trim();
      if (t) out.push(t);
    }
    return out;
  }
  function flat(doc) { return nodesOf(doc).join(" "); }
  async function getText(url, opt) {
    var r = await fetch(url, Object.assign({ credentials: "include", cache: "no-store" }, opt || {}));
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.text();
  }
  function toDataUrl(blob) {
    return new Promise(function (res, rej) {
      var f = new FileReader();
      f.onload = function () { res(f.result); };
      f.onerror = rej;
      f.readAsDataURL(blob);
    });
  }
  function fail(type, e, extra) {
    var o = { type: type, message: (e && e.message) ? e.message : String(e) };
    if (extra) for (var k in extra) o[k] = extra[k];
    send(o);
  }

  /* ===================== E-RESULTS ===================== */

  function parseDegree(line) {          // "B.E. - AI,Semester 5"
    var m = (line || "").match(/^(.*?)\s*-\s*(.*?)\s*,?\s*Semester\s*([A-Za-z0-9]+)/i);
    if (m) return { degree: m[1].trim(), branch: m[2].trim(), semester: m[3].trim(), raw: line };
    return { degree: "", branch: line || "", semester: "", raw: line };
  }

  function studentOf(doc) {
    var nodes = nodesOf(doc);
    var i = nodes.findIndex(function (t) { return USN_RE.test(t); });
    if (i < 0) return null;
    var name = nodes[i - 1] || "";
    if (/^search again$/i.test(name) || /^global academy/i.test(name)) name = "";
    var d = parseDegree(nodes[i + 1] || "");
    return { name: name, usn: nodes[i], degree: d.degree, branch: d.branch, semester: d.semester, program: d.raw };
  }

  function containerFor(btn) {
    var el = btn;
    for (var i = 0; i < 8 && el.parentElement; i++) {
      el = el.parentElement;
      var t = T(el);
      if (/last updated/i.test(t)) {
        var n = (t.match(/view\s*result/gi) || []).length;
        if (n === 1) return el;
        if (n > 1) break;
      }
    }
    return btn.parentElement && btn.parentElement.parentElement ? btn.parentElement.parentElement : btn.parentElement;
  }

  function parseErList(doc) {
    var student = studentOf(doc);
    if (!student) return null;
    var cands = Array.prototype.slice.call(doc.querySelectorAll("a, button, input[type=submit], input[type=button]"))
      .filter(function (b) { return /view\s*result/i.test(T(b) || b.value || ""); });
    var exams = [], seen = {};
    cands.forEach(function (b) {
      var c = containerFor(b);
      var nodes = c ? nodesOf({ body: c, documentElement: c, createTreeWalker: function (r, w) { return doc.createTreeWalker(r, w); } }) : [];
      var ctext = c ? T(c) : "";
      var title = nodes.find(function (t) { return !/view\s*result|^semester|last updated/i.test(t); }) || "Result";
      var sem = nodes.find(function (t) { return /^semester\s*\w+/i.test(t); }) || "";
      var up = (ctext.match(/Last Updated:?\s*([\d\/\-\.]+)/i) || [])[1] || "";
      var action = null;
      var href = b.tagName === "A" ? b.getAttribute("href") : null;
      if (href && !/^javascript:|^#/i.test(href)) {
        action = { kind: "link", url: new URL(href, doc.baseURI || location.href).href };
      } else {
        var form = b.closest("form");
        if (form) {
          var fields = {};
          new FormData(form).forEach(function (v, k) { fields[k] = String(v); });
          if (b.getAttribute("name")) fields[b.getAttribute("name")] = b.getAttribute("value") || "";
          var act = b.getAttribute("formaction") || form.getAttribute("action") || "";
          action = { kind: "form", url: new URL(act, doc.baseURI || location.href).href,
                     method: (b.getAttribute("formmethod") || form.getAttribute("method") || "get").toLowerCase(), fields: fields };
        }
      }
      if (!action) return;
      var key = JSON.stringify(action);
      if (seen[key]) return;
      seen[key] = 1;
      exams.push({ title: title, semester: sem, updated: up, action: action });
    });
    return { student: student, exams: exams };
  }

  function parseErDetail(doc) {
    var tables = Array.prototype.slice.call(doc.querySelectorAll("table"));
    var tb = tables.find(function (t) { return /course\s*code/i.test(T(t)) && /grade/i.test(T(t)); });
    if (!tb) return null;
    var rows = Array.prototype.slice.call(tb.querySelectorAll("tr")).map(function (r) {
      return Array.prototype.slice.call(r.children).map(T);
    });
    var hi = rows.findIndex(function (r) { return r.some(function (c) { return /course\s*code/i.test(c); }); });
    if (hi < 0) return null;
    var h = rows[hi].map(function (c) { return c.toLowerCase(); });
    function col(re) { return h.findIndex(function (c) { return re.test(c); }); }
    var ix = { code: col(/course\s*code/), name: col(/course\s*name/), cie: col(/^cie/), see: col(/^see/),
               total: col(/^total/), reg: col(/reg/), earned: col(/earned/), grade: col(/^grade/) };
    var courses = [];
    rows.slice(hi + 1).forEach(function (r) {
      var code = ix.code >= 0 ? r[ix.code] : "";
      if (!CODE_RE.test(code || "")) return;
      function g(i) { return i >= 0 && r[i] != null ? r[i] : ""; }
      courses.push({ code: code, name: g(ix.name), cie: g(ix.cie), see: g(ix.see), total: g(ix.total),
                     reg: g(ix.reg), earned: g(ix.earned), grade: g(ix.grade) });
    });
    if (!courses.length) return null;

    var text = flat(doc);
    function num(re) { var m = text.match(re); return m ? m[1] : ""; }
    var summary = {
      creditsRegistered: num(/Credits Registered\s*([\d.]+)/i),
      creditsEarned: num(/Credits Earned\s*([\d.]+)/i),
      sgpa: num(/Credits Earned\s*[\d.]+\s*SGPA\s*([\d.]+)/i) || num(/Result SGPA:?\s*([\d.]+)/i) || num(/SGPA\s*([\d.]+)/i),
      cgpa: num(/CGPA\s*([\d.]+)/i)
    };
    var tm = text.match(/([A-Za-z]+\s+\d{4})\s*-\s*(?:Provisional\s*)?Result/i);
    var printUrl = "";
    Array.prototype.slice.call(doc.querySelectorAll("a")).forEach(function (a) {
      var href = a.getAttribute("href");
      if (!printUrl && /print/i.test(T(a)) && href && !/^javascript:|^#/i.test(href)) {
        printUrl = new URL(href, doc.baseURI || location.href).href;
      }
    });
    return { student: studentOf(doc) || {}, title: tm ? tm[1] : "", summary: summary, courses: courses, printUrl: printUrl };
  }

  function pageMessage(doc) {
    var els = Array.prototype.slice.call(doc.querySelectorAll(".uk-alert, .alert, .error, .message, #system-message-container, p, h4, div"));
    for (var i = 0; i < els.length; i++) {
      var t = T(els[i]);
      if (t.length > 3 && t.length < 220 && /invalid|incorrect|not found|wrong|captcha|security|no result|not available|does not exist/i.test(t)) return t;
    }
    return "";
  }

  var ER = {
    captcha: async function () {
      try {
        var r = await fetch("/templates/exam1.0/captcha/get_captcha.php?rand=" + Date.now(), { credentials: "include", cache: "no-store" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        var b = await r.blob();
        if (b.type && b.type.indexOf("image") !== 0) throw new Error("The captcha did not load");
        send({ type: "captcha", dataUrl: await toDataUrl(b) });
      } catch (e) { fail("erError", e, { where: "captcha" }); }
    },
    submit: async function (usn, code) {
      try {
        var html = await getText("/index.php?option=com_examresult&task=getResult", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ usn: usn, securityCode: code })
        });
        var doc = parseHtml(html);
        var list = parseErList(doc);
        if (list && list.exams.length) { send({ type: "erList", data: list }); return; }
        var det = parseErDetail(doc);
        if (det) { send({ type: "erDetail", data: det }); return; }
        var msg = pageMessage(doc);
        if (list) { fail("erError", new Error("Results were found, but the app could not read the list of exams."), { where: "parse", snippet: flat(doc).slice(0, 400) }); return; }
        fail("erError", new Error(msg || "Wrong security code or SRN. Please try again."), { where: "submit" });
      } catch (e) { fail("erError", e, { where: "submit" }); }
    },
    view: async function (a) {
      try {
        var html;
        if (a.kind === "link") html = await getText(a.url);
        else if (a.method === "post") {
          html = await getText(a.url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(a.fields || {}) });
        } else {
          var u = new URL(a.url);
          Object.keys(a.fields || {}).forEach(function (k) { u.searchParams.set(k, a.fields[k]); });
          html = await getText(u.href);
        }
        var doc = parseHtml(html);
        var det = parseErDetail(doc);
        if (det) send({ type: "erDetail", data: det });
        else fail("erError", new Error("Could not read the result page."), { where: "view", snippet: flat(doc).slice(0, 400) });
      } catch (e) { fail("erError", e, { where: "view" }); }
    },
    official: async function (url, name) {
      try {
        var r = await fetch(url, { credentials: "include" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        var b = await r.blob();
        var d = await toDataUrl(b);
        AndroidEngine.saveFile(name || "Grade_Card.pdf", "application/pdf", d.split(",")[1] || "");
      } catch (e) { fail("erError", e, { where: "official" }); }
    }
  };

  /* ===================== PARENT PORTAL ===================== */

  function collectCourses(doc) {
    var out = [], seen = {}, rows = [];
    doc.querySelectorAll('a[href*="attendencelist"], a[href*="ciedetails"]').forEach(function (a) {
      var r = a.closest("tr");
      if (r && rows.indexOf(r) < 0) rows.push(r);
    });
    rows.forEach(function (row) {
      var cells = Array.prototype.slice.call(row.querySelectorAll("td"));
      var att = row.querySelector('a[href*="attendencelist"]');
      var cie = row.querySelector('a[href*="ciedetails"]');
      var code = cells[0] ? cxTxt(cells[0]) : "";
      var name = cells[1] ? cxTxt(cells[1]) : "";
      if (!/^[A-Z]{2,6}\d{2,6}[A-Z]?$/.test(code)) {
        var ci = cells.findIndex(function (c) { return /^[A-Z]{2,6}\d{2,6}[A-Z]?$/.test(cxTxt(c)); });
        if (ci >= 0) { code = cxTxt(cells[ci]); name = cells[ci + 1] ? cxTxt(cells[ci + 1]) : name; }
      }
      var key = code + "|" + (att ? att.href : "") + "|" + (cie ? cie.href : "");
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ code: code, name: name, attUrl: att ? att.href : null, cieUrl: cie ? cie.href : null });
    });
    return out;
  }

  function parentProfile(doc) {
    var nodes = nodesOf(doc), text = flat(doc);
    var i = nodes.findIndex(function (t) { return USN_RE.test(t); });
    var name = "", cls = "";
    if (i >= 0) {
      name = /^student$/i.test(nodes[i - 1] || "") ? (nodes[i - 2] || "") : (nodes[i - 1] || "");
      cls = nodes[i + 1] || "";
    }
    var m;
    return {
      name: name, usn: i >= 0 ? nodes[i] : "", cls: cls,
      updated: (m = text.match(/Last Updated On:?\s*([\d\/\-]+)/i)) ? m[1] : "",
      fees: (m = text.match(/Fees status\s+(.+?)\s+Course registration/i)) ? m[1] : ""
    };
  }

  // every Present / Absent row of the attendance page: [{d:"20-07-2026", t:"08:30 TO 09:30"}]
  function parseClasses(doc) {
    var present = [], absent = [];
    doc.querySelectorAll("tr").forEach(function (tr) {
      var c = Array.prototype.slice.call(tr.children).map(T);
      if (c.length < 3) return;
      var di = c.findIndex(function (x) { return /^\d{1,2}[-\/.]\d{1,2}[-\/.]\d{4}$/.test(x); });
      if (di < 0) return;
      var st = c[c.length - 1], item = { d: c[di], t: c[di + 1] || "" };
      if (/^present$/i.test(st)) present.push(item);
      else if (/^absent$/i.test(st)) absent.push(item);
    });
    return { present: present, absent: absent };
  }

  // the student's photo on the dashboard, as a data: URL (or "" if there is none)
  function findPhoto(doc) {
    var w = doc.createTreeWalker(doc.body, 4), n, el = null;
    while ((n = w.nextNode())) { if (USN_RE.test(n.nodeValue.trim())) { el = n.parentElement; break; } }
    var bad = /logo|icon|power|banner|flag|favicon|sprite|\.svg|loader|spacer|blank/i;
    function ok(i) { var s = i.getAttribute("src") || ""; return s && !bad.test(s); }
    for (var up = 0; el && up < 7; up++, el = el.parentElement) {
      var imgs = Array.prototype.slice.call(el.querySelectorAll("img")).filter(ok);
      if (imgs.length) return imgs[0].getAttribute("src");
    }
    var any = Array.prototype.slice.call(doc.querySelectorAll("img")).filter(function (i) {
      return ok(i) && /photo|student|profile|pic|user|avatar/i.test(i.getAttribute("src"));
    });
    return any.length ? any[0].getAttribute("src") : null;
  }
  async function fetchPhoto(doc) {
    try {
      var src = findPhoto(doc);
      if (!src) return "";
      if (/^data:image/i.test(src)) return src.length < 600000 ? src : "";
      var r = await fetch(new URL(src, location.href).href, { credentials: "include" });
      if (!r.ok) return "";
      var b = await r.blob();
      if (!/^image\//.test(b.type) || b.size > 600000) return "";
      return await toDataUrl(b);
    } catch (e) { return ""; }
  }

  var running = false;
  async function prRun() {
    if (running) return;
    running = true;
    try {
      var doc = document;
      var courses = collectCourses(doc);
      if (!courses.length) {
        var home = document.querySelector('a[href*="task=dashboard"]');
        var url = home ? home.href : "/newparents/index.php?option=com_studentdashboard&controller=studentdashboard&task=dashboard";
        doc = parseHtml(await getText(url));
        courses = collectCourses(doc);
      }
      if (!courses.length) throw new Error("Could not find your courses on the dashboard.");
      var profile = parentProfile(doc);
      var total = courses.length * 2, done = 0;
      var tick = function () { send({ type: "prProgress", done: ++done, total: total }); };
      send({ type: "prProgress", done: 0, total: total });
      var photoP = fetchPhoto(doc);

      var result = await Promise.all(courses.map(async function (c) {
        var out = { code: c.code, name: c.name, faculty: [], att: null, cie: null, errors: [] };
        var addFac = function (l) { (l || []).forEach(function (f) { if (out.faculty.indexOf(f) < 0) out.faculty.push(f); }); };
        await Promise.all([
          c.attUrl ? getText(c.attUrl).then(function (h) {
            var a = cxParseAttendance(parseHtml(h)); addFac(a.faculty);
            if (a.found) { a.classes = parseClasses(parseHtml(h)); out.att = a; } else out.errors.push("attendance-empty");
          }).catch(function () { out.errors.push("attendance-fetch"); }).then(tick) : (out.errors.push("attendance-empty"), tick()),
          c.cieUrl ? getText(c.cieUrl).then(function (h) {
            var q = cxParseCIE(parseHtml(h)); addFac(q.faculty);
            if (q.found) out.cie = q; else out.errors.push("cie-empty");
          }).catch(function () { out.errors.push("cie-fetch"); }).then(tick) : (out.errors.push("cie-empty"), tick())
        ]);
        return out;
      }));
      profile.photo = await photoP;
      var gen = new Date().toISOString();
      // the printable report does not need the long class lists
      var slim = result.map(function (c) {
        var a = c.att ? Object.assign({}, c.att) : null;
        if (a) delete a.classes;
        return { code: c.code, name: c.name, faculty: c.faculty, att: a, cie: c.cie, errors: c.errors };
      });
      send({ type: "prData", data: { profile: profile, courses: result, generated: gen },
             report: { generated: gen, usn: profile.usn, courses: slim } });
    } catch (e) {
      fail("prError", e);
    } finally { running = false; }
  }

  window.__gat = { erCaptcha: ER.captcha, erSubmit: ER.submit, erView: ER.view, erOfficial: ER.official, prRun: prRun };

  /* ===================== start-up ===================== */

  if (host === ER_HOST) {
    send({ type: "erReady" });
    ER.captcha();
  } else if (host === PARENT_HOST) {
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      var hasCourses = collectCourses(document).length > 0;
      var loginForm = document.querySelector("#username") && document.querySelector("#dd");
      if (hasCourses) { clearInterval(iv); prRun(); return; }
      if (loginForm) {
        var last = Number(sessionStorage.getItem("cx_last_login") || 0);
        if (last && Date.now() - last < 25000 && tries > 8) {
          clearInterval(iv);
          fail("prError", new Error("Sign-in failed. Check your USN and date of birth in Settings."), { code: "login" });
          return;
        }
      } else if (tries > 6) { clearInterval(iv); prRun(); return; }
      if (tries > 70) { clearInterval(iv); fail("prError", new Error("The Parent portal took too long to respond.")); }
    }, 500);
  }
})();
