const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
document.getElementById("print").addEventListener("click", () => window.print());

function chartSVG(items) {
  const W = 560, H = 240, L = 40, B = 40, T = 14, R = 10;
  const maxV = Math.max(10, Math.ceil(Math.max(...items.map(i => i.max)) / 10) * 10);
  const ph = H - T - B, pw = W - L - R, gw = pw / items.length, bw = Math.min(26, gw / 3);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" xmlns="http://www.w3.org/2000/svg" font-family="Arial" font-size="11">`;
  const step = maxV / 5;
  for (let k = 0; k <= 5; k++) {
    const v = step * k, y = T + ph - (v / maxV) * ph;
    s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#ddd"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#555">${Math.round(v)}</text>`;
  }
  items.forEach((it, i) => {
    const cx = L + gw * i + gw / 2;
    const h1 = (it.obt / maxV) * ph, h2 = (it.max / maxV) * ph;
    s += `<rect x="${cx - bw - 1}" y="${T + ph - h1}" width="${bw}" height="${h1}" fill="#2e2c75"/>`;
    s += `<rect x="${cx + 1}" y="${T + ph - h2}" width="${bw}" height="${h2}" fill="#c9c9d6"/>`;
    s += `<text x="${cx - bw / 2 - 1}" y="${T + ph - h1 - 3}" text-anchor="middle" fill="#2e2c75" font-weight="bold">${it.obt}</text>`;
    s += `<text x="${cx}" y="${H - B + 16}" text-anchor="middle" fill="#222">${esc(it.name)}</text>`;
  });
  s += `<rect x="${W - 190}" y="2" width="10" height="10" fill="#2e2c75"/><text x="${W - 176}" y="11">Marks Obtained</text>`;
  s += `<rect x="${W - 95}" y="2" width="10" height="10" fill="#c9c9d6"/><text x="${W - 81}" y="11">Max Marks</text></svg>`;
  return s;
}

const pctCls = p => (p < 80 ? "low" : "ok");

chrome.storage.local.get("reportData", ({ reportData: d }) => {
  const root = document.getElementById("root");
  if (!d) { root.textContent = "No report data found. Open the Parent portal dashboard and click Create Report."; return; }
  // Order courses by their number: ...701, 702, 703, 704D, 705C, 706
  const codeNum = c => { const m = (c.code || "").match(/(\d+)[A-Z]?$/); return m ? parseInt(m[1], 10) : Infinity; };
  d.courses.sort((a, b) => codeNum(a) - codeNum(b) || (a.code || "").localeCompare(b.code || ""));
  const when = new Date(d.generated).toLocaleString();
  const low = d.courses.filter(c => c.att && c.att.pct < 80).length;

  let h = `<div class="hdr"><img src="logo.png" alt="GAT"><div><h1>Student Progress Report</h1>
    <div class="sub">Global Academy of Technology, Bengaluru &nbsp;|&nbsp; CIE &amp; Attendance Status</div></div></div>
    <div class="meta"><div><b>USN:</b> ${esc(d.usn)}</div><div><b>Generated:</b> ${esc(when)}</div></div>`;

  // Summary table
  h += `<h2>Summary</h2><table><tr><th>Course code</th><th>Course Name</th><th>Faculty</th>
    <th class="c">Present</th><th class="c">Absent</th><th class="c">Attendance</th><th class="c">Final CIE</th></tr>`;
  d.courses.forEach(c => {
    const a = c.att, q = c.cie;
    const fin = q ? (q.items.find(i => /final/i.test(i.name)) || null) : null;
    const finTxt = fin ? `${fin.obt}/${fin.max}` : (q && q.finalMarks != null ? q.finalMarks : "—");
    h += `<tr><td>${esc(c.code)}</td><td>${esc(c.name)}</td><td>${esc(c.faculty.join(", ") || "—")}</td>
      <td class="c">${a ? a.present : "—"}</td><td class="c">${a ? a.absent : "—"}</td>
      <td class="c ${a ? pctCls(a.pct) : ""}">${a ? a.pct + "%" : "—"}</td><td class="c">${esc(finTxt)}</td></tr>`;
  });
  h += `</table><p style="font-size:13px"><b>Overall attendance (courses with records):</b> ${(() => { const w = d.courses.filter(c => c.att && c.att.total); const P = w.reduce((x, c) => x + c.att.present, 0), T = w.reduce((x, c) => x + c.att.total, 0); return T ? P + " / " + T + " = " + Math.round(P / T * 100) + "%" : "—"; })()}<br><b>Courses below 80% attendance:</b> <span class="${low ? "low" : "ok"}">${low}</span></p>`;

  // Per-course details
  h += `<h2>Course-wise Details</h2>`;
  d.courses.forEach(c => {
    const a = c.att, q = c.cie;
    h += `<div class="course"><h3>${esc(c.code)} - ${esc(c.name)}</h3>`;
    c.faculty.forEach(f => { h += `<div class="fac"><b>Faculty:</b> ${esc(f)}</div>`; });

    h += `<div class="sec">Attendance Status</div>`;
    if (a) {
      h += `<span class="badge">Present [${a.present}]</span><span class="badge">Absent [${a.absent}]</span>
        <span class="badge">Still to go [${a.still}]</span>
        <span class="badge ${pctCls(a.pct)}">${a.present} / ${a.total} &nbsp;=&nbsp; ${a.pct}%</span>`;
    } else h += `<div class="warn">${c.errors.includes("attendance-fetch") ? "Attendance page could not be loaded for this course." : "No attendance records available for this course."}</div>`;

    h += `<div class="sec">Internal Assessment</div>`;
    if (q && q.items.length) {
      const fin = q.items.find(i => /final/i.test(i.name));
      h += `<div style="font-size:13px;margin-bottom:6px"><b>Final CIE Marks Obtained:</b> ${q.finalMarks != null ? q.finalMarks : (fin ? fin.obt : "—")}
        &nbsp;&nbsp; <b>Attendance:</b> ${esc(q.attendance || (a ? a.pct + "%" : "—"))}</div>`;
      h += chartSVG(q.items);
      h += `<table style="margin-top:8px"><tr>${q.items.map(i => `<th class="c">${esc(i.name)}</th>`).join("")}<th class="c">Attendance</th></tr>
        <tr>${q.items.map(i => `<td class="c">${i.obt}/${i.max}</td>`).join("")}<td class="c">${esc(q.attendance || (a ? a.pct + "%" : "—"))}</td></tr></table>`;
    } else if (q && q.finalMarks != null) {
      h += `<div style="font-size:13px"><b>Final CIE Marks Obtained:</b> ${q.finalMarks}</div>`;
    } else h += `<div class="warn">${c.errors.includes("cie-fetch") ? "CIE page could not be loaded for this course." : "No CIE data available for this course."}</div>`;
    if (c.debug && (c.debug.att || c.debug.cie)) {
      h += `<details class="noprint"><summary style="font-size:11px;color:#888;cursor:pointer">Debug info</summary><pre style="white-space:pre-wrap;font-size:11px">${esc(JSON.stringify(c.debug, null, 1))}</pre></details>`;
    }
    h += `</div>`;
  });
  root.innerHTML = h;
});
