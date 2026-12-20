import { getSession } from "@/lib/auth";
import { PageHeader, Card, Alert } from "@/components/ui";

/** Backup / export — principal/admin only. CSV per dataset + full JSON. */
export default async function BackupPage() {
  const user = await getSession();
  if (!user || !["principal", "admin"].includes(user.role)) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="بیک اپ / ایکسپورٹ" />
        <Alert tone="error">یہ صفحہ صرف پرنسپل اور ایڈمن کے لیے ہے۔</Alert>
      </div>
    );
  }

  const datasets = [
    { slug: "students", label: "طلبہ (CSV)", desc: "نام، کلاس، رول نمبر، سرپرست، فون، حالت، داخلہ تاریخ" },
    { slug: "fee-bills", label: "فیس بل (CSV)", desc: "چالان نمبر، طالب علم، مہینہ، کل رقم، ادا شدہ، حالت" },
    { slug: "attendance", label: "حاضری (CSV)", desc: "تاریخ، طالب علم، کلاس، حالت" },
    { slug: "marks", label: "نمبر (CSV)", desc: "امتحان، مضمون، طالب علم، حاصل کردہ نمبر، کل نمبر" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="بیک اپ / ایکسپورٹ"
        subtitle="ڈیٹا CSV یا مکمل JSON کے طور پر ڈاؤن لوڈ کریں۔"
      />
      <Alert tone="info">
        مکمل JSON بیک اپ میں PIN ہیش یا سیشن ٹوکن شامل نہیں ہوتے۔
      </Alert>
      <Card>
        <h2 className="mb-3 text-lg font-bold">CSV ایکسپورٹ</h2>
        <ul className="flex flex-col gap-3">
          {datasets.map((d) => (
            <li key={d.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3">
              <div>
                <strong>{d.label}</strong>
                <p className="text-sm text-zinc-600">{d.desc}</p>
              </div>
              <a
                href={`/dashboard/backup/export/${d.slug}`}
                className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white"
              >
                ڈاؤن لوڈ کریں
              </a>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-3 text-lg font-bold">مکمل بیک اپ (JSON)</h2>
        <p className="mb-3 text-sm text-zinc-600">
          تمام ٹیبلز — اسکول، کلاسیں، طلبہ، فیس، حاضری، عملہ، تنخواہ، لائبریری،
          انوینٹری، نوٹس، ٹرانسپورٹ اور اخراجات۔ صارفین کے PIN ہیش اور سیشن
          ٹوکن شامل نہیں ہیں۔
        </p>
        <a
          href="/dashboard/backup/full"
          className="inline-block rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white shadow"
        >
          مکمل JSON بیک اپ ڈاؤن لوڈ کریں
        </a>
      </Card>
    </div>
  );
}
