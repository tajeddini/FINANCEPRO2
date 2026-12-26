import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { getReferences, trashInDraft, useStore } from "../../lib/data";
import { faDate, faMoney, faNum, todayISO, uid } from "../../lib/utils";
import { AmountInput, CatGlyph, DeleteBtn, EditBtn, Field, JalaliPicker, Modal, TInput, TSelect, useToast } from "../../ui";
import { referenceSummary } from "./reference-summary";

type ReassignmentDialog =
  | { kind: "entity"; id: string; label: string }
  | { kind: "orphans" };
export default function AccountsTab({ orphanReassignRequest }: { orphanReassignRequest: number }) {
  const { state, mutate, trashItem, orphanCount } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; name: string; type: string; initial: string; color: string; smsIdentifier: string } | null>(null);
  const [transferForm, setTransferForm] = useState<{ from: string; to: string; amount: string; date: string; note: string } | null>(null);
  const [reassignment, setReassignment] = useState<ReassignmentDialog | null>(null);
  const [targetId, setTargetId] = useState("");
  const lastOrphanRequestRef = useRef(0);
  const fmtSignedMoney = (n: number) => `${n < 0 ? "−" : ""}${faMoney(n)}`;

  useEffect(() => {
    if (!orphanReassignRequest || lastOrphanRequestRef.current === orphanReassignRequest) return;
    lastOrphanRequestRef.current = orphanReassignRequest;
    setReassignment({ kind: "orphans" });
    setTargetId(state.accounts[0]?.id ?? "");
  }, [orphanReassignRequest, state.accounts]);

  const openDelete = (id: string, label: string) => {
    if (state.accounts.length <= 1) {
      toast("warn", "آخرین حساب را نمی‌توان حذف کرد.");
      return;
    }
    const refs = getReferences(state, "accounts", id);
    if (!Object.values(refs).some((count) => count > 0)) {
      trashItem("accounts", id, label);
      toast("warn", "حساب حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است.");
      return;
    }
    const targets = state.accounts.filter((item) => item.id !== id);
    setReassignment({ kind: "entity", id, label });
    setTargetId(targets[0]?.id ?? "");
  };

  const reassignAndDelete = () => {
    if (!reassignment || !targetId) return;
    if (reassignment.kind === "orphans") {
      if (!state.accounts.some((account) => account.id === targetId)) return;
      const at = Date.now();
      mutate((d) => {
        const accountIds = new Set(d.accounts.map((account) => account.id));
        for (const transaction of d.transactions) {
          if (!accountIds.has(transaction.accountId)) {
            transaction.accountId = targetId;
            transaction.updatedAt = at;
          }
        }
        for (const transfer of d.transfers) {
          if (!accountIds.has(transfer.from)) transfer.from = targetId;
          if (!accountIds.has(transfer.to)) transfer.to = targetId;
        }
      }, "تراکنش‌ها و انتقال‌های یتیم به حساب موجود منتقل شدند");
      toast("ok", "تراکنش‌ها و انتقال‌های بدون حساب به حساب انتخاب‌شده منتقل شدند.");
      setReassignment(null);
      return;
    }

    const { id, label } = reassignment;
    const targetExists = state.accounts.some((account) => account.id === targetId && account.id !== id);
    if (!targetExists) return;
    const at = Date.now();
    mutate((d) => {
      const source = d.accounts.find((account) => account.id === id);
      const target = d.accounts.find((account) => account.id === targetId);
      if (!source || !target) return;
      target.initial += source.initial;
      source.initial = 0;
      for (const transaction of d.transactions) {
        if (transaction.accountId === id) {
          transaction.accountId = targetId;
          transaction.updatedAt = at;
        }
      }
      for (const transfer of d.transfers) {
        if (transfer.from === id) transfer.from = targetId;
        if (transfer.to === id) transfer.to = targetId;
      }
      for (const installment of d.installments) if (installment.accountId === id) installment.accountId = targetId;
      for (const recurring of d.recurring) if (recurring.accountId === id) recurring.accountId = targetId;
      trashInDraft(d, "accounts", id, label);
    }, `ارجاع‌های «${label}» به مورد دیگری منتقل و حذف شد`);
    toast("ok", "موارد وابسته منتقل شد و مورد قبلی به سطل زباله رفت.");
    setReassignment(null);
  };

  const targetOptions = reassignment?.kind === "orphans"
    ? state.accounts.map((account) => ({ id: account.id, label: account.name }))
    : reassignment
      ? state.accounts.filter((account) => account.id !== reassignment.id).map((account) => ({ id: account.id, label: account.name }))
      : [];

  const referenceDescription = reassignment?.kind === "entity"
    ? referenceSummary(getReferences(state, "accounts", reassignment.id))
    : "";
  return (
    <div className="grid gap-3">
      {orphanCount > 0 && (
        <div role="alert" className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: "color-mix(in srgb, var(--fp-coral) 50%, transparent)", background: "color-mix(in srgb, var(--fp-coral) 7%, var(--fp-bg))" }}>
          <p className="text-[12px] font-bold leading-6">
            {faNum(orphanCount)} تراکنش یا انتقال به حسابی که حذف شده متصل است.
          </p>
          <button className="btn btn-ghost btn-sm" onClick={() => {
            setReassignment({ kind: "orphans" });
            setTargetId(state.accounts[0]?.id ?? "");
          }}>انتقال به حساب موجود</button>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn btn-ghost btn-sm" disabled={state.accounts.length < 2} onClick={() => setTransferForm({
          from: state.accounts[0]?.id ?? "", to: state.accounts[1]?.id ?? "", amount: "", date: todayISO(), note: "",
        })}>انتقال بین حساب‌ها</button>
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ name: "", type: "کارت بانکی", initial: "0", color: "#57d9a3", smsIdentifier: "" })}><Plus className="w-4 h-4" strokeWidth={3} /> حساب جدید</button>
      </div>
      {state.accounts.map((a) => (
        <div key={a.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
          <CatGlyph icon="wallet" color={a.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
          <div className="flex-1 min-w-0 basis-40">
            <p className="text-[13px] font-black truncate">{a.name}</p>
            <p className="text-[10.5px] font-bold truncate" style={{ color: "var(--fp-text3)" }}>{a.type} · موجودی اولیه {fmtSignedMoney(a.initial)}</p>
          </div>
          <p className="text-[13px] font-black tabular shrink-0 whitespace-nowrap" style={{ color: a.balance < 0 ? "var(--fp-coral)" : "var(--fp-mint)" }}>{fmtSignedMoney(a.balance)}</p>
          <span className="flex gap-1.5 shrink-0">
            <EditBtn onClick={() => setForm({ id: a.id, name: a.name, type: a.type, initial: String(a.initial), color: a.color, smsIdentifier: a.smsIdentifier ?? "" })} />
            <DeleteBtn onClick={() => openDelete(a.id, a.name)} />
          </span>
        </div>
      ))}
      <div className="grid gap-2">
        <h2 className="text-[13px] font-black">انتقال‌های اخیر</h2>
        {state.transfers.length === 0 ? (
          <div className="card"><p className="p-4 text-[11px] font-bold" style={{ color: "var(--fp-text3)" }}>هنوز انتقالی ثبت نشده است.</p></div>
        ) : (
          [...state.transfers].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((transfer) => {
            const from = state.accounts.find((account) => account.id === transfer.from)?.name ?? "حساب حذف‌شده";
            const to = state.accounts.find((account) => account.id === transfer.to)?.name ?? "حساب حذف‌شده";
            return (
              <div key={transfer.id} className="card p-3.5 flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-black truncate">از {from} به {to}</p>
                  <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>
                    {faDate(transfer.date)}{transfer.note ? ` · ${transfer.note}` : ""}
                  </p>
                </div>
                <span className="text-[12px] font-black tabular whitespace-nowrap" style={{ color: "var(--fp-accent)" }}>{faMoney(transfer.amount)}</span>
                <DeleteBtn onClick={() => {
                  trashItem("transfers", transfer.id, transfer.note || `${from} به ${to}`);
                  toast("warn", "انتقال حذف شد — موجودی حساب‌ها به‌روز شد.");
                }} />
              </div>
            );
          })
        )}
      </div>
      {transferForm && (
        <Modal open onClose={() => setTransferForm(null)} title="انتقال بین حساب‌ها">
          <div className="grid gap-3.5">
            <Field label="از حساب">
              <TSelect value={transferForm.from} onChange={(event) => {
                const from = event.target.value;
                setTransferForm({ ...transferForm, from, to: from === transferForm.to ? state.accounts.find((account) => account.id !== from)?.id ?? "" : transferForm.to });
              }}>
                {state.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </TSelect>
            </Field>
            <Field label="به حساب">
              <TSelect value={transferForm.to} onChange={(event) => setTransferForm({ ...transferForm, to: event.target.value })}>
                {state.accounts.filter((account) => account.id !== transferForm.from).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </TSelect>
            </Field>
            <Field label="مبلغ (تومان)"><AmountInput value={transferForm.amount} onChange={(amount) => setTransferForm({ ...transferForm, amount })} /></Field>
            <Field label="تاریخ"><JalaliPicker value={transferForm.date} onChange={(date) => setTransferForm({ ...transferForm, date })} /></Field>
            <Field label="یادداشت (اختیاری)"><TInput value={transferForm.note} onChange={(event) => setTransferForm({ ...transferForm, note: event.target.value })} /></Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setTransferForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                const amount = Number(transferForm.amount) || 0;
                if (!state.accounts.some((account) => account.id === transferForm.from)) return toast("warn", "حساب مبدأ را انتخاب کنید.");
                if (!state.accounts.some((account) => account.id === transferForm.to) || transferForm.to === transferForm.from) return toast("warn", "حساب مقصد باید با مبدأ متفاوت باشد.");
                if (amount <= 0) return toast("warn", "مبلغ انتقال باید بزرگ‌تر از صفر باشد.");
                mutate((draft) => {
                  draft.transfers.push({
                    id: uid(), from: transferForm.from, to: transferForm.to, amount,
                    date: transferForm.date, note: transferForm.note.trim() || undefined,
                  });
                }, "انتقال بین حساب‌ها ثبت شد");
                toast("ok", "انتقال ثبت شد و موجودی حساب‌ها به‌روز شد.");
                setTransferForm(null);
              }}>ثبت انتقال</button>
            </div>
          </div>
        </Modal>
      )}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "ویرایش حساب" : "حساب جدید"}>
          <div className="grid gap-3.5">
            <Field label="نام حساب"><TInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثلاً: بانک ملت" /></Field>
            <Field label="۴ رقم آخر کارت یا شناسهٔ پیامکی (اختیاری)">
              <TInput dir="ltr" value={form.smsIdentifier} onChange={(event) => setForm({ ...form, smsIdentifier: event.target.value })} placeholder="مثلاً ۱۲۳۴ یا 83008" />
            </Field>
            <Field label="نوع">
              <TSelect value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {["کارت بانکی", "نقدی", "سرمایه‌گذاری", "ارز دیجیتال"].map((t) => <option key={t} value={t}>{t}</option>)}
              </TSelect>
            </Field>
            <Field label="موجودی اولیه (تومان)"><AmountInput value={form.initial} onChange={(v) => setForm({ ...form, initial: v })} /></Field>
            <Field label="رنگ">
              <div className="flex gap-2">
                {["#57d9a3", "#5ec8de", "#e8b04b", "#f28fc0", "#8f7ae8"].map((c) => (
                  <button key={c} onClick={() => setForm({ ...form, color: c })} className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{ background: c, outline: form.color === c ? "2.5px solid var(--fp-text)" : "none", outlineOffset: 2 }} />
                ))}
              </div>
            </Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                if (!form.name.trim()) return toast("warn", "نام حساب را بنویسید.");
                if (form.id) {
                  mutate((d) => {
                    const a = d.accounts.find((x) => x.id === form.id);
                    if (a) Object.assign(a, {
                      name: form.name.trim(), type: form.type, initial: Number(form.initial) || 0, color: form.color,
                      smsIdentifier: form.smsIdentifier.trim() || undefined,
                    });
                  }, `حساب «${form.name.trim()}» ویرایش شد`);
                } else {
                  mutate((d) => {
                    d.accounts.push({
                      id: uid(), name: form.name.trim(), type: form.type, initial: Number(form.initial) || 0,
                      color: form.color, balance: 0, smsIdentifier: form.smsIdentifier.trim() || undefined,
                    });
                  }, `حساب «${form.name.trim()}» ساخته شد`);
                }
                toast("ok", "ذخیره شد."); setForm(null);
              }}>ذخیره</button>
            </div>
          </div>
        </Modal>
      )}
      <Modal
        open={!!reassignment}
        onClose={() => setReassignment(null)}
        title={reassignment?.kind === "orphans" ? "انتقال موارد بدون حساب" : "انتقال موارد وابسته"}
      >
        <div className="grid gap-3.5">
          {reassignment?.kind === "entity" && (
            <>
              <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text2)" }}>
                «{reassignment.label}» این موارد را دارد: {referenceDescription}. همه به مورد انتخاب‌شده منتقل می‌شوند و سپس مورد قبلی حذف می‌شود.
              </p>
              <p role="alert" className="text-[11px] font-bold leading-5" style={{ color: "var(--fp-coral)" }}>
                موجودی اولیهٔ این حساب به حساب مقصد اضافه می‌شود و با بازگردانی حساب حذف‌شده از سطل زباله، این ادغام خودکار برگردانده نمی‌شود.
              </p>
            </>
          )}
          {reassignment?.kind === "orphans" && (
            <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text2)" }}>
              {faNum(orphanCount)} تراکنش یا انتقال به حساب حذف‌شده ارجاع دارد. آن‌ها به حساب انتخاب‌شده منتقل می‌شوند.
            </p>
          )}
          {targetOptions.length ? (
            <Field label="حساب مقصد">
              <TSelect value={targetId} onChange={(event) => setTargetId(event.target.value)}>
                {targetOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </TSelect>
            </Field>
          ) : (
            <p role="alert" className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-coral)" }}>
              برای انتقال، ابتدا یک حساب دیگر بسازید.
            </p>
          )}
          <div className="flex justify-end gap-2 mt-1">
            <button className="btn btn-ghost" onClick={() => setReassignment(null)}>لغو</button>
            <button className="btn btn-gold" disabled={!targetOptions.length || !targetId} onClick={reassignAndDelete}>
              {reassignment?.kind === "orphans" ? "انتقال" : "انتقال همه و حذف"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
