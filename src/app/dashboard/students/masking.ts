// School OS — M1 helpers: teacher masking + attendance-code logic (pure, tested).
// B-Form / DOB / address are masked for teachers at the QUERY level (see
// students/page.tsx and students/[id]/page.tsx, which select SQL NULL for
// those columns when role === "teacher"). This helper is the in-code
// counterpart used wherever a full student row is already loaded.

export type StudentSensitive = {
  bForm: string | null;
  dob: string | null;
  address: string | null;
};

/** Teachers never receive B-Form / DOB / address, even if a row was loaded. */
export function maskStudentForRole<T extends StudentSensitive>(
  s: T,
  role: string,
): T {
  if (role === "teacher") {
    return { ...s, bForm: null, dob: null, address: null };
  }
  return s;
}
