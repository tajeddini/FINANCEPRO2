import { useState } from "react";
import { Plus, Target } from "lucide-react";
import { useStore } from "../../lib/data";
import { faMoney, faNum, uid } from "../../lib/utils";
import { AmountInput, Bar, DeleteBtn, EditBtn, Empty, Field, Modal, TInput, useToast } from "../../ui";

export default function GoalsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; title: string; target: string; saved: string } | null>(null);
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ title: "", target: "", saved: "0" })}><Plus className="w-4 h-4" strokeWidth={3} /> هدف جدید</button>
      </div>
      {state.savings_goals.length === 0 && <div className="card"><Empty text="هنوز هدف پس‌اندازی ثبت نشده است." /></div>}
      {state.savings_goals.map((g) => {
        const pct = g.target > 0 ? (g.saved / g.target) * 100 : 0;
        return (
          <div key={g.id} className="card p-4 rise-in">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0"><Target className="w-4 h-4 shrink-0" style={{ color: "var(--fp-accent)" }} /> <span className="truncate">{g.title}</span></p>
              <div className="flex gap-1.5 shrink-0">
                <EditBtn onClick={() => setForm({ id: g.id, title: g.title, target: String(g.target), saved: String(g.saved) })} />
                <DeleteBtn onClick={() => { trashItem("savings_goals", g.id, g.title); toast("warn", "هدف حذف شد."); }} />
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-[11px] font-black mb-1.5">
              <span className="tabular whitespace-nowrap" style={{ color: "var(--fp-text2)" }}>{faMoney(g.saved)} از {faMoney(g.target)}</span>
              <span className="tabular whitespace-nowrap" style={{ color: "var(--fp-accent)" }}>٪{faNum(Math.round(pct))}</span>
            </div>
            <Bar pct={Math.min(100, pct)} color="var(--fp-accent)" />
          </div>
        );
      })}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش هدف" : "هدف جدید"}>
          <div className="grid gap-3.5">
            <Field label="عنوان"><TInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثلاً: سفر شیراز" /></Field>
            <Field label="هدف (تومان)"><AmountInput value={form.target} onChange={(v) => setForm({ ...form, target: v })} /></Field>
            <Field label="پس‌انداز شده تاکنون (تومان)"><AmountInput value={form.saved} onChange={(v) => setForm({ ...form, saved: v })} /></Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                const target = Number(form.target);
                const saved = Number(form.saved) || 0;
                if (!form.title.trim()) return toast("warn", "عنوان هدف را بنویسید.");
                if (!(target > 0)) return toast("warn", "مبلغ هدف باید بزرگ‌تر از صفر باشد.");
                if (saved < 0) return toast("warn", "مبلغ پس‌انداز نمی‌تواند منفی باشد.");
                if (form.id) {
                  mutate((d) => {
                    const g = d.savings_goals.find((x) => x.id === form.id);
                    if (g) Object.assign(g, { title: form.title.trim(), target, saved });
                  }, `هدف «${form.title.trim()}» ویرایش شد`);
                } else {
                  mutate((d) => {
                    d.savings_goals.push({ id: uid(), title: form.title.trim(), target, saved });
                  }, `هدف «${form.title.trim()}» ثبت شد`);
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
