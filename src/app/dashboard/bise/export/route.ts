import { NextResponse } from "next/server";
import { eq, and, inArray } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { biseEntries, students, classes } from "@/lib/schema";
import { biseMissing } from "../../exams/logic";

/** CSV download + plain-text list for the BISE registration list. */
export async function GET(request: Request) {
  const user = await requireRole("principal", "admin");
  const url = new URL(request.url);
  const year = Number(url.searchParams.get("year") ?? 0);
  const classId = Number(url.searchParams.get("classId") ?? 0) || null;
  const format = url.searchParams.get("format") === "txt" ? "txt" : "csv";
  if (!year || !classId) {
    return new NextResponse("سال اور کلاس چاہیے۔", { status: 400 });
  }
  if (!hasDb()) {
    return new NextResponse("DATABASE_URL سیٹ نہیں ہے۔", { status: 503 });
  }
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)))
    .limit(1);
  if (!cls) return new NextResponse("کلاس نہیں ملی۔", { status: 404 });

  const roster = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.schoolId, user.schoolId),
        eq(students.classId, classId),
        eq(students.status, "active"),
      ),
    );
  const entries = await db
    .select()
    .from(biseEntries)
    .where(
      and(
        eq(biseEntries.schoolId, user.schoolId),
        eq(biseEntries.examYear, year),
        inArray(
          biseEntries.studentId,
          roster.map((s) => s.id).length > 0
            ? roster.map((s) => s.id)
            : [-1],
        ),
      ),
    );
  const byStudent = new Map(entries.map((e) => [e.studentId, e]));
  const rows = roster
    .filter((s) => byStudent.has(s.id))
    .map((s) => {
      const e = byStudent.get(s.id)!;
      return {
        name: s.name,
        rollNo: s.rollNo,
        className: `${cls.name}${cls.section ? ` (${cls.section})` : ""}`,
        bForm: s.bForm ?? "",
        dob: s.dob ?? "",
        status: e.status,
        missing: biseMissing(s).join("; "),
        challanNo: e.challanNo ?? "",
        challanPaid: e.challanPaid ? "yes" : "no",
      };
    });

  const fileBase = `bise-${year}-class-${classId}`;
  if (format === "txt") {
    const lines = [
      `BISE رجسٹریشن فہرست — ${year} — ${cls.name}`,
      "=".repeat(40),
      ...rows.map(
        (r, i) =>
          `${i + 1}. ${r.name} (رول ${r.rollNo}) — ${r.status}${r.missing ? ` — کمی: ${r.missing}` : ""} — چالان: ${r.challanNo || "—"} (${r.challanPaid === "yes" ? "ادا شدہ" : "باقی"})`,
      ),
      "",
      `کل: ${rows.length}`,
    ];
    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileBase}.txt"`,
      },
    });
  }

  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const header = [
    "name",
    "roll_no",
    "class",
    "b_form",
    "dob",
    "status",
    "missing",
    "challan_no",
    "challan_paid",
  ];
  const csv =
    "\uFEFF" +
    [
      header.join(","),
      ...rows.map((r) =>
        [
          r.name,
          r.rollNo,
          r.className,
          r.bForm,
          r.dob,
          r.status,
          r.missing,
          r.challanNo,
          r.challanPaid,
        ]
          .map(esc)
          .join(","),
      ),
    ].join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileBase}.csv"`,
    },
  });
}
