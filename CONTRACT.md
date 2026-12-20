# School OS — Rebuild Contract (portable Next.js + Postgres)

**Repo:** `hammad343/school-os` (private, to be created — GitHub App cannot create repos;
the user must create the empty repo, then the code is pushed). **Local workdir:**
`~/workspace/school-os-rebuild/`. **Live demo artifact (slug `school-os`) is NEVER edited.**
**Stack:** Next.js 16 App Router + TypeScript + Tailwind v4 + Drizzle ORM + Postgres.
**Language:** Urdu-first, RTL (`dir="rtl" lang="ur"`). English toggle optional, not required.
**Dates:** Gregorian + Hijri display (use `Intl.DateTimeFormat('ur-PK-u-ca-islamic', ...)`).

## Golden rules (all modules)

1. **No demo/seed data.** The app starts EMPTY. First run = setup screen only
   (school name, principal name, 4–6 digit PIN, repeat PIN → creates school + principal).
   Never invent a school, student, fee or staff row.
2. **Money is integer PKR (rupees, never floats).** All fee/payroll math goes through
   `src/lib/math.ts` — never inline arithmetic in a route.
3. **Role filtering is server-side, in the query.** Teacher sees only assigned classes;
   accountant sees no payroll/BISE; parent sees only linked children; B-Form/DOB/address
   are masked for teachers. Never rely on hiding UI buttons.
4. **PIN auth:** bcrypt hash, 4–6 digits. 5 wrong PINs → 15-minute lockout (per user).
   Sessions are DB rows with a random token in an httpOnly cookie.
5. **Honest limits, stated in-app** (exact wording in the relevant screen):
   - Bus: "Live GPS nahi hai — driver phone app chahiye; yahan routes, stops aur driver status updates hain."
   - Payments: "App khud paisay nahi leti — yahan payment record hoti hai, gateway nahi hai."
   - Papers: "Sawal question bank se aate hain — AI sawal nahi banati."
   - Admission form: "Public link nahi hai — form app ke andar hai."
6. **Mobile-first.** Submit buttons pinned/visible, never under the phone bottom bar.
   No console errors, no horizontal overflow.
7. **Every module ships with a probe:** a `vitest` test or a server-action self-check
   where math/roles matter. Run `npm run typecheck` before calling a module done.
8. **Never call `redirect()` inside a `try/catch`.** Next.js implements redirect by
   throwing `NEXT_REDIRECT`; a catch swallows it and renders the error page
   instead of redirecting (found live 20 Dec 2026 — the root page showed the
   DB-error screen instead of redirecting to /setup). Do the fallible work in
   the try/catch, store the result, then redirect AFTER the catch block.
9. **Route groups add NO URL segment.** `src/app/(dashboard)/page.tsx` is `/`,
   not `/dashboard` — it collides with `src/app/page.tsx` and every page under
   it loses the `/dashboard` prefix (found live 20 Dec 2026 — all dashboard
   pages 404'd). Dashboard pages live under the real segment
   `src/app/dashboard/`.
10. **Class creation lives on the students page** (`createClass`/`deleteClass`
    in `src/app/dashboard/students/actions.ts`; delete only when the class has
    0 students). No other module creates classes — every class-scoped flow
    (students, attendance, bills, timetable) depends on it.

## File layout (do not change the shared files; own only your assigned dirs)

- `src/lib/schema.ts` — Drizzle schema, ALL tables (owned by coordinator, do not edit)
- `src/lib/db.ts` — `db` client from `DATABASE_URL` (coordinator)
- `src/lib/auth.ts` — `getSession()`, `requireRole()`, `hashPin()`, `verifyPin()`,
  `recordFailedAttempt()` (coordinator)
- `src/lib/math.ts` — `applyConcession(amount, {percent?, fixed?})`,
  `attendancePercent(records)`, `payrollNet(...)`, `billTotal(...)` (coordinator)
- `src/lib/dates.ts` — Hijri/Gregorian formatting helpers
- `src/app/layout.tsx` — RTL shell, boot splash (coordinator)
- `next.config.ts` has `cacheComponents: false` (this app is always-dynamic,
  session-gated). Every page that reads cookies/DB/searchParams MUST add
  `export const dynamic = "force-dynamic";` at the top, or `next build` fails.
- `src/app/page.tsx` — redirects to /setup (no users) or /login or /dashboard
- `src/app/(auth)/setup/page.tsx`, `src/app/(auth)/login/page.tsx` (coordinator)
- `src/app/(dashboard)/<module>/page.tsx` + `actions.ts` per module (module owners)
- `src/components/ui.tsx` — shared small components (buttons, cards, tables)

## Database schema (src/lib/schema.ts — authoritative)

Multi-tenant: every school-owned table has `schoolId`. Money = integer PKR.

- `schools` — id (serial), name text, city text, phone text, createdAt
- `users` — id, schoolId → schools, role enum
  (`principal|admin|teacher|accountant|parent`), name, phone (nullable, parents),
  pinHash text, failedAttempts int default 0, lockedUntil timestamp nullable,
  createdAt. Teachers: `teacherClasses` join below.
- `teacherClasses` — teacherId → users, classId → classes (composite PK)
- `parentStudents` — parentId → users, studentId → students (composite PK)
- `sessions` — id, userId → users, token text unique, expiresAt
- `classes` — id, schoolId, name (e.g. "Class 5"), section text, teacherId → users nullable
- `students` — id, schoolId, classId → classes, name, rollNo text, guardianName,
  guardianPhone, bForm text nullable, dob date nullable, address text nullable,
  admissionDate date, status enum (`active|alumni|left`) default active,
  alumniYear int nullable, alumniContact text nullable, nextInstitution text nullable,
  concessionPercent int default 0, concessionFixed int default 0,
  scholarshipNote text nullable, photoData text nullable (base64 data URL, ≤200 KB)
- `feeHeads` — id, schoolId, name, amount int, classId → classes nullable (null = all)
- `feeBills` — id, schoolId, studentId → students, month text (`YYYY-MM`),
  totalAmount int, concessionPercent int default 0, concessionFixed int default 0,
  discountAmount int, fineAmount int default 0, arrearsCarried int default 0,
  amountPaid int default 0, status enum (`unpaid|partial|paid`) default unpaid,
  challanNo text unique (`CH-000001` series), createdAt
- `feePayments` — id, billId → feeBills, amount int, method enum
  (`jazzcash|easypaisa|onebill|raast|bank|cash`), txnId text nullable,
  receiptNo text unique (`RCP-000001` series), paidAt
- `attendance` — id, schoolId, studentId → students, classId → classes,
  date date, status enum (`present|absent|leave|half`), markedBy → users
  (unique per student+date)
- `attendanceCodes` — id, classId → classes, date date, code text (6 digits),
  expiresAt, usedByStudentIds int[] default '{}'
- `staff` — id, schoolId, name, jobTitle text, salary int, phone text, joiningDate
- `staffAttendance` — id, staffId → staff, date, status enum (`present|absent|leave|half`)
- `advances` — id, staffId → staff, amount int, date, recovered int default 0
- `payroll` — id, staffId → staff, month text (`YYYY-MM`), baseSalary int,
  absentDeduction int, advanceDeduction int, netPay int, paidAt nullable
- `leaveRequests` — id, staffId → staff, type enum (`sick|casual|annual`),
  fromDate, toDate, status enum (`pending|approved|rejected`) default pending,
  decidedBy → users nullable
- `exams` — id, schoolId, name, classId → classes, date
- `examSubjects` — id, examId → exams, name, totalMarks int
- `marks` — id, examId → exams, subjectId → examSubjects, studentId → students,
  obtained int (unique per exam+subject+student)
- `biseEntries` — id, schoolId, studentId → students, examYear int,
  challanNo text nullable, challanPaid boolean default false,
  status enum (`ready|incomplete|submitted`) default incomplete
- `timetable` — id, schoolId, classId → classes, day int (0=Mon..5=Sat),
  period int, subject text, teacherId → users nullable, room text nullable
  (unique per class+day+period)
- `homework` — id, schoolId, classId → classes, subject text, title text,
  dueDate date, createdBy → users
- `homeworkSubmissions` — id, homeworkId → homework, studentId → students,
  submitted boolean default false, submittedAt nullable (unique per homework+student)
- `lessonPlans` — id, schoolId, classId → classes, subject text,
  weekStart date, topic text, objectives text
- `questionBank` — id, schoolId, subject text, chapter text,
  type enum (`mcq|short|long`), marks int, difficulty enum (`easy|medium|hard`),
  questionText text, answerKey text
- `papers` — id, schoolId, subject text, classId → classes, title text,
  totalMarks int, createdAt
- `paperQuestions` — paperId → papers, questionId → questionBank, sortOrder int
- `transportRoutes` — id, schoolId, name, driverName text, driverPhone text
- `routeStops` — id, routeId → transportRoutes, name text, sortOrder int
- `busStatus` — id, routeId → transportRoutes unique, status enum
  (`at_school|departed|at_stop|dropped|idle`), note text nullable, updatedAt
  NOTE: the enum's Postgres type name is `bus_status_state` (NOT `bus_status`)
  because a table named `bus_status` already creates a composite type of that
  name — reusing it breaks `drizzle-kit push`.
- `libraryBooks` — id, schoolId, title, author text, qty int, available int
- `libraryIssues` — id, bookId → libraryBooks, studentId → students,
  issuedAt, returnedAt nullable
- `notices` — id, schoolId, title, text, audience enum (`all|parents|teachers|students`),
  date, createdBy → users
- `admissionEnquiries` — id, schoolId, studentName, guardianName, guardianPhone,
  classApplied text, status enum (`pending|approved|rejected`) default pending,
  createdAt
- `inventoryItems` — id, schoolId, name, qty int, lowStockAt int default 5
- `inventoryMoves` — id, itemId → inventoryItems, qty int, type enum (`in|out`),
  toWhom text nullable, date
- `expenses` — id, schoolId, category enum (`bijli|rent|maintenance|stationery|other`),
  amount int, date, note text nullable, receiptRef text nullable

## Exact math (verified against the demo — tests must assert these)

- **Fee concession:** `applyConcession(3000, {percent: 10}) === 2700`;
  `applyConcession(8500, {percent: 10}) === 7650`;
  fixed: `applyConcession(4000, {fixed: 500}) === 3500`.
  Percent applies first, then fixed, floor at 0. Discount amount = original − result.
- **Bill total:** heads sum + fine + arrearsCarried − discount; `amountPaid` tracked
  separately; status: paid if paid ≥ total, partial if > 0, else unpaid.
  Overpayment is REJECTED (payment amount must be ≤ remaining).
- **Attendance %:** present = 1, half = 0.5, absent = 0, leave = EXCLUDED from
  denominator. `1P/1A/1 half/1 leave → (1 + 0.5) / (1 + 1 + 0.5) = 50%`.
  Exactly 75% is NOT flagged; below 75% is flagged.
- **Payroll net:** base − absentDeduction − advanceDeduction.
  Verified: `26000 − 2500 − 1000 = 22500`.
- **Challan/receipt series:** `CH-000001`, `RCP-000001`, zero-padded, per school,
  sequential, never reused.
- **QR/typed attendance code:** 6 digits, one use per student per day;
  second attempt returns `alreadyMarked`.
- **Timetable generator:** greedy place-all — no teacher/class/room double-booked
  in the same day+period; hard subjects (Math, Science) prefer periods 1–2.
  Must report unplaced count (0 expected on a normal input).
- **Paper generator:** picks from the bank by the requested marks distribution
  (e.g. 2 MCQ×1 + 1 short×2 + 1 long×5 = 9); if the bank is short, return a
  clear error naming the missing type — never invent a question.

## Module ownership (each subagent owns its files only)

- **M1 Students/Admissions/Attendance/Parents:** `src/app/(dashboard)/students`,
  `admissions`, `enquiries`, `attendance`, `parents` (+ parent portal login flow).
- **M2 Fees/Expenses:** `src/app/(dashboard)/fees` (heads, bills, payments, challan
  print view, defaulter list), `expenses` (kharcha register + income-vs-expense).
- **M3 Academics:** `src/app/(dashboard)/exams` (marks, report card, merit list),
  `bise`, `timetable` (+ generator), `papers` (+ question bank), `homework`,
  `lesson-plans`.
- **M4 People/Ops:** `src/app/(dashboard)/staff` (payroll, advances, leave),
  `transport` (routes, stops, bus status), `library`, `inventory`, `notices`,
  `alumni`, `id-cards`, `reports` (management report), `backup` (CSV/JSON export).
- **M5 QA (runs after M1–M4 report):** typecheck, build, vitest, math assertions,
  role-filter spot checks, mobile overflow check, README accuracy.

## Environment

- `DATABASE_URL` (Postgres), `SESSION_SECRET` (random 32+ chars).
- `npm run dev` (no DB needed for UI-only work — guard `db` import so pages
  render a clear "DATABASE_URL not set" state instead of crashing).
- `npm run typecheck` = `tsc --noEmit`; `npm test` = vitest run.
- `docker-compose.yml` provides local Postgres for development.
- README: local run + `drizzle-kit push` migrate + first-run setup instructions.
