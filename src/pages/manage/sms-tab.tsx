import { useEffect, useState } from "react";
import { Bell, CheckCircle2, EyeOff, RotateCcw, Trash2 } from "lucide-react";
import { useStore, type QuickTemplate } from "../../lib/data";
import { addDaysISO, faDate, faMoney, faNum, inRange, todayISO, uid } from "../../lib/utils";
import { checkSmsPermissions, loadPendingSms, markSmsIgnored, markSmsUsed, matchAccountByBankName, matchAccountByCard, openSmsAppSettings, removeIgnoredSms, removeUsedSms, restoreIgnoredSms, scanInboxForBankMessages, type PendingSmsTransaction } from "../../lib/sms";
import { Field, JalaliPicker, Modal, PeriodFilter, usePeriod, useToast } from "../../ui";
import TxModal from "../tx-modal";

export default function SmsTab() {
  const { state, mutate } = useStore();
  const toast = useToast();
  const smsPeriod = usePeriod("all");
  const [smsItems, setSmsItems] = useState<PendingSmsTransaction[]>(() => loadPendingSms());
  const [smsToReview, setSmsToReview] = useState<PendingSmsTransaction | null>(null);
  const [smsTemplate, setSmsTemplate] = useState<QuickTemplate | null>(null);
  const [smsTemplatePick, setSmsTemplatePick] = useState<PendingSmsTransaction | null>(null);
  const scanFromDate = state.prefs.smsScanFromDate ?? addDaysISO(todayISO(), -30);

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
    .sort((a, b) => {
      const aPending = a.status === "pending";
      const bPending = b.status === "pending";
      if (aPending !== bPending) return aPending ? -1 : 1;
      return aPending ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    });

  const deleteUsedSms = (id: string) => {
    if (!removeUsedSms(id)) return;
    setSmsItems(loadPendingSms());
    toast("ok", "پیامک ثبت‌شده حذف شد.");
  };

  const ignoreSms = (id: string) => {
    markSmsIgnored(id);
    setSmsItems(loadPendingSms());
    toast("ok", "پیامک نادیده گرفته شد.");
  };

  const restoreSms = (id: string) => {
    restoreIgnoredSms(id);
    setSmsItems(loadPendingSms());
    toast("ok", "پیامک به فهرست ثبت‌نشده‌ها برگشت.");
  };

  const deleteIgnoredSms = (id: string) => {
    if (!removeIgnoredSms(id)) return;
    setSmsItems(loadPendingSms());
    toast("ok", "پیامک نادیده‌گرفته‌شده حذف شد.");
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
    <div className="card min-w-0 w-full overflow-x-hidden p-4 sm:p-5 rise-in">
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
          const ignored = item.status === "ignored";
          const pending = item.status === "pending";
          const account = matchAccountByCard(state.accounts, item.parsed.cardTail, item.parsed.accountNo ?? item.parsed.accountIdentifier)
            ?? matchAccountByBankName(state.accounts, item.raw, item.parsed.bankLabel);
          const balanceDifference = account && item.parsed.balanceToman !== undefined
            ? Math.abs(account.balance - item.parsed.balanceToman)
            : 0;
          return (
            <div key={item.id} role={pending ? "button" : undefined} tabIndex={pending ? 0 : undefined}
              onClick={() => { if (pending) { setSmsTemplate(null); setSmsToReview(item); } }}
              onKeyDown={(event) => { if (pending && (event.key === "Enter" || event.key === " ")) { setSmsTemplate(null); setSmsToReview(item); } }}
              className={`flex flex-wrap sm:flex-nowrap items-center gap-3 min-w-0 rounded-xl border px-3.5 py-3 text-start transition-all ${pending ? "cursor-pointer hover:-translate-y-0.5" : "opacity-70"}`}
              style={{ borderColor: pending ? "var(--fp-accent)" : "var(--fp-border)", background: "var(--fp-bg)" }}>
              <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0"
                style={{
                  background: used ? "color-mix(in srgb, var(--fp-mint) 14%, transparent)" : "var(--fp-bg3)",
                  color: used ? "var(--fp-mint)" : ignored ? "var(--fp-text3)" : "var(--fp-accent)",
                }}>
                {used ? <CheckCircle2 className="w-4.5 h-4.5" /> : ignored ? <EyeOff className="w-4.5 h-4.5" /> : <Bell className="w-4.5 h-4.5" />}
              </span>
              <div className="min-w-0 basis-full sm:basis-auto flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <p className="min-w-0 text-[12.5px] font-black truncate">{item.parsed.bankLabel} · {item.parsed.accountIdentifier}</p>
                  <p className="min-w-0 max-w-full text-[12px] font-black tabular whitespace-normal sm:whitespace-nowrap break-words" style={{ color: item.parsed.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>{item.parsed.type === "income" ? "+" : "−"}{faMoney(item.parsed.amountToman)} تومان</p>
                </div>
                <p className="text-[10.5px] font-bold mt-1 flex flex-wrap items-center gap-1.5" style={{ color: "var(--fp-text3)" }}>
                  {item.parsed.dateISO ? faDate(item.parsed.dateISO) : "بدون تاریخ"} ·
                  {pending && <span>ثبت نشده</span>}
                  {used && <span>ثبت شد</span>}
                  {ignored && <span className="chip !py-0.5 !px-1.5 !text-[9px]">نادیده‌گرفته‌شده</span>}
                </p>
                {pending && account && item.parsed.balanceToman !== undefined && balanceDifference > 10 && (
                  <p className="text-[10px] font-black mt-1" style={{ color: "var(--fp-coral)" }}>
                    اختلاف با ماندهٔ پیامک: {faMoney(balanceDifference)} تومان
                  </p>
                )}
              </div>
              {pending && (
                <>
                  <button type="button" className="btn btn-ghost btn-sm shrink-0"
                    onClick={(event) => { event.stopPropagation(); ignoreSms(item.id); }}
                    onKeyDown={(event) => event.stopPropagation()}>
                    <EyeOff className="w-3.5 h-3.5" /> نادیده گرفتن
                  </button>
                  <button type="button" className="btn btn-mint btn-sm shrink-0"
                    onClick={(event) => { event.stopPropagation(); setSmsTemplatePick(item); }}
                    onKeyDown={(event) => event.stopPropagation()}>پرکاربرد</button>
                </>
              )}
              {ignored && (
                <>
                  <button type="button" className="btn btn-ghost btn-sm shrink-0"
                    onClick={(event) => { event.stopPropagation(); restoreSms(item.id); }}
                    onKeyDown={(event) => event.stopPropagation()}>
                    <RotateCcw className="w-3.5 h-3.5" /> بازگردانی
                  </button>
                  <button type="button" className="icon-btn !w-8 !h-8"
                    aria-label="حذف پیامک نادیده‌گرفته‌شده" title="حذف پیامک نادیده‌گرفته‌شده"
                    onClick={(event) => { event.stopPropagation(); deleteIgnoredSms(item.id); }}
                    onKeyDown={(event) => event.stopPropagation()}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {used && <button type="button" className="icon-btn !w-8 !h-8" title="حذف پیامک ثبت‌شده" onClick={(event) => { event.stopPropagation(); deleteUsedSms(item.id); }}><Trash2 className="w-3.5 h-3.5" /></button>}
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
