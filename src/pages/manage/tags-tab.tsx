import { useState } from "react";
import { Plus } from "lucide-react";
import { DEFAULT_TAGS, getTags, useStore } from "../../lib/data";
import { faNum, uid } from "../../lib/utils";
import { DeleteBtn, EditBtn, Field, Modal, TInput, useToast } from "../../ui";

export default function TagsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const tags = getTags(state);
  const [form, setForm] = useState<{ id?: string; label: string; color: string; desc: string } | null>(null);
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ label: "", color: "#5ec8de", desc: "" })}><Plus className="w-4 h-4" strokeWidth={3} /> برچسب جدید</button>
      </div>
      {tags.map((tg) => {
        const count = state.transactions.filter((t) => t.tag === tg.id).length;
        return (
          <div key={tg.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
            <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0 text-[11px] font-black"
              style={{ background: `color-mix(in srgb, ${tg.color} 18%, transparent)`, color: tg.color }}>
              {tg.label.slice(0, 2)}
            </span>
            <div className="flex-1 min-w-0 basis-36">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0">
                <span className="truncate">{tg.label}</span>
                {tg.builtin && <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap" style={{ background: "var(--fp-bg3)", color: "var(--fp-text3)" }}>پیش‌فرض</span>}
              </p>
              <p className="text-[10.5px] font-bold truncate" style={{ color: "var(--fp-text3)" }}>{tg.desc || "—"} · {faNum(count)} تراکنش</p>
            </div>
            <span className="flex gap-1.5 shrink-0">
              <EditBtn onClick={() => setForm({ id: tg.id, label: tg.label, color: tg.color, desc: tg.desc ?? "" })} />
              <DeleteBtn onClick={() => { trashItem("tags", tg.id, tg.label); toast("warn", "برچسب حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است."); }} />
            </span>
          </div>
        );
      })}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش برچسب" : "برچسب جدید"}>
          <div className="grid gap-3.5">
            <Field label="نام برچسب"><TInput value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="مثلاً: ضروری" /></Field>
            <Field label="توضیح"><TInput value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="این برچسب چه معنایی دارد؟" /></Field>
            <Field label="رنگ">
              <div className="flex flex-wrap gap-2">
                {["#ff7a6b", "#e8b04b", "#5ec8de", "#57d9a3", "#f28fc0", "#8f7ae8"].map((c) => (
                  <button key={c} onClick={() => setForm({ ...form, color: c })} className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{ background: c, outline: form.color === c ? "2.5px solid var(--fp-text)" : "none", outlineOffset: 2 }} />
                ))}
              </div>
            </Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                if (!form.label.trim()) return toast("warn", "نام برچسب را بنویسید.");
                if (form.id) {
                  mutate((d) => {
                    if (d.tags.length === 0) d.tags = DEFAULT_TAGS.map((tag) => ({ ...tag }));
                    const t = d.tags.find((x) => x.id === form.id);
                    if (t) Object.assign(t, { label: form.label.trim(), color: form.color, desc: form.desc.trim() || undefined });
                  }, `برچسب «${form.label.trim()}» ویرایش شد`);
                } else {
                  mutate((d) => {
                    d.tags.push({ id: uid(), label: form.label.trim(), color: form.color, desc: form.desc.trim() || undefined });
                  }, `برچسب «${form.label.trim()}» ساخته شد`);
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
