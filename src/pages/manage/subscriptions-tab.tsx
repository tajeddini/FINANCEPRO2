import { useMemo } from "react";
import { Repeat } from "lucide-react";
import { useStore } from "../../lib/data";
import { addDaysISO, faDate, faMoney, faNum, todayISO, uid } from "../../lib/utils";
import { DeleteBtn, Empty, useToast } from "../../ui";
import { detectRecurringExpenses } from "../../lib/smart-insights";

export default function SubscriptionsTab() {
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
            <p className="text-[12px] font-black tabular shrink-0 whitespace-nowrap">{faMoney(subscription.amount)} تومان</p>
            <DeleteBtn onClick={() => { trashItem("subscriptions", subscription.id, subscription.name); toast("warn", "اشتراک حذف شد."); }} />
          </div>
        ))}
      </section>
    </div>
  );
}
