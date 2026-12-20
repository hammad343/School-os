import { eq, inArray, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  schools,
  users,
  classes,
  students,
  teacherClasses,
  parentStudents,
  feeHeads,
  feeBills,
  feePayments,
  attendance,
  attendanceCodes,
  staff,
  staffAttendance,
  advances,
  payroll,
  leaveRequests,
  exams,
  examSubjects,
  marks,
  biseEntries,
  timetable,
  homework,
  homeworkSubmissions,
  lessonPlans,
  questionBank,
  papers,
  paperQuestions,
  transportRoutes,
  routeStops,
  busStatus,
  libraryBooks,
  libraryIssues,
  notices,
  admissionEnquiries,
  inventoryItems,
  inventoryMoves,
  expenses,
} from "@/lib/schema";
import { backupUser } from "../csv";

/**
 * Full JSON backup (principal/admin only).
 * All school tables, scoped to the user's school.
 * NEVER includes PIN hashes or session tokens (sessions table is excluded
 * entirely; users are exported without pinHash / failedAttempts / lockedUntil).
 */
export async function GET() {
  const user = await backupUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const db = getDb();
  const s = user.schoolId;

  const [school] = await db
    .select()
    .from(schools)
    .where(eq(schools.id, s))
    .limit(1);
  const userRows = await db
    .select({
      id: users.id,
      schoolId: users.schoolId,
      role: users.role,
      name: users.name,
      phone: users.phone,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.schoolId, s));

  // Child tables have no schoolId — scope them through their parent IDs
  // so another school's rows never leak into this backup.
  const userIds = userRows.map((u) => u.id);
  const classRows = await db.select().from(classes).where(eq(classes.schoolId, s));
  const classIds = classRows.map((c) => c.id);
  const studentRows = await db.select().from(students).where(eq(students.schoolId, s));
  const studentIds = studentRows.map((x) => x.id);
  const billRows = await db.select().from(feeBills).where(eq(feeBills.schoolId, s));
  const billIds = billRows.map((b) => b.id);
  const staffRows = await db.select().from(staff).where(eq(staff.schoolId, s));
  const staffIds = staffRows.map((x) => x.id);
  const examRows = await db.select().from(exams).where(eq(exams.schoolId, s));
  const examIds = examRows.map((e) => e.id);
  const homeworkRows = await db.select().from(homework).where(eq(homework.schoolId, s));
  const homeworkIds = homeworkRows.map((h) => h.id);
  const paperRows = await db.select().from(papers).where(eq(papers.schoolId, s));
  const paperIds = paperRows.map((p) => p.id);
  const routeRows = await db
    .select()
    .from(transportRoutes)
    .where(eq(transportRoutes.schoolId, s));
  const routeIds = routeRows.map((r) => r.id);
  const bookRows = await db
    .select()
    .from(libraryBooks)
    .where(eq(libraryBooks.schoolId, s));
  const bookIds = bookRows.map((b) => b.id);
  const itemRows = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.schoolId, s));
  const itemIds = itemRows.map((i) => i.id);
  const subjectRows =
    examIds.length > 0
      ? await db.select().from(examSubjects).where(inArray(examSubjects.examId, examIds))
      : [];

  const data = {
    exportedAt: new Date().toISOString(),
    school,
    users: userRows,
    classes: classRows,
    students: studentRows,
    teacherClasses:
      userIds.length > 0
        ? await db
            .select()
            .from(teacherClasses)
            .where(inArray(teacherClasses.teacherId, userIds))
        : [],
    parentStudents:
      userIds.length > 0 || studentIds.length > 0
        ? await db
            .select()
            .from(parentStudents)
            .where(
              or(
                inArray(parentStudents.parentId, userIds),
                inArray(parentStudents.studentId, studentIds),
              ),
            )
        : [],
    feeHeads: await db.select().from(feeHeads).where(eq(feeHeads.schoolId, s)),
    feeBills: billRows,
    feePayments:
      billIds.length > 0
        ? await db.select().from(feePayments).where(inArray(feePayments.billId, billIds))
        : [],
    attendance: await db.select().from(attendance).where(eq(attendance.schoolId, s)),
    attendanceCodes:
      classIds.length > 0
        ? await db
            .select()
            .from(attendanceCodes)
            .where(inArray(attendanceCodes.classId, classIds))
        : [],
    staff: staffRows,
    staffAttendance:
      staffIds.length > 0
        ? await db
            .select()
            .from(staffAttendance)
            .where(inArray(staffAttendance.staffId, staffIds))
        : [],
    advances:
      staffIds.length > 0
        ? await db.select().from(advances).where(inArray(advances.staffId, staffIds))
        : [],
    payroll:
      staffIds.length > 0
        ? await db.select().from(payroll).where(inArray(payroll.staffId, staffIds))
        : [],
    leaveRequests:
      staffIds.length > 0
        ? await db
            .select()
            .from(leaveRequests)
            .where(inArray(leaveRequests.staffId, staffIds))
        : [],
    exams: examRows,
    examSubjects: subjectRows,
    marks:
      examIds.length > 0
        ? await db.select().from(marks).where(inArray(marks.examId, examIds))
        : [],
    biseEntries: await db.select().from(biseEntries).where(eq(biseEntries.schoolId, s)),
    timetable: await db.select().from(timetable).where(eq(timetable.schoolId, s)),
    homework: homeworkRows,
    homeworkSubmissions:
      homeworkIds.length > 0
        ? await db
            .select()
            .from(homeworkSubmissions)
            .where(inArray(homeworkSubmissions.homeworkId, homeworkIds))
        : [],
    lessonPlans: await db.select().from(lessonPlans).where(eq(lessonPlans.schoolId, s)),
    questionBank: await db.select().from(questionBank).where(eq(questionBank.schoolId, s)),
    papers: paperRows,
    paperQuestions:
      paperIds.length > 0
        ? await db
            .select()
            .from(paperQuestions)
            .where(inArray(paperQuestions.paperId, paperIds))
        : [],
    transportRoutes: routeRows,
    routeStops:
      routeIds.length > 0
        ? await db.select().from(routeStops).where(inArray(routeStops.routeId, routeIds))
        : [],
    busStatus:
      routeIds.length > 0
        ? await db.select().from(busStatus).where(inArray(busStatus.routeId, routeIds))
        : [],
    libraryBooks: bookRows,
    libraryIssues:
      bookIds.length > 0
        ? await db.select().from(libraryIssues).where(inArray(libraryIssues.bookId, bookIds))
        : [],
    notices: await db.select().from(notices).where(eq(notices.schoolId, s)),
    admissionEnquiries: await db
      .select()
      .from(admissionEnquiries)
      .where(eq(admissionEnquiries.schoolId, s)),
    inventoryItems: itemRows,
    inventoryMoves:
      itemIds.length > 0
        ? await db.select().from(inventoryMoves).where(inArray(inventoryMoves.itemId, itemIds))
        : [],
    expenses: await db.select().from(expenses).where(eq(expenses.schoolId, s)),
  };

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="school-os-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
