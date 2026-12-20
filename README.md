# School OS — portable rebuild

Urdu-first school management platform: admissions, attendance, fees,
exams/results, BISE workflow, timetable, payroll, transport, library, plus
parent portal, bus status, homework, fee-payment records, AI timetable
generator, question-bank paper generator, lesson planning, QR attendance,
kharcha register, challan print, concessions, leave, ID cards, notice board,
admission enquiries, inventory, backup/export, alumni.

Portable rebuild (Next.js App Router + TypeScript + Tailwind + Drizzle +
Postgres) of the School OS demo. The app starts EMPTY — first run is a
setup screen (school name + Principal name + 4–6 digit PIN).

## Local run

```bash
cp .env.example .env.local   # set DATABASE_URL + SESSION_SECRET
docker compose up -d db      # local Postgres (school/school, db school_os)
npm install
npm run db:push              # create tables
npm run dev                  # http://localhost:3000
```

Open the app, complete first-run setup, and the dashboard opens.
No demo data is seeded — add classes, students and fee heads yourself.

## Scripts

- `npm run dev` — dev server
- `npm run build` / `npm run start` — production build + serve
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — vitest (fee/attendance math assertions)
- `npm run db:push` — push Drizzle schema to the database
- `npm run db:studio` — Drizzle Studio
- `node scripts/smoke.mjs` — live end-to-end smoke test against a running
  server + Postgres (needs a **fresh, empty** database: the first run creates
  the school via the setup form, so re-running against the same DB fails the
  setup steps by design). It exercises setup → PIN login (wrong + right) →
  all 22 module pages → class → student (10% concession) → 4-day attendance
  (50% + <75% flag) → attendance-code generate + parent redeem + second-redeem
  rejection → Dec bills (3000 − 10% = 2700) → payment 2000 → overpayment
  rejection naming the Rs 700 remainder → staff + Rs 5000 advance → payroll
  net 25000. Expected: `SMOKE OK` (58 checks). Run it with
  `DATABASE_URL=postgresql://.../school_os_test` and the server on
  `BASE=http://localhost:3100` (or set `BASE`).

## Deploy

Set `DATABASE_URL` (Postgres) and `SESSION_SECRET` (random 32+ chars) in the
host environment. `npm run build` then `npm start`. Any Node host works
(Railway, Render, VPS — see `school-os-production-plan.md` in the workspace
for the hosting comparison).

## Honest limits (also stated in-app)

- No live GPS bus tracking (driver phone app needed).
- The app does NOT collect money — fee payments are recorded + reconciled
  (JazzCash/Easypaisa/1Bill/Raast QR/bank/cash), no gateway.
- Question papers are assembled from the teacher-filled question bank —
  no LLM invents questions.
- No public admission-form link yet; the form lives inside the app.
- WhatsApp is wa.me tap-to-open, not auto-send (needs a production backend).
