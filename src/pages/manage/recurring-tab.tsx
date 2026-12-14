import { Repeat } from "lucide-react";
import { useStore } from "../../lib/data";
import { faMoney, faNum } from "../../lib/utils";
import { CatGlyph, DeleteBtn, Empty, useToast } from "../../ui";

export default function RecurringTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  return (
    <div className="grid gap-3">
      {state.recurring.length === 0 && <div className="card p-5"><Empty text="تراکنش دوره‌ای تعریف نشده." /></div>}
      {state.recurring.map((r) => {
        const cat = state.categories.find((c) => c.id === r.categoryId);
        return (
          <div key={r.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
            <CatGlyph icon={cat?.icon} color={cat?.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
            <div className="flex-1 min-w-0 basis-40">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0"><Repeat className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--fp-accent)" }} /> <span className="truncate">{r.title}</span></p>
              <p className="text-[10.5px] font-bold tabular truncate" style={{ color: "var(--fp-text3)" }}>روز {faNum(r.dayOfMonth)} هر ماه · {faMoney(r.amount)} تومان</p>
            </div>
            <span className="shrink-0"><DeleteBtn onClick={() => { trashItem("recurring", r.id, r.title); toast("warn", "حذف شد."); }} /></span>
          </div>
        );
      })}
    </div>
  );
}
