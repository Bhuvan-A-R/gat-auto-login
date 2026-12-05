(function () {
  const LABELS = ["Strongly Agree", "Agree", "Neutral", "Disagree", "Strongly Disagree"];

  // ---------- AUTO LOGIN (Student / Parent / OE) ----------
  function guardOK() {
    const last = Number(sessionStorage.getItem("cx_last_login") || 0);
    if (Date.now() - last < 15000) return false;   // avoid loops on wrong credentials
    sessionStorage.setItem("cx_last_login", Date.now());
    return true;
  }

  function loginStudent(user, pass) {
    chrome.storage.local.get(null, st => {
      const d = Object.assign({}, GAT_DEFAULTS, st);
      if (!d.autoStudent || !d.usn || !d.studentPwd) return;
      if (!guardOK()) return;
      user.value = d.usn;
      pass.value = d.studentPwd;
      const btn = document.querySelector("button.cn-login-btn") ||
                  document.querySelector("#form-login button[type=submit]");
      if (btn) btn.click();      // page's own check() encodes the password on click
    });
  }

  function loginParent() {
    chrome.storage.local.get(null, st => {
      const d = Object.assign({}, GAT_DEFAULTS, st);
      if (!d.autoParent || !d.usn || !d.dob) return;
      if (!guardOK()) return;
      const [yyyy, mm, dd] = d.dob.split("-");
      document.querySelector("#username").value = d.usn;
      document.querySelector("#dd").value = dd;
      document.querySelector("#mm").value = mm;
      document.querySelector("#yyyy").value = yyyy;
      document.querySelector("#yyyy").dispatchEvent(new Event("change", { bubbles: true }));
      setTimeout(() => {
        const b = document.querySelector("input[type='submit']");
        if (b) b.click();
      }, 800);
    });
  }


  // ---------- E-RESULTS (eresultsglobal.contineo.in) ----------
  // The page was not available to inspect, so the form is found by looking at ids / names / placeholders.
  const ER_HOST = "eresultsglobal.contineo.in";
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  function note(m) {
    try { if (window.AndroidPage && AndroidPage.toast) AndroidPage.toast(String(m)); } catch (e) { }
  }
  const vis = el => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const sig = el => ((el.id || "") + " " + (el.name || "") + " " + (el.placeholder || "") + " " +
    (el.getAttribute("aria-label") || "") + " " + (typeof el.className === "string" ? el.className : "")).toLowerCase();
  const isTextBox = el => el.tagName === "INPUT" && /^(text|search|tel|number|)$/i.test(el.type || "");

  function setVal(el, v) {
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(el, v); else el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // kind: "d" day, "m" month, "y" year. Works for <select> and for text boxes.
  function setPart(el, n, kind) {
    if (el.tagName === "SELECT") {
      const opts = Array.from(el.options);
      const o = opts.find(x => parseInt(x.value, 10) === n) ||
                opts.find(x => parseInt(x.textContent, 10) === n) ||
                (kind === "m" ? opts.find(x => (x.textContent || "").trim().toLowerCase().indexOf(MONTHS[n - 1]) === 0) : null);
      if (o) setVal(el, o.value);
      return !!o;
    }
    setVal(el, kind === "y" ? String(n) : String(n).padStart(2, "0"));
    return true;
  }

  function findEresultsForm() {
    const all = Array.from(document.querySelectorAll("input, select")).filter(vis);
    const usn = all.find(e => isTextBox(e) && /usn|user|roll|regist|reg_?no|student/.test(sig(e))) ||
                all.find(isTextBox);
    if (!usn) return null;
    const others = all.filter(e => e !== usn);
    const pass = others.find(e => e.tagName === "INPUT" && e.type === "password") || null;

    let dob = null;
    const dateEl = others.find(e => e.tagName === "INPUT" && e.type === "date");
    if (dateEl) dob = { kind: "date", el: dateEl };
    if (!dob) {
      const dd = others.find(e => /(^|[^a-z])(dd|day)([^a-z]|$)/.test(sig(e)));
      const mm = others.find(e => /(^|[^a-z])(mm|month)([^a-z]|$)/.test(sig(e)));
      const yy = others.find(e => /(^|[^a-z])(yyyy|yy|year)([^a-z]|$)/.test(sig(e)));
      if (dd && mm && yy && dd !== mm && mm !== yy && dd !== yy) dob = { kind: "parts", dd: dd, mm: mm, yy: yy };
    }
    if (!dob) {
      const one = others.find(e => isTextBox(e) && /dob|birth|d\.o\.b|dd.?mm.?y|date/.test(sig(e)));
      if (one) dob = { kind: "single", el: one };
    }
    const captcha = others.find(e => e.tagName === "INPUT" && /captcha|security.?code|verification/.test(sig(e))) ||
      (document.querySelector('img[src*="captcha" i], img[id*="captcha" i]') ? {} : null);
    return { usn: usn, dob: dob, pass: pass, captcha: captcha };
  }

  function fillDob(dob, iso) {
    const p = iso.split("-");
    const y = +p[0], m = +p[1], d = +p[2];
    if (dob.kind === "date") { setVal(dob.el, iso); return true; }
    if (dob.kind === "parts") {
      const a = setPart(dob.dd, d, "d"), b = setPart(dob.mm, m, "m"), c = setPart(dob.yy, y, "y");
      return a && b && c;
    }
    // single text box: follow the placeholder, default dd/mm/yyyy
    const ph = (dob.el.placeholder || "").toLowerCase();
    const sepM = ph.match(/[^a-z]/);
    const sep = sepM ? sepM[0] : "/";
    const dd = String(d).padStart(2, "0"), mm = String(m).padStart(2, "0");
    let v = dd + sep + mm + sep + y;
    if (/y{2,4}.?m{2}.?d{2}/.test(ph)) v = y + sep + mm + sep + dd;
    else if (/m{2}.?d{2}.?y{2,4}/.test(ph)) v = mm + sep + dd + sep + y;
    setVal(dob.el, v);
    return true;
  }

  function findSubmit(form) {
    const scope = form || document;
    const direct = Array.from(scope.querySelectorAll("button[type=submit], input[type=submit]")).find(vis);
    if (direct) return direct;
    return Array.from(scope.querySelectorAll("button, input[type=button], a.btn, a")).find(b =>
      vis(b) && /log\s*in|sign\s*in|submit|view|show|get|result|go/i.test((b.textContent || b.value || "").trim()));
  }

  function loginEresults() {
    const f = findEresultsForm();
    if (!f || (!f.dob && !f.pass)) return false;       // does not look like a login page
    chrome.storage.local.get(null, st => {
      const d = Object.assign({}, GAT_DEFAULTS, st);
      if (d.autoEresults === false || !d.usn || !d.dob) return;
      if (!guardOK()) return;
      setVal(f.usn, d.usn);
      if (!f.dob) { note("Could not find the date of birth box on this page. Please fill it in."); return; }
      if (!fillDob(f.dob, d.dob)) { note("Could not set the date of birth. Please check it."); return; }
      if (f.captcha) { note("USN and date of birth filled. Enter the captcha and tap Login."); return; }
      setTimeout(() => {
        const b = findSubmit(f.usn.form);
        if (b) b.click(); else note("USN and date of birth filled. Tap Login.");
      }, 700);
    });
    return true;
  }

  // returns true if this page is a login page
  function tryLogin() {
    if (location.hostname === ER_HOST) return window.__gatEngine ? false : loginEresults();
    const user = document.getElementById("myInput");
    const pass = document.getElementById("mypass");
    if (user && pass) { loginStudent(user, pass); return true; }
    if (document.querySelector("#username") && document.querySelector("#dd") &&
        document.querySelector("#mm") && document.querySelector("#yyyy")) { loginParent(); return true; }
    return false;
  }

  // Login forms on the parent/OE portals can appear a bit late
  function waitForLogin(done) {
    let tries = 0;
    const t = setInterval(() => {
      if (tryLogin()) { clearInterval(t); done(true); }
      else if (++tries > 40) { clearInterval(t); done(false); }
    }, 300);
  }

  // ---------- FEEDBACK ----------
  const norm = s => (s || "").replace(/\s+/g, " ").trim().toLowerCase();

  function optionText(inp) {
    let t = "";
    if (inp.id) {
      const l = document.querySelector('label[for="' + CSS.escape(inp.id) + '"]');
      if (l) t = l.textContent;
    }
    if (!norm(t)) { const pl = inp.closest("label"); if (pl) t = pl.textContent; }
    if (!norm(t)) {
      let n = inp.nextSibling;
      while (n && !(n.nodeType === 1 && n.tagName === "INPUT")) {
        t += " " + n.textContent;
        if (/[a-z]/i.test(t)) break;
        n = n.nextSibling;
      }
    }
    if (!norm(t)) t = inp.value || inp.title || inp.getAttribute("aria-label") || "";
    return norm(t);
  }

  function pick(el) {
    el.checked = true;
    el.click();
    el.checked = true;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function realClick(el) {
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(t =>
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
  }

  function selectOption(idx) {
    const label = norm(LABELS[idx]);
    let count = 0;
    const inputs = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'));

    const groups = new Map();
    inputs.forEach((r, i) => {
      const tr = r.closest("tr");
      const key = r.name || (tr ? "tr:" + Array.from(document.querySelectorAll("tr")).indexOf(tr) : "i:" + Math.floor(i / 5));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    groups.forEach(g => {
      // exact text match first (so "Agree" never matches "Strongly Agree"/"Disagree"), else position
      const target = g.find(r => optionText(r) === label) || g[idx];
      if (target) {
        if (target.tagName === "INPUT") pick(target); else realClick(target);
        count++;
      }
    });
    if (count) return count;

    // Fallback: click elements whose text is exactly the label
    const all = Array.from(document.querySelectorAll("label, span, div, td, li, button, a, p"));
    all.filter(e => norm(e.textContent) === label && !e.querySelector("label, span, div, td, li, button, a, p"))
      .forEach(e => {
        const inp = e.querySelector("input") || (e.htmlFor && document.getElementById(e.htmlFor)) ||
          (e.previousElementSibling && e.previousElementSibling.tagName === "INPUT" ? e.previousElementSibling : null);
        if (inp) pick(inp); else realClick(e);
        count++;
      });
    return count;
  }

  function clearAll() {
    let count = 0;
    document.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach(el => {
      if (el.checked) {
        el.checked = false;
        el.removeAttribute("checked");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        count++;
      }
    });
    document.querySelectorAll('[role="radio"][aria-checked="true"]').forEach(el => {
      el.setAttribute("aria-checked", "false");
      el.classList.remove("checked", "active", "selected");
      count++;
    });
    return count;
  }

  function diagnostics() {
    return "radios:" + document.querySelectorAll('input[type=radio]').length +
      " role-radios:" + document.querySelectorAll('[role=radio]').length +
      " iframes:" + document.querySelectorAll("iframe").length;
  }

  function hasFeedbackForm() {
    return /strongly\s*agree/i.test(document.body ? document.body.innerText : "");
  }

  function addPanel() {
    if (document.getElementById("cx-panel")) return;
    const p = document.createElement("div");
    p.id = "cx-panel";
    p.style.cssText = "position:fixed;top:70px;right:16px;z-index:2147483647;padding:12px;background:#fff;" +
      "color:#222;border:2px solid #9f1f1e;border-radius:8px;font:14px Arial;box-shadow:0 3px 10px rgba(0,0,0,.5);width:200px";
    p.innerHTML =
      '<div style="font-weight:bold;margin-bottom:6px">Select for all questions:</div>' +
      '<select id="cx-sel" style="width:100%;padding:6px;margin-bottom:8px">' +
      LABELS.map((l, i) => '<option value="' + i + '">' + l + "</option>").join("") +
      "</select>" +
      '<button id="cx-go" type="button" style="width:100%;padding:9px;background:#9f1f1e;color:#fff;border:0;border-radius:6px;font-weight:bold;cursor:pointer">Apply to all</button>' +
      '<button id="cx-clear" type="button" style="width:100%;padding:9px;margin-top:6px;background:#fff;color:#9f1f1e;border:2px solid #9f1f1e;border-radius:6px;font-weight:bold;cursor:pointer">Deselect all</button>' +
      '<div id="cx-msg" style="margin-top:6px;font-size:12px"></div>';
    document.body.appendChild(p);

    const sel = p.querySelector("#cx-sel"), msg = p.querySelector("#cx-msg");
    chrome.storage.local.get(["feedbackChoice"], d => { if (d.feedbackChoice != null) sel.value = d.feedbackChoice; });
    p.querySelector("#cx-clear").addEventListener("click", e => {
      e.preventDefault(); e.stopPropagation();
      const n = clearAll();
      msg.style.color = n ? "green" : "red";
      msg.textContent = n ? "✔ Cleared " + n + " selections" : "Nothing was selected";
    });
    p.querySelector("#cx-go").addEventListener("click", e => {
      e.preventDefault(); e.stopPropagation();
      const idx = Number(sel.value);
      chrome.storage.local.set({ feedbackChoice: idx });
      const n = selectOption(idx);
      msg.style.color = n ? "green" : "red";
      msg.textContent = n ? "✔ '" + LABELS[idx] + "' selected for " + n + " questions" : "✖ Nothing found (" + diagnostics() + ")";
    });
  }

  function feedbackInit() {
    if (hasFeedbackForm()) addPanel();
  }

  // ---------- PARENT PORTAL: CREATE REPORT ----------
  function collectCourses() {
    const out = [], seen = new Set(), rows = new Set();
    document.querySelectorAll('a[href*="attendencelist"], a[href*="ciedetails"]').forEach(a => {
      const r = a.closest("tr"); if (r) rows.add(r);
    });
    rows.forEach(row => {
      const cells = Array.from(row.querySelectorAll("td"));
      const att = row.querySelector('a[href*="attendencelist"]');
      const cie = row.querySelector('a[href*="ciedetails"]');
      let code = cells[0] ? cxTxt(cells[0]) : "";
      let name = cells[1] ? cxTxt(cells[1]) : "";
      if (!/^[A-Z]{2,6}\d{2,6}[A-Z]?$/.test(code)) {      // find the code cell if layout differs
        const ci = cells.findIndex(c => /^[A-Z]{2,6}\d{2,6}[A-Z]?$/.test(cxTxt(c)));
        if (ci >= 0) { code = cxTxt(cells[ci]); name = cells[ci + 1] ? cxTxt(cells[ci + 1]) : name; }
      }
      const key = (code || "") + "|" + (att ? att.href : "") + "|" + (cie ? cie.href : "");
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ code, name, attUrl: att ? att.href : null, cieUrl: cie ? cie.href : null });
    });
    return out;
  }

  async function fetchDoc(url) {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return new DOMParser().parseFromString(await r.text(), "text/html");
  }

  async function buildReport(btn) {
    const courses = collectCourses();
    const st = await new Promise(res => chrome.storage.local.get(null, res));
    const usn = (st.usn || GAT_DEFAULTS.usn);
    let done = 0;
    const total = courses.length * 2;
    const tick = () => { btn.textContent = "Fetching " + (++done) + "/" + total + "..."; };
    btn.textContent = "Fetching 0/" + total + "...";

    const result = await Promise.all(courses.map(async c => {
      const out = { code: c.code, name: c.name, faculty: [], att: null, cie: null, errors: [], debug: {} };
      const addFac = list => (list || []).forEach(f => { if (!out.faculty.includes(f)) out.faculty.push(f); });
      await Promise.all([
        c.attUrl ? fetchDoc(c.attUrl).then(d => {
          const a = cxParseAttendance(d);
          addFac(a.faculty);
          if (a.found) out.att = a; else { out.errors.push("attendance-empty"); out.debug.att = a.snippet; }
        }).catch(() => out.errors.push("attendance-fetch")).finally(tick) : (out.errors.push("attendance-empty"), tick(), Promise.resolve()),
        c.cieUrl ? fetchDoc(c.cieUrl).then(d => {
          const q = cxParseCIE(d);
          addFac(q.faculty);
          if (q.found) out.cie = q; else { out.errors.push("cie-empty"); out.debug.cie = q.snippet; }
        }).catch(() => out.errors.push("cie-fetch")).finally(tick) : (out.errors.push("cie-empty"), tick(), Promise.resolve())
      ]);
      return out;
    }));

    await new Promise(res => chrome.storage.local.set({
      reportData: { generated: new Date().toISOString(), usn, courses: result }
    }, res));
    chrome.runtime.sendMessage({ type: "openReport" });
    btn.textContent = "📄 Create Report";
    btn.disabled = false;
  }

  function addReportButton() {
    if (document.getElementById("cx-report-btn")) return;
    const b = document.createElement("button");
    b.id = "cx-report-btn";
    b.type = "button";
    b.textContent = "📄 Create Report";
    b.style.cssText = "position:fixed;top:70px;right:16px;z-index:2147483647;padding:12px 16px;" +
      "background:#2e2c75;color:#fff;border:2px solid #fff;border-radius:8px;font:bold 14px Arial;" +
      "cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.5)";
    b.addEventListener("click", e => {
      e.preventDefault(); e.stopPropagation();
      b.disabled = true;
      buildReport(b).catch(err => { b.textContent = "✖ Failed: " + err.message; b.disabled = false; });
    });
    document.body.appendChild(b);
  }

  function reportInit() {
    if (collectCourses().length) addReportButton();
  }

  const host = location.hostname;
  waitForLogin(found => {
    if (found || window.__gatEngine) return;
    if (host === "global.contineo.in") {
      feedbackInit();
      new MutationObserver(feedbackInit).observe(document.documentElement, { childList: true, subtree: true });
    } else if (host === "globalparents.contineo.in") {
      reportInit();
      new MutationObserver(reportInit).observe(document.documentElement, { childList: true, subtree: true });
    }
  });
})();
