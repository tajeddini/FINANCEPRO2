import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { useStore } from "../../lib/data";
import { faMoney, faNum, jalaliToday, toEnDigits, uid } from "../../lib/utils";
import { AmountInput, CatGlyph, DeleteBtn, Empty, Field, Modal, TInput, TSelect, useToast } from "../../ui";

export default function RecurringTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ title: string; type: "income" | "expense"; amount: string; categoryId: string; accountId: string; dayOfMonth: string } | null>(null);
  const today = jalaliToday();
  const currentMonth = `${today.jy}-${String(today.jm).padStart(2, "0")}`;
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({
          title: "", type: "expense", amount: "", categoryId: state.categories.find((category) => category.type === "expense")?.id ?? "",
          accountId: state.accounts[0]?.id ?? "", dayOfMonth: "1",
        })}><Plus className="w-4 h-4" strokeWidth={3} /> افزودن دوره‌ای</button>
      </div>
      {state.recurring.length === 0 && <div className="card p-5"><Empty text="تراکنش دوره‌ای تعریف نشده." /></div>}
      {state.recurring.map((r) => {
        const cat = state.categories.find((c) => c.id === r.categoryId);
        const account = state.accounts.find((item) => item.id === r.accountId);
        return (
          <div key={r.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
            <CatGlyph icon={cat?.icon} color={cat?.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
            <div className="flex-1 min-w-0 basis-40">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0"><Repeat className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--fp-accent)" }} /> <span className="truncate">{r.title}</span></p>
              <p className="text-[10.5px] font-bold tabular truncate" style={{ color: "var(--fp-text3)" }}>
                {r.type === "income" ? "درآمد" : "هزینه"} · {account?.name ?? "حساب نامشخص"} · روز {faNum(r.dayOfMonth)} هر ماه · {faMoney(r.amount)} تومان
              </p>
              <p className="text-[10px] font-bold mt-1" style={{ color: r.lastRun === currentMonth ? "var(--fp-mint)" : "var(--fp-text3)" }}>
                {r.lastRun === currentMonth ? "این ماه اجرا شده" : r.lastRun ? `آخرین اجرا: ${faNum(r.lastRun)}` : "هنوز اجرا نشده"}
              </p>
            </div>
            <span className="shrink-0"><DeleteBtn onClick={() => { trashItem("recurring", r.id, r.title); toast("warn", "حذف شد."); }} /></span>
          </div>
        );
      })}
      {form && (
        <Modal open onClose={() => setForm(null)} title="افزودن دوره‌ای">
          <div className="grid gap-3.5">
            <Field label="عنوان"><TInput value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
            <Field label="نوع">
              <TSelect value={form.type} onChange={(event) => {
                const type = event.target.value as "income" | "expense";
                setForm({ ...form, type, categoryId: state.categories.find((category) => category.type === type)?.id ?? "" });
              }}>
                <option value="expense">هزینه</option>
                <option value="income">درآمد</option>
              </TSelect>
            </Field>
            <Field label="مبلغ (تومان)"><AmountInput value={form.amount} onChange={(amount) => setForm({ ...form, amount })} /></Field>
            <Field label="دسته">
              <TSelect value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
                {state.categories.filter((category) => category.type === form.type).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </TSelect>
            </Field>
            <Field label="حساب">
              <TSelect value={form.accountId} onChange={(event) => setForm({ ...form, accountId: event.target.value })}>
                {state.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </TSelect>
            </Field>
            <Field label="روز اجرا در ماه (۱ تا ۳۱)">
              <TInput dir="ltr" inputMode="numeric" value={form.dayOfMonth} onChange={(event) => setForm({
                ...form, dayOfMonth: toEnDigits(event.target.value).replace(/\D/g, "").slice(0, 2),
              })} />
            </Field>
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                const title = form.title.trim();
                const amount = Number(form.amount) || 0;
                const dayOfMonth = Number(form.dayOfMonth) || 0;
                if (!title || amount <= 0) return toast("warn", "عنوان و مبلغ معتبر را وارد کنید.");
                if (!state.accounts.some((account) => account.id === form.accountId)) return toast("warn", "یک حساب انتخاب کنید.");
                if (!state.categories.some((category) => category.id === form.categoryId && category.type === form.type)) return toast("warn", "یک دستهٔ متناسب با نوع تراکنش انتخاب کنید.");
                if (dayOfMonth < 1 || dayOfMonth > 31) return toast("warn", "روز اجرا باید بین ۱ تا ۳۱ باشد.");
                const normalizedTitle = title.replace(/\s+/g, " ").toLocaleLowerCase();
                const duplicate = state.recurring.some((item) =>
                  item.title.replace(/\s+/g, " ").toLocaleLowerCase() === normalizedTitle &&
                  item.type === form.type && item.amount === amount && item.categoryId === form.categoryId &&
                  item.accountId === form.accountId && item.dayOfMonth === dayOfMonth);
                if (duplicate) return toast("warn", "این تراکنش دوره‌ای از قبل با همین مشخصات ثبت شده است.");
                mutate((draft) => {
                  draft.recurring.push({
                    id: uid(), title, type: form.type, amount, categoryId: form.categoryId,
                    accountId: form.accountId, dayOfMonth,
                  });
                }, `تراکنش دوره‌ای «${title}» ثبت شد`);
                toast("ok", "تراکنش دوره‌ای ثبت شد.");
                setForm(null);
              }}>ذخیره</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
