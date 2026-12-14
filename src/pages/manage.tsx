/* ---------- صفحهٔ مدیریت (حساب‌ها، دسته‌ها، برچسب‌ها، بودجه‌ها، اهداف، دوره‌ای، روش پرداخت) ---------- */
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCircle2, Copy, Eye, EyeOff, Lock, Plus, Repeat, Target, Trash2, Upload, Wallet } from "lucide-react";
import { clearData, getReferences, getTags, sampleFill, trashInDraft, useStore, type QuickTemplate, type VaultEntry } from "../lib/data";
import { addDaysISO, copyText, faDate, faMoney, faNum, inRange, jalaliMonthRange, jalaliToday, todayISO, uid, verifyPin } from "../lib/utils";
import { checkSmsPermissions, loadPendingSms, markSmsUsed, matchAccountByBankName, matchAccountByCard, openSmsAppSettings, removeUsedSms, scanInboxForBankMessages, type PendingSmsTransaction } from "../lib/sms";
import { AmountInput, Bar, CatGlyph, CATEGORY_ICONS, CATEGORY_ICON_LABELS, Confirm, DeleteBtn, EditBtn, Empty, Field, JalaliPicker, Modal, PeriodFilter, TInput, TSelect, usePeriod, useToast } from "../ui";
import TxModal from "./tx-modal";
import { detectRecurringExpenses } from "../lib/smart-insights";

export default function ManagePage({ orphanReassignRequest = 0 }: { orphanReassignRequest?: number }) {
  const { mutate } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState("accounts");
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSample, setConfirmSample] = useState(false);
  useEffect(() => {
    if (orphanReassignRequest) setTab("accounts");
  }, [orphanReassignRequest]);

  const tabs = [
    ["accounts", "حساب‌ها"], ["categories", "دسته‌ها"], ["tags", "برچسب‌ها"], ["budgets", "بودجه‌ها"],
    ["goals", "اهداف"], ["recurring", "دوره‌ای"], ["subscriptions", "اشتراک‌ها"], ["methods", "روش پرداخت"],
    ["templates", "تراکنش‌های پرکاربرد"], ["vault", "اطلاعات ضروری"], ["sms", "پیامک‌ها"],
  ] as const;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <h1 className="font-display text-3xl md:text-4xl">مدیریت</h1>
        <div className="flex gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmSample(true)}>
            <Upload className="w-4 h-4" /> دادهٔ نمونه
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => setConfirmClear(true)}>
            <Trash2 className="w-4 h-4" /> پاک‌سازی داده‌ها
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rise-in" style={{ ["--d" as string]: "40ms" }}>
        {tabs.map(([k, l]) => (
          <button key={k} className={`chip ${tab === k ? "chip-on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "accounts" && <AccountsTab orphanReassignRequest={orphanReassignRequest} />}
      {tab === "categories" && <CategoriesTab />}
      {tab === "tags" && <TagsTab />}
      {tab === "budgets" && <BudgetsTab />}
      {tab === "goals" && <GoalsTab />}
      {tab === "recurring" && <RecurringTab />}
      {tab === "subscriptions" && <SubscriptionsTab />}
      {tab === "methods" && <MethodsTab />}
      {tab === "sms" && <SmsTab />}
      {tab === "templates" && <QuickTemplatesTab />}
      {tab === "vault" && <VaultTab />}

      <Confirm
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onYes={() => {
          mutate((d) => clearData(d), "همهٔ داده‌ها پاک‌سازی شد");
          toast("ok", "همهٔ تراکنش‌ها و داده‌ها پاک شد — ساختار (دسته‌ها، حساب‌ها، برچسب‌ها) حفظ شده.");
        }}
        title="پاک‌سازی همهٔ داده‌ها"
        desc="همهٔ تراکنش‌ها، بدهی‌ها، اقساط، بودجه‌ها، اهداف، قرارها و یادداشت‌ها حذف می‌شوند. ساختار (حساب‌ها، دسته‌ها، برچسب‌ها) حفظ می‌شود. این کار قابل بازگشت نیست. مطمئن هستید؟"
        yesLabel="بله، همه پاک شود"
      />
      <Confirm
        open={confirmSample}
        onClose={() => setConfirmSample(false)}
        onYes={() => {
          mutate((d) => sampleFill(d), "دادهٔ نمونه اضافه شد");
          toast("ok", "دادهٔ نمونه اضافه شد.");
        }}
        title="افزودن دادهٔ نمونه"
        desc="چند ماه تراکنش، بدهی، بودجه، هدف، قرار و یادداشت نمونه اضافه می‌شود تا برنامه را پر ببینید. مطمئن هستید؟"
        yesLabel="بله، اضافه شود"
      />
    </div>
  );
}

function QuickTemplatesTab() {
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

function SmsTab() {
  const { state, mutate } = useStore();
  const toast = useToast();
  const smsPeriod = usePeriod("all");
  const [smsItems, setSmsItems] = useState<PendingSmsTransaction[]>(() => loadPendingSms());
  const [smsToReview, setSmsToReview] = useState<PendingSmsTransaction | null>(null);
  const [smsTemplate, setSmsTemplate] = useState<QuickTemplate | null>(null);
  const [smsTemplatePick, setSmsTemplatePick] = useState<PendingSmsTransaction | null>(null);
  const scanFromDate = state.prefs.smsScanFromDate ?? todayISO();

  useEffect(() => {
    const syncSms = () => setSmsItems(loadPendingSms());
    window.addEventListener("fp-pending-sms-changed", syncSms);
    return () => window.removeEventListener("fp-pending-sms-changed", syncSms);
  }, []);

  const scanSmsHistory = async () => {
    const granted = await checkSmsPermissions();
    if (!granted) {
      toast("warn", "ابتدا مجوز پیامک‌ها را از تنظیمات فعال کنید.");
      await openSmsAppSettings();
      return;
    }
    const items = await scanInboxForBankMessages(scanFromDate);
    toast("ok", items.length ? `${items.length} پیام بانکی برای بررسی پیدا شد.` : "پیام بانکی مرتبطی در صندوق ورودی پیدا نشد.");
  };

  const filteredSms = smsItems
    .filter((item) => inRange(item.parsed.dateISO ?? todayISO(), smsPeriod.range))
    .sort((a, b) => b.createdAt - a.createdAt);

  const deleteUsedSms = (id: string) => {
    if (!removeUsedSms(id)) return;
    setSmsItems(loadPendingSms());
    toast("ok", "پیامک ثبت‌شده حذف شد.");
  };

  const chooseSmsTemplate = (item: PendingSmsTransaction, template: QuickTemplate) => {
    const account = matchAccountByCard(state.accounts, item.parsed.cardTail, item.parsed.accountNo ?? item.parsed.accountIdentifier)
      ?? matchAccountByBankName(state.accounts, item.raw, item.parsed.bankLabel);
    if (!account) {
      setSmsToReview(item);
      setSmsTemplate(template);
      setSmsTemplatePick(null);
      return;
    }
    const category = state.categories.find((candidate) => candidate.id === template.categoryId);
    if (!category) return toast("warn", "دستهٔ این تراکنش پرکاربرد پیدا نشد؛ ابتدا الگو را ویرایش کنید.");
    const newId = uid();
    mutate((d) => {
      d.transactions.unshift({
        id: newId, date: item.parsed.dateISO ?? todayISO(), type: item.parsed.type, amount: item.parsed.amountToman,
        title: category.name, note: template.title, tag: template.tag,
        categoryId: category.id, accountId: account.id, payMethod: "کارت",
        createdAt: Date.now(), source: "app",
      });
    }, "تراکنش پیامک به‌صورت سریع ثبت شد");
    markSmsUsed(item.id, newId);
    setSmsItems(loadPendingSms());
    setSmsTemplatePick(null);
    toast("ok", `پیامک «${template.title}» ثبت شد.`);
  };

  return (
    <div className="card p-5 rise-in">
      <h3 className="text-[14px] font-black flex items-center gap-2"><Bell className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> پیامک‌ها</h3>
      <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
        پیامک‌های بانکی از این تاریخ به بعد اسکن می‌شوند. پیامک‌های ثبت‌نشده را برای ساخت تراکنش لمس کنید.
      </p>
      <Field label="اسکن از تاریخ (شمسی)">
        <JalaliPicker value={scanFromDate} onChange={(value) => mutate((d) => { d.prefs.smsScanFromDate = value; }, "تاریخ شروع اسکن ذخیره شد")} />
      </Field>
      <button className="btn btn-ghost btn-sm mt-3" onClick={scanSmsHistory}>اسکن پیامک‌های قدیمی</button>
      <PeriodFilter pf={smsPeriod} count={<>{faNum(filteredSms.length)} پیامک</>} className="mt-4 !p-0 !border-0 !bg-transparent" />
      <div className="grid gap-2 mt-3">
        {filteredSms.length === 0 && <p className="text-[12px] font-bold text-center py-5" style={{ color: "var(--fp-text3)" }}>پیامکی در این بازه پیدا نشد.</p>}
        {filteredSms.map((item) => {
          const used = item.status === "used";
          return (
            <div key={item.id} role={used ? undefined : "button"} tabIndex={used ? undefined : 0}
              onClick={() => { if (!used) { setSmsTemplate(null); setSmsToReview(item); } }}
              onKeyDown={(event) => { if (!used && (event.key === "Enter" || event.key === " ")) { setSmsTemplate(null); setSmsToReview(item); } }}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition-all ${used ? "opacity-60" : "cursor-pointer hover:-translate-y-0.5"}`}
              style={{ borderColor: used ? "var(--fp-border)" : "var(--fp-accent)", background: "var(--fp-bg)" }}>
              <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0" style={{ background: used ? "color-mix(in srgb, var(--fp-mint) 14%, transparent)" : "var(--fp-bg3)", color: used ? "var(--fp-mint)" : "var(--fp-accent)" }}>
                {used ? <CheckCircle2 className="w-4.5 h-4.5" /> : <Bell className="w-4.5 h-4.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12.5px] font-black truncate">{item.parsed.bankLabel} · {item.parsed.accountIdentifier}</p>
                  <p className="text-[12px] font-black tabular whitespace-nowrap" style={{ color: item.parsed.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>{item.parsed.type === "income" ? "+" : "−"}{faMoney(item.parsed.amountToman)} تومان</p>
                </div>
                <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>{item.parsed.dateISO ? faDate(item.parsed.dateISO) : "بدون تاریخ"} · {used ? "ثبت شد" : "ثبت نشده"}</p>
              </div>
              {used && <button className="icon-btn !w-8 !h-8" title="حذف پیامک ثبت‌شده" onClick={(event) => { event.stopPropagation(); deleteUsedSms(item.id); }}><Trash2 className="w-3.5 h-3.5" /></button>}
              {!used && <button className="btn btn-mint btn-sm shrink-0"
                onClick={(event) => { event.stopPropagation(); setSmsTemplatePick(item); }}
                onKeyDown={(event) => event.stopPropagation()}>پرکاربرد</button>}
            </div>
          );
        })}
      </div>
      <Modal open={!!smsTemplatePick} onClose={() => setSmsTemplatePick(null)} title="انتخاب تراکنش پرکاربرد">
        <p className="text-[11.5px] font-bold mb-3" style={{ color: "var(--fp-text3)" }}>
          {smsTemplatePick ? `${smsTemplatePick.parsed.bankLabel} · ${faMoney(smsTemplatePick.parsed.amountToman)} تومان` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {state.quick_templates.filter((template) => template.type === smsTemplatePick?.parsed.type).map((template) => (
            <button key={template.id} className="chip" onClick={() => smsTemplatePick && chooseSmsTemplate(smsTemplatePick, template)}>
              {template.title}
            </button>
          ))}
        </div>
        {smsTemplatePick && !state.quick_templates.some((template) => template.type === smsTemplatePick.parsed.type) && (
          <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text3)" }}>هنوز تراکنش پرکاربردی برای این نوع ندارید؛ از مدیریت یک الگو بسازید.</p>
        )}
      </Modal>
      <TxModal open={!!smsToReview} onClose={() => { setSmsToReview(null); setSmsTemplate(null); }} initialSms={smsToReview ?? undefined} initialTemplate={smsTemplate ?? undefined} />
    </div>
  );
}

type ReassignmentDialog =
  | { kind: "entity"; id: string; label: string }
  | { kind: "orphans" };

function referenceSummary(refs: ReturnType<typeof getReferences>) {
  return [
    refs.transactions ? `${faNum(refs.transactions)} تراکنش` : "",
    refs.transfers ? `${faNum(refs.transfers)} انتقال` : "",
    refs.installments ? `${faNum(refs.installments)} قسط` : "",
    refs.recurring ? `${faNum(refs.recurring)} مورد دوره‌ای` : "",
    refs.budgets ? `${faNum(refs.budgets)} بودجه` : "",
  ].filter(Boolean).join("، ");
}

function AccountsTab({ orphanReassignRequest }: { orphanReassignRequest: number }) {
  const { state, mutate, trashItem, orphanCount } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; name: string; type: string; initial: string; color: string; smsIdentifier: string } | null>(null);
  const [reassignment, setReassignment] = useState<ReassignmentDialog | null>(null);
  const [targetId, setTargetId] = useState("");
  const lastOrphanRequestRef = useRef(0);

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
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ name: "", type: "کارت بانکی", initial: "0", color: "#57d9a3", smsIdentifier: "" })}><Plus className="w-4 h-4" strokeWidth={3} /> حساب جدید</button>
      </div>
      {state.accounts.map((a) => (
        <div key={a.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
          <CatGlyph icon="wallet" color={a.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
          <div className="flex-1 min-w-0 basis-40">
            <p className="text-[13px] font-black truncate">{a.name}</p>
            <p className="text-[10.5px] font-bold truncate" style={{ color: "var(--fp-text3)" }}>{a.type} · موجودی اولیه {faMoney(a.initial)}</p>
          </div>
          <p className="text-[13px] font-black tabular shrink-0 whitespace-nowrap" style={{ color: a.balance < 0 ? "var(--fp-coral)" : "var(--fp-mint)" }}>{faMoney(a.balance)}</p>
          <span className="flex gap-1.5 shrink-0">
            <EditBtn onClick={() => setForm({ id: a.id, name: a.name, type: a.type, initial: String(a.initial), color: a.color, smsIdentifier: a.smsIdentifier ?? "" })} />
            <DeleteBtn onClick={() => openDelete(a.id, a.name)} />
          </span>
        </div>
      ))}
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
            <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text2)" }}>
              «{reassignment.label}» این موارد را دارد: {referenceDescription}. همه به مورد انتخاب‌شده منتقل می‌شوند و سپس مورد قبلی حذف می‌شود.
            </p>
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
              "برای انتقال، ابتدا یک حساب دیگر بسازید."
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

function CategoriesTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; name: string; type: "income" | "expense"; color: string; icon: string } | null>(null);
  const [deleteCategory, setDeleteCategory] = useState<{ id: string; label: string } | null>(null);
  const [targetCategoryId, setTargetCategoryId] = useState("");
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
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ name: "", type: "expense", color: "#e8b04b", icon: "wallet" })}><Plus className="w-4 h-4" strokeWidth={3} /> دسته جدید</button>
      </div>
      {state.categories.map((c) => (
        <div key={c.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
          <CatGlyph icon={c.icon} color={c.color} className="w-10 h-10 rounded-xl shrink-0" iconClass="w-5 h-5" />
          <div className="flex-1 min-w-0 basis-40">
            <p className="text-[13px] font-black truncate">{c.name}</p>
            <p className="text-[10.5px] font-bold" style={{ color: c.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>{c.type === "income" ? "درآمد" : "هزینه"}</p>
          </div>
          <span className="flex gap-1.5 shrink-0">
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
              <TSelect value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "income" | "expense" })}>
                <option value="expense">هزینه</option>
                <option value="income">درآمد</option>
              </TSelect>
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
              <div className="flex gap-2">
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
                    if (c) Object.assign(c, { name: form.name.trim(), type: form.type, color: form.color, icon: form.icon });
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

function TagsTab() {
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
              <div className="flex gap-2">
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

function BudgetsTab() {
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
      {state.budgets.map((b) => {
        const cat = state.categories.find((c) => c.id === b.categoryId);
        const spent = state.transactions.filter((x) => x.categoryId === b.categoryId && x.type === "expense" && !x.reimbursable && inRange(x.date, mr)).reduce((a, x) => a + x.amount, 0);
        const pct = b.limit > 0 ? (spent / b.limit) * 100 : 0;
        return (
          <div key={b.id} className="card p-4 rise-in">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-[13px] font-black flex items-center gap-2 min-w-0">
                <CatGlyph icon={cat?.icon} color={cat?.color} className="w-8 h-8 shrink-0" iconClass="w-4 h-4" /> <span className="truncate">{cat?.name ?? "—"}</span>
              </p>
              <div className="flex gap-1.5 shrink-0">
                <EditBtn onClick={() => setForm({ id: b.id, categoryId: b.categoryId, limit: String(b.limit) })} />
                <DeleteBtn onClick={() => { trashItem("budgets", b.id, `بودجهٔ ${cat?.name}`); toast("warn", "بودجه حذف شد."); }} />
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
                if (!Number(form.limit)) return toast("warn", "سقف را وارد کنید.");
                if (form.id) {
                  mutate((d) => {
                    const b = d.budgets.find((x) => x.id === form.id);
                    if (b) Object.assign(b, { categoryId: form.categoryId, limit: Number(form.limit) });
                  }, "بودجه ویرایش شد");
                } else {
                  mutate((d) => {
                    d.budgets.push({ id: uid(), categoryId: form.categoryId, limit: Number(form.limit) });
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

function GoalsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; title: string; target: string; saved: string } | null>(null);
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ title: "", target: "", saved: "0" })}><Plus className="w-4 h-4" strokeWidth={3} /> هدف جدید</button>
      </div>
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
                if (!form.title.trim() || !Number(form.target)) return toast("warn", "عنوان و مبلغ هدف را کامل کنید.");
                if (form.id) {
                  mutate((d) => {
                    const g = d.savings_goals.find((x) => x.id === form.id);
                    if (g) Object.assign(g, { title: form.title.trim(), target: Number(form.target), saved: Number(form.saved) || 0 });
                  }, `هدف «${form.title.trim()}» ویرایش شد`);
                } else {
                  mutate((d) => {
                    d.savings_goals.push({ id: uid(), title: form.title.trim(), target: Number(form.target), saved: Number(form.saved) || 0 });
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

function RecurringTab() {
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

function SubscriptionsTab() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const detectedPatterns = useMemo(
    () => detectRecurringExpenses(state.transactions, state.categories),
    [state.transactions, state.categories],
  );
  const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/[يى]/g, "ی").replace(/ك/g, "ک");
  const suggestions = detectedPatterns.filter((pattern) => !state.subscriptions.some((subscription) => {
    const patternName = normalize(pattern.title);
    const subscriptionName = normalize(subscription.name);
    const nameMatches = patternName === subscriptionName
      || (Math.min(patternName.length, subscriptionName.length) >= 4
        && (patternName.includes(subscriptionName) || subscriptionName.includes(patternName)));
    const amountMatches = Math.abs(subscription.amount - pattern.amount) / Math.max(1, pattern.amount) <= 0.1;
    return nameMatches && amountMatches;
  }));

  const addSubscription = (pattern: typeof detectedPatterns[number]) => {
    const name = pattern.title || pattern.categoryName;
    const existing = state.subscriptions.some((subscription) =>
      normalize(subscription.name) === normalize(name)
      && Math.abs(subscription.amount - pattern.amount) / Math.max(1, pattern.amount) <= 0.1);
    if (existing) return toast("warn", "این اشتراک از قبل ثبت شده است.");
    const amount = Math.round(pattern.amount);
    mutate((d) => {
      d.subscriptions.push({
        id: uid(), name, amount, cycle: "monthly",
        renew: addDaysISO(todayISO(), pattern.nextInDays),
      });
    }, `اشتراک «${name}» از هزینه‌های تکراری شناسایی‌شده اضافه شد`);
    toast("ok", `«${name}» به اشتراک‌ها اضافه شد.`);
  };

  const subscriptions = [...state.subscriptions].sort((a, b) => a.renew.localeCompare(b.renew));
  return (
    <div className="grid gap-4">
      <section className="card p-5 rise-in">
        <h2 className="text-[14px] font-black">پیشنهاد از هزینه‌های تکراری</h2>
        <p className="text-[10.5px] font-bold mt-1 mb-3" style={{ color: "var(--fp-text3)" }}>
          الگوهای پرداخت ماهانهٔ مشابه که هنوز به اشتراک‌ها اضافه نشده‌اند.
        </p>
        {suggestions.length === 0 ? (
          <Empty text="اشتراک تکراری جدیدی برای پیشنهاد پیدا نشد." />
        ) : (
          <div className="grid gap-2">
            {suggestions.map((pattern) => (
              <div key={`${pattern.categoryId}-${pattern.title}-${pattern.amount}`} className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
                style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                <Repeat className="w-4 h-4 shrink-0" style={{ color: "var(--fp-accent)" }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-black truncate">{pattern.title}</p>
                  <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>
                    {pattern.categoryName} · حدود {faMoney(pattern.amount)} تومان · تمدید حدود {pattern.nextInDays === 0 ? "امروز" : `${faNum(pattern.nextInDays)} روز دیگر`}
                  </p>
                </div>
                <button className="btn btn-mint btn-sm shrink-0" onClick={() => addSubscription(pattern)}>افزودن به اشتراک‌ها</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-2">
        <h2 className="text-[14px] font-black">اشتراک‌های ثبت‌شده</h2>
        {subscriptions.length === 0 && <div className="card p-5"><Empty text="اشتراکی ثبت نشده." /></div>}
        {subscriptions.map((subscription) => (
          <div key={subscription.id} className="card p-4 flex flex-wrap items-center gap-x-3 gap-y-2 rise-in">
            <Repeat className="w-5 h-5 shrink-0" style={{ color: "var(--fp-accent)" }} />
            <div className="flex-1 min-w-0 basis-40">
              <p className="text-[13px] font-black truncate">{subscription.name}</p>
              <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>
                {subscription.cycle === "monthly" ? "ماهانه" : "سالانه"} · تمدید {faDate(subscription.renew)}
              </p>
            </div>
            <p className="text-[12px] font-black tabular shrink-0">{faMoney(subscription.amount)} تومان</p>
            <DeleteBtn onClick={() => { trashItem("subscriptions", subscription.id, subscription.name); toast("warn", "اشتراک حذف شد."); }} />
          </div>
        ))}
      </section>
    </div>
  );
}

function VaultTab() {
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

function MethodsTab() {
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
