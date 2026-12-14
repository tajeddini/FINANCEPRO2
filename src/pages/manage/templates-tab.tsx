import { useState } from "react";
import { Plus } from "lucide-react";
import { useStore, type QuickTemplate } from "../../lib/data";
import { uid } from "../../lib/utils";
import { CatGlyph, DeleteBtn, EditBtn, Empty, Field, Modal, TInput, TSelect, useToast } from "../../ui";

export default function QuickTemplatesTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<QuickTemplate | null>(null);

  const save = () => {
    if (!form) return;
    if (!form.title.trim()) return toast("warn", "عنوان را وارد کنید.");
    if (!form.categoryId) return toast("warn", "دسته را انتخاب کنید.");
    const title = form.title.trim();
    const duplicate = state.quick_templates.some((item) =>
      item.id !== form.id && item.title === title && item.categoryId === form.categoryId && item.type === form.type);
    if (duplicate) return toast("warn", "این تراکنش پرکاربرد از قبل ذخیره شده است.");
    mutate((d) => {
      const existing = d.quick_templates.find((item) => item.id === form.id);
      if (existing) Object.assign(existing, { ...form, title });
      else d.quick_templates.push({ ...form, id: uid(), title });
    }, form.id ? "الگوی تراکنش ویرایش شد" : "الگوی تراکنش اضافه شد");
    toast("ok", form.id ? "الگوی تراکنش ویرایش شد." : "تراکنش پرکاربرد ساخته شد.");
    setForm(null);
  };

  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({
          id: "", title: "", type: "expense",
          categoryId: state.categories.find((category) => category.type === "expense")?.id ?? "",
        })}><Plus className="w-4 h-4" /> الگوی جدید</button>
      </div>
      {state.quick_templates.length === 0 && <div className="card p-5"><Empty text="تراکنش پرکاربردی ثبت نشده." /></div>}
      {state.quick_templates.map((item) => {
        const category = state.categories.find((category) => category.id === item.categoryId);
        return (
          <div key={item.id} className="card p-4 flex flex-wrap items-center gap-3 rise-in">
            <CatGlyph icon={category?.icon} color={category?.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
            <div className="flex-1 min-w-0 basis-40">
              <p className="text-[13px] font-black truncate">{item.title}</p>
              <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>{category?.name ?? "بدون دسته"} · {item.type === "income" ? "درآمد" : "هزینه"}</p>
            </div>
            <span className="flex gap-1.5 shrink-0">
              <EditBtn onClick={() => setForm({ ...item })} />
              <DeleteBtn onClick={() => { trashItem("quick_templates", item.id, item.title); toast("warn", "الگوی تراکنش حذف شد."); }} />
            </span>
          </div>
        );
      })}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش تراکنش پرکاربرد" : "تراکنش پرکاربرد جدید"}>
          <div className="grid gap-3.5">
            <Field label="عنوان"><TInput value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
            <Field label="نوع">
              <TSelect value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as "income" | "expense", categoryId: state.categories.find((category) => category.type === event.target.value)?.id ?? "" })}>
                <option value="expense">هزینه</option><option value="income">درآمد</option>
              </TSelect>
            </Field>
            <Field label="دسته">
              <TSelect value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
                {state.categories.filter((category) => category.type === form.type).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </TSelect>
            </Field>
            <Field label="برچسب (اختیاری)">
              <TSelect value={form.tag ?? ""} onChange={(event) => setForm({ ...form, tag: event.target.value || undefined })}>
                <option value="">بدون برچسب</option>
                {state.tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.label}</option>)}
              </TSelect>
            </Field>
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={save}>ذخیره</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
