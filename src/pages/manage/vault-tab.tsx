import { useEffect, useState } from "react";
import { Copy, Eye, EyeOff, Lock, Plus } from "lucide-react";
import { useStore, type VaultEntry } from "../../lib/data";
import { copyText, uid, verifyPin } from "../../lib/utils";
import { DeleteBtn, EditBtn, Empty, Field, Modal, TInput, TSelect, useToast } from "../../ui";

export default function VaultTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const protectedByPin = !!(state.prefs.pinEnabled && state.prefs.pin);
  const [unlocked, setUnlocked] = useState(!protectedByPin);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<VaultEntry | null>(null);

  useEffect(() => {
    setUnlocked(!protectedByPin);
    setPinInput("");
    setPinError(false);
    setRevealed(new Set());
  }, [protectedByPin]);

  const unlock = async () => {
    const ok = await verifyPin(pinInput, state.prefs.pin);
    if (!ok) {
      setPinError(true);
      return toast("warn", "پین اشتباه است.");
    }
    setUnlocked(true);
    setPinInput("");
    setPinError(false);
  };

  const ensureUnlocked = () => {
    if (!protectedByPin || unlocked) return true;
    toast("warn", "ابتدا گاوصندوق را باز کنید.");
    return false;
  };

  const maskValue = (entry: VaultEntry) => {
    const digits = entry.value.replace(/[^0-9۰-۹٠-٩]/g, "");
    if (digits.length <= 4) return "•".repeat(Math.max(4, digits.length));
    return `•••• •••• •••• ${digits.slice(-4)}`;
  };

  const kindLabels: Record<VaultEntry["kind"], string> = {
    card: "کارت بانکی", sheba: "شبا", id: "شناسه/کارت ملی", other: "سفارشی",
  };

  const copyEntry = async (entry: VaultEntry) => {
    if (!ensureUnlocked()) return;
    const copied = await copyText(entry.value);
    toast(copied ? "ok" : "err", copied ? `«${entry.label}» کپی شد.` : "کپی متن انجام نشد.");
  };

  const toggleReveal = (entry: VaultEntry) => {
    if (!ensureUnlocked()) return;
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(entry.id)) next.delete(entry.id);
      else next.add(entry.id);
      return next;
    });
  };

  return (
    <div className="grid gap-4">
      {protectedByPin && !unlocked ? (
        <div className="card p-5 grid gap-3.5 rise-in">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5" style={{ color: "var(--fp-accent)" }} />
            <h2 className="text-[14px] font-black">گاو صندوق قفل شده است</h2>
          </div>
          <p className="text-[11.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
            برای دیدن یا کپی اطلاعات ضروری، پین برنامه را وارد کنید.
          </p>
          <TInput type="password" inputMode="numeric" value={pinInput} onChange={(event) => { setPinInput(event.target.value); setPinError(false); }}
            onKeyDown={(event) => { if (event.key === "Enter") void unlock(); }} placeholder="پین برنامه" />
          {pinError && <p className="text-[11.5px] font-bold" style={{ color: "var(--fp-coral)" }}>پین اشتباه است.</p>}
          <div className="flex justify-end">
            <button className="btn btn-gold" onClick={() => void unlock()}><Lock className="w-4 h-4" /> باز کردن</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {protectedByPin && <button className="btn btn-ghost btn-sm" onClick={() => { setUnlocked(false); setRevealed(new Set()); }}><Lock className="w-3.5 h-3.5" /> قفل گاوصندوق</button>}
            <button className="btn btn-gold btn-sm" onClick={() => setForm({ id: uid(), label: "", value: "", kind: "card" })}>
              <Plus className="w-4 h-4" /> اطلاعات جدید
            </button>
          </div>

          {state.vault.length === 0 ? (
            <div className="card p-5"><Empty text="اطلاعات ضروری ثبت نشده." /></div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {state.vault.map((entry) => {
                const isRevealed = revealed.has(entry.id);
                return (
                  <div key={entry.id} className="card p-4 rise-in">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-black truncate">{entry.label}</p>
                        <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>{kindLabels[entry.kind]}</p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <EditBtn onClick={() => setForm({ ...entry })} />
                        <DeleteBtn onClick={() => { trashItem("vault", entry.id, entry.label); toast("warn", "اطلاعات ضروری حذف شد."); }} />
                      </div>
                    </div>
                    {entry.note && <p className="text-[10.5px] font-bold mt-2 break-words [overflow-wrap:anywhere]" style={{ color: "var(--fp-text3)" }}>{entry.note}</p>}
                    <div className="flex items-center gap-2 mt-3">
                      <p className="flex-1 min-w-0 text-[13px] font-black tabular break-all" style={{ direction: "ltr", textAlign: "right" }}>
                        {isRevealed ? entry.value : maskValue(entry)}
                      </p>
                      <button type="button" className="icon-btn !w-9 !h-9 shrink-0" title={isRevealed ? "پنهان کردن" : "نمایش"}
                        onClick={() => toggleReveal(entry)}>
                        {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      <button type="button" className="btn btn-mint btn-sm shrink-0" onClick={() => void copyEntry(entry)}>
                        <Copy className="w-3.5 h-3.5" /> کپی
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {form && (
            <Modal open onClose={() => setForm(null)} title={state.vault.some((entry) => entry.id === form.id) ? "ویرایش اطلاعات" : "اطلاعات ضروری جدید"}>
              <div className="grid gap-3.5">
                <Field label="عنوان"><TInput value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="مثلاً: کارت بانک سامان" /></Field>
                <Field label="نوع">
                  <TSelect value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as VaultEntry["kind"] })}>
                    <option value="card">کارت بانکی</option><option value="sheba">شبا</option><option value="id">شناسه/کارت ملی</option><option value="other">سفارشی</option>
                  </TSelect>
                </Field>
                <Field label="مقدار"><TInput value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} dir="ltr" placeholder="شماره کارت، شناسه یا متن" /></Field>
                <Field label="یادداشت (اختیاری)"><TInput value={form.note ?? ""} onChange={(event) => setForm({ ...form, note: event.target.value })} /></Field>
                <div className="flex justify-end gap-2 mt-1">
                  <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
                  <button className="btn btn-gold" onClick={() => {
                    const label = form.label.trim();
                    const value = form.value.trim();
                    if (!label || !value) return toast("warn", "عنوان و مقدار را وارد کنید.");
                    mutate((d) => {
                      const existing = d.vault.find((entry) => entry.id === form.id);
                      if (existing) Object.assign(existing, { label, value, kind: form.kind, note: form.note?.trim() || undefined });
                      else d.vault.push({ ...form, label, value, note: form.note?.trim() || undefined });
                    }, existingVaultLabel(state, form.id) ? "اطلاعات ضروری ویرایش شد" : "اطلاعات ضروری ثبت شد");
                    toast("ok", "اطلاعات ضروری ذخیره شد.");
                    setForm(null);
                  }}><Plus className="w-4 h-4" /> ذخیره</button>
                </div>
              </div>
            </Modal>
          )}
        </>
      )}
    </div>
  );
}

const existingVaultLabel = (state: { vault: VaultEntry[] }, id: string) =>
  state.vault.some((entry) => entry.id === id);
