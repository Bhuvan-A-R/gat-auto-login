// Parsers for the Parent portal "Attendance" and "CIE details" pages
function cxTxt(el) { return (el.textContent || "").replace(/\s+/g, " ").trim(); }

function cxCleanDoc(doc) {
  doc.querySelectorAll("script,style,noscript").forEach(e => e.remove());
  return doc;
}

const CX_COURSE_LINE = /^([A-Z]{2,6}\d{2,6}[A-Z]?)\s*-\s*\S/;

// Faculty = the text just before each "CODE - COURSE NAME" line (works for any course)
function cxFaculty(body) {
  const lines = [];
  const w = body.ownerDocument.createTreeWalker(body, 4 /* SHOW_TEXT */);
  let n;
  while ((n = w.nextNode())) {
    const t = n.nodeValue.replace(/\s+/g, " ").trim();
    if (t) lines.push(t);
  }
  const okName = f => f && f.length >= 3 && f.length < 60 && !/\d/.test(f) &&
    !/^(home|logout|student|switch theme|attendance status|internal assessment)$/i.test(f);
  const faculty = [];
  lines.forEach((l, i) => {
    let name = null;
    if (CX_COURSE_LINE.test(l)) {
      if (i > 0) name = lines[i - 1];
    } else {
      const m = l.match(/^(.*?)\s+[A-Z]{2,6}\d{2,6}[A-Z]?\s*-\s*\S/);   // "Name CODE - COURSE" in one text node
      if (m) name = m[1];
    }
    if (okName(name) && !faculty.includes(name)) faculty.push(name);
  });
  return faculty;
}

// Present[47] Absent [4] Still to go [0]   (with fall-backs for other layouts)
function cxParseAttendance(doc) {
  cxCleanDoc(doc);
  const body = doc.body || doc.documentElement;
  const text = body.textContent.replace(/\s+/g, " ");
  const faculty = cxFaculty(body);

  let p, a, s = 0;
  let m = text.match(/Present\s*\[\s*(\d+)\s*\]\s*Absent\s*\[\s*(\d+)\s*\](?:\s*Still\s*to\s*go\s*\[\s*(\d+)\s*\])?/i);
  if (m) { p = +m[1]; a = +m[2]; s = +(m[3] || 0); }
  else {
    const pm = text.match(/Present\s*Classes\s*(\d+)/i);
    const am = text.match(/Absent\s*List\s*Classes\s*(\d+)/i);
    if (pm || am) { p = pm ? +pm[1] : 0; a = am ? +am[1] : 0; }
    else {
      // count the Present / Absent rows of the attendance table
      let pc = 0, ac = 0;
      body.querySelectorAll("td").forEach(td => {
        const t = cxTxt(td);
        if (/^present$/i.test(t)) pc++; else if (/^absent$/i.test(t)) ac++;
      });
      if (pc || ac) { p = pc; a = ac; }
    }
  }
  if (p === undefined) return { faculty, found: false, snippet: text.slice(0, 300) };
  const total = p + a;
  return { faculty, found: true, present: p, absent: a, still: s, total,
           pct: total ? Math.round((p / total) * 100) : 0 };
}

// Table:  CIE1 | CIE2 | LAB1 | ASSG1 | Final IA | Attendance
//         20/25 | 21/25 | 15/15 | 10/10 | 46/50   | 92%
function cxParseCIE(doc) {
  cxCleanDoc(doc);
  const body = doc.body || doc.documentElement;
  const res = { items: [], finalMarks: null, attendance: null, found: false, faculty: cxFaculty(body) };
  const num = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/;

  const tables = Array.from(doc.querySelectorAll("table"));
  outer:
  for (const t of tables) {
    const rows = Array.from(t.querySelectorAll("tr")).map(r => Array.from(r.children).map(cxTxt));
    for (let i = 0; i < rows.length - 1; i++) {
      const h = rows[i], v = rows[i + 1];
      if (h.length >= 2 && h.length === v.length && v.filter(x => num.test(x)).length >= 1) {
        h.forEach((name, k) => {
          const mm = v[k].match(num);
          if (mm) res.items.push({ name, obt: +mm[1], max: +mm[2] });
          else if (/attendance/i.test(name)) res.attendance = v[k];
        });
        break outer;
      }
    }
  }
  const text = body.textContent.replace(/\s+/g, " ");
  let m = text.match(/Final CIE Marks Obtained:\s*(\d+(?:\.\d+)?)/i);
  if (m) res.finalMarks = +m[1];
  if (!res.attendance) { m = text.match(/Attendance:\s*(\d+(?:\.\d+)?\s*%)/i); if (m) res.attendance = m[1]; }
  res.found = res.items.length > 0 || res.finalMarks !== null;
  if (!res.found) res.snippet = text.slice(0, 300);
  return res;
}
