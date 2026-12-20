// School OS — live HTTP smoke test (no-JS browser simulation).
// Usage: BASE=http://localhost:3100 node scripts/smoke.mjs
// Exercises: / -> /setup redirect, setup POST (creates school + principal),
// dashboard render, login POST, module pages render, one student create,
// one fee-head create. Exits non-zero on any failure.
const BASE = process.env.BASE ?? "http://localhost:3100";

let cookie = "";
let failures = 0;

function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures++;
}

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    redirect: "manual",
    headers: { cookie, ...(opts.headers ?? {}) },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    // Keep the session cookie (first cookie in the header).
    cookie = setCookie.split(";")[0];
  }
  return res;
}

function formAction(html, marker) {
  // Find the <form ... action="..."> whose HTML contains the marker text.
  const forms = [...html.matchAll(/<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];
  for (const [, action, body] of forms) {
    if (marker && !body.includes(marker)) continue;
    return action;
  }
  return forms[0]?.[1] ?? null;
}

async function postForm(path, fields, marker = null) {
  const page = await req(path);
  const html = await page.text();
  // Next.js server-action forms render action="" plus a hidden
  // $ACTION_ID_<hash> input; POST to the page path with that field included.
  // Dashboard pages also render the layout's logout form first, so when a
  // marker is given, pick the form whose HTML contains it.
  const forms = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)];
  const form = marker ? forms.find((f) => f[1].includes(marker)) : forms[0];
  const m = form?.[1].match(/name="(\$ACTION_ID_[^"]+)"/);
  if (!m) throw new Error(`no server-action form found on ${path}${marker ? ` (marker ${marker})` : ""}`);
  const fd = new FormData();
  fd.append(m[1], "");
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return req(path, { method: "POST", body: fd });
}

// 1. Root redirects to /setup (fresh DB, no users).
let r = await req("/");
check("GET / redirects to /setup", r.status === 307 && (r.headers.get("location") ?? "").includes("/setup"), `status=${r.status}`);

// 2. Setup page renders with the first-run heading.
r = await req("/setup");
let html = await r.text();
check("GET /setup renders پہلی دفعہ سیٹ اپ", r.status === 200 && html.includes("پہلی دفعہ سیٹ اپ"), `status=${r.status}`);

// 3. Submit setup -> creates school + principal, lands on /dashboard.
r = await postForm("/setup", {
  schoolName: "ٹیسٹ اسکول",
  principalName: "ٹیسٹ پرنسپل",
  pin: "1234",
  pin2: "1234",
});
check(
  "POST setup -> dashboard",
  (r.status === 303 || r.status === 307) && (r.headers.get("location") ?? "").includes("/dashboard"),
  `status=${r.status} loc=${r.headers.get("location")}`,
);
r = await req("/dashboard");
html = await r.text();
check("GET /dashboard renders", r.status === 200 && html.includes("ڈیش بورڈ"), `status=${r.status}`);

// 4. Logout-ish: drop cookie, /login shows school name; wrong PIN fails; right PIN works.
cookie = "";
r = await req("/login");
html = await r.text();
check("GET /login shows school name", r.status === 200 && html.includes("ٹیسٹ اسکول"), `status=${r.status}`);
r = await postForm("/login", { userId: "1", pin: "9999" });
check("wrong PIN stays on /login", (r.headers.get("location") ?? "").includes("/login"), `loc=${r.headers.get("location")}`);
r = await postForm("/login", { userId: "1", pin: "1234" });
check(
  "right PIN -> dashboard",
  (r.status === 303 || r.status === 307) && (r.headers.get("location") ?? "").includes("/dashboard"),
  `status=${r.status} loc=${r.headers.get("location")}`,
);

// 5. Module pages render with a live session.
const pages = [
  "/dashboard/students",
  "/dashboard/admissions",
  "/dashboard/enquiries",
  "/dashboard/attendance",
  "/dashboard/parents",
  "/dashboard/fees",
  "/dashboard/expenses",
  "/dashboard/exams",
  "/dashboard/bise",
  "/dashboard/timetable",
  "/dashboard/papers",
  "/dashboard/homework",
  "/dashboard/lesson-plans",
  "/dashboard/staff",
  "/dashboard/transport",
  "/dashboard/library",
  "/dashboard/inventory",
  "/dashboard/notices",
  "/dashboard/alumni",
  "/dashboard/id-cards",
  "/dashboard/reports",
  "/dashboard/backup",
];
for (const p of pages) {
  r = await req(p);
  const t = await r.text();
  check(`GET ${p}`, r.status === 200 && !t.includes("DATABASE_URL"), `status=${r.status}`);
}

// 6. Fee head create (classId left empty = school-wide head).
r = await postForm(
  "/dashboard/fees",
  {
    name: "ماہانہ فیس",
    amount: "3000",
  },
  "ہیڈ شامل کریں",
);
check(
  "POST fee head create -> /dashboard/fees?ok=",
  r.status === 303 && (r.headers.get("location") ?? "").includes("ok="),
  `status=${r.status} loc=${r.headers.get("location")}`,
);
r = await req("/dashboard/fees");
html = await r.text();
check("fee head appears on /dashboard/fees", html.includes("ماہانہ فیس"));

// Helpers for the deep flow.
const firstMatch = (text, re) => {
  const m = text.match(re);
  return m ? m[1] : null;
};
const loc = (res) => res.headers.get("location") ?? "";

// 7. Class create (the bug found by this smoke test: no class form existed).
r = await postForm(
  "/dashboard/students",
  { name: "پنجم", section: "A" },
  "کلاس شامل کریں",
);
check(
  "POST class create -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/students");
html = await r.text();
const classId = firstMatch(html, /<option value="(\d+)">\s*پنجم/);
check("class id parsed from students page", !!classId, `classId=${classId}`);

// 8. Student create with 10% concession (fee math check comes at billing).
r = await postForm(
  "/dashboard/students",
  {
    name: "احمد ٹیسٹ",
    rollNo: "1",
    classId,
    admissionDate: "2026-12-20",
    guardianName: "والد ٹیسٹ",
    guardianPhone: "03001234567",
    concessionPercent: "10",
    concessionFixed: "0",
  },
  "طالب علم محفوظ کریں",
);
check(
  "POST student create -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/students");
html = await r.text();
const studentId = firstMatch(html, /href="\/dashboard\/students\/(\d+)"/);
check("student id parsed from list", !!studentId, `studentId=${studentId}`);

// 9. Attendance, 4 days: present / absent / half / leave -> monthly 50%
//    (present=1, half=0.5, absent=0, leave excluded: 1.5/3 = 50%).
const attDays = [
  ["2026-12-17", "present"],
  ["2026-12-18", "absent"],
  ["2026-12-19", "half"],
  ["2026-12-20", "leave"],
];
for (const [date, status] of attDays) {
  r = await postForm(
    `/dashboard/attendance?classId=${classId}&date=${date}`,
    { classId, date, studentId, [`status-${studentId}`]: status },
    "حاضری محفوظ کریں",
  );
  check(
    `attendance ${date} ${status} -> ok`,
    r.status === 303 && loc(r).includes("ok="),
    `loc=${loc(r)}`,
  );
}
r = await req(`/dashboard/attendance?classId=${classId}&date=2026-12-20`);
html = await r.text();
// React renders "50<!-- -->%" between JSX nodes; turn comments into a
// space (like the tag strip does) so the text reads "50 %".
const text = html
  .replace(/<!--[\s\S]*?-->/g, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ");
check("monthly attendance shows 50%", text.includes("50 %")); 

// 10. Attendance code: generate for 2026-12-21, then parent redeems it.
r = await postForm(
  `/dashboard/attendance?classId=${classId}&date=2026-12-21`,
  { classId, date: "2026-12-21" },
  "کوڈ بنائیں",
);
const code = firstMatch(decodeURIComponent(loc(r)), /(\d{6})/);
check("attendance code generated", r.status === 303 && !!code, `code=${code}`);
// Create a parent account + link the student, then log in as the parent.
r = await postForm(
  "/dashboard/parents",
  { name: "والد ٹیسٹ", phone: "03001234567", pin: "4321" },
  "والدین اکاؤنٹ بنائیں",
);
check(
  "POST parent create -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/parents");
html = await r.text();
const parentId = firstMatch(html, /<option value="(\d+)">والد ٹیسٹ/);
check("parent id parsed", !!parentId, `parentId=${parentId}`);
r = await postForm(
  "/dashboard/parents",
  { parentId, studentId },
  ">منسلک کریں<",
);
check(
  "POST link parent -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
cookie = "";
r = await req("/login");
r = await postForm("/login", { userId: parentId, pin: "4321" });
check(
  "parent login -> dashboard",
  r.status === 303 && loc(r).includes("/dashboard"),
  `loc=${loc(r)}`,
);
r = await postForm(
  "/dashboard/attendance",
  { studentId, code },
  ">حاضری لگائیں<",
);
check(
  "parent redeems code -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await postForm(
  "/dashboard/attendance",
  { studentId, code },
  ">حاضری لگائیں<",
);
check(
  "second redeem of same code -> error (alreadyMarked)",
  r.status === 303 && loc(r).includes("error="),
  `loc=${loc(r)}`,
);
// Back to the principal session.
cookie = "";
r = await req("/login");
r = await postForm("/login", { userId: "1", pin: "1234" });
check("principal re-login -> dashboard", r.status === 303 && loc(r).includes("/dashboard"));

// 11. Fee bills for Dec 2026: 3000 head minus 10% concession = 2700.
r = await postForm(
  "/dashboard/fees",
  { classId, month: "2026-12", fine: "0" },
  "بل بنائیں",
);
check(
  "POST generate bills -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/fees?month=2026-12");
html = await r.text();
const billId = firstMatch(html, /href="\/dashboard\/fees\/(\d+)"/);
check("bill id parsed", !!billId, `billId=${billId}`);
r = await req(`/dashboard/fees/${billId}`);
html = await r.text();
check("bill total is 2700 (3000 - 10%)", html.includes("2,700"));

// 12. Payment 2000, then overpayment 1000 must be rejected (remaining 700).
r = await postForm(
  `/dashboard/fees/${billId}`,
  { billId, amount: "2000", method: "cash", txnId: "" },
  "ادائیگی محفوظ کریں",
);
check(
  "POST payment 2000 -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await postForm(
  `/dashboard/fees/${billId}`,
  { billId, amount: "1000", method: "cash", txnId: "" },
  "ادائیگی محفوظ کریں",
);
check(
  "overpayment 1000 rejected, remaining 700 named",
  r.status === 303 &&
    loc(r).includes("error=") &&
    decodeURIComponent(loc(r)).includes("700"),
  `loc=${loc(r)}`,
);

// 13. Payroll: staff 30000, advance 5000, no absences -> net 25000.
r = await postForm(
  "/dashboard/staff",
  {
    name: "استاد ٹیسٹ",
    jobTitle: "استاد",
    salary: "30000",
    phone: "03001112222",
    joiningDate: "2026-12-01",
  },
  "شامل کریں",
);
check(
  "POST staff create -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/staff");
html = await r.text();
const staffId = firstMatch(html, /name="staffId" value="(\d+)"/);
check("staff id parsed", !!staffId, `staffId=${staffId}`);
r = await postForm(
  "/dashboard/staff",
  { staffId, amount: "5000", date: "2026-12-20" },
  "ایڈوانس دیں",
);
check(
  "POST advance 5000 -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await postForm(
  "/dashboard/staff",
  { month: "2026-12" },
  "تنخواہ تیار کریں",
);
check(
  "POST generate payroll Dec 2026 -> ok",
  r.status === 303 && loc(r).includes("ok="),
  `loc=${loc(r)}`,
);
r = await req("/dashboard/staff?month=2026-12");
html = await r.text();
check("payroll net is 25000 (30000 - 5000 advance)", html.includes("25,000"));

console.log(failures === 0 ? "\nSMOKE OK" : `\nSMOKE FAILED (${failures} failures)`);
process.exit(failures === 0 ? 0 : 1);
