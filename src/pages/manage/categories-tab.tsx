import { useState } from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { getReferences, trashInDraft, useStore } from "../../lib/data";
import { uid } from "../../lib/utils";
import { CatGlyph, CATEGORY_ICONS, CATEGORY_ICON_LABELS, DeleteBtn, EditBtn, Field, Modal, TInput, TSelect, useToast } from "../../ui";
import { referenceSummary } from "./reference-summary";

export default function CategoriesTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; name: string; type: "income" | "expense"; color: string; icon: string } | null>(null);
  const [deleteCategory, setDeleteCategory] = useState<{ id: string; label: string } | null>(null);
  const [targetCategoryId, setTargetCategoryId] = useState("");
  const moveCategory = (id: string, delta: -1 | 1) => {
    mutate((d) => {
      const idx = d.categories.findIndex((item) => item.id === id);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= d.categories.length) return;
      const [moved] = d.categories.splice(idx, 1);
      d.categories.splice(nextIdx, 0, moved);
    }, "ترتیب دسته‌ها تغییر کرد");
  };
  const openDelete = (id: string, label: string) => {
    const category = state.categories.find((item) => item.id === id);
    if (state.categories.filter((item) => item.type === category?.type).length <= 1) {
      toast("warn", "آخرین دستهٔ این نوع را نمی‌توان حذف کرد.");
      return;
    }
    const refs = getReferences(state, "categories", id);
    if (!Object.values(refs).some((count) => count > 0)) {
      trashItem("categories", id, label);
      toast("warn", "دسته حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است.");
      return;
    }
    const target = state.categories.find((item) => item.id !== id && item.type === category?.type);
    setDeleteCategory({ id, label });
    setTargetCategoryId(target?.id ?? "");
  };
  const reassignAndDeleteCategory = () => {
    if (!deleteCategory) return;
    const source = state.categories.find((item) => item.id === deleteCategory.id);
    const target = state.categories.find((item) => item.id === targetCategoryId);
    if (!source || !target || source.type !== target.type) return;
    const at = Date.now();
    mutate((d) => {
      const sourceCategory = d.categories.find((item) => item.id === deleteCategory.id);
      const targetCategory = d.categories.find((item) => item.id === targetCategoryId);
      if (!sourceCategory || !targetCategory || sourceCategory.type !== targetCategory.type) return;
      for (const transaction of d.transactions) {
        if (transaction.categoryId === deleteCategory.id) {
          transaction.categoryId = targetCategoryId;
          transaction.updatedAt = at;
        }
      }
      for (const installment of d.installments) if (installment.categoryId === deleteCategory.id) installment.categoryId = targetCategoryId;
      for (const recurring of d.recurring) if (recurring.categoryId === deleteCategory.id) recurring.categoryId = targetCategoryId;
      const sourceBudgets = d.budgets.filter((budget) => budget.categoryId === deleteCategory.id);
      const targetBudget = d.budgets.find((budget) => budget.categoryId === targetCategoryId);
      if (targetBudget) {
        targetBudget.limit += sourceBudgets.reduce((sum, budget) => sum + budget.limit, 0);
        d.budgets = d.budgets.filter((budget) => budget.categoryId !== deleteCategory.id);
      } else if (sourceBudgets.length) {
        sourceBudgets[0].categoryId = targetCategoryId;
        sourceBudgets[0].limit = sourceBudgets.reduce((sum, budget) => sum + budget.limit, 0);
        d.budgets = d.budgets.filter((budget) => budget.categoryId !== deleteCategory.id || budget.id === sourceBudgets[0].id);
      }
      trashInDraft(d, "categories", deleteCategory.id, deleteCategory.label);
    }, `ارجاع‌های دستهٔ «${deleteCategory.label}» منتقل و دسته حذف شد`);
    toast("ok", "موارد وابسته منتقل شد و دستهٔ قبلی به سطل زباله رفت.");
    setDeleteCategory(null);
  };
  const deleteCategoryTargets = deleteCategory
    ? state.categories.filter((item) => item.id !== deleteCategory.id &&
      item.type === state.categories.find((source) => source.id === deleteCategory.id)?.type)
    : [];
  const formHasReferences = form?.id
    ? Object.values(getReferences(state, "categories", form.id)).some((count) => count > 0)
    : false;
  const editedCategory = form?.id ? state.categories.find((item) => item.id === form.id) : undefined;
  const isLastOfType = !!editedCategory &&
    state.categories.filter((item) => item.type === editedCategory.type).length <= 1;
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ name: "", type: "expense", color: "#e8b04b", icon: "wallet" })}><Plus className="w-4 h-4" strokeWidth={3} /> دسته جدید</button>
      </div>
      {state.categories.map((c, index) => (
        <div key={c.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
          <CatGlyph icon={c.icon} color={c.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
          <div className="flex-1 min-w-0 basis-40">
            <p className="text-[13px] font-black truncate">{c.name}</p>
            <p className="text-[10.5px] font-bold" style={{ color: c.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>{c.type === "income" ? "درآمد" : "هزینه"}</p>
          </div>
          <span className="flex items-center gap-1 shrink-0">
            <button type="button" className="icon-btn !w-8 !h-8 disabled:opacity-35" title="انتقال به بالا" aria-label="انتقال به بالا" disabled={index === 0} onClick={() => moveCategory(c.id, -1)}>
              <ChevronUp className="w-4 h-4" />
            </button>
            <button type="button" className="icon-btn !w-8 !h-8 disabled:opacity-35" title="انتقال به پایین" aria-label="انتقال به پایین" disabled={index === state.categories.length - 1} onClick={() => moveCategory(c.id, 1)}>
              <ChevronDown className="w-4 h-4" />
            </button>
            <EditBtn onClick={() => setForm({ id: c.id, name: c.name, type: c.type, color: c.color, icon: c.icon ?? "wallet" })} />
            <DeleteBtn onClick={() => openDelete(c.id, c.name)} />
          </span>
        </div>
      ))}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش دسته" : "دسته جدید"}>
          <div className="grid gap-3.5">
            <Field label="نام دسته"><TInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثلاً: خوراک" /></Field>
            <Field label="نوع">
              <TSelect
                value={form.type}
                disabled={formHasReferences || isLastOfType}
                onChange={(e) => setForm({ ...form, type: e.target.value as "income" | "expense" })}
              >
                <option value="expense">هزینه</option>
                <option value="income">درآمد</option>
              </TSelect>
              {formHasReferences && (
                <span className="text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
                  نوع دسته‌ای که تراکنش یا بودجهٔ متصل دارد قابل تغییر نیست.
                </span>
              )}
              {isLastOfType && (
                <span className="text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
                  نوع آخرین دستهٔ این گروه قابل تغییر نیست؛ ابتدا دستهٔ دیگری از همین نوع بسازید.
                </span>
              )}
            </Field>
            <Field label="آیکون">
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(CATEGORY_ICONS).map(([key]) => (
                  <button key={key} title={CATEGORY_ICON_LABELS[key]} onClick={() => setForm({ ...form, icon: key })}
                    className="w-9 h-9 rounded-lg grid place-items-center cursor-pointer transition-transform hover:scale-110"
                    style={{ background: form.icon === key ? "color-mix(in srgb, var(--fp-accent) 25%, transparent)" : "var(--fp-bg)", border: `1.5px solid ${form.icon === key ? "var(--fp-accent)" : "var(--fp-border)"}`, color: form.icon === key ? "var(--fp-accent)" : "var(--fp-text2)" }}>
                    <CatGlyph icon={key} color={form.icon === key ? "var(--fp-accent)" : undefined} className="w-6 h-6" iconClass="w-4 h-4" />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="رنگ">
              <div className="flex flex-wrap gap-2">
                {["#e8b04b", "#57d9a3", "#5ec8de", "#ff7a6b", "#f28fc0", "#8f7ae8", "#c0e85e"].map((c) => (
                  <button key={c} onClick={() => setForm({ ...form, color: c })} className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{ background: c, outline: form.color === c ? "2.5px solid var(--fp-text)" : "none", outlineOffset: 2 }} />
                ))}
              </div>
            </Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                if (!form.name.trim()) return toast("warn", "نام دسته را بنویسید.");
                if (form.id) {
                  mutate((d) => {
                    const c = d.categories.find((x) => x.id === form.id);
                    if (c) {
                      const hasReferences = Object.values(getReferences(d, "categories", form.id!)).some((count) => count > 0);
                      const isLastOfType = d.categories.filter((item) => item.type === c.type).length <= 1;
                      Object.assign(c, {
                        name: form.name.trim(),
                        type: hasReferences || isLastOfType ? c.type : form.type,
                        color: form.color, icon: form.icon,
                      });
                    }
                  }, `دستهٔ «${form.name.trim()}» ویرایش شد`);
                } else {
                  mutate((d) => {
                    d.categories.push({ id: uid(), name: form.name.trim(), type: form.type, color: form.color, icon: form.icon });
                  }, `دستهٔ «${form.name.trim()}» ساخته شد`);
                }
                toast("ok", "ذخیره شد."); setForm(null);
              }}>ذخیره</button>
            </div>
          </div>
        </Modal>
      )}
      <Modal open={!!deleteCategory} onClose={() => setDeleteCategory(null)} title="انتقال موارد وابسته">
        <div className="grid gap-3.5">
          {deleteCategory && (
            <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text2)" }}>
              دستهٔ «{deleteCategory.label}» این موارد را دارد: {referenceSummary(getReferences(state, "categories", deleteCategory.id))}. همه به دستهٔ مقصد منتقل می‌شوند و سپس دستهٔ قبلی حذف می‌شود.
            </p>
          )}
          {deleteCategoryTargets.length ? (
            <Field label="دستهٔ مقصد">
              <TSelect value={targetCategoryId} onChange={(event) => setTargetCategoryId(event.target.value)}>
                {deleteCategoryTargets.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </TSelect>
            </Field>
          ) : (
            <p role="alert" className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-coral)" }}>
              دستهٔ دیگری از همین نوع برای انتقال وجود ندارد.
            </p>
          )}
          <p className="text-[11px] font-bold leading-5" style={{ color: "var(--fp-text3)" }}>
            اگر دستهٔ مقصد بودجه داشته باشد، سقف بودجه‌ها با هم جمع می‌شوند.
          </p>
          <div className="flex justify-end gap-2 mt-1">
            <button className="btn btn-ghost" onClick={() => setDeleteCategory(null)}>لغو</button>
            <button className="btn btn-gold" disabled={!deleteCategoryTargets.length || !targetCategoryId} onClick={reassignAndDeleteCategory}>
              انتقال همه و حذف
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
