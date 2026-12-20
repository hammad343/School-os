// M3 probe: merit ranking, report totals, timetable generator, paper bank
// check, BISE readiness — the exact-math / hard-rule assertions for M3.
import { describe, it, expect } from "vitest";
import {
  rankMerit,
  reportTotals,
  percentOf,
  generateTimetable,
  isHardSubject,
  missingPaperTypes,
  paperTotalMarks,
  biseMissing,
  biseIsReady,
} from "./logic";

describe("merit list ranking", () => {
  it("ranks by total % desc; ties share a rank", () => {
    const ranked = rankMerit([
      { studentId: 1, name: "احمد", rollNo: "1", obtained: 80, total: 100 },
      { studentId: 2, name: "بِلال", rollNo: "2", obtained: 90, total: 100 },
      { studentId: 3, name: "چاند", rollNo: "3", obtained: 80, total: 100 },
    ]);
    expect(ranked[0].studentId).toBe(2);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(2);
    expect(ranked[2].rank).toBe(2); // tie with the 80/100 student
    expect(ranked[1].percent).toBe(80);
  });
  it("zero total marks -> 0%, no crash", () => {
    expect(percentOf(0, 0)).toBe(0);
    expect(rankMerit([])).toEqual([]);
  });
});

describe("report card totals", () => {
  it("sums subject marks; 2 MCQx1 + 1 shortx2 + 1 longx5 = 9", () => {
    const t = reportTotals([
      { obtained: 1, totalMarks: 1 },
      { obtained: 1, totalMarks: 1 },
      { obtained: 2, totalMarks: 2 },
      { obtained: 4, totalMarks: 5 },
    ]);
    expect(t.obtained).toBe(8);
    expect(t.total).toBe(9);
    expect(t.percent).toBe(88.9);
  });
});

describe("timetable generator", () => {
  it("places all lessons on normal input, no double-booking", () => {
    const r = generateTimetable([
      { name: "Math", weekly: 6, teacherId: 1, room: "R1" },
      { name: "Science", weekly: 5, teacherId: 2, room: "R2" },
      { name: "Urdu", weekly: 5, teacherId: 3, room: "R1" },
      { name: "English", weekly: 5, teacherId: 4, room: "R2" },
    ]);
    expect(r.unplaced).toBe(0);
    expect(r.placements.length).toBe(21);
    const cells = new Set(r.placements.map((p) => `${p.day}-${p.period}`));
    expect(cells.size).toBe(21); // no class double-booked
    const teachers = new Set(
      r.placements.map((p) => `${p.teacherId}-${p.day}-${p.period}`),
    );
    expect(teachers.size).toBe(21); // no teacher double-booked
    const rooms = new Set(
      r.placements.map((p) => `${p.room}-${p.day}-${p.period}`),
    );
    expect(rooms.size).toBe(21); // no room double-booked
  });
  it("hard subjects prefer periods 1-2", () => {
    expect(isHardSubject("Math")).toBe(true);
    expect(isHardSubject("Science")).toBe(true);
    expect(isHardSubject("Urdu")).toBe(false);
    const r = generateTimetable([
      { name: "Math", weekly: 6, teacherId: 1, room: null },
    ]);
    // 6 lessons over 6 days: every one lands in period 1 or 2.
    expect(r.unplaced).toBe(0);
    expect(r.placements.every((p) => p.period <= 2)).toBe(true);
  });
  it("respects teacher bookings from other classes", () => {
    const r = generateTimetable(
      [{ name: "Math", weekly: 1, teacherId: 1, room: null }],
      {
        days: 1,
        periodsPerDay: 2,
        occupied: [
          { day: 0, period: 1, teacherId: 1, room: null },
          { day: 0, period: 2, teacherId: 1, room: null },
        ],
      },
    );
    expect(r.unplaced).toBe(1);
    expect(r.unplacedBySubject["Math"]).toBe(1);
  });
  it("reports unplaced when the week is full", () => {
    const r = generateTimetable(
      [{ name: "Urdu", weekly: 10, teacherId: 1, room: null }],
      { days: 1, periodsPerDay: 3 },
    );
    expect(r.placements.length).toBe(3);
    expect(r.unplaced).toBe(7);
  });
});

describe("paper generator bank check", () => {
  it("names the missing type instead of inventing questions", () => {
    const missing = missingPaperTypes(
      { mcq: 2, short: 5, long: 1 },
      { mcq: 5, short: 2, long: 1 },
    );
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain("MCQ");
    expect(missingPaperTypes({ mcq: 5, short: 2, long: 1 }, { mcq: 5, short: 2, long: 1 })).toEqual([]);
  });
  it("paper total = 2 MCQx1 + 1 shortx2 + 1 longx5 = 9", () => {
    expect(paperTotalMarks([{ marks: 1 }, { marks: 1 }, { marks: 2 }, { marks: 5 }])).toBe(9);
  });
});

describe("BISE readiness", () => {
  it("needs both B-Form and DOB", () => {
    expect(biseIsReady({ bForm: "12345", dob: "2015-01-01" })).toBe(true);
    expect(biseMissing({ bForm: null, dob: null })).toEqual([
      "B-Form",
      "تاریخ پیدائش",
    ]);
    expect(biseMissing({ bForm: "12345", dob: null })).toEqual([
      "تاریخ پیدائش",
    ]);
  });
});
