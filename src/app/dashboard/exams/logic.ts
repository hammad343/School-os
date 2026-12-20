// M3 Academics — pure logic (no DB, no Next.js imports) so it is unit-testable.
// Contract rules implemented here:
// - Merit list: rank by total % (competition ranking: ties share a rank).
// - Report card: subject-wise total, %, one decimal.
// - Timetable generator: greedy place-all; no teacher/class/room double-booking
//   in the same day+period; hard subjects (Math, Science) prefer periods 1-2.
// - Paper generator: picks ONLY from the bank; if short, name the missing type.
// - BISE readiness: B-Form + DOB both required.
export type QuestionType = "mcq" | "short" | "long";

export interface MarkRow {
  studentId: number;
  name: string;
  rollNo: string;
  obtained: number;
  total: number;
}

export interface MeritRow extends MarkRow {
  percent: number;
  rank: number;
}

export function percentOf(obtained: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((obtained / total) * 1000) / 10;
}

/** Rank students by total % (desc), then obtained marks, then name. */
export function rankMerit(rows: MarkRow[]): MeritRow[] {
  const withPct: MeritRow[] = rows.map((r) => ({
    ...r,
    percent: percentOf(r.obtained, r.total),
    rank: 0,
  }));
  withPct.sort(
    (a, b) =>
      b.percent - a.percent ||
      b.obtained - a.obtained ||
      a.name.localeCompare(b.name),
  );
  let rank = 0;
  let prevPct = -1;
  let prevObtained = -1;
  withPct.forEach((r, i) => {
    if (r.percent !== prevPct || r.obtained !== prevObtained) {
      rank = i + 1;
      prevPct = r.percent;
      prevObtained = r.obtained;
    }
    r.rank = rank;
  });
  return withPct;
}

export interface ReportTotals {
  obtained: number;
  total: number;
  percent: number;
}

export function reportTotals(
  rows: { obtained: number; totalMarks: number }[],
): ReportTotals {
  const obtained = rows.reduce((s, r) => s + r.obtained, 0);
  const total = rows.reduce((s, r) => s + r.totalMarks, 0);
  return { obtained, total, percent: percentOf(obtained, total) };
}

// ---------------------------------------------------------------------------
// Timetable generator
// ---------------------------------------------------------------------------

export interface TimetableSubjectInput {
  name: string;
  weekly: number; // periods per week
  teacherId: number | null;
  room: string | null;
}

export interface OccupiedSlot {
  day: number; // 0=Mon .. 5=Sat
  period: number;
  teacherId: number | null;
  room: string | null;
}

export interface Placement {
  day: number;
  period: number;
  subject: string;
  teacherId: number | null;
  room: string | null;
}

export interface GenerateResult {
  placements: Placement[];
  unplaced: number;
  unplacedBySubject: Record<string, number>;
}

const HARD_RE = /math|science|ریاضی|سائنس/i;

export function isHardSubject(name: string): boolean {
  return HARD_RE.test(name.trim());
}

/**
 * Greedy place-all. Hard subjects try periods 1-2 first. Lessons of one
 * subject are spread across days (scan starts the day after the last placed
 * lesson of that subject). A slot is free only if the class cell, the
 * teacher and the room are all free in that day+period.
 */
export function generateTimetable(
  subjects: TimetableSubjectInput[],
  opts: {
    days?: number;
    periodsPerDay?: number;
    /** Slots already booked elsewhere in the school (other classes). */
    occupied?: OccupiedSlot[];
  } = {},
): GenerateResult {
  const days = opts.days ?? 6;
  const periodsPerDay = opts.periodsPerDay ?? 6;
  const occupied = opts.occupied ?? [];

  const takenCell = new Set<string>(); // `${day}-${period}` for this class
  const takenTeacher = new Set<string>(); // `${teacherId}-${day}-${period}`
  const takenRoom = new Set<string>(); // `${room}-${day}-${period}`
  for (const o of occupied) {
    if (o.teacherId != null)
      takenTeacher.add(`${o.teacherId}-${o.day}-${o.period}`);
    if (o.room) takenRoom.add(`${o.room}-${o.day}-${o.period}`);
  }

  const placements: Placement[] = [];
  const unplacedBySubject: Record<string, number> = {};
  let unplaced = 0;

  // Hard subjects first, then the biggest weekly loads.
  const ordered = [...subjects]
    .filter((s) => s.name.trim() && s.weekly > 0)
    .sort(
      (a, b) =>
        Number(isHardSubject(b.name)) - Number(isHardSubject(a.name)) ||
        b.weekly - a.weekly,
    );

  for (const subj of ordered) {
    const hard = isHardSubject(subj.name);
    const periodOrder = hard
      ? [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => p <= periodsPerDay)
      : [3, 4, 5, 6, 1, 2, 7, 8].filter((p) => p <= periodsPerDay);
    let lastDay = -1;
    for (let n = 0; n < subj.weekly; n++) {
      let placed: Placement | null = null;
      // Spread across days: start the day after the last placed lesson.
      const dayOrder = Array.from({ length: days }, (_, i) => (lastDay + 1 + i) % days);
      for (const day of dayOrder) {
        for (const period of periodOrder) {
          if (takenCell.has(`${day}-${period}`)) continue;
          if (
            subj.teacherId != null &&
            takenTeacher.has(`${subj.teacherId}-${day}-${period}`)
          )
            continue;
          if (
            subj.room &&
            takenRoom.has(`${subj.room}-${day}-${period}`)
          )
            continue;
          placed = {
            day,
            period,
            subject: subj.name.trim(),
            teacherId: subj.teacherId,
            room: subj.room,
          };
          break;
        }
        if (placed) break;
      }
      if (placed) {
        placements.push(placed);
        takenCell.add(`${placed.day}-${placed.period}`);
        if (placed.teacherId != null)
          takenTeacher.add(
            `${placed.teacherId}-${placed.day}-${placed.period}`,
          );
        if (placed.room)
          takenRoom.add(`${placed.room}-${placed.day}-${placed.period}`);
        lastDay = placed.day;
      } else {
        unplaced += 1;
        unplacedBySubject[subj.name.trim()] =
          (unplacedBySubject[subj.name.trim()] ?? 0) + 1;
      }
    }
  }
  return { placements, unplaced, unplacedBySubject };
}

// ---------------------------------------------------------------------------
// Paper generator (bank-only)
// ---------------------------------------------------------------------------

/** Names the missing question types, e.g. "MCQ: چاہیے 5، دستیاب 2". */
export function missingPaperTypes(
  available: Record<QuestionType, number>,
  requested: Record<QuestionType, number>,
): string[] {
  const labels: Record<QuestionType, string> = {
    mcq: "MCQ",
    short: "مختصر سوال",
    long: "تفصیلی سوال",
  };
  const missing: string[] = [];
  (Object.keys(requested) as QuestionType[]).forEach((t) => {
    const need = requested[t] ?? 0;
    const have = available[t] ?? 0;
    if (need > 0 && have < need) {
      missing.push(`${labels[t]}: چاہیے ${need}، دستیاب ${have}`);
    }
  });
  return missing;
}

export function paperTotalMarks(questions: { marks: number }[]): number {
  return questions.reduce((s, q) => s + q.marks, 0);
}

// ---------------------------------------------------------------------------
// BISE readiness
// ---------------------------------------------------------------------------

export function biseMissing(
  student: { bForm: string | null; dob: string | null },
): string[] {
  const missing: string[] = [];
  if (!student.bForm?.trim()) missing.push("B-Form");
  if (!student.dob) missing.push("تاریخ پیدائش");
  return missing;
}

export function biseIsReady(student: {
  bForm: string | null;
  dob: string | null;
}): boolean {
  return biseMissing(student).length === 0;
}
