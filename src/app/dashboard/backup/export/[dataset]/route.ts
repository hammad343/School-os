import { eq, and, desc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  students,
  classes,
  feeBills,
  attendance,
  marks,
  exams,
  examSubjects,
} from "@/lib/schema";
import { backupUser, toCsv, csvResponse } from "../../csv";

const DATASETS = ["students", "fee-bills", "attendance", "marks"] as const;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ dataset: string }> },
) {
  const user = await backupUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const { dataset } = await params;
  if (!(DATASETS as readonly string[]).includes(dataset))
    return new Response("Unknown dataset", { status: 404 });
  const db = getDb();
  const s = user.schoolId;

  if (dataset === "students") {
    const classList = await db
      .select()
      .from(classes)
      .where(eq(classes.schoolId, s));
    const className = new Map(
      classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
    );
    const rows = await db
      .select()
      .from(students)
      .where(eq(students.schoolId, s))
      .orderBy(students.name);
    return csvResponse(
      "students.csv",
      toCsv(
        ["id", "name", "class", "roll_no", "guardian_name", "guardian_phone", "status", "admission_date"],
        rows.map((r) => [
          r.id,
          r.name,
          className.get(r.classId) ?? "",
          r.rollNo,
          r.guardianName,
          r.guardianPhone,
          r.status,
          r.admissionDate,
        ]),
      ),
    );
  }

  if (dataset === "fee-bills") {
    const studentList = await db
      .select()
      .from(students)
      .where(eq(students.schoolId, s));
    const studentName = new Map(studentList.map((x) => [x.id, x.name]));
    const rows = await db
      .select()
      .from(feeBills)
      .where(eq(feeBills.schoolId, s))
      .orderBy(desc(feeBills.createdAt));
    return csvResponse(
      "fee-bills.csv",
      toCsv(
        ["challan_no", "student", "month", "total_amount", "amount_paid", "status"],
        rows.map((r) => [
          r.challanNo,
          studentName.get(r.studentId) ?? "",
          r.month,
          r.totalAmount,
          r.amountPaid,
          r.status,
        ]),
      ),
    );
  }

  if (dataset === "attendance") {
    const studentList = await db
      .select()
      .from(students)
      .where(eq(students.schoolId, s));
    const studentName = new Map(studentList.map((x) => [x.id, x.name]));
    const classList = await db
      .select()
      .from(classes)
      .where(eq(classes.schoolId, s));
    const className = new Map(
      classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
    );
    const rows = await db
      .select()
      .from(attendance)
      .where(eq(attendance.schoolId, s))
      .orderBy(desc(attendance.date));
    return csvResponse(
      "attendance.csv",
      toCsv(
        ["date", "student", "class", "status"],
        rows.map((r) => [
          r.date,
          studentName.get(r.studentId) ?? "",
          className.get(r.classId) ?? "",
          r.status,
        ]),
      ),
    );
  }

  // marks
  const examList = await db
    .select()
    .from(exams)
    .where(eq(exams.schoolId, s));
  const examName = new Map(examList.map((e) => [e.id, e.name]));
  const examIds = examList.map((e) => e.id);
  const subjectList =
    examIds.length > 0 ? await db.select().from(examSubjects) : [];
  const studentList = await db
    .select()
    .from(students)
    .where(eq(students.schoolId, s));
  const studentName = new Map(studentList.map((x) => [x.id, x.name]));
  const subjectIds = subjectList.map((x) => x.id);
  const rows =
    subjectIds.length > 0
      ? await db.select().from(marks)
      : [];
  const filtered = rows.filter((m) => subjectIds.includes(m.subjectId));
  return csvResponse(
    "marks.csv",
    toCsv(
      ["exam", "subject", "student", "obtained", "total_marks"],
      filtered.map((m) => {
        const subj = subjectList.find((x) => x.id === m.subjectId);
        return [
          examName.get(m.examId) ?? "",
          subj?.name ?? "",
          studentName.get(m.studentId) ?? "",
          m.obtained,
          subj?.totalMarks ?? "",
        ];
      }),
    ),
  );
}
