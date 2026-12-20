// School OS — Hijri + Gregorian date formatting (Urdu).
// Uses Intl with the Islamic calendar; falls back to Gregorian text if the
// runtime lacks full ICU data.

export function formatGregorian(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("ur-PK", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(dateStr + "T00:00:00"));
  } catch {
    return dateStr;
  }
}

export function formatHijri(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("ur-PK-u-ca-islamic", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(dateStr + "T00:00:00"));
  } catch {
    return "";
  }
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function currentMonth(): string {
  return todayStr().slice(0, 7); // YYYY-MM
}

export function monthLabel(month: string): string {
  // "2026-12" -> "دسمبر 2026"
  const [y, m] = month.split("-");
  try {
    return new Intl.DateTimeFormat("ur-PK", {
      month: "long",
      year: "numeric",
    }).format(new Date(Number(y), Number(m) - 1, 1));
  } catch {
    return month;
  }
}
