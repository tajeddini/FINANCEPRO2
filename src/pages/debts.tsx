/* ---------- صفحهٔ بدهی‌ها و اقساط ---------- */
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpLeft, Banknote, Check, Plus, QrCode, Repeat, Scale } from "lucide-react";
import { accById, buildSchedule, useStore, type ID, type Installment } from "../lib/data";
import { calcEMI, faDate, faMoney, faNum, jalaliShort, todayISO, toEnDigits, uid } from "../lib/utils";
import { AmountInput, Bar, DeleteBtn, EditBtn, Empty, Field, JalaliPicker, Modal, TInput, TSelect, useToast } from "../ui";
import { Head } from "./shared";

function sortByNewestRegistration<T extends object>(items: T[]): T[] {
  return items
    .map((item, idx) => {
      const raw = "createdAt" in item ? item.createdAt : undefined;
      const ts = typeof raw === "number" ? raw : typeof raw === "string" ? Date.parse(raw) || 0 : 0;
      return { item, idx, ts };
    })
    .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
    .map(({ item }) => item);
}

export default function DebtsPage() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<"debt" | "credit" | "custody" | "inst" | "split">("debt");
  const [adding, setAdding] = useState(false);
  const [payFor, setPayFor] = useState<{ id: string; person: string; remaining: number; kind: "debt" | "credit" } | null>(null);
  const [payAmt, setPayAmt] = useState("");
  const [payAcc, setPayAcc] = useState("");
  const [editDebt, setEditDebt] = useState<{ id: string; kind: "debt" | "credit" | "custody"; person: string; amount: number; paid: number; due?: string; note?: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [instForm, setInstForm] = useState<null | { id?: string; title: string; total: string; months: string; amountPerMonth: string; start: string; accountId: string; categoryId: string }>(null);
  const [payInst, setPayInst] = useState<{ inst: Installment; idx: number } | null>(null);
  const [payInstAmt, setPayInstAmt] = useState("");
  const [payInstAcc, setPayInstAcc] = useState("");
  const [loan, setLoan] = useState({ p: "10000000", r: "18", n: "12" });
  const [splitForm, setSplitForm] = useState<{ title: string; total: string; people: string; shares: string } | null>(null);

  const emi = useMemo(() => calcEMI(Number(loan.p) || 0, Number(loan.r) || 0, Number(loan.n) || 0), [loan]);

  const today = todayISO();
  const list = tab === "inst" ? [] : sortByNewestRegistration(state.debts.filter((d) => d.kind === tab));
  const sortedInstallments = sortByNewestRegistration(state.installments);
  const sortedSplits = sortByNewestRegistration(state.splits);

  const saveInst = () => {
    if (!instForm) return;
    const title = instForm.title.trim();
    const total = Number(instForm.total) || 0;
    const months = Math.max(1, Number(instForm.months) || 1);
    const apm = Math.round(Number(instForm.amountPerMonth) || 0);
    const existingInstallment = instForm.id
      ? state.installments.find((installment) => installment.id === instForm.id)
      : undefined;
    const reducedPaidCount = !!existingInstallment && existingInstallment.paidCount > months;
    const droppedPaidMonths = !!existingInstallment &&
      existingInstallment.schedule.some((month, index) => index >= months && !!month.paidAt);
    if (!title) return toast("warn", "عنوان قسط را بنویسید.");
    if (total <= 0) return toast("warn", "مبلغ کل باید بزرگ‌تر از صفر باشد.");
    if (apm <= 0) return toast("warn", "مبلغ هر قسط را خودت وارد کن.");
    if (state.accounts.length > 0 && !state.accounts.some((account) => account.id === instForm.accountId)) {
      return toast("warn", "یک حساب معتبر انتخاب کنید.");
    }
    const base = { title, total, months, amountPerMonth: apm, start: instForm.start, accountId: instForm.accountId, categoryId: instForm.categoryId || undefined };
    if (instForm.id) {
      mutate((d) => {
        const x = d.installments.find((y) => y.id === instForm.id);
        if (x) {
          const scheduleChanged =
            x.start !== base.start ||
            x.months !== base.months ||
            x.amountPerMonth !== base.amountPerMonth ||
            x.total !== base.total;
          const previousSchedule = x.schedule ?? [];
          Object.assign(x, base);
          if (scheduleChanged) {
            x.schedule = buildSchedule(base, 0).map((month, index) => ({
              ...month,
              paidAt: previousSchedule[index]?.paidAt,
              txId: previousSchedule[index]?.txId,
            }));
          }
          x.paidCount = x.schedule.filter((month) => !!month.paidAt).length;
        }
      }, `قسط «${title}» ویرایش شد`);
      toast("ok", "قسط ویرایش شد.");
      if (droppedPaidMonths) {
        toast("warn", "برخی از اقساط پرداخت‌شده خارج از تعداد ماه‌های جدید قرار گرفتند؛ تراکنش‌های آن‌ها در بخش تراکنش‌ها باقی می‌مانند.");
      } else if (reducedPaidCount) {
        toast("warn", "تعداد اقساط پرداخت‌شده به تعداد ماه‌های جدید محدود شد.");
      }
    } else {
      mutate((d) => {
        d.installments.push({ id: uid(), ...base, paidCount: 0, schedule: buildSchedule(base, 0), ...{ createdAt: Date.now() } });
      }, `قسط «${title}» ثبت شد`);
      toast("ok", "قسط ثبت شد.");
    }
    setInstForm(null);
  };

  const payMonth = (inst: Installment, idx: number, accountId?: ID, customAmount?: number) => {
    const accId = accountId ?? inst.accountId;
    const accName = accById(state, accId)?.name ?? "حساب";
    const scheduledMonth = inst.schedule?.[idx];
    if (!scheduledMonth || scheduledMonth.paidAt) return;
    const paidAmount = customAmount ?? scheduledMonth.amount;
    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      return toast("warn", "مبلغ پرداختی معتبر نیست.");
    }
    mutate((d) => {
      const x = d.installments.find((y) => y.id === inst.id);
      if (!x) return;
      const m = x.schedule?.[idx];
      if (!m || m.paidAt) return;
      m.amount = paidAmount;
      m.paidAt = Date.now();
      x.paidCount = x.schedule.filter((mm) => !!mm.paidAt).length;
      const catId = x.categoryId ?? d.categories.find((c) => c.name === "متفرقه")?.id ?? d.categories.find((c) => c.type === "expense")?.id ?? "";
      const acc = d.accounts.find((a) => a.id === accId);
      const method = acc && /کارت/.test(acc.type) ? "کارت" : "شبا";
      const txId = uid();
      m.txId = txId;
      d.transactions.unshift({
        id: txId, date: todayISO(), type: "expense",
        amount: paidAmount, title: `قسط ${faNum(idx + 1)} «${x.title}»`, categoryId: catId,
        accountId: accId, payMethod: method, createdAt: Date.now(), source: "app",
        linkedInstallmentId: x.id, linkedInstallmentIndex: idx,
      });
    }, `قسط ${faNum(idx + 1)} «${inst.title}» پرداخت شد`);
    toast("ok", `قسط ${faNum(idx + 1)} از «${accName}» پرداخت و به‌عنوان تراکنش ثبت شد.`);
  };

  const saveSplit = () => {
    if (!splitForm) return;
    const title = splitForm.title.trim();
    const total = Number(splitForm.total) || 0;
    const people = splitForm.people.split(/[,،\n]/).map((person) => person.trim()).filter(Boolean);
    if (!title) return toast("warn", "عنوان تقسیم را وارد کنید.");
    if (total <= 0) return toast("warn", "مبلغ کل باید بزرگ‌تر از صفر باشد.");
    if (people.length === 0) return toast("warn", "حداقل یک نفر را وارد کنید.");
    const uniquePeople = [...new Set(people)];
    const shareTokens = splitForm.shares.split(/[،,\n]/).map((share) => share.trim()).filter(Boolean);
    const manualShares: number[] = [];
    for (const token of shareTokens) {
      const normalized = toEnDigits(token.replace(/[٬\s]/g, ""));
      const share = Number(normalized);
      if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(share) || share < 0) {
        return toast("warn", "سهم‌ها باید عدد صحیحِ نامنفی باشند.");
      }
      manualShares.push(share);
    }
    let shares: number[];
    if (shareTokens.length > 0) {
      if (manualShares.length !== uniquePeople.length) return toast("warn", "تعداد سهم‌ها باید با تعداد افراد برابر باشد.");
      if (manualShares.reduce((sum, share) => sum + share, 0) !== total) return toast("warn", "جمع سهم‌ها باید برابر مبلغ کل باشد.");
      shares = manualShares;
    } else {
      const base = Math.floor(total / uniquePeople.length);
      shares = uniquePeople.map((_, index) => index === uniquePeople.length - 1 ? total - base * (uniquePeople.length - 1) : base);
    }
    const splitId = uid();
    mutate((d) => {
      const members = uniquePeople.map((name, index) => {
        const debtId = uid();
        d.debts.push({
          id: debtId, kind: "credit", person: name, amount: shares[index], paid: 0,
          note: `سهم از تقسیم «${title}»`,
          ...{ createdAt: Date.now() },
        });
        return { name, share: shares[index], debtId };
      });
      d.splits.push({ id: splitId, title, total, parts: uniquePeople.length, date: todayISO(), members, ...{ createdAt: Date.now() } });
    }, `تقسیم «${title}» ثبت شد`);
    toast("ok", "تقسیم دنگ ثبت شد و برای هر نفر طلب ساخته شد.");
    setSplitForm(null);
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <h1 className="font-display text-3xl md:text-4xl">بدهی‌ها و اقساط</h1>
        {tab !== "inst" && tab !== "split" && (
          <button className="btn btn-gold btn-sm" onClick={() => setAdding(true)}>
            <Plus className="w-4 h-4" strokeWidth={3} /> {tab === "debt" ? "بدهی جدید" : tab === "credit" ? "طلب جدید" : "ثبت امانت"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 rise-in" style={{ ["--d" as string]: "40ms" }}>
        {([
          ["debt", "بدهی‌ها"],
          ["credit", "طلب‌ها"],
          ["custody", "امانت‌ها"],
          ["inst", "اقساط"],
          ["split", "تقسیم دنگ"],
        ] as const).map(([k, label]) => (
          <button key={k} className={`chip ${tab === k ? "chip-on" : ""}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === "split" ? (
        <div className="grid gap-3">
          <div className="flex justify-end">
            <button className="btn btn-gold btn-sm" onClick={() => setSplitForm({ title: "", total: "", people: "", shares: "" })}>
              <Plus className="w-4 h-4" /> تقسیم جدید
            </button>
          </div>
          {state.splits.length === 0 && <div className="card p-5"><Empty text="تقسیم دنگی ثبت نشده." /></div>}
          {sortedSplits.map((split) => (
            <div key={split.id} className="card p-4 rise-in">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[14px] font-black">{split.title}</p>
                <p className="text-[13px] font-black tabular" style={{ color: "var(--fp-accent)" }}>{faMoney(split.total)} تومان</p>
              </div>
              <div className="grid gap-2 mt-3">
                {(split.members ?? []).map((member, index) => {
                  const debt = member.debtId ? state.debts.find((item) => item.id === member.debtId) : undefined;
                  const remaining = debt ? Math.max(0, debt.amount - debt.paid) : member.share;
                  return (
                    <div key={`${member.name}-${index}`} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2" style={{ background: "var(--fp-bg)" }}>
                      <span className="text-[12px] font-black">{member.name}</span>
                      <span className="text-[11.5px] font-black tabular" style={{ color: remaining <= 0 ? "var(--fp-mint)" : "var(--fp-coral)" }}>
                        {remaining <= 0 ? "تسویه شد" : `${faMoney(remaining)} از ${faMoney(member.share)} تومان`}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end mt-3">
                <DeleteBtn onClick={() => {
                  const hasLinkedDebts = (split.members ?? []).some((member) =>
                    member.debtId && state.debts.some((debt) => debt.id === member.debtId));
                  trashItem("splits", split.id, split.title);
                  toast("warn", hasLinkedDebts
                    ? "تقسیم دنگ حذف شد؛ طلب‌های ایجادشده در برگهٔ «طلب‌ها» باقی می‌مانند تا آنجا ویرایش یا حذف شوند."
                    : "تقسیم دنگ حذف شد.");
                }} />
              </div>
            </div>
          ))}
        </div>
      ) : tab !== "inst" ? (
        <div className="grid gap-3">
          {tab === "custody" && (
            <div className="card p-4 border rise-in" style={{ borderColor: "color-mix(in srgb, var(--fp-accent) 45%, transparent)", background: "color-mix(in srgb, var(--fp-accent) 7%, transparent)" }}>
              <p className="text-[13px] font-black">امانت‌های نزد من</p>
              <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text2)" }}>
                این مبالغ متعلق به دیگران است و در حساب شما نگه‌داری می‌شود؛ بدهی شخصی یا هزینهٔ شما نیست.
              </p>
            </div>
          )}
          {list.length === 0 && <div className="card rise-in"><Empty text={tab === "debt" ? "هیچ بدهی‌ای نداری — آفرین! 🎉" : tab === "credit" ? "طلبی ثبت نشده." : "امانتی ثبت نشده."} /></div>}
          {list.map((d) => {
            const remaining = Math.max(0, d.amount - d.paid);
            const isOverdue = d.kind !== "custody" && !!d.due && remaining > 0 && d.due < today;
            return (
              <div key={d.id} className="card p-4 rise-in" style={d.kind === "custody" ? { borderColor: "color-mix(in srgb, var(--fp-accent) 35%, var(--fp-border))" } : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-black flex items-center gap-2">
                      <span className="shrink-0">{d.kind === "debt" ? <ArrowUpLeft className="w-4 h-4" style={{ color: "var(--fp-coral)" }} /> : <ArrowDownRight className="w-4 h-4" style={{ color: d.kind === "custody" ? "var(--fp-accent)" : "var(--fp-mint)" }} />}</span>
                      <span className="truncate">{d.kind === "custody" ? `امانت متعلق به ${d.person}` : d.person}</span>
                    </p>
                    {d.kind === "custody" && <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-accent)" }}>وجه متعلق به دیگری · نزد شما نگه‌داری می‌شود</p>}
                    {d.note && <p className="min-w-0 text-[10.5px] font-bold mt-0.5 break-words [overflow-wrap:anywhere]" style={{ color: "var(--fp-text3)" }}>{d.note}</p>}
                    {d.linkedTransactionId && <p className="text-[10px] font-black mt-0.5" style={{ color: "var(--fp-accent)" }}>طلب امانی · ثبت خودکار تراکنش هنگام دریافت</p>}
                    {d.due && d.kind !== "custody" && (
                      <p className="text-[10.5px] font-bold mt-0.5" style={{ color: isOverdue ? "var(--fp-coral)" : "var(--fp-text3)" }}>
                        {isOverdue ? `سررسید گذشته (${faDate(d.due)})` : `سررسید: ${faDate(d.due)}`}
                      </p>
                    )}
                  </div>
                  <div className="text-end shrink-0">
                    <p className="text-[14px] font-black tabular whitespace-nowrap" style={{ color: d.kind === "debt" ? "var(--fp-coral)" : d.kind === "custody" ? "var(--fp-accent)" : "var(--fp-mint)" }}>
                      {faMoney(remaining)} <span className="text-[10px]" style={{ color: "var(--fp-text3)" }}>{d.kind === "custody" ? "امانت باقی‌مانده از" : "از"} {faMoney(d.amount)}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-1.5 justify-end">
                      {d.kind !== "custody" && <button className="btn btn-mint btn-sm" disabled={remaining <= 0}
                        onClick={() => { setPayFor({ id: d.id, person: d.person, remaining, kind: d.kind === "debt" ? "debt" : "credit" }); setPayAmt(""); setPayAcc(state.accounts[0]?.id ?? ""); }}>
                        {d.kind === "debt" ? "پرداخت" : "دریافت"}
                      </button>}
                      {d.kind === "credit" && remaining > 0 && (
                        <button className="btn btn-ghost btn-sm" onClick={() => setQr(d.person)} title="QR درخواست وجه"><QrCode className="w-4 h-4" /></button>
                      )}
                      <EditBtn onClick={() => setEditDebt({ id: d.id, kind: d.kind, person: d.person, amount: d.amount, paid: d.paid, due: d.due, note: d.note })} />
                      <DeleteBtn onClick={() => {
                        const hasLinkedTransactions = !!d.linkedTransactionId || state.transactions.some((transaction) => transaction.linkedDebtId === d.id);
                        trashItem("debts", d.id, `${d.kind === "debt" ? "بدهی" : d.kind === "credit" ? "طلب" : "امانت"} ${d.person}`);
                        toast("warn", hasLinkedTransactions
                          ? "حذف شد؛ تراکنش‌های مرتبط در بخش تراکنش‌ها باقی می‌مانند تا موجودی حساب دقیق بماند."
                          : "حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است.");
                      }} />
                    </div>
                  </div>
                </div>
                <div className="mt-3"><Bar pct={d.amount ? (d.paid / d.amount) * 100 : 0} color={d.kind === "debt" ? "var(--fp-coral)" : d.kind === "custody" ? "var(--fp-accent)" : "var(--fp-mint)"} /></div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="flex justify-end">
            <button className="btn btn-gold btn-sm" onClick={() => setInstForm({ title: "", total: "", months: "12", amountPerMonth: "", start: todayISO(), accountId: state.accounts[0]?.id ?? "", categoryId: "" })}>
              <Plus className="w-4 h-4" strokeWidth={3} /> قسط جدید
            </button>
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="grid gap-3 content-start">
              {sortedInstallments.length === 0 && <div className="card p-5"><Empty text="هیچ قسطی ثبت نشده." /></div>}
              {sortedInstallments.map((x) => {
                const pct = x.months > 0 ? (x.paidCount / x.months) * 100 : 0;
                return (
                  <div key={x.id} className="card p-4 rise-in">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <p className="text-[14px] font-black flex items-center gap-2 min-w-0"><Repeat className="w-4 h-4 shrink-0" style={{ color: "var(--fp-accent)" }} /> <span className="truncate">{x.title}</span></p>
                      <div className="flex gap-1.5 shrink-0">
                        <EditBtn onClick={() => setInstForm({ id: x.id, title: x.title, total: String(x.total), months: String(x.months), amountPerMonth: String(x.amountPerMonth), start: x.start, accountId: x.accountId, categoryId: x.categoryId ?? "" })} />
                        <DeleteBtn onClick={() => {
                          const hasLinkedTransactions = x.schedule.some((month) => !!month.txId) ||
                            state.transactions.some((transaction) => transaction.linkedInstallmentId === x.id);
                          trashItem("installments", x.id, x.title);
                          toast("warn", hasLinkedTransactions
                            ? "قسط حذف شد؛ تراکنش‌های پرداخت آن در بخش تراکنش‌ها باقی می‌مانند و موجودی حساب را حفظ می‌کنند."
                            : "حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است.");
                        }} />
                      </div>
                    </div>
                    <div className="flex justify-between text-[11.5px] font-bold mb-1.5">
                      <span style={{ color: "var(--fp-text2)" }}>قسط {faNum(x.paidCount)} از {faNum(x.months)} · ماهی {faMoney(x.amountPerMonth)}</span>
                      <span style={{ color: "var(--fp-accent)" }}>٪{faNum(Math.round(pct))}</span>
                    </div>
                    <Bar pct={pct} color="var(--fp-accent)" />
                    <div className="grid gap-1.5 mt-3 max-h-48 overflow-y-auto">
                      {x.schedule?.map((m, idx) => (
                        <div key={idx} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5" style={{ background: "var(--fp-bg)" }}>
                          <span className="text-[10.5px] font-bold shrink-0 whitespace-nowrap flex items-center gap-1" style={{ color: m.paidAt ? "var(--fp-mint)" : "var(--fp-text3)" }}>
                            {m.paidAt && <Check className="w-3.5 h-3.5" />} قسط {faNum(idx + 1)}
                          </span>
                          <span className="text-[10.5px] font-bold flex-1 min-w-0 truncate" style={{ color: !m.paidAt && m.due < today ? "var(--fp-coral)" : "var(--fp-text3)" }}>{jalaliShort(m.due)}</span>
                          {!m.paidAt && m.due < today && (
                            <span className="text-[9px] font-black shrink-0 whitespace-nowrap" style={{ color: "var(--fp-coral)" }}>سررسید گذشته</span>
                          )}
                          <span className="text-[11px] font-black tabular shrink-0 whitespace-nowrap">{faMoney(m.amount)}</span>
                          {!m.paidAt && (
                            <button className="btn btn-mint btn-sm !py-0.5 !text-[10px] shrink-0" onClick={() => {
                              setPayInst({ inst: x, idx });
                              setPayInstAmt(String(m.amount));
                              setPayInstAcc(state.accounts.some((account) => account.id === x.accountId)
                                ? x.accountId
                                : (state.accounts[0]?.id ?? ""));
                            }}>پرداخت</button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="card p-5 rise-in h-fit" style={{ ["--d" as string]: "80ms" }}>
              <Head icon={<Scale className="w-4.5 h-4.5" />} title="ماشین‌حساب وام" />
              <div className="grid gap-3 mt-4">
                <Field label="مبلغ وام (تومان)"><AmountInput value={loan.p} onChange={(v) => setLoan({ ...loan, p: v })} /></Field>
                <Field label="سود سالانه (٪)"><TInput dir="ltr" value={loan.r} onChange={(e) => setLoan({ ...loan, r: toEnDigitsLocal(e.target.value) })} /></Field>
                <Field label="تعداد ماه"><TInput dir="ltr" value={loan.n} onChange={(e) => setLoan({ ...loan, n: toEnDigitsLocal(e.target.value) })} /></Field>
              </div>
              <div className="rounded-xl p-4 mt-4 border" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                <div className="flex justify-between gap-2 text-[12.5px] font-black"><span>قسط ماهانه</span><span className="tabular whitespace-nowrap" style={{ color: "var(--fp-accent)" }}>{faMoney(emi.monthly)}</span></div>
                <div className="flex justify-between gap-2 text-[11.5px] font-bold mt-2" style={{ color: "var(--fp-text2)" }}><span>جمع بازپرداخت</span><span className="tabular whitespace-nowrap">{faMoney(emi.total)}</span></div>
                <div className="flex justify-between gap-2 text-[11.5px] font-bold mt-1.5" style={{ color: "var(--fp-text2)" }}><span>سود پرداختی</span><span className="tabular whitespace-nowrap" style={{ color: "var(--fp-coral)" }}>{faMoney(emi.interest)}</span></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {adding && tab !== "inst" && tab !== "split" && (
        <AddDebtForm kind={tab} onDone={() => setAdding(false)} />
      )}

      {splitForm && (
        <Modal open onClose={() => setSplitForm(null)} title="تقسیم دنگ جدید">
          <div className="grid gap-3.5">
            <p className="text-[11px] font-bold leading-5" style={{ color: "var(--fp-text3)" }}>
              این کار فقط طلب هر نفر را ثبت می‌کند و برای صورت‌حساب اصلی به‌طور خودکار تراکنش هزینه نمی‌سازد.
            </p>
            <Field label="عنوان"><TInput value={splitForm.title} onChange={(event) => setSplitForm({ ...splitForm, title: event.target.value })} placeholder="مثلاً: شام جمعی" /></Field>
            <Field label="مبلغ کل (تومان)"><AmountInput value={splitForm.total} onChange={(value) => setSplitForm({ ...splitForm, total: value })} /></Field>
            <Field label="نام افراد (هر نفر در سطر یا جدا با کاما)">
              <TInput value={splitForm.people} onChange={(event) => setSplitForm({ ...splitForm, people: event.target.value })} placeholder="علی، مریم، رضا" />
            </Field>
            <Field label="سهم‌ها به‌صورت دستی (اختیاری، جدا با کاما)">
              <TInput dir="ltr" value={splitForm.shares} onChange={(event) => setSplitForm({ ...splitForm, shares: event.target.value })} placeholder="خالی بگذار تا به‌طور مساوی تقسیم شود" />
            </Field>
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setSplitForm(null)}>انصراف</button>
              <button className="btn btn-mint" onClick={saveSplit}>ثبت تقسیم</button>
            </div>
          </div>
        </Modal>
      )}

      <Modal open={!!payFor} onClose={() => setPayFor(null)} title={`${payFor?.kind === "debt" ? "پرداخت به" : "دریافت از"} ${payFor?.person ?? ""}`}>
        <Field label={`مبلغ (تومان) — باقی‌مانده: ${faMoney(payFor?.remaining ?? 0)}`}>
          <AmountInput value={payAmt} onChange={setPayAmt} />
        </Field>
        {state.accounts.length > 0 && (
          <div className="mt-3">
            <Field label={payFor?.kind === "debt" ? "پرداخت از حساب" : "دریافت به حساب"}>
              <TSelect value={payAcc} onChange={(e) => setPayAcc(e.target.value)}>
                {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </TSelect>
            </Field>
          </div>
        )}
        <p className="mt-3 text-[11px] font-bold leading-5" style={{ color: "var(--fp-text3)" }}>
          تسویهٔ بدهی یا طلب موجودی حساب را به‌روز می‌کند، اما به‌عنوان درآمد یا هزینهٔ جدید شمرده نمی‌شود.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button className="btn btn-ghost" onClick={() => setPayFor(null)}>انصراف</button>
          <button className="btn btn-mint" onClick={() => {
            const rawAmount = Number(payAmt) || 0;
            if (rawAmount <= 0) return toast("warn", "مبلغ معتبر نیست.");
            if (!payFor) return;
            if (rawAmount > payFor.remaining) return toast("warn", "مبلغ واردشده از باقی‌مانده بیشتر است.");
            const v = rawAmount;
            const targetAccountId = payAcc || state.accounts[0]?.id;
            if (!targetAccountId) return toast("warn", "لطفاً ابتدا یک حساب بسازید.");
            const isDebt = payFor.kind === "debt";
            mutate((d) => {
              const x = d.debts.find((y) => y.id === payFor.id);
              if (x) x.paid = Math.min(x.amount, x.paid + v);
              const cat = d.categories.find((c) => c.type === (isDebt ? "expense" : "income"));
              d.transactions.unshift({
                id: uid(), date: todayISO(),
                type: isDebt ? "expense" : "income", amount: v,
                title: isDebt ? `پرداخت بدهی به ${payFor?.person}` : `دریافت طلب از ${payFor?.person}`,
                note: isDebt ? "تسویهٔ بدهی" : "دریافت طلب",
                categoryId: cat?.id ?? "", accountId: targetAccountId,
                payMethod: "کارت", createdAt: Date.now(), source: "app",
                reimbursable: true,
                linkedDebtId: x?.id,
                isDebtSettlement: true,
              });
            }, isDebt ? `پرداخت ${faMoney(v)} به ${payFor?.person}` : `دریافت ${faMoney(v)} از ${payFor?.person}`);
            toast("ok", "ثبت شد و تراکنش آن در حساب نشست.");
            setPayFor(null); setPayAmt("");
          }}>ثبت</button>
        </div>
      </Modal>

      <Modal open={!!editDebt} onClose={() => setEditDebt(null)} title={editDebt?.kind === "debt" ? "ویرایش بدهی" : editDebt?.kind === "credit" ? "ویرایش طلب" : "ویرایش امانت"}>
        {editDebt && (
          <div className="grid gap-3.5">
            <Field label="شخص"><TInput value={editDebt.person} onChange={(e) => setEditDebt({ ...editDebt, person: e.target.value })} /></Field>
            <Field label="مبلغ کل (تومان)"><AmountInput value={String(editDebt.amount)} onChange={(v) => setEditDebt({ ...editDebt, amount: Number(v) || 0 })} /></Field>
            <Field
              label={editDebt.kind === "custody" ? "بازگردانده‌شده تاکنون (تومان)" : "پرداخت‌شده تاکنون (تومان)"}
              hint="ویرایش این مبلغ تراکنش بانکی ایجاد یا حذف نمی‌کند؛ برای تغییر موجودی حساب از «پرداخت» یا «دریافت» استفاده کنید."
            >
              <AmountInput value={String(editDebt.paid)} onChange={(v) => setEditDebt({ ...editDebt, paid: Number(v) || 0 })} />
            </Field>
            {editDebt.kind !== "custody" && <Field label="سررسید (شمسی)"><JalaliPicker value={editDebt.due ?? todayISO()} onChange={(v) => setEditDebt({ ...editDebt, due: v })} /></Field>}
            <Field label="یادداشت"><TInput value={editDebt.note ?? ""} onChange={(e) => setEditDebt({ ...editDebt, note: e.target.value })} /></Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setEditDebt(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                if (!editDebt.person.trim() || editDebt.amount <= 0) return toast("warn", "شخص و مبلغ را کامل کنید.");
                mutate((d) => {
                  const x = d.debts.find((y) => y.id === editDebt.id);
                  if (x) Object.assign(x, {
                    person: editDebt.person.trim(), amount: editDebt.amount,
                    paid: Math.min(editDebt.amount, Math.max(0, editDebt.paid)), due: editDebt.due, note: editDebt.note?.trim() || undefined,
                  });
                }, `ویرایش ${editDebt.kind === "debt" ? "بدهی" : editDebt.kind === "credit" ? "طلب" : "امانت"} «${editDebt.person.trim()}»`);
                toast("ok", "ویرایش ذخیره شد.");
                setEditDebt(null);
              }}>ذخیرهٔ تغییرات</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!instForm} onClose={() => setInstForm(null)} title={instForm?.id ? "ویرایش قسط" : "قسط جدید"}>
        {instForm && (
          <div className="grid gap-3.5">
            <Field label="عنوان"><TInput value={instForm.title} onChange={(e) => setInstForm({ ...instForm, title: e.target.value })} placeholder="مثلاً: وام خرید لپ‌تاپ" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="مبلغ کل (تومان)"><AmountInput value={instForm.total} onChange={(v) => setInstForm({ ...instForm, total: v })} /></Field>
              <Field label="تعداد ماه"><TInput dir="ltr" value={instForm.months} onChange={(e) => setInstForm({ ...instForm, months: toEnDigitsLocal(e.target.value) })} /></Field>
            </div>
            <Field label="مبلغ هر قسط (تومان) — دستی" hint="خودت وارد کن؛ قسط آخر مابه‌التفاوت را جذب می‌کند.">
              <AmountInput value={instForm.amountPerMonth} onChange={(v) => setInstForm({ ...instForm, amountPerMonth: v })} />
            </Field>
            {(() => {
              const total = Number(instForm.total) || 0;
              const months = Math.max(1, Number(instForm.months) || 1);
              const apm = Math.round(Number(instForm.amountPerMonth) || 0);
              if (apm <= 0 || total <= 0) return null;
              const sum = apm * months;
              const diff = sum - total;
              return (
                <p className="text-[12px] font-black px-3 py-2 rounded-lg leading-6" style={{ background: "color-mix(in srgb, var(--fp-accent) 10%, transparent)", color: "var(--fp-accent)" }}>
                  جمع برنامه: {faNum(months)} × {faMoney(apm)} = {faMoney(sum)} تومان
                  {diff === 0
                    ? " — دقیقاً برابر مبلغ کل ✅"
                    : <span style={{ color: diff > 0 ? "var(--fp-coral)" : "var(--fp-mint)" }}>
                        {" "}(تفاوت با مبلغ کل: {diff > 0 ? "+" : "−"}{faMoney(Math.abs(diff))} — قسط آخر {diff > 0 ? "کمتر" : "بیشتر"} می‌شود)
                      </span>}
                </p>
              );
            })()}
            <Field label="شروع (شمسی)"><JalaliPicker value={instForm.start} onChange={(v) => setInstForm({ ...instForm, start: v })} /></Field>
            <Field label="حساب">
              <TSelect value={instForm.accountId} onChange={(e) => setInstForm({ ...instForm, accountId: e.target.value })}>
                {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </TSelect>
            </Field>
            <Field label="دسته (اختیاری)">
              <TSelect value={instForm.categoryId} onChange={(e) => setInstForm({ ...instForm, categoryId: e.target.value })}>
                <option value="">— بدون دسته —</option>
                {state.categories.filter((c) => c.type === "expense").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </TSelect>
            </Field>
            <div className="flex justify-end gap-2 mt-2">
              <button className="btn btn-ghost" onClick={() => setInstForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={saveInst}><Plus className="w-4 h-4" strokeWidth={3} /> {instForm.id ? "ذخیرهٔ تغییرات" : "ثبت قسط"}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!payInst} onClose={() => setPayInst(null)} title={`پرداخت قسط ${faNum((payInst?.idx ?? 0) + 1)} «${payInst?.inst.title ?? ""}»`}>
        {payInst && (() => {
          const m = payInst.inst.schedule?.[payInst.idx];
          return (
            <div className="grid gap-4">
              <div className="flex items-center justify-between rounded-xl px-4 py-3"
                style={{ background: "color-mix(in srgb, var(--fp-accent) 9%, transparent)", border: "1px solid color-mix(in srgb, var(--fp-accent) 30%, transparent)" }}>
                <span className="text-[12px] font-black" style={{ color: "var(--fp-text2)" }}>سررسید: {m ? jalaliShort(m.due) : "—"}</span>
                <span className="font-display text-2xl tabular" style={{ color: "var(--fp-accent)" }}>{faMoney(m?.amount ?? 0)} <span className="text-[11px]" style={{ color: "var(--fp-text3)" }}>تومان</span></span>
              </div>
              <Field label="مبلغ پرداختی (تومان)">
                <AmountInput value={payInstAmt} onChange={setPayInstAmt} />
              </Field>
              <div>
                <p className="text-[12px] font-black mb-2">این قسط از کدام حساب پرداخت شود؟</p>
                <div className="grid gap-2">
                  {state.accounts.map((a) => {
                    const on = payInstAcc === a.id;
                    return (
                      <button key={a.id} onClick={() => setPayInstAcc(a.id)}
                        className="flex items-center gap-3 rounded-xl border px-3.5 py-3 text-start cursor-pointer transition-all duration-150"
                        style={{ borderColor: on ? "var(--fp-accent)" : "var(--fp-border)", background: on ? "color-mix(in srgb, var(--fp-accent) 9%, transparent)" : "var(--fp-bg)" }}>
                        <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0" style={{ background: `color-mix(in srgb, ${a.color} 16%, transparent)`, color: a.color }}><Banknote className="w-4.5 h-4.5" /></span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13px] font-black truncate">{a.name}</span>
                          <span className="block text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>{a.type}</span>
                        </span>
                        <span className="text-[12px] font-black tabular shrink-0">{faMoney(a.balance)} <span className="text-[9.5px]" style={{ color: "var(--fp-text3)" }}>مانده</span></span>
                        <span className="w-5 h-5 rounded-md grid place-items-center shrink-0 border" style={{ borderColor: on ? "var(--fp-accent)" : "var(--fp-border2)", background: on ? "var(--fp-accent)" : "transparent" }}>
                          {on && <Check className="w-3.5 h-3.5" strokeWidth={3.5} style={{ color: "#071b16" }} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button className="btn btn-ghost" onClick={() => setPayInst(null)}>انصراف</button>
                <button className="btn btn-mint" onClick={() => {
                  const amt = Math.round(Number(payInstAmt) || 0);
                  if (amt <= 0) return toast("warn", "مبلغ پرداختی معتبر نیست.");
                  if (!state.accounts.some((account) => account.id === payInstAcc)) {
                    return toast("warn", "یک حساب معتبر انتخاب کنید.");
                  }
                  payMonth(payInst.inst, payInst.idx, payInstAcc, amt);
                  setPayInst(null);
                }}><Check className="w-4 h-4" strokeWidth={3} /> ثبت پرداخت</button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={!!qr} onClose={() => setQr(null)} title="QR درخواست وجه">
        <FakeQR label={qr ?? ""} />
        <p className="text-[11.5px] font-bold text-center mt-3 leading-6" style={{ color: "var(--fp-text3)" }}>
          این QR نمونهٔ نمایشی است؛ در نسخهٔ تولید، لینک پرداخت شاپرک جایگزین می‌شود.
        </p>
      </Modal>
    </div>
  );
}

function toEnDigitsLocal(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function AddDebtForm({ kind, onDone }: { kind: "debt" | "credit" | "custody"; onDone: () => void }) {
  const { mutate } = useStore();
  const toast = useToast();
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(todayISO());
  const [note, setNote] = useState("");
  return (
    <Modal open onClose={onDone} title={kind === "debt" ? "ثبت بدهی جدید" : kind === "credit" ? "ثبت طلب جدید" : "ثبت امانت"}>
      <div className="grid gap-3">
        <Field label={kind === "custody" ? "صاحب وجه" : "طرف حساب"}><TInput value={person} onChange={(e) => setPerson(e.target.value)} placeholder="مثلاً: رضا" /></Field>
        <Field label="مبلغ (تومان)"><AmountInput value={amount} onChange={setAmount} /></Field>
        {kind !== "custody" && <Field label="سررسید"><JalaliPicker value={due} onChange={setDue} /></Field>}
        {kind === "custody" && <p className="text-[11px] font-bold leading-5" style={{ color: "var(--fp-text3)" }}>این مبلغ از قبل در موجودی حساب شماست و متعلق به {person.trim() || "شخص دیگری"} است؛ این ثبت فقط برای تفکیک و گزارش امانت است.</p>}
        <Field label="یادداشت"><TInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <button className="btn btn-gold mt-1" onClick={() => {
          if (!person.trim()) return toast("warn", "نام شخص را وارد کنید.");
          const amountValue = Number(amount);
          if (!Number.isFinite(amountValue) || amountValue <= 0) return toast("warn", "مبلغ باید بزرگ‌تر از صفر باشد.");
          mutate((d) => {
            d.debts.push({ id: uid(), kind, person: person.trim(), amount: amountValue, paid: 0, due: kind === "custody" ? undefined : due, note: note.trim() || undefined, ...{ createdAt: Date.now() } });
          }, `${kind === "debt" ? "بدهی" : kind === "credit" ? "طلب" : "امانت"} «${person.trim()}» ثبت شد`);
          setPerson(""); setAmount(""); setNote(""); onDone();
        }}>
          <Plus className="w-4 h-4" strokeWidth={3} /> ثبت
        </button>
      </div>
    </Modal>
  );
}

function FakeQR({ label }: { label: string }) {
  const cells = useMemo(() => {
    let h = 2166136261;
    for (const ch of label) h = ((h ^ ch.charCodeAt(0)) * 16777619) >>> 0;
    const rnd = () => { h = (h * 1103515245 + 12345) >>> 0; return h / 4294967295; };
    const n = 21;
    const grid: boolean[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => rnd() > 0.52));
    const finder = (r: number, c: number) => {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
        const on = i === 0 || i === 6 || j === 0 || j === 6 || (i > 1 && i < 5 && j > 1 && j < 5);
        grid[r + i][c + j] = on;
      }
    };
    finder(0, 0); finder(0, 14); finder(14, 0);
    return grid;
  }, [label]);
  return (
    <div className="mx-auto w-fit p-4 rounded-2xl" style={{ background: "#fff" }}>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: "repeat(21, 8px)" }} dir="ltr">
        {cells.flatMap((row, r) => row.map((on, c) => (
          <span key={`${r}-${c}`} className="w-2 h-2 rounded-[2px]" style={{ background: on ? "#0a2019" : "#fff" }} />
        )))}
      </div>
    </div>
  );
}
