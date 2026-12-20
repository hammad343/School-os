import type { Metadata } from "next";
import "./globals.css";
import BootSplash from "@/components/boot-splash";

export const metadata: Metadata = {
  title: "School OS — اسکول مینجمنٹ",
  description:
    "School OS — Urdu-first school management: admissions, attendance, fees, exams, BISE, timetable, payroll, transport, library.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ur" dir="rtl">
      <body className="min-h-full bg-emerald-50 font-sans text-zinc-900 antialiased">
        <BootSplash />
        {children}
      </body>
    </html>
  );
}
