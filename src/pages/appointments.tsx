/* ---------- صفحهٔ قرارها و برنامه‌ها ---------- */
import { useEffect, useMemo, useState } from "react";
import { Bell, CalendarDays, Clock3, FileDown, Plus, TrendingUp } from "lucide-react";
import { useStore, type AppState, type Appointment, type ImportantDate } from "../lib/data";
import {
  addJalaliMonths, daysBetweenISO, faDate, faMoney, faNum, faTime, fireNotification, inRange, isoToJalali, jalaliFirstOffset,
  jalaliMonthLen, jalaliMonthRange, jalaliShort, jalaliToISO, localISODate, MONTHS_FA, playChime, todayISO,
  nextAnnualJalaliDate, toEnDigits, uid, useNow, WEEKDAYS_FA, WEEKDAYS_MIN,
} from "../lib/utils";
import { DeleteBtn, EditBtn, Field, JalaliPicker, MicButton, Modal, TInput, TSelect, useToast } from "../ui";
import { isNativePlat } from "../lib/native-files";
import { requestNotificationPermission } from "../lib/reminders";
import { dl } from "./shared";

type DueKind = "installment" | "cheque" | "debt" | "credit" | "subscription" | "appointment" | "important" | "recurring" | "goal" | "task";
interface DueCalendarItem { id: string; date: string; title: string; kind: DueKind; amount?: number; detail?: string; }

const DUE_KIND_LABELS: Record<DueKind, string> = {
  installment: "قسط", cheque: "چک", debt: "بدهی", credit: "طلب",
  subscription: "اشتراک", appointment: "قرار", important: "تاریخ مهم",
  recurring: "دوره‌ای", goal: "هدف", task: "کار روزانه",
};
const DUE_KIND_COLORS: Record<DueKind, string> = {
  installment: "var(--fp-accent)", cheque: "var(--fp-sky)", debt: "var(--fp-coral)",
  credit: "var(--fp-mint)", subscription: "#e8b04b", appointment: "var(--fp-text3)", important: "#8f7ae8",
  recurring: "#d879c8", goal: "#4ea8de", task: "#9a7d55",
};
const DUE_KIND_ORDER: DueKind[] = [
  "appointment", "installment", "cheque", "debt", "credit",
  "subscription", "important", "recurring", "goal", "task",
];

function collectDueCalendarItems(state: AppState, view: { jy: number; jm: number }): DueCalendarItem[] {
  const monthRange = jalaliMonthRange(view.jy, view.jm);
  const items: DueCalendarItem[] = [];
  const add = (item: DueCalendarItem) => { if (inRange(item.date, monthRange)) items.push(item); };

  for (const installment of state.installments) {
    for (const [index, month] of (installment.schedule ?? []).entries()) {
      if (!month.paidAt) {
        add({ id: `installment:${installment.id}:${index}`, date: month.due, title: installment.title, kind: "installment", amount: month.amount });
      }
    }
  }
  for (const cheque of state.cheques) {
    if (cheque.status === "pending") {
      add({
        id: `cheque:${cheque.id}`, date: cheque.date,
        title: `${cheque.person} · ${cheque.bank}`, kind: "cheque", amount: cheque.amount,
        detail: cheque.kind === "in" ? "دریافتی" : "پرداختی",
      });
    }
  }
  for (const debt of state.debts) {
    if ((debt.kind === "debt" || debt.kind === "credit") && debt.due && debt.amount - debt.paid > 0) {
      add({
        id: `debt:${debt.id}`, date: debt.due, title: debt.person,
        kind: debt.kind, amount: debt.amount - debt.paid,
        detail: debt.note,
      });
    }
  }
  for (const subscription of state.subscriptions) {
    add({
      id: `subscription:${subscription.id}`, date: subscription.renew,
      title: subscription.name, kind: "subscription", amount: subscription.amount,
    });
  }
  for (const appointment of state.appointments) {
    add({
      id: `appointment:${appointment.id}`, date: appointment.date, title: appointment.title,
      kind: "appointment", detail: `${appointment.time}${appointment.done ? " · انجام‌شده" : ""}`,
    });
  }
  for (const importantDate of state.important_dates ?? []) {
    let date = importantDate.date;
    if (importantDate.annual) {
      const original = isoToJalali(importantDate.date);
      if (original.jm !== view.jm) continue;
      date = jalaliToISO(view.jy, original.jm, Math.min(original.jd, jalaliMonthLen(view.jy, original.jm)));
    }
    add({
      id: `important:${importantDate.id}`, date, title: importantDate.title, kind: "important",
      detail: `${importantDateCategoryLabel(importantDate.category)}${importantDate.annual ? " · هر سال" : ""}`,
    });
  }
  for (const goal of state.savings_goals) {
    if (goal.deadline && goal.saved < goal.target) {
      add({
        id: `goal:${goal.id}`, date: goal.deadline, title: goal.title, kind: "goal",
        amount: goal.target - goal.saved,
      });
    }
  }
  const monthLength = jalaliMonthLen(view.jy, view.jm);
  for (const item of state.recurring) {
    add({
      id: `recurring:${item.id}`,
      date: jalaliToISO(view.jy, view.jm, Math.min(item.dayOfMonth, monthLength)),
      title: item.title,
      kind: "recurring",
      amount: item.amount,
      detail: item.type === "income" ? "درآمد ماهانه" : "هزینهٔ ماهانه",
    });
  }
  for (const task of state.daily_tasks) {
    if (!task.done) {
      add({ id: `task:${task.id}`, date: task.date, title: task.title, kind: "task" });
    }
  }
  return items;
}

export default function AppointmentsPage() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const now = useNow();
  const today = localISODate(now);
  const t = isoToJalali(today);
  const [view, setView] = useState({ jy: t.jy, jm: t.jm });
  const [calendarTab, setCalendarTab] = useState<"appointments" | "due">("due");
  const [selDay, setSelDay] = useState(today);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [openForm, setOpenForm] = useState(false);
  const [importantDateEditing, setImportantDateEditing] = useState<ImportantDate | null>(null);
  const [openImportantDateForm, setOpenImportantDateForm] = useState(false);

  const len = jalaliMonthLen(view.jy, view.jm);
  const off = jalaliFirstOffset(view.jy, view.jm);
  const nav = (n: number) => setView(addJalaliMonths(view.jy, view.jm, n));

  const dayEvents = state.appointments.filter((a) => a.date === selDay).sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = state.appointments
    .filter((a) => a.date >= today && !a.done)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 5);
  const upcomingImportantDates = (state.important_dates ?? [])
    .map((item) => ({
      item,
      nextDate: item.annual ? nextAnnualJalaliDate(item.date, today) : item.date,
    }))
    .map((entry) => ({ ...entry, daysRemaining: daysBetweenISO(today, entry.nextDate) }))
    .sort((a, b) =>
      Number(a.daysRemaining < 0) - Number(b.daysRemaining < 0) ||
      a.daysRemaining - b.daysRemaining || a.nextDate.localeCompare(b.nextDate));
  const dueItems = useMemo(() => collectDueCalendarItems(state, view), [state, view]);
  const dueItemsByDate = useMemo(() => {
    const grouped = new Map<string, DueCalendarItem[]>();
    for (const item of dueItems) grouped.set(item.date, [...(grouped.get(item.date) ?? []), item]);
    return grouped;
  }, [dueItems]);
  const selectedDueItems = dueItemsByDate.get(selDay) ?? [];
  const navigateDueMonth = (amount: number) => {
    const next = addJalaliMonths(view.jy, view.jm, amount);
    setView(next);
    setSelDay(jalaliToISO(next.jy, next.jm, 1));
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <div>
          <h1 className="font-display text-3xl md:text-4xl">قرارها و برنامه‌ها</h1>
          <p className="text-[12.5px] font-bold mt-1 flex items-center gap-2" style={{ color: "var(--fp-text3)" }}>
            <Clock3 className="w-4 h-4" style={{ color: "var(--fp-accent)" }} />
            <span className="tabular text-[15px]" style={{ color: "var(--fp-mint)" }} dir="ltr">{faTime(now)}</span>
            (۲۴ ساعته) · {WEEKDAYS_FA[(now.getDay() + 1) % 7]}، {faNum(t.jd)} {MONTHS_FA[t.jm - 1]} {faNum(t.jy)}
          </p>
        </div>
        <button className="btn btn-gold" onClick={() => { setEditing(null); setOpenForm(true); }}>
          <Plus className="w-4 h-4" strokeWidth={3} /> قرار جدید
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 rise-in" role="tablist" aria-label="نمای تقویم">
        <button role="tab" aria-selected={calendarTab === "appointments"} className={`chip ${calendarTab === "appointments" ? "chip-on" : ""}`} onClick={() => setCalendarTab("appointments")}>قرارها</button>
        <button role="tab" aria-selected={calendarTab === "due"} className={`chip ${calendarTab === "due" ? "chip-on" : ""}`}
          onClick={() => { setCalendarTab("due"); setView({ jy: t.jy, jm: t.jm }); setSelDay(today); }}>
          تقویم سررسیدها
        </button>
      </div>

      <div className="card p-4 flex flex-wrap items-center gap-3 rise-in" style={{ ["--d" as string]: "40ms" }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
          style={{ background: state.prefs.notifyEnabled ? "color-mix(in srgb, var(--fp-mint) 14%, transparent)" : "var(--fp-bg3)", color: state.prefs.notifyEnabled ? "var(--fp-mint)" : "var(--fp-text3)" }}>
          <Bell className="w-5 h-5" />
        </span>
        <div className="flex-1 min-w-[180px]">
          <p className="text-[13px] font-black">یادآور صوتی قرارها</p>
          <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>
            {state.prefs.notifyEnabled
              ? "فعال — سرِ ساعت، زنگ می‌خورد و اعلان می‌آید (حتی اگر برنامه در پس‌زمینه باشد)"
              : "وقتی وقت قرار برسد، زنگ صوتی + اعلان سیستم می‌گیرید"}
          </p>
        </div>
        {state.prefs.notifyEnabled ? (
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => { playChime(1); void fireNotification("فایننس‌پرو", "یادآور صوتی کار می‌کند 🔔"); }}>تست زنگ</button>
            <button className="btn btn-danger btn-sm" onClick={() => { mutate((d) => { d.prefs.notifyEnabled = false; }, "یادآور صوتی غیرفعال شد"); toast("ok", "یادآور صوتی خاموش شد."); }}>غیرفعال</button>
          </div>
        ) : (
          <button className="btn btn-mint btn-sm" onClick={async () => {
            if (isNativePlat()) {
              /* در اپ، اجازهٔ اعلان بومی (POST_NOTIFICATIONS) گرفته می‌شود —
                 WebView اجازهٔ Notification مرورگری ندارد */
              const granted = await requestNotificationPermission();
              if (!granted) return toast("warn", "اجازهٔ اعلان داده نشد — از تنظیمات گوشی، اعلان‌ها را برای فایننس‌پرو روشن کنید.");
              mutate((d) => { d.prefs.notifyEnabled = true; }, "یادآور قرارها فعال شد");
              toast("ok", "یادآور فعال شد — سرِ ساعتِ قرارها اعلان می‌گیرید، حتی اگر اپ بسته باشد.");
              return;
            }
            let granted = true;
            if ("Notification" in window && Notification.permission === "default") {
              granted = (await Notification.requestPermission()) === "granted";
            } else if ("Notification" in window && Notification.permission === "denied") {
              granted = false;
            }
            if (!granted) return toast("warn", "اجازهٔ اعلان داده نشد — از تنظیمات مرورگر اجازه بدهید.");
            mutate((d) => { d.prefs.notifyEnabled = true; }, "یادآور صوتی فعال شد");
            playChime(1);
            toast("ok", "یادآور صوتی فعال شد — سرِ ساعتِ قرارها زنگ می‌خورد.");
          }}>فعال‌سازی</button>
        )}
      </div>

      {calendarTab === "appointments" && <div className="grid lg:grid-cols-2 gap-5">
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "70ms" }}>
          <div className="flex items-center justify-between mb-4">
            <button className="icon-btn" onClick={() => nav(1)}><ChevL /></button>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg">{MONTHS_FA[view.jm - 1]} {faNum(view.jy)}</span>
              {!(view.jy === t.jy && view.jm === t.jm) && (
                <button className="chip !py-0.5" onClick={() => { setView({ jy: t.jy, jm: t.jm }); setSelDay(today); }}>امروز</button>
              )}
            </div>
            <button className="icon-btn" onClick={() => nav(-1)}><ChevR /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
            {WEEKDAYS_MIN.map((d) => <span key={d} className="text-[10.5px] font-black py-1" style={{ color: "var(--fp-text3)" }}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: off }).map((_, i) => <span key={`e${i}`} />)}
            {Array.from({ length: len }).map((_, i) => {
              const d = i + 1;
              const iso = jalaliToISO(view.jy, view.jm, d);
              const evs = state.appointments.filter((a) => a.date === iso);
              const isSel = selDay === iso;
              const isToday = iso === today;
              return (
                <button key={d} onClick={() => setSelDay(iso)}
                  className="relative rounded-lg py-2 text-[12.5px] font-bold tabular cursor-pointer transition-all duration-150 hover:scale-105"
                  style={{
                    background: isSel ? "var(--fp-accent)" : isToday ? "var(--fp-bg3)" : "transparent",
                    color: isSel ? "#071b16" : evs.length ? "var(--fp-text)" : "var(--fp-text2)",
                    border: isToday && !isSel ? "1px dashed var(--fp-border2)" : "1px solid transparent",
                  }}>
                  {faNum(d)}
                  {evs.length > 0 && (
                    <span className="absolute bottom-1 right-1/2 translate-x-1/2 flex gap-[2px]">
                      {evs.slice(0, 3).map((e) => (
                        <i key={e.id} className="w-1 h-1 rounded-full not-italic" style={{ background: isSel ? "#071b16" : "var(--fp-mint)" }} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-5">
            <p className="text-[12px] font-black mb-2" style={{ color: "var(--fp-text3)" }}>برنامه‌های {faDate(selDay)}</p>
            {dayEvents.length === 0 && <p className="text-[12px] font-bold py-4 text-center" style={{ color: "var(--fp-text3)" }}>قراری در این روز نیست.</p>}
            <div className="grid gap-2">
              {dayEvents.map((a) => (
                <div key={a.id} className="group flex flex-wrap items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors hover:border-[var(--fp-mint)]" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                  <span className="text-[12px] font-black tabular px-2 py-1 rounded-lg" style={{ background: "var(--fp-bg3)", color: "var(--fp-accent)" }} dir="ltr">{faNum(a.time)}</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[13px] font-black break-words [overflow-wrap:anywhere] ${a.done ? "line-through opacity-50" : ""}`}>{a.title}</p>
                    {a.note && <p className="text-[10.5px] font-bold break-words [overflow-wrap:anywhere]" style={{ color: "var(--fp-text3)" }}>{a.note}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button className="icon-btn !w-8 !h-8" title={a.done ? "برگرداندن" : "انجام شد"}
                      onClick={() => mutate((d) => { const x = d.appointments.find((y) => y.id === a.id); if (x) x.done = !x.done; })}>
                      <span className="w-4 h-4 rounded-full border-2 grid place-items-center" style={{ borderColor: a.done ? "var(--fp-mint)" : "var(--fp-border2)", background: a.done ? "var(--fp-mint)" : "transparent" }}>
                        {a.done && <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="#071b16" strokeWidth="4"><path d="M5 13l4 4 10-10" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                      </span>
                    </button>
                    <button className="icon-btn !w-8 !h-8" title="خروجی ICS"
                      onClick={() => {
                        const [y, m, dd] = a.date.split("-");
                        const [hh, mm] = a.time.split(":");
                        const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FinancePro//FA//", "BEGIN:VEVENT",
                          `UID:${a.id}@financepro`, `DTSTART:${y}${m}${dd}T${hh}${mm}00`, `SUMMARY:${a.title.replace(/[,;]/g, " ")}`,
                          "END:VEVENT", "END:VCALENDAR"].join("\r\n");
                        dl(new Blob([ics], { type: "text/calendar" }), "appointment.ics");
                        toast("ok", "فایل ICS دانلود شد.");
                      }}>
                      <FileDown className="w-4 h-4" />
                    </button>
                    <EditBtn onClick={() => { setEditing(a); setOpenForm(true); }} />
                    <DeleteBtn onClick={() => trashItem("appointments", a.id, a.title)} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-5">
          <div className="card p-5 rise-in" style={{ ["--d" as string]: "130ms" }}>
            <h3 className="text-[14px] font-black flex items-center gap-2"><TrendingUp className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> پیشِ رو</h3>
            <div className="grid gap-2 mt-3">
              {upcoming.length === 0 && <p className="text-[12px] font-bold text-center py-4" style={{ color: "var(--fp-text3)" }}>قرار آینده‌ای نیست.</p>}
              {upcoming.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-xl px-3.5 py-3 border transition-all hover:-translate-y-0.5" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                  <div className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: "color-mix(in srgb, var(--fp-mint) 12%, transparent)", color: "var(--fp-mint)" }}>
                    <CalendarDays className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-black break-words [overflow-wrap:anywhere]">{a.title}</p>
                    <p className="text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>{jalaliShort(a.date)} · ساعت {faNum(a.time)}</p>
                  </div>
                  {a.date === today && <span className="chip !cursor-default" style={{ color: "var(--fp-coral)", borderColor: "var(--fp-coral)" }}>امروز</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>}
      {calendarTab === "due" && (
        <DueDateCalendar
          view={view}
          today={t}
          todayDate={today}
          selectedDate={selDay}
          itemsByDate={dueItemsByDate}
          selectedItems={selectedDueItems}
          onNavigate={navigateDueMonth}
          onToday={() => { setView({ jy: t.jy, jm: t.jm }); setSelDay(today); }}
          onSelectDate={setSelDay}
        />
      )}
      <ApptForm open={openForm} onClose={() => { setOpenForm(false); setEditing(null); }} editing={editing} />

      <section className="card p-5 rise-in">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-[14px] font-black">تاریخ‌های مهم</h2>
            <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>تولد، بیمه، معاینه فنی و قراردادها</p>
          </div>
          <button className="btn btn-gold btn-sm" onClick={() => { setImportantDateEditing(null); setOpenImportantDateForm(true); }}>
            <Plus className="w-4 h-4" strokeWidth={3} /> تاریخ جدید
          </button>
        </div>
        {upcomingImportantDates.length === 0 ? (
          <p className="text-[12px] font-bold py-5 text-center" style={{ color: "var(--fp-text3)" }}>تاریخ مهمی برای نمایش ندارید.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            {upcomingImportantDates.map(({ item, nextDate, daysRemaining }) => (
              <div key={item.id} className="flex items-center gap-3 rounded-xl border px-3.5 py-3"
                style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                <CalendarDays className="w-5 h-5 shrink-0" style={{ color: "var(--fp-accent)" }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-black truncate">{item.title}</p>
                  <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>
                    {importantDateCategoryLabel(item.category)} · {faDate(nextDate)} · {item.annual ? "هر سال" : "یک‌بار"}
                  </p>
                </div>
                <span className="chip !cursor-default !py-1 shrink-0" style={{ color: daysRemaining === 0 ? "var(--fp-coral)" : "var(--fp-mint)" }}>
                  {daysRemaining < 0 ? "گذشته" : daysRemaining === 0 ? "امروز" : `${faNum(daysRemaining)} روز`}
                </span>
                <EditBtn onClick={() => { setImportantDateEditing(item); setOpenImportantDateForm(true); }} />
                <DeleteBtn onClick={() => { trashItem("important_dates", item.id, item.title); toast("warn", "تاریخ مهم حذف شد."); }} />
              </div>
            ))}
          </div>
        )}
      </section>
      <ImportantDateForm
        open={openImportantDateForm}
        editing={importantDateEditing}
        onClose={() => { setOpenImportantDateForm(false); setImportantDateEditing(null); }}
      />
    </div>
  );
}

function DueDateCalendar({ view, today, todayDate, selectedDate, itemsByDate, selectedItems, onNavigate, onToday, onSelectDate }: {
  view: { jy: number; jm: number };
  today: { jy: number; jm: number };
  todayDate: string;
  selectedDate: string;
  itemsByDate: Map<string, DueCalendarItem[]>;
  selectedItems: DueCalendarItem[];
  onNavigate: (amount: number) => void;
  onToday: () => void;
  onSelectDate: (date: string) => void;
}) {
  const len = jalaliMonthLen(view.jy, view.jm);
  const off = jalaliFirstOffset(view.jy, view.jm);
  return (
    <section className="card p-5 rise-in">
      <div className="flex items-center justify-between mb-4">
        <button type="button" className="icon-btn" onClick={() => onNavigate(1)} aria-label="ماه بعد"><ChevL /></button>
        <div className="flex items-center gap-2">
          <span className="font-display text-lg">{MONTHS_FA[view.jm - 1]} {faNum(view.jy)}</span>
          {!(view.jy === today.jy && view.jm === today.jm) && (
            <button type="button" className="chip !py-0.5" onClick={onToday}>امروز</button>
          )}
        </div>
        <button type="button" className="icon-btn" onClick={() => onNavigate(-1)} aria-label="ماه قبل"><ChevR /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
        {WEEKDAYS_MIN.map((day) => <span key={day} className="text-[10.5px] font-black py-1" style={{ color: "var(--fp-text3)" }}>{day}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: off }).map((_, index) => <span key={`due-empty-${index}`} />)}
        {Array.from({ length: len }).map((_, index) => {
          const day = index + 1;
          const iso = jalaliToISO(view.jy, view.jm, day);
          const dayItems = itemsByDate.get(iso) ?? [];
          const isSelected = selectedDate === iso;
          const isToday = iso === todayDate;
          const kinds = [...new Set(dayItems.map((item) => item.kind))];
          return (
            <button key={day} type="button" onClick={() => onSelectDate(iso)} aria-label={`${faNum(day)}، ${faNum(dayItems.length)} مورد`}
              className="relative min-h-12 rounded-lg py-1 text-[12.5px] font-bold tabular cursor-pointer transition-all duration-150 hover:scale-105"
              style={{
                background: isSelected ? "var(--fp-accent)" : isToday ? "var(--fp-bg3)" : "transparent",
                color: isSelected ? "#071b16" : dayItems.length ? "var(--fp-text)" : "var(--fp-text2)",
                border: isToday && !isSelected ? "1px dashed var(--fp-border2)" : "1px solid transparent",
              }}>
              {faNum(day)}
              {dayItems.length > 0 && (
                <span className="absolute inset-x-0 bottom-0.5 flex flex-wrap items-center justify-center gap-[2px] px-0.5">
                  {kinds.map((kind) => <i key={kind} className="w-1 h-1 rounded-full not-italic" style={{ background: DUE_KIND_COLORS[kind] }} />)}
                  <span className="text-[8px] font-black leading-none" style={{ color: isSelected ? "#071b16" : "var(--fp-text3)" }}>{faNum(dayItems.length)}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1" aria-label="راهنمای رنگ تقویم">
        {DUE_KIND_ORDER.map((kind) => (
          <span key={kind} className="flex items-center gap-1 text-[9.5px] font-bold whitespace-nowrap" style={{ color: "var(--fp-text3)" }}>
            <i className="w-2 h-2 rounded-full not-italic" style={{ background: DUE_KIND_COLORS[kind] }} />
            {DUE_KIND_LABELS[kind]}
          </span>
        ))}
      </div>
      <div className="mt-5">
        <p className="text-[12px] font-black mb-2" style={{ color: "var(--fp-text3)" }}>سررسیدهای {faDate(selectedDate)}</p>
        {selectedItems.length === 0 ? (
          <p className="text-[12px] font-bold py-4 text-center" style={{ color: "var(--fp-text3)" }}>برای این روز سررسیدی ثبت نشده است.</p>
        ) : (
          <div className="grid gap-2">
            {selectedItems.map((item) => (
              <div key={item.id} className="flex items-center gap-3 rounded-xl border px-3.5 py-2.5"
                style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: DUE_KIND_COLORS[item.kind] }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-black truncate">{item.title}</p>
                  {item.detail && <p className="text-[10px] font-bold mt-0.5 truncate" style={{ color: "var(--fp-text3)" }}>{item.detail}</p>}
                </div>
                <span className="chip !py-0.5 !text-[10px] shrink-0" style={{ color: DUE_KIND_COLORS[item.kind] }}>{DUE_KIND_LABELS[item.kind]}</span>
                {item.amount !== undefined && <span className="text-[11.5px] font-black tabular whitespace-nowrap">{faMoney(item.amount)} تومان</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

const IMPORTANT_DATE_CATEGORIES: ImportantDate["category"][] = ["birthday", "insurance", "car", "contract", "other"];
const importantDateCategoryLabel = (category: ImportantDate["category"]): string => ({
  birthday: "تولد", insurance: "بیمه", car: "خودرو", contract: "قرارداد", other: "سایر",
})[category];

function ImportantDateForm({ open, onClose, editing }: {
  open: boolean; onClose: () => void; editing: ImportantDate | null;
}) {
  const { mutate } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState<ImportantDate["category"]>("other");
  const [annual, setAnnual] = useState(false);
  const [remindDaysBefore, setRemindDaysBefore] = useState(1);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setDate(editing.date);
      setCategory(editing.category);
      setAnnual(editing.annual);
      setRemindDaysBefore(editing.remindDaysBefore);
      setNote(editing.note ?? "");
    } else {
      setTitle("");
      setDate(todayISO());
      setCategory("other");
      setAnnual(false);
      setRemindDaysBefore(1);
      setNote("");
    }
  }, [open, editing]);

  const save = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return toast("warn", "عنوان تاریخ مهم را بنویسید.");
    const value: ImportantDate = {
      id: editing?.id ?? uid(), title: cleanTitle, date, category, annual,
      remindDaysBefore, note: note.trim() || undefined,
    };
    mutate((d) => {
      if (editing) {
        const existing = d.important_dates.find((item) => item.id === editing.id);
        if (existing) Object.assign(existing, value);
      } else {
        d.important_dates.push(value);
      }
    }, `تاریخ مهم «${cleanTitle}» ${editing ? "ویرایش شد" : "ثبت شد"}`);
    toast("ok", editing ? "تاریخ مهم ویرایش شد." : "تاریخ مهم ثبت شد.");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? "ویرایش تاریخ مهم" : "تاریخ مهم جدید"}>
      <div className="grid gap-3.5">
        <Field label="عنوان"><TInput value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثلاً: تمدید بیمهٔ خودرو" /></Field>
        <Field label="تاریخ (شمسی)"><JalaliPicker value={date} onChange={setDate} /></Field>
        <Field label="دسته‌بندی">
          <TSelect value={category} onChange={(event) => setCategory(event.target.value as ImportantDate["category"])}>
            {IMPORTANT_DATE_CATEGORIES.map((item) => <option key={item} value={item}>{importantDateCategoryLabel(item)}</option>)}
          </TSelect>
        </Field>
        <label className="flex items-center gap-2 text-[12px] font-bold cursor-pointer">
          <input type="checkbox" checked={annual} onChange={(event) => setAnnual(event.target.checked)} />
          تکرار سالانه بر اساس تقویم شمسی
        </label>
        <Field label="یادآوری چند روز قبل">
          <TSelect value={remindDaysBefore} onChange={(event) => setRemindDaysBefore(Number(event.target.value))}>
            <option value={1}>۱ روز قبل</option><option value={3}>۳ روز قبل</option><option value={7}>۷ روز قبل</option>
          </TSelect>
        </Field>
        <Field label="یادداشت (اختیاری)"><TInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        <div className="flex justify-end gap-2 mt-1">
          <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
          <button className="btn btn-gold" onClick={save}><Plus className="w-4 h-4" strokeWidth={3} /> ذخیره</button>
        </div>
      </div>
    </Modal>
  );
}

function ChevL() { return <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>; }
function ChevR() { return <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>; }

const nextHourTime = () => {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return `${String(d.getHours()).padStart(2, "0")}:00`;
};

function ApptForm({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: Appointment | null }) {
  const { mutate } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("18:00");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) { setTitle(editing.title); setDate(editing.date); setTime(editing.time); setNote(editing.note ?? ""); }
    else { setTitle(""); setDate(todayISO()); setTime(nextHourTime()); setNote(""); }
  }, [open, editing]);

  const save = () => {
    if (!title.trim()) return toast("warn", "عنوان قرار را بنویسید.");
    const normalizedTime = toEnDigits(time.trim());
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(normalizedTime)) {
      return toast("warn", "ساعت را به قالب ۲۴ ساعته مثل 18:30 وارد کنید.");
    }
    if (editing) {
      mutate((d) => {
        const a = d.appointments.find((x) => x.id === editing.id);
        if (a) Object.assign(a, { title: title.trim(), date, time: normalizedTime, note: note.trim() || undefined });
      }, `قرار «${title.trim()}» ویرایش شد`);
      toast("ok", "قرار ویرایش شد.");
    } else {
      mutate((d) => {
        d.appointments.push({ id: uid(), title: title.trim(), date, time: normalizedTime, note: note.trim() || undefined });
      }, `قرار «${title.trim()}» ثبت شد`);
      toast("ok", "قرار ثبت شد.");
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? "ویرایش قرار" : "قرار جدید"}>
      <div className="grid gap-3.5">
        <Field label="عنوان">
          <div className="flex gap-2">
            <TInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: جلسه با تیم" autoFocus />
            <MicButton onText={(t) => setTitle(t)} baseText={title} />
          </div>
        </Field>
        <Field label="تاریخ (شمسی)"><JalaliPicker value={date} onChange={setDate} /></Field>
        <Field label="ساعت (۲۴ ساعته)"><TInput dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} placeholder="18:00" /></Field>
        <Field label="یادداشت"><TInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2 mt-1">
          <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
          <button className="btn btn-gold" onClick={save}><Plus className="w-4 h-4" strokeWidth={3} /> ذخیره</button>
        </div>
      </div>
    </Modal>
  );
}
