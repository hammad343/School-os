// School OS — Drizzle schema (Postgres). Authoritative data model, see CONTRACT.md.
// Money is integer PKR (rupees, never floats). Every school-owned table has schoolId.
import {
  pgTable,
  pgEnum,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", [
  "principal",
  "admin",
  "teacher",
  "accountant",
  "parent",
]);
export const studentStatusEnum = pgEnum("student_status", [
  "active",
  "alumni",
  "left",
]);
export const billStatusEnum = pgEnum("bill_status", [
  "unpaid",
  "partial",
  "paid",
]);
export const paymentMethodEnum = pgEnum("payment_method", [
  "jazzcash",
  "easypaisa",
  "onebill",
  "raast",
  "bank",
  "cash",
]);
export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "absent",
  "leave",
  "half",
]);
export const leaveTypeEnum = pgEnum("leave_type", ["sick", "casual", "annual"]);
export const leaveStatusEnum = pgEnum("leave_status", [
  "pending",
  "approved",
  "rejected",
]);
export const biseStatusEnum = pgEnum("bise_status", [
  "ready",
  "incomplete",
  "submitted",
]);
export const questionTypeEnum = pgEnum("question_type", [
  "mcq",
  "short",
  "long",
]);
export const difficultyEnum = pgEnum("difficulty", ["easy", "medium", "hard"]);
export const busStatusEnum = pgEnum("bus_status_state", [
  "at_school",
  "departed",
  "at_stop",
  "dropped",
  "idle",
]);
export const audienceEnum = pgEnum("audience", [
  "all",
  "parents",
  "teachers",
  "students",
]);
export const enquiryStatusEnum = pgEnum("enquiry_status", [
  "pending",
  "approved",
  "rejected",
]);
export const expenseCategoryEnum = pgEnum("expense_category", [
  "bijli",
  "rent",
  "maintenance",
  "stationery",
  "other",
]);
export const moveTypeEnum = pgEnum("move_type", ["in", "out"]);

export const schools = pgTable("schools", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull().default(""),
  phone: text("phone").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    role: roleEnum("role").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    pinHash: text("pin_hash").notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("users_school_idx").on(t.schoolId)],
);

export const teacherClasses = pgTable(
  "teacher_classes",
  {
    teacherId: integer("teacher_id")
      .notNull()
      .references(() => users.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
  },
  (t) => [uniqueIndex("teacher_classes_pk").on(t.teacherId, t.classId)],
);

export const parentStudents = pgTable(
  "parent_students",
  {
    parentId: integer("parent_id")
      .notNull()
      .references(() => users.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
  },
  (t) => [uniqueIndex("parent_students_pk").on(t.parentId, t.studentId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("sessions_token_idx").on(t.token)],
);

export const classes = pgTable(
  "classes",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    section: text("section").notNull().default(""),
    teacherId: integer("teacher_id").references(() => users.id),
  },
  (t) => [index("classes_school_idx").on(t.schoolId)],
);

export const students = pgTable(
  "students",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    name: text("name").notNull(),
    rollNo: text("roll_no").notNull().default(""),
    guardianName: text("guardian_name").notNull().default(""),
    guardianPhone: text("guardian_phone").notNull().default(""),
    bForm: text("b_form"),
    dob: date("dob", { mode: "string" }),
    address: text("address"),
    admissionDate: date("admission_date", { mode: "string" }).notNull(),
    status: studentStatusEnum("status").notNull().default("active"),
    alumniYear: integer("alumni_year"),
    alumniContact: text("alumni_contact"),
    nextInstitution: text("next_institution"),
    // Fee concession auto-applied to new bills (percent first, then fixed).
    concessionPercent: integer("concession_percent").notNull().default(0),
    concessionFixed: integer("concession_fixed").notNull().default(0),
    scholarshipNote: text("scholarship_note"),
    // ID-card photo, base64 data URL (capped at ~200 KB by the upload form).
    photoData: text("photo_data"),
  },
  (t) => [
    index("students_school_idx").on(t.schoolId),
    index("students_class_idx").on(t.classId),
  ],
);

export const feeHeads = pgTable(
  "fee_heads",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    amount: integer("amount").notNull(),
    classId: integer("class_id").references(() => classes.id),
  },
  (t) => [index("fee_heads_school_idx").on(t.schoolId)],
);

export const feeBills = pgTable(
  "fee_bills",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    month: text("month").notNull(), // YYYY-MM
    totalAmount: integer("total_amount").notNull(),
    concessionPercent: integer("concession_percent").notNull().default(0),
    concessionFixed: integer("concession_fixed").notNull().default(0),
    discountAmount: integer("discount_amount").notNull().default(0),
    fineAmount: integer("fine_amount").notNull().default(0),
    arrearsCarried: integer("arrears_carried").notNull().default(0),
    amountPaid: integer("amount_paid").notNull().default(0),
    status: billStatusEnum("status").notNull().default("unpaid"),
    challanNo: text("challan_no").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("fee_bills_school_idx").on(t.schoolId),
    index("fee_bills_student_idx").on(t.studentId),
    uniqueIndex("fee_bills_student_month").on(t.studentId, t.month),
  ],
);

export const feePayments = pgTable(
  "fee_payments",
  {
    id: serial("id").primaryKey(),
    billId: integer("bill_id")
      .notNull()
      .references(() => feeBills.id),
    amount: integer("amount").notNull(),
    method: paymentMethodEnum("method").notNull(),
    txnId: text("txn_id"),
    receiptNo: text("receipt_no").notNull().unique(),
    paidAt: timestamp("paid_at").notNull().defaultNow(),
  },
  (t) => [index("fee_payments_bill_idx").on(t.billId)],
);

export const attendance = pgTable(
  "attendance",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    date: date("date", { mode: "string" }).notNull(), // YYYY-MM-DD
    status: attendanceStatusEnum("status").notNull(),
    markedBy: integer("marked_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("attendance_student_date").on(t.studentId, t.date),
    index("attendance_class_date_idx").on(t.classId, t.date),
  ],
);

export const attendanceCodes = pgTable(
  "attendance_codes",
  {
    id: serial("id").primaryKey(),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    date: date("date", { mode: "string" }).notNull(),
    code: text("code").notNull(), // 6 digits
    expiresAt: timestamp("expires_at").notNull(),
    usedByStudentIds: integer("used_by_student_ids").array().notNull().default([]),
  },
  (t) => [uniqueIndex("attendance_codes_class_date").on(t.classId, t.date)],
);

export const staff = pgTable(
  "staff",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    jobTitle: text("job_title").notNull().default(""),
    salary: integer("salary").notNull(),
    phone: text("phone").notNull().default(""),
    joiningDate: date("joining_date", { mode: "string" }),
  },
  (t) => [index("staff_school_idx").on(t.schoolId)],
);

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    id: serial("id").primaryKey(),
    staffId: integer("staff_id")
      .notNull()
      .references(() => staff.id),
    date: date("date", { mode: "string" }).notNull(),
    status: attendanceStatusEnum("status").notNull(),
  },
  (t) => [uniqueIndex("staff_attendance_staff_date").on(t.staffId, t.date)],
);

export const advances = pgTable(
  "advances",
  {
    id: serial("id").primaryKey(),
    staffId: integer("staff_id")
      .notNull()
      .references(() => staff.id),
    amount: integer("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    recovered: integer("recovered").notNull().default(0),
  },
  (t) => [index("advances_staff_idx").on(t.staffId)],
);

export const payroll = pgTable(
  "payroll",
  {
    id: serial("id").primaryKey(),
    staffId: integer("staff_id")
      .notNull()
      .references(() => staff.id),
    month: text("month").notNull(), // YYYY-MM
    baseSalary: integer("base_salary").notNull(),
    absentDeduction: integer("absent_deduction").notNull().default(0),
    advanceDeduction: integer("advance_deduction").notNull().default(0),
    netPay: integer("net_pay").notNull(),
    paidAt: timestamp("paid_at"),
  },
  (t) => [uniqueIndex("payroll_staff_month").on(t.staffId, t.month)],
);

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: serial("id").primaryKey(),
    staffId: integer("staff_id")
      .notNull()
      .references(() => staff.id),
    type: leaveTypeEnum("type").notNull(),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    toDate: date("to_date", { mode: "string" }).notNull(),
    status: leaveStatusEnum("status").notNull().default("pending"),
    decidedBy: integer("decided_by").references(() => users.id),
  },
  (t) => [index("leave_staff_idx").on(t.staffId)],
);

export const exams = pgTable(
  "exams",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    date: date("date", { mode: "string" }),
  },
  (t) => [index("exams_school_idx").on(t.schoolId)],
);

export const examSubjects = pgTable(
  "exam_subjects",
  {
    id: serial("id").primaryKey(),
    examId: integer("exam_id")
      .notNull()
      .references(() => exams.id),
    name: text("name").notNull(),
    totalMarks: integer("total_marks").notNull(),
  },
  (t) => [index("exam_subjects_exam_idx").on(t.examId)],
);

export const marks = pgTable(
  "marks",
  {
    id: serial("id").primaryKey(),
    examId: integer("exam_id")
      .notNull()
      .references(() => exams.id),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => examSubjects.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    obtained: integer("obtained").notNull(),
  },
  (t) => [
    uniqueIndex("marks_exam_subject_student").on(
      t.examId,
      t.subjectId,
      t.studentId,
    ),
  ],
);

export const biseEntries = pgTable(
  "bise_entries",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    examYear: integer("exam_year").notNull(),
    challanNo: text("challan_no"),
    challanPaid: boolean("challan_paid").notNull().default(false),
    status: biseStatusEnum("status").notNull().default("incomplete"),
  },
  (t) => [
    uniqueIndex("bise_student_year").on(t.studentId, t.examYear),
    index("bise_school_idx").on(t.schoolId),
  ],
);

export const timetable = pgTable(
  "timetable",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    day: integer("day").notNull(), // 0=Mon .. 5=Sat
    period: integer("period").notNull(),
    subject: text("subject").notNull(),
    teacherId: integer("teacher_id").references(() => users.id),
    room: text("room"),
  },
  (t) => [
    uniqueIndex("timetable_class_day_period").on(t.classId, t.day, t.period),
    index("timetable_school_idx").on(t.schoolId),
  ],
);

export const homework = pgTable(
  "homework",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    subject: text("subject").notNull(),
    title: text("title").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    createdBy: integer("created_by").references(() => users.id),
  },
  (t) => [index("homework_class_idx").on(t.classId)],
);

export const homeworkSubmissions = pgTable(
  "homework_submissions",
  {
    id: serial("id").primaryKey(),
    homeworkId: integer("homework_id")
      .notNull()
      .references(() => homework.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    submitted: boolean("submitted").notNull().default(false),
    submittedAt: timestamp("submitted_at"),
  },
  (t) => [
    uniqueIndex("homework_submissions_hw_student").on(t.homeworkId, t.studentId),
  ],
);

export const lessonPlans = pgTable(
  "lesson_plans",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    subject: text("subject").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    topic: text("topic").notNull(),
    objectives: text("objectives").notNull().default(""),
  },
  (t) => [index("lesson_plans_class_idx").on(t.classId)],
);

export const questionBank = pgTable(
  "question_bank",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    subject: text("subject").notNull(),
    chapter: text("chapter").notNull().default(""),
    type: questionTypeEnum("type").notNull(),
    marks: integer("marks").notNull(),
    difficulty: difficultyEnum("difficulty").notNull().default("medium"),
    questionText: text("question_text").notNull(),
    answerKey: text("answer_key").notNull().default(""),
  },
  (t) => [index("question_bank_school_idx").on(t.schoolId)],
);

export const papers = pgTable(
  "papers",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    subject: text("subject").notNull(),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    title: text("title").notNull(),
    totalMarks: integer("total_marks").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("papers_school_idx").on(t.schoolId)],
);

export const paperQuestions = pgTable(
  "paper_questions",
  {
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id),
    questionId: integer("question_id")
      .notNull()
      .references(() => questionBank.id),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("paper_questions_pk").on(t.paperId, t.questionId)],
);

export const transportRoutes = pgTable(
  "transport_routes",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    driverName: text("driver_name").notNull().default(""),
    driverPhone: text("driver_phone").notNull().default(""),
  },
  (t) => [index("transport_routes_school_idx").on(t.schoolId)],
);

export const routeStops = pgTable(
  "route_stops",
  {
    id: serial("id").primaryKey(),
    routeId: integer("route_id")
      .notNull()
      .references(() => transportRoutes.id),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("route_stops_route_idx").on(t.routeId)],
);

export const busStatus = pgTable(
  "bus_status",
  {
    id: serial("id").primaryKey(),
    routeId: integer("route_id")
      .notNull()
      .references(() => transportRoutes.id)
      .unique(),
    status: busStatusEnum("status").notNull().default("idle"),
    note: text("note"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
);

export const libraryBooks = pgTable(
  "library_books",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    title: text("title").notNull(),
    author: text("author").notNull().default(""),
    qty: integer("qty").notNull().default(0),
    available: integer("available").notNull().default(0),
  },
  (t) => [index("library_books_school_idx").on(t.schoolId)],
);

export const libraryIssues = pgTable(
  "library_issues",
  {
    id: serial("id").primaryKey(),
    bookId: integer("book_id")
      .notNull()
      .references(() => libraryBooks.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    issuedAt: timestamp("issued_at").notNull().defaultNow(),
    returnedAt: timestamp("returned_at"),
  },
  (t) => [index("library_issues_book_idx").on(t.bookId)],
);

export const notices = pgTable(
  "notices",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    title: text("title").notNull(),
    text: text("text").notNull(),
    audience: audienceEnum("audience").notNull().default("all"),
    date: date("date", { mode: "string" }).notNull(),
    createdBy: integer("created_by").references(() => users.id),
  },
  (t) => [index("notices_school_idx").on(t.schoolId)],
);

export const admissionEnquiries = pgTable(
  "admission_enquiries",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    studentName: text("student_name").notNull(),
    guardianName: text("guardian_name").notNull(),
    guardianPhone: text("guardian_phone").notNull(),
    classApplied: text("class_applied").notNull(),
    status: enquiryStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("admission_enquiries_school_idx").on(t.schoolId)],
);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    qty: integer("qty").notNull().default(0),
    lowStockAt: integer("low_stock_at").notNull().default(5),
  },
  (t) => [index("inventory_items_school_idx").on(t.schoolId)],
);

export const inventoryMoves = pgTable(
  "inventory_moves",
  {
    id: serial("id").primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => inventoryItems.id),
    qty: integer("qty").notNull(),
    type: moveTypeEnum("type").notNull(),
    toWhom: text("to_whom"),
    date: date("date", { mode: "string" }).notNull(),
  },
  (t) => [index("inventory_moves_item_idx").on(t.itemId)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: serial("id").primaryKey(),
    schoolId: integer("school_id")
      .notNull()
      .references(() => schools.id),
    category: expenseCategoryEnum("category").notNull(),
    amount: integer("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note"),
    receiptRef: text("receipt_ref"),
  },
  (t) => [index("expenses_school_idx").on(t.schoolId)],
);
