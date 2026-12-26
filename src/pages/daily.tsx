/* ---------- صفحهٔ حالت روزانه ---------- */
import { useState } from "react";
import { Bell, CalendarDays, Check, Plus, RefreshCw, Shield, Sun, Trash2, TrendingUp } from "lucide-react";
import { isReportableTx, useStore, type ID } from "../lib/data";
import {
  addDaysISO, faDate, faMoney, faNum, faTime, inRange, isoToJalali, jalaliDateStr, jalaliMonthRange,
  localISODate, nextAnnualJalaliDate, uid, useNow,
} from "../lib/utils";
import { CatGlyph, TInput, useToast } from "../ui";

export default function DailyPage() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [taskTitle, setTaskTitle] = useState("");
  const now = useNow();
  const today = localISODate(now);
  const t = isoToJalali(today);
  const visibleTasks = state.daily_tasks
    .filter((task) => task.date === today || (!task.done && task.date < today))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  const todayTxs = state.transactions
    .filter((x) => x.date === today)
    .sort((a, b) => b.createdAt - a.createdAt);
  const spent = todayTxs.filter((x) => x.type === "expense" && isReportableTx(x)).reduce((a, x) => a + x.amount, 0);
  const earned = todayTxs.filter((x) => x.type === "income" && isReportableTx(x)).reduce((a, x) => a + x.amount, 0);

  const todayAppts = state.appointments.filter((a) => a.date === today).sort((a, b) => a.time.localeCompare(b.time));

  const soon = addDaysISO(today, 7);
  const reminders: { icon: React.ReactNode; text: string; color: string }[] = [];
  for (const d of state.debts) {
    if (d.kind === "debt" && d.due && d.amount - d.paid > 0 && d.due <= soon) {
      const overdue = d.due < today;
      reminders.push({
        icon: <CoinsMini />,
        text: `بدهی به ${d.person} — ${faMoney(d.amount - d.paid)} تومان، ${overdue ? `سررسید گذشته (${faDate(d.due)})` : `سررسید ${faDate(d.due)}`}`,
        color: "var(--fp-coral)",
      });
    }
  }
  for (const installment of state.installments) {
    for (const month of installment.schedule) {
      if (month.paidAt || month.due > soon) continue;
      const overdue = month.due < today;
      reminders.push({
        icon: <CoinsMini />,
        text: `قسط «${installment.title}» — ${faMoney(month.amount)} تومان، ${overdue ? `سررسید گذشته (${faDate(month.due)})` : `سررسید ${faDate(month.due)}`}`,
        color: overdue ? "var(--fp-coral)" : "var(--fp-accent)",
      });
    }
  }
  for (const cheque of state.cheques) {
    if (cheque.status !== "pending" || cheque.date > soon) continue;
    const overdue = cheque.date < today;
    reminders.push({
      icon: <Check className="w-4 h-4" />,
      text: `چک ${cheque.kind === "in" ? "دریافتنی" : "پرداختنی"} «${cheque.person}» — ${faMoney(cheque.amount)} تومان، ${overdue ? `سررسید گذشته (${faDate(cheque.date)})` : `سررسید ${faDate(cheque.date)}`}`,
      color: overdue ? "var(--fp-coral)" : cheque.kind === "in" ? "var(--fp-mint)" : "var(--fp-coral)",
    });
  }
  for (const item of state.important_dates) {
    const date = item.annual ? nextAnnualJalaliDate(item.date, today) : item.date;
    if (date >= today && date <= soon) {
      reminders.push({
        icon: <CalendarDays className="w-4 h-4" />,
        text: `${item.title} — ${faDate(date)}`,
        color: "var(--fp-accent)",
      });
    }
  }
  const mr = jalaliMonthRange(t.jy, t.jm);
  for (const b of state.budgets) {
    const s = state.transactions.filter((x) => x.categoryId === b.categoryId && x.type === "expense" && isReportableTx(x) && inRange(x.date, mr)).reduce((a, x) => a + x.amount, 0);
    if (b.limit > 0 && s >= b.limit * 0.8) {
      const name = state.categories.find((c) => c.id === b.categoryId)?.name ?? "دسته";
      reminders.push({
        icon: <Shield className="w-4 h-4" />,
        text: s > b.limit ? `بودجهٔ «${name}» رد شده — ${faMoney(s - b.limit)} تومان مازاد` : `بودجهٔ «${name}» ٪${faNum(Math.round((s / b.limit) * 100))} مصرف شده`,
        color: s > b.limit ? "var(--fp-coral)" : "var(--fp-accent)",
      });
    }
  }
  for (const sub of state.subscriptions) {
    if (sub.renew <= soon) {
      const overdue = sub.renew < today;
      reminders.push({
        icon: <RefreshCw className="w-4 h-4" />,
        text: `تمدید اشتراک «${sub.name}» — ${faMoney(sub.amount)} تومان، ${overdue ? `سررسید گذشته (${faDate(sub.renew)})` : `در ${faDate(sub.renew)}`}`,
        color: overdue ? "var(--fp-coral)" : "var(--fp-sky)",
      });
    }
  }

  const toggleDone = (id: ID) => {
    mutate((d) => {
      const a = d.appointments.find((x) => x.id === id);
      if (a) a.done = !a.done;
    }, "وضعیت قرار تغییر کرد");
  };

  const toggleTaskDone = (id: ID) => {
    mutate((d) => {
      const task = d.daily_tasks.find((item) => item.id === id);
      if (task) task.done = !task.done;
    }, "وضعیت کار روزانه تغییر کرد");
  };

  const addTask = () => {
    const title = taskTitle.trim();
    if (!title) return toast("warn", "عنوان کار را بنویسید.");
    mutate((d) => {
      d.daily_tasks.unshift({ id: uid(), title, date: today, done: false, createdAt: Date.now() });
    }, `کار روزانهٔ «${title}» اضافه شد`);
    setTaskTitle("");
  };

  return (
    <div className="grid gap-5">
      <div className="rise-in">
        <h1 className="font-display text-3xl md:text-4xl flex items-center gap-3">
          <Sun className="w-8 h-8" style={{ color: "var(--fp-accent)" }} /> حالت روزانه
        </h1>
        <p className="text-[13px] font-bold mt-1.5 flex items-center gap-2 flex-wrap" style={{ color: "var(--fp-text3)" }}>
          {jalaliDateStr()}
          <span className="tabular font-display text-[15px]" style={{ color: "var(--fp-accent)" }} dir="ltr">{faTime(now)}</span>
        </p>
      </div>

      <section className="card p-5 rise-in" style={{ ["--d" as string]: "20ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2">
          <Check className="w-4.5 h-4.5" style={{ color: "var(--fp-mint)" }} /> کارهای امروز
        </h3>
        <div className="flex gap-2 mt-3">
          <TInput value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) addTask(); }} placeholder="یک کار برای امروز..." />
          <button type="button" className="btn btn-gold shrink-0" onClick={addTask} aria-label="افزودن کار">
            <Plus className="w-4 h-4" strokeWidth={3} />
          </button>
        </div>
        {visibleTasks.length === 0 ? (
          <p className="text-[12px] font-bold py-5 text-center" style={{ color: "var(--fp-text3)" }}>هنوز کاری برای امروز ثبت نشده.</p>
        ) : (
          <div className="grid gap-2 mt-3">
            {visibleTasks.map((task) => {
              const carriedOver = task.date < today;
              return (
                <div key={task.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
                  style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                  <button type="button" onClick={() => toggleTaskDone(task.id)} aria-label={task.done ? "بازگرداندن کار" : "انجام کار"}
                    className="w-5 h-5 rounded-md grid place-items-center shrink-0 border"
                    style={{ borderColor: task.done ? "var(--fp-mint)" : "var(--fp-border2)", background: task.done ? "var(--fp-mint)" : "transparent" }}>
                    {task.done && <Check className="w-3.5 h-3.5" strokeWidth={3.5} style={{ color: "#071b16" }} />}
                  </button>
                  <span className={`min-w-0 flex-1 text-[12.5px] font-bold break-words [overflow-wrap:anywhere] ${task.done ? "line-through opacity-55" : ""}`}>
                    {task.title}
                  </span>
                  {carriedOver && <span className="chip !py-0.5 !text-[10px] shrink-0" style={{ color: "var(--fp-text3)" }}>از {faDate(task.date)}</span>}
                  <button type="button" className="icon-btn !w-8 !h-8 shrink-0" title="حذف کار"
                    onClick={() => { trashItem("daily_tasks", task.id, task.title); toast("warn", "کار از فهرست حذف شد."); }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "40ms" }}>
          <p className="text-[11.5px] font-black" style={{ color: "var(--fp-text3)" }}>خرج امروز</p>
          <p className="font-display text-3xl tabular mt-1.5" style={{ color: "var(--fp-coral)" }}>{faMoney(spent)}</p>
          <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>{faNum(todayTxs.filter((x) => x.type === "expense" && isReportableTx(x)).length)} تراکنش</p>
        </div>
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "80ms" }}>
          <p className="text-[11.5px] font-black" style={{ color: "var(--fp-text3)" }}>درآمد امروز</p>
          <p className="font-display text-3xl tabular mt-1.5" style={{ color: "var(--fp-mint)" }}>{faMoney(earned)}</p>
          <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>{faNum(todayTxs.filter((x) => x.type === "income" && isReportableTx(x)).length)} تراکنش</p>
        </div>
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "120ms" }}>
          <p className="text-[11.5px] font-black" style={{ color: "var(--fp-text3)" }}>قرارهای امروز</p>
          <p className="font-display text-3xl tabular mt-1.5" style={{ color: "var(--fp-accent)" }}>
            {faNum(todayAppts.filter((a) => !a.done).length)}
            <span className="text-[15px]" style={{ color: "var(--fp-text3)" }}> از {faNum(todayAppts.length)}</span>
          </p>
          <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>باقی‌مانده از امروز</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "160ms" }}>
          <h3 className="text-[14px] font-black flex items-center gap-2">
            <CalendarDays className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> برنامهٔ امروز
          </h3>
          {todayAppts.length === 0 ? (
            <p className="text-[12px] font-bold py-6 text-center" style={{ color: "var(--fp-text3)" }}>برای امروز قراری نداری. 🎉</p>
          ) : (
            <div className="grid gap-2 mt-3">
              {todayAppts.map((a) => (
                <button key={a.id} onClick={() => toggleDone(a.id)}
                  className="flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-start cursor-pointer transition-all hover:-translate-y-0.5"
                  style={{ borderColor: a.done ? "var(--fp-border)" : "color-mix(in srgb, var(--fp-mint) 40%, transparent)", background: a.done ? "var(--fp-bg)" : "color-mix(in srgb, var(--fp-mint) 6%, transparent)" }}>
                  <span className="font-display text-xl tabular shrink-0" dir="ltr" style={{ color: a.done ? "var(--fp-text3)" : "var(--fp-accent)" }}>{faNum(a.time)}</span>
                  <span className={`min-w-0 flex-1 text-[12.5px] font-black break-words [overflow-wrap:anywhere] ${a.done ? "line-through opacity-60" : ""}`}>{a.title}</span>
                  <span className="w-5 h-5 rounded-md grid place-items-center shrink-0 border"
                    style={{ borderColor: a.done ? "var(--fp-mint)" : "var(--fp-border2)", background: a.done ? "var(--fp-mint)" : "transparent" }}>
                    {a.done && <Check className="w-3.5 h-3.5" strokeWidth={3.5} style={{ color: "#071b16" }} />}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5 rise-in" style={{ ["--d" as string]: "200ms" }}>
          <h3 className="text-[14px] font-black flex items-center gap-2">
            <Bell className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> یادآوری‌های هفتهٔ پیشِ رو
          </h3>
          {reminders.length === 0 ? (
            <p className="text-[12px] font-bold py-6 text-center" style={{ color: "var(--fp-text3)" }}>چیز نگران‌کننده‌ای در راه نیست. 😌</p>
          ) : (
            <div className="grid gap-2 mt-3">
              {reminders.map((r, i) => (
                <div key={i} className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 border"
                  style={{ borderColor: `color-mix(in srgb, ${r.color} 35%, transparent)`, background: `color-mix(in srgb, ${r.color} 7%, transparent)` }}>
                  <span style={{ color: r.color }} className="shrink-0">{r.icon}</span>
                  <span className="min-w-0 flex-1 text-[12px] font-bold leading-6 break-words [overflow-wrap:anywhere]">{r.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "240ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2">
          <TrendingUp className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> تراکنش‌های امروز
        </h3>
        {todayTxs.length === 0 ? (
          <p className="text-[12px] font-bold py-6 text-center" style={{ color: "var(--fp-text3)" }}>امروز هنوز تراکنشی ثبت نشده.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-1.5 mt-3">
            {todayTxs.map((x) => {
              const c = state.categories.find((cc) => cc.id === x.categoryId);
              return (
                <div key={x.id} className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5" style={{ background: "var(--fp-bg)" }}>
                  <CatGlyph icon={c?.icon} color={c?.color} className="w-7 h-7 rounded-lg" iconClass="w-3.5 h-3.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[12px] font-black break-words [overflow-wrap:anywhere]">{x.note || x.title}</span>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {x.isDebtSettlement && <span className="rounded-full border px-1.5 py-0.5 text-[8px] font-bold" style={{ borderColor: "var(--fp-border)", color: "var(--fp-text3)", background: "color-mix(in srgb, var(--fp-text3) 8%, transparent)" }}>تسویه</span>}
                      {x.reimbursable && <span className="rounded-full border px-1.5 py-0.5 text-[8px] font-bold" style={{ borderColor: "var(--fp-border)", color: "var(--fp-text3)", background: "color-mix(in srgb, var(--fp-text3) 8%, transparent)" }}>قابل‌بازگشت</span>}
                    </div>
                  </div>
                  <span className="text-[12px] font-black tabular shrink-0 whitespace-nowrap" style={{ color: x.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>
                    {x.type === "income" ? "+" : "−"}{faMoney(x.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function CoinsMini() { return <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="9" r="6" /><path d="M15.5 5.5a6 6 0 1 1-8 8" strokeLinecap="round" /><path d="M7 9h4M9 7v4" strokeLinecap="round" /></svg>; }
