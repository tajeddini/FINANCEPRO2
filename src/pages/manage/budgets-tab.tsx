import { useState } from "react";
import { Plus } from "lucide-react";
import { isReportableTx, useStore } from "../../lib/data";
import { faMoney, faNum, inRange, jalaliMonthRange, jalaliToday, uid } from "../../lib/utils";
import { AmountInput, Bar, CatGlyph, DeleteBtn, EditBtn, Empty, Field, Modal, TSelect, useToast } from "../../ui";

export default function BudgetsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; categoryId: string; limit: string } | null>(null);
  const t = jalaliToday();
  const mr = jalaliMonthRange(t.jy, t.jm);
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ categoryId: state.categories.find((c) => c.type === "expense")?.id ?? "", limit: "" })}><Plus className="w-4 h-4" strokeWidth={3} /> بودجه جدید</button>
      </div>
      {state.budgets.length === 0 && <div className="card"><Empty text="هنوز بودجه‌ای تعریف نشده است." /></div>}
      {state.budgets.map((b) => {
        const cat = state.categories.find((c) => c.id === b.categoryId);
        const spent = state.transactions.filter((x) => x.categoryId === b.categoryId && x.type === "expense" && isReportableTx(x) && inRange(x.date, mr)).reduce((a, x) => a + x.amount, 0);
        const pct = b.limit > 0 ? (spent / b.limit) * 100 : 0;
        return (
          <div key={b.id} className="card p-4 rise-in">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0">
                <CatGlyph icon={cat?.icon} color={cat?.color} className="w-8 h-8 shrink-0" iconClass="w-4 h-4" /> <span className="truncate">{cat?.name ?? "—"}</span>
              </p>
              <div className="flex gap-1.5 shrink-0">
                <EditBtn onClick={() => setForm({ id: b.id, categoryId: b.categoryId, limit: String(b.limit) })} />
                <DeleteBtn onClick={() => { trashItem("budgets", b.id, `بودجهٔ ${cat?.name ?? "نامشخص"}`); toast("warn", "بودجه حذف شد."); }} />
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-[11px] font-black mb-1.5">
              <span className="tabular whitespace-nowrap" style={{ color: "var(--fp-text2)" }}>{faMoney(spent)} از {faMoney(b.limit)}</span>
              <span className="tabular whitespace-nowrap" style={{ color: pct > 100 ? "var(--fp-coral)" : pct > 80 ? "var(--fp-accent)" : "var(--fp-mint)" }}>٪{faNum(Math.round(pct))}</span>
            </div>
            <Bar pct={Math.min(100, pct)} color={pct > 100 ? "var(--fp-coral)" : pct > 80 ? "var(--fp-accent)" : "var(--fp-mint)"} />
          </div>
        );
      })}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش بودجه" : "بودجه جدید"}>
          <div className="grid gap-3.5">
            <Field label="دسته">
              <TSelect value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                {state.categories.filter((c) => c.type === "expense").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </TSelect>
            </Field>
            <Field label="سقف ماهانه (تومان)"><AmountInput value={form.limit} onChange={(v) => setForm({ ...form, limit: v })} /></Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                if (!form.categoryId) return toast("warn", "یک دسته انتخاب کنید.");
                const limit = Number(form.limit);
                if (!(limit > 0)) return toast("warn", "سقف را بزرگ‌تر از صفر وارد کنید.");
                if (state.budgets.some((budget) => budget.categoryId === form.categoryId && budget.id !== form.id)) {
                  return toast("warn", "برای این دسته قبلاً بودجه ثبت شده است.");
                }
                if (form.id) {
                  mutate((d) => {
                    const b = d.budgets.find((x) => x.id === form.id);
                    if (b) Object.assign(b, { categoryId: form.categoryId, limit });
                  }, "بودجه ویرایش شد");
                } else {
                  mutate((d) => {
                    d.budgets.push({ id: uid(), categoryId: form.categoryId, limit });
                  }, "بودجه ثبت شد");
                }
                toast("ok", "ذخیره شد."); setForm(null);
              }}>ذخیره</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
