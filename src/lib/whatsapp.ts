// School OS — WhatsApp share links (wa.me tap-to-open).
// The app does NOT send WhatsApp messages itself; it opens wa.me so the user
// sends from their own WhatsApp. Auto-send needs a production backend.

/** Normalize a Pakistani phone number to international format (92...). */
export function normalizePkPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return "92" + digits.slice(1);
  if (digits.length === 10 && digits.startsWith("3")) return "92" + digits;
  return digits;
}

export function waLink(phone: string, message: string): string {
  return `https://wa.me/${normalizePkPhone(phone)}?text=${encodeURIComponent(message)}`;
}

export function absenceMessage(
  schoolName: string,
  studentName: string,
  date: string,
): string {
  return `${schoolName}: ${studentName} aaj (${date}) ghair-hazir hai. Baraye meharbani school se rabta karein.`;
}

export function feeReminderMessage(
  schoolName: string,
  studentName: string,
  month: string,
  amount: number,
): string {
  return `${schoolName}: ${studentName} ki ${month} ki fee Rs ${amount} baqaya hai. Baraye meharbani jald jama karwayein.`;
}
