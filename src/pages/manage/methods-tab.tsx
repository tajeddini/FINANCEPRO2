import { useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { useStore } from "../../lib/data";
import { uid } from "../../lib/utils";
import { DeleteBtn, TInput, useToast } from "../../ui";

export default function MethodsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [name, setName] = useState("");
  return (
    <div className="grid gap-3">
      <div className="card p-4 flex gap-2 rise-in">
        <TInput value={name} onChange={(e) => setName(e.target.value)} placeholder="روش پرداخت جدید — مثلاً: شبا" />
        <button className="btn btn-gold btn-sm" onClick={() => {
          if (!name.trim()) return;
          mutate((d) => { d.payment_methods.push({ id: uid(), name: name.trim() }); }, `روش «${name.trim()}» اضافه شد`);
          setName(""); toast("ok", "اضافه شد.");
        }}><Plus className="w-4 h-4" strokeWidth={3} /> افزودن</button>
      </div>
      {state.payment_methods.map((m) => (
        <div key={m.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
          <Wallet className="w-5 h-5 shrink-0" style={{ color: "var(--fp-accent)" }} />
          <p className="flex-1 min-w-0 basis-32 text-[13px] font-black truncate">{m.name}</p>
          <span className="shrink-0"><DeleteBtn onClick={() => { trashItem("payment_methods", m.id, m.name); toast("warn", "حذف شد."); }} /></span>
        </div>
      ))}
    </div>
  );
}
