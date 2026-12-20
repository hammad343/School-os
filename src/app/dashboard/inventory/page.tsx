import { eq, and, inArray, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { inventoryItems, inventoryMoves } from "@/lib/schema";
import { todayStr } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { addItem, updateItem, deleteItem, addMove } from "./actions";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "accountant");
  const sp = (await searchParams) ?? {};

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="انوینٹری" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const items = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.schoolId, user.schoolId))
    .orderBy(inventoryItems.name);
  const lowStock = items.filter((i) => i.qty <= i.lowStockAt);
  const itemIds = items.map((i) => i.id);
  const moves =
    itemIds.length > 0
      ? await db
          .select()
          .from(inventoryMoves)
          .where(inArray(inventoryMoves.itemId, itemIds))
          .orderBy(desc(inventoryMoves.date), desc(inventoryMoves.id))
          .limit(30)
      : [];
  const itemName = new Map(items.map((i) => [i.id, i.name]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="انوینٹری" subtitle="سامان، اندر/باہر حرکت اور کم اسٹاک کی وارننگ۔" />
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      {lowStock.length > 0 ? (
        <Alert tone="warn">
          کم اسٹاک:{" "}
          {lowStock.map((i) => `${i.name} (${i.qty} باقی)`).join("، ")} — دوبارہ
          خریدنے کا وقت ہے۔
        </Alert>
      ) : null}

      <Card>
        <h2 className="mb-3 text-lg font-bold">نئی چیز شامل کریں</h2>
        <form action={addItem} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <TextField label="چیز کا نام" name="name" placeholder="چاک / رجسٹر / پنکھا" required />
          <TextField label="ابتدائی تعداد" name="qty" type="number" min="0" step="1" defaultValue="0" required />
          <TextField label="کم اسٹاک کی حد" name="lowStockAt" type="number" min="0" step="1" defaultValue="5" required />
          <div className="flex items-end">
            <SubmitButton label="شامل کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">سامان ({items.length})</h2>
        {items.length === 0 ? (
          <EmptyState text="ابھی کوئی سامان درج نہیں ہے — اوپر سے پہلی چیز شامل کریں۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-100 text-sm">
              <thead>
                <tr className="border-b text-right">
                  <th className="py-2">چیز</th>
                  <th className="py-2">تعداد</th>
                  <th className="py-2">کم اسٹاک حد</th>
                  <th className="py-2">حالت</th>
                  <th className="py-2">تبدیل کریں</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-b border-zinc-100">
                    <td className="py-2 font-semibold">{i.name}</td>
                    <td className="py-2">{i.qty}</td>
                    <td className="py-2">{i.lowStockAt}</td>
                    <td className="py-2">
                      {i.qty <= i.lowStockAt ? (
                        <span className="font-bold text-red-700">کم اسٹاک</span>
                      ) : (
                        "ٹھیک ہے"
                      )}
                    </td>
                    <td className="py-2">
                      <form action={updateItem} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="itemId" value={i.id} />
                        <input
                          type="text"
                          name="name"
                          defaultValue={i.name}
                          aria-label="چیز کا نام"
                          className="w-28 rounded-lg border border-zinc-300 px-2 py-1"
                        />
                        <input
                          type="number"
                          name="lowStockAt"
                          min="0"
                          step="1"
                          defaultValue={i.lowStockAt}
                          aria-label="کم اسٹاک کی حد"
                          className="w-20 rounded-lg border border-zinc-300 px-2 py-1"
                        />
                        <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1 text-white">
                          محفوظ کریں
                        </button>
                      </form>
                      {user.role !== "accountant" ? (
                        <form action={deleteItem} className="mt-1">
                          <input type="hidden" name="itemId" value={i.id} />
                          <button type="submit" className="text-sm text-red-700 underline">
                            حذف کریں
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">اسٹاک حرکت (اندر / باہر)</h2>
        {items.length === 0 ? (
          <EmptyState text="پہلے سامان شامل کریں۔" />
        ) : (
          <form action={addMove} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">چیز</span>
              <select name="itemId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (موجودہ: {i.qty})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">قسم</span>
              <select name="type" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="in">اندر (خریدا گیا)</option>
                <option value="out">باہر (دیا گیا)</option>
              </select>
            </label>
            <TextField label="تعداد" name="qty" type="number" min="1" step="1" required />
            <TextField label="کس کو دیا (باہر ہو تو)" name="toWhom" placeholder="نام / کلاس" />
            <TextField label="تاریخ" name="date" type="date" defaultValue={todayStr()} />
            <div className="flex items-end sm:col-span-5">
              <SubmitButton label="حرکت درج کریں" />
            </div>
          </form>
        )}
        <p className="mt-2 text-sm text-zinc-600">
          باہر کی حرکت اس وقت مسترد ہو جاتی ہے جب تعداد صفر سے نیچے چلی جائے۔
        </p>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">حالیہ حرکات</h2>
        {moves.length === 0 ? (
          <EmptyState text="ابھی کوئی حرکت درج نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {moves.map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 border-b border-zinc-100 py-2">
                <span>
                  {itemName.get(m.itemId) ?? "—"} —{" "}
                  {m.type === "in" ? "اندر" : "باہر"} {m.qty}
                  {m.toWhom ? ` · کس کو: ${m.toWhom}` : ""}
                </span>
                <span className="text-zinc-500">{m.date}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
