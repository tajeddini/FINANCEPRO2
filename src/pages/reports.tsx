/* ---------- صفحهٔ گزارش‌ها و تحلیل ---------- */
import { useMemo, useRef, useState } from "react";
import { ArrowLeftRight, BarChart3, Copy, Download, FileDown, MessageCircle, Printer, Shield, Sparkles, Target, TrendingUp } from "lucide-react";
import { printOrPdf } from "../lib/pdf";
import { BarChart, Bar as RBar, XAxis, YAxis, Tooltip as RTooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { catById, getTags, isReportableTx, useStore, type AppState, type Tx } from "../lib/data";
import { addJalaliMonths, copyText, faDate, faMoney, faNum, inRange, jalaliDateStr, jalaliMonthRange, jalaliToday, MONTHS_FA, todayISO } from "../lib/utils";
import { Bar, Field, Modal, PeriodFilter, TInput, usePeriod, useToast } from "../ui";
import { computeBadges, computeHealthScore, Forecast, Heatmap, ScoreRing } from "../widgets";
import { exportExcel, exportCSV } from "../excel";
import { callAI, hasAIConfig, type AIMessage } from "../lib/ai";
import { SimpleMarkdown } from "../lib/simple-md";
import { computeAccountPeriodBalances } from "../lib/period-balances";

const fmtSignedMoney = (n: number) => `${n < 0 ? "−" : ""}${faMoney(n)}`;

function BalanceCell({ label, value, color = "var(--fp-text)" }: { label: string; value: string; color?: string }) {
  return (
    <div className="min-w-0">
      <p className="font-bold leading-4" style={{ color: "var(--fp-text3)" }}>{label}</p>
      <p className="font-black tabular whitespace-nowrap mt-0.5" style={{ color }}>{value}</p>
    </div>
  );
}

function getExpenseBreakdown(s: AppState, txs: Tx[]): Map<string, number> {
  const byCategory = new Map<string, number>();
  for (const tx of txs.filter((x) => x.type === "expense" && isReportableTx(x))) {
    const name = catById(s, tx.categoryId)?.name ?? "نامشخص";
    byCategory.set(name, (byCategory.get(name) ?? 0) + tx.amount);
  }
  return byCategory;
}

export function buildFinancialContext(s: AppState): string {
  const today = jalaliToday();
  const current = { jy: today.jy, jm: today.jm };
  const previous = addJalaliMonths(today.jy, today.jm, -1);
  const currentRange = jalaliMonthRange(current.jy, current.jm);
  const currentTransactions = s.transactions.filter((tx) => inRange(tx.date, currentRange));
  const reportableCurrentTransactions = currentTransactions.filter(isReportableTx);
  const periodSummary = (month: { jy: number; jm: number }) => {
    const range = jalaliMonthRange(month.jy, month.jm);
    const txs = s.transactions.filter((tx) => inRange(tx.date, range) && isReportableTx(tx));
    const income = txs.filter((tx) => tx.type === "income").reduce((sum, tx) => sum + tx.amount, 0);
    const expense = txs.filter((tx) => tx.type === "expense").reduce((sum, tx) => sum + tx.amount, 0);
    const categories = [...getExpenseBreakdown(s, txs).entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, amount]) => ({ category, amount }));
    return {
      month: `${MONTHS_FA[month.jm - 1]} ${month.jy}`,
      income,
      expense,
      net: income - expense,
      savingsRatePercent: income > 0 ? Math.round(((income - expense) / income) * 100) : 0,
      topExpenseCategories: categories,
    };
  };
  const currentSummary = periodSummary(current);
  const currentMonthExpenseByCategoryId = new Map<string, number>();
  for (const tx of reportableCurrentTransactions) {
    if (tx.type === "expense") {
      currentMonthExpenseByCategoryId.set(
        tx.categoryId,
        (currentMonthExpenseByCategoryId.get(tx.categoryId) ?? 0) + tx.amount,
      );
    }
  }
  const budgets = s.budgets.map((budget) => {
    const category = catById(s, budget.categoryId);
    const spent = currentMonthExpenseByCategoryId.get(budget.categoryId) ?? 0;
    return {
      category: category?.name ?? "نامشخص",
      limit: budget.limit,
      spent,
      remaining: budget.limit - spent,
    };
  });
  const openDebts = s.debts
    .map((debt) => ({ kind: debt.kind, person: debt.person, remaining: Math.max(0, debt.amount - debt.paid), due: debt.due }))
    .filter((debt) => debt.remaining > 0);
  const debtsSummary = {
    debt: {
      count: openDebts.filter((item) => item.kind === "debt").length,
      totalRemaining: openDebts.filter((item) => item.kind === "debt").reduce((sum, item) => sum + item.remaining, 0),
    },
    credit: {
      count: openDebts.filter((item) => item.kind === "credit").length,
      totalRemaining: openDebts.filter((item) => item.kind === "credit").reduce((sum, item) => sum + item.remaining, 0),
    },
    custody: {
      count: openDebts.filter((item) => item.kind === "custody").length,
      totalRemaining: openDebts.filter((item) => item.kind === "custody").reduce((sum, item) => sum + item.remaining, 0),
    },
    topOpenItems: [...openDebts]
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, 5),
  };
  const unpaidInstallments = s.installments.flatMap((installment) =>
    (installment.schedule ?? [])
      .filter((month) => !month.paidAt)
      .map((month) => ({
        title: installment.title,
        due: month.due,
        amount: month.amount,
      })),
  );
  const upcomingInstallments = unpaidInstallments
    .filter((month) => month.due >= todayISO())
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 3);
  const installmentsSummary = {
    count: unpaidInstallments.length,
    totalRemaining: unpaidInstallments.reduce((sum, month) => sum + month.amount, 0),
    nextUpcoming: upcomingInstallments,
  };
  return JSON.stringify({
    currency: "تومان",
    accounts: s.accounts.map(({ name, type, balance }) => ({ name, type, balance })),
    currentMonth: {
      ...currentSummary,
      topTransactions: [...reportableCurrentTransactions]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5)
        .map(({ title, type, amount, date }) => ({ title, type, amount, date })),
    },
    previousMonth: periodSummary(previous),
    totalAccountBalance: s.accounts.reduce((sum, account) => sum + account.balance, 0),
    budgets: budgets.slice(0, 8),
    debtsSummary,
    installmentsSummary,
  });
}

/* ---------- گزارش هوشمند — متن جامع و ساختاریافته برای تحلیل با هوش مصنوعی ---------- */
function buildSmartReport(s: AppState): string {
  const t = jalaliToday();
  const mr = jalaliMonthRange(t.jy, t.jm);
  const txs = s.transactions.filter((x) => isReportableTx(x) && inRange(x.date, mr));
  const income = txs.filter((x) => x.type === "income").reduce((a, x) => a + x.amount, 0);
  const expense = txs.filter((x) => x.type === "expense").reduce((a, x) => a + x.amount, 0);
  const total = s.accounts.reduce((a, x) => a + x.balance, 0);
  const L: string[] = [];
  L.push(`# گزارش مالی فایننس‌پرو — ${jalaliDateStr()}`);
  L.push("");
  L.push("این گزارش برای تحلیل توسط هوش مصنوعی تهیه شده است. همهٔ مبالغ به تومان است.");
  L.push("");
  L.push("## ۱. نمای کلی این ماه");
  L.push(`- موجودی کل حساب‌ها: ${faMoney(total)}`);
  L.push(`- درآمد: ${faMoney(income)}`);
  L.push(`- هزینه: ${faMoney(expense)}`);
  L.push(`- تراز (درآمد − هزینه): ${income - expense < 0 ? "−" : ""}${faMoney(income - expense)}`);
  L.push(`- نرخ پس‌انداز: ٪${faNum(income > 0 ? Math.round(((income - expense) / income) * 100) : 0)}`);
  L.push("");
  L.push("## ۲. تفکیک هزینه بر اساس دسته");
  const byCat = getExpenseBreakdown(s, txs);
  [...byCat.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, sum]) => {
    L.push(`- ${name}: ${faMoney(sum)} (٪${faNum(expense > 0 ? Math.round((sum / expense) * 100) : 0)} از کل هزینه)`);
  });
  if (byCat.size === 0) L.push("- هزینه‌ای ثبت نشده.");
  L.push("");
  L.push("## ۳. رفتار خرج بر اساس برچسب");
  const byTag = new Map<string, number>();
  let untagged = 0;
  for (const x of txs.filter((x) => x.type === "expense")) {
    const tg = x.tag ? getTags(s).find((g) => g.id === x.tag) : undefined;
    if (!tg) { untagged += x.amount; continue; }
    byTag.set(tg.label, (byTag.get(tg.label) ?? 0) + x.amount);
  }
  [...byTag.entries()].sort((a, b) => b[1] - a[1]).forEach(([label, sum]) => L.push(`- ${label}: ${faMoney(sum)}`));
  if (untagged > 0) L.push(`- بدون برچسب: ${faMoney(untagged)}`);
  if (byTag.size === 0 && untagged === 0) L.push("- داده‌ای نیست.");
  L.push("");
  L.push("## ۴. بودجه‌ها");
  const currentMonthExpenseByCategoryId = new Map<string, number>();
  for (const tx of txs) {
    if (tx.type === "expense") {
      currentMonthExpenseByCategoryId.set(
        tx.categoryId,
        (currentMonthExpenseByCategoryId.get(tx.categoryId) ?? 0) + tx.amount,
      );
    }
  }
  if (s.budgets.length === 0) L.push("- بودجه‌ای تعریف نشده.");
  s.budgets.forEach((b) => {
    const name = catById(s, b.categoryId)?.name ?? "نامشخص";
    const spent = currentMonthExpenseByCategoryId.get(b.categoryId) ?? 0;
    L.push(`- ${name}: سقف ${faMoney(b.limit)} · خرج‌شده ${faMoney(spent)} · ${spent > b.limit ? "مازاد بر سقف!" : "باقی‌مانده " + faMoney(b.limit - spent)}`);
  });
  L.push("");
  L.push("## ۵. بدهی‌ها و طلب‌ها");
  const obligations = s.debts.filter((d) => (d.kind === "debt" || d.kind === "credit") && d.amount - d.paid > 0);
  if (obligations.length === 0) L.push("- بدهی یا طلبی نیست.");
  obligations.forEach((d) => L.push(`- ${d.kind === "debt" ? "بدهی به" : "طلب از"} ${d.person}: ${faMoney(d.amount - d.paid)} باقی‌مانده`));
  const custodyEntries = s.debts.filter((d) => d.kind === "custody" && d.amount - d.paid > 0);
  if (custodyEntries.length > 0) {
    L.push("");
    L.push("## امانت‌های نزد شما (وجه متعلق به دیگران، نه بدهی شخصی)");
    custodyEntries.forEach((d) => L.push(`- امانت نزد شما از طرف ${d.person}: ${faMoney(d.amount - d.paid)} باقی‌مانده`));
  }
  L.push("");
  L.push("## ۶. اهداف پس‌انداز");
  if (s.savings_goals.length === 0) L.push("- هدفی نیست.");
  s.savings_goals.forEach((g) => L.push(`- ${g.title}: ${faMoney(g.saved)} از ${faMoney(g.target)} (٪${faNum(g.target > 0 ? Math.round((g.saved / g.target) * 100) : 0)})`));
  L.push("");
  L.push("## ۷. درخواست از هوش مصنوعی");
  L.push("بر اساس این داده‌ها: ۱) وضعیت مالی را در ۳ جمله خلاصه کن، ۲) ۳ نقطهٔ قوت و ۳ نقطهٔ ضعف را بگو، ۳) ۵ راهکار عملی برای ماه بعد بده، ۴) یک بودجه‌بندی پیشنهادی ارائه کن. پاسخ را به فارسی و ساده بده.");
  return L.join("\n");
}

export default function ReportsPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const t = jalaliToday();
  const pf = usePeriod("thisMonth");
  const range = pf.range;
  const monthTxs = state.transactions.filter((x) => inRange(x.date, range));

  const currentMonthRange = jalaliMonthRange(t.jy, t.jm);
  const currentMonthTxs = state.transactions.filter((x) => inRange(x.date, currentMonthRange));
  const lastMonth = addJalaliMonths(t.jy, t.jm, -1);
  const lastRange = useMemo(() => jalaliMonthRange(lastMonth.jy, lastMonth.jm), [lastMonth.jy, lastMonth.jm]);
  const lastMonthTxs = useMemo(
    () => state.transactions.filter((x) => inRange(x.date, lastRange)),
    [state.transactions, lastRange],
  );
  const prevMonthReport = useMemo(() => {
    const balances = computeAccountPeriodBalances(state, lastRange);
    const reportableTransactions = lastMonthTxs.filter(isReportableTx);
    const income = reportableTransactions
      .filter((tx) => tx.type === "income")
      .reduce((sum, tx) => sum + tx.amount, 0);
    const expense = reportableTransactions
      .filter((tx) => tx.type === "expense")
      .reduce((sum, tx) => sum + tx.amount, 0);
    return {
      ...balances,
      income,
      expense,
      net: income - expense,
      reportableCount: reportableTransactions.length,
    };
  }, [state, lastRange, lastMonthTxs]);

  const health = computeHealthScore(state, monthTxs, lastMonthTxs);
  const badges = computeBadges(state);
  const forecast = Forecast({ s: state });

  const chartData = useMemo(() => {
    return forecast.months.map((m, i) => ({
      name: i === 6 ? `${m.label} (پیش‌بینی)` : m.label,
      درآمد: m.income,
      هزینه: m.expense,
    }));
  }, [forecast]);

  /* مقایسهٔ ماه تقویمی جاری در برابر ماه شمسی قبل، مستقل از بازهٔ گزارش */
  const comparison = useMemo(() => {
    const sumBy = (arr: AppState["transactions"]) => {
      const m = new Map<string, number>();
      for (const x of arr.filter((x) => x.type === "expense" && isReportableTx(x))) {
        const name = catById(state, x.categoryId)?.name ?? "نامشخص";
        m.set(name, (m.get(name) ?? 0) + x.amount);
      }
      return m;
    };
    const cur = sumBy(currentMonthTxs);
    const prev = sumBy(lastMonthTxs);
    const names = [...new Set([...cur.keys(), ...prev.keys()])];
    return names
      .map((name) => ({ name, cur: cur.get(name) ?? 0, prev: prev.get(name) ?? 0 }))
      .sort((a, b) => b.cur - a.cur)
      .slice(0, 6);
  }, [currentMonthTxs, lastMonthTxs, state]);

  /* گزارش هوشمند */
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const [question, setQuestion] = useState("");
  const [aiAnswers, setAiAnswers] = useState<{ question: string; answer: string }[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const aiConfigured = hasAIConfig(state.prefs);
  const openReport = () => { setReportText(buildSmartReport(state)); setReportOpen(true); };

  const askAI = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const userQuestion = question.trim();
    if (!userQuestion || aiLoading) return;
    setAiError("");
    setAiLoading(true);
    const history: AIMessage[] = aiAnswers.slice(-3).flatMap(({ question: q, answer }) => [
      { role: "user" as const, content: q },
      { role: "assistant" as const, content: answer },
    ]);
    try {
      const answer = await callAI([
        {
          role: "system",
          content: "IMPORTANT: You must respond ONLY in Persian (Farsi) language, using Persian script. Never respond in English, even if the question or data contains English words. Do not include any English text, translations, or transliterations in your answer, except for unavoidable proper nouns/brand names. | مهم: فقط و فقط به زبان فارسی (با خط فارسی) پاسخ بده. هیچ بخشی از پاسخ نباید انگلیسی باشد.\n\nتو دستیار مالی شخصیِ فارسی‌زبان هستی. بر اساس خلاصهٔ آماری داده‌شده، به پرسش کاربر کوتاه، روشن و کاربردی پاسخ بده. همهٔ ارقام به تومان‌اند. داده‌ها فقط خلاصه‌های تجمیعی‌اند؛ اگر اطلاعات کافی نیست، محدودیت را صادقانه بگو و چیزی را حدس نزن.",
        },
        ...history,
        {
          role: "user",
          content: `خلاصهٔ مالی تجمیعی:\n${buildFinancialContext(state)}\n\nپرسش:\n${userQuestion}\n\n(پاسخ را فقط به فارسی بنویس.)`,
        },
      ], state.prefs);
      setAiAnswers((answers) => [...answers, { question: userQuestion, answer }]);
      setQuestion("");
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "پاسخ‌گویی هوش مصنوعی ناموفق بود.");
    } finally {
      setAiLoading(false);
    }
  };

  /* چاپ / PDF — در اندروید PDF ساخته و ذخیره می‌شود */
  const pageRef = useRef<HTMLDivElement>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const doPdf = async () => {
    setPdfBusy(true);
    try {
      const safeLabel = pf.label.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "report";
      await printOrPdf(pageRef.current, `financepro-report-${safeLabel}`);
    } catch {
      toast("err", "ساخت PDF ناموفق بود — دوباره تلاش کنید.");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="grid gap-5" ref={pageRef}>
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <div>
          <h1 className="font-display text-3xl md:text-4xl flex items-center gap-3">
            <BarChart3 className="w-8 h-8" style={{ color: "var(--fp-accent)" }} /> گزارش‌ها و تحلیل
          </h1>
          <p className="text-[11.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>بازهٔ گزارش: {pf.label}</p>
        </div>
        <div className="flex flex-wrap gap-2" data-nopdf>
          <button className="btn btn-mint btn-sm" onClick={openReport}>
            <Sparkles className="w-4 h-4" /> گزارش هوشمند
          </button>
          <button className="btn btn-gold btn-sm" onClick={() => { exportExcel(state, { txs: monthTxs, periodLabel: pf.label, range: pf.range }); toast("ok", "فایل اکسل چندبرگی دانلود شد."); }}>
            <Download className="w-4 h-4" /> خروجی اکسل
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => { exportCSV(state); toast("ok", "خروجی CSV دانلود شد."); }}>
            <FileDown className="w-4 h-4" /> CSV
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => void doPdf()} disabled={pdfBusy}>
            <Printer className="w-4 h-4" /> {pdfBusy ? "در حال ساخت PDF…" : "چاپ / PDF"}
          </button>
        </div>
      </div>

      <div data-nopdf>
        <PeriodFilter pf={pf} count={<>{faNum(monthTxs.length)} تراکنش</>} className="rise-in" />
      </div>

      <section className="card p-5 rise-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-black">
              گزارش دقیق ماه قبل — {MONTHS_FA[lastMonth.jm - 1]} {faNum(lastMonth.jy)}
            </h2>
            <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>
              {faDate(lastRange.from)} تا {faDate(lastRange.to)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-4">
          <div className="rounded-xl p-3" style={{ background: "var(--fp-bg)" }}>
            <p className="text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>درآمد گزارش‌پذیر</p>
            <p className="text-[13px] font-black tabular mt-1 whitespace-nowrap" style={{ color: "var(--fp-mint)" }}>{faMoney(prevMonthReport.income)}</p>
          </div>
          <div className="rounded-xl p-3" style={{ background: "var(--fp-bg)" }}>
            <p className="text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>هزینه گزارش‌پذیر</p>
            <p className="text-[13px] font-black tabular mt-1 whitespace-nowrap" style={{ color: "var(--fp-coral)" }}>{faMoney(prevMonthReport.expense)}</p>
          </div>
          <div className="rounded-xl p-3" style={{ background: "var(--fp-bg)" }}>
            <p className="text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>تراز ماه</p>
            <p className="text-[13px] font-black tabular mt-1 whitespace-nowrap" style={{ color: prevMonthReport.net < 0 ? "var(--fp-coral)" : "var(--fp-mint)" }}>{fmtSignedMoney(prevMonthReport.net)}</p>
          </div>
          <div className="rounded-xl p-3" style={{ background: "var(--fp-bg)" }}>
            <p className="text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>تعداد تراکنش</p>
            <p className="text-[13px] font-black tabular mt-1" style={{ color: "var(--fp-text)" }}>{faNum(prevMonthReport.reportableCount)}</p>
          </div>
        </div>

        {state.accounts.length === 0 ? (
          <p className="text-[12px] font-bold py-6 text-center" style={{ color: "var(--fp-text3)" }}>حسابی ثبت نشده است.</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto mt-4">
              <table className="w-full min-w-[900px] text-[10.5px] text-start">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--fp-border)", color: "var(--fp-text3)" }}>
                    <th className="py-2 px-2 text-start font-bold">حساب</th>
                    <th className="py-2 px-2 text-end font-bold">موجودی اول ماه (قبل از اولین تراکنش)</th>
                    <th className="py-2 px-2 text-end font-bold">ورودی ماه</th>
                    <th className="py-2 px-2 text-end font-bold">خروجی ماه</th>
                    <th className="py-2 px-2 text-end font-bold">موجودی آخر ماه (بعد از آخرین تراکنش)</th>
                    <th className="py-2 px-2 text-end font-bold">تغییر خالص</th>
                  </tr>
                </thead>
                <tbody>
                  {prevMonthReport.accounts.map((row) => (
                    <tr key={row.accountId} className="border-b" style={{ borderColor: "var(--fp-border)" }}>
                      <td className="py-2.5 px-2 font-black">
                        {row.accountName}
                        {row.activityCount === 0 && <span className="block text-[9px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>تراکنشی در این ماه ثبت نشده</span>}
                      </td>
                      <td className="py-2.5 px-2 text-end font-black tabular whitespace-nowrap">{fmtSignedMoney(row.openingBalance)}</td>
                      <td className="py-2.5 px-2 text-end font-black tabular whitespace-nowrap" style={{ color: "var(--fp-mint)" }}>{faMoney(row.totalIn)}</td>
                      <td className="py-2.5 px-2 text-end font-black tabular whitespace-nowrap" style={{ color: "var(--fp-coral)" }}>{faMoney(row.totalOut)}</td>
                      <td className="py-2.5 px-2 text-end font-black tabular whitespace-nowrap">{fmtSignedMoney(row.closingBalance)}</td>
                      <td className="py-2.5 px-2 text-end font-black tabular whitespace-nowrap" style={{ color: row.change > 0 ? "var(--fp-mint)" : row.change < 0 ? "var(--fp-coral)" : "var(--fp-text3)" }}>
                        {row.change > 0 ? `+${faMoney(row.change)}` : fmtSignedMoney(row.change)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-black" style={{ background: "color-mix(in srgb, var(--fp-accent) 9%, var(--fp-bg))" }}>
                    <td className="py-2.5 px-2">جمع همهٔ حساب‌ها</td>
                    <td className="py-2.5 px-2 text-end tabular whitespace-nowrap">{fmtSignedMoney(prevMonthReport.totals.openingBalance)}</td>
                    <td className="py-2.5 px-2 text-end tabular whitespace-nowrap" style={{ color: "var(--fp-mint)" }}>{faMoney(prevMonthReport.totals.totalIn)}</td>
                    <td className="py-2.5 px-2 text-end tabular whitespace-nowrap" style={{ color: "var(--fp-coral)" }}>{faMoney(prevMonthReport.totals.totalOut)}</td>
                    <td className="py-2.5 px-2 text-end tabular whitespace-nowrap">{fmtSignedMoney(prevMonthReport.totals.closingBalance)}</td>
                    <td className="py-2.5 px-2 text-end tabular whitespace-nowrap" style={{ color: prevMonthReport.totals.change > 0 ? "var(--fp-mint)" : prevMonthReport.totals.change < 0 ? "var(--fp-coral)" : "var(--fp-text3)" }}>
                      {prevMonthReport.totals.change > 0 ? `+${faMoney(prevMonthReport.totals.change)}` : fmtSignedMoney(prevMonthReport.totals.change)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 mt-4 md:hidden">
              {prevMonthReport.accounts.map((row) => (
                <div key={row.accountId} className="rounded-xl border p-3" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-black">{row.accountName}</p>
                    {row.activityCount === 0 && <span className="text-[9px] font-bold" style={{ color: "var(--fp-text3)" }}>تراکنشی در این ماه ثبت نشده</span>}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-3 text-[10px]">
                    <BalanceCell label="موجودی اول ماه (قبل از اولین تراکنش)" value={fmtSignedMoney(row.openingBalance)} />
                    <BalanceCell label="ورودی ماه" value={faMoney(row.totalIn)} color="var(--fp-mint)" />
                    <BalanceCell label="خروجی ماه" value={faMoney(row.totalOut)} color="var(--fp-coral)" />
                    <BalanceCell label="موجودی آخر ماه (بعد از آخرین تراکنش)" value={fmtSignedMoney(row.closingBalance)} />
                    <BalanceCell label="تغییر خالص" value={row.change > 0 ? `+${faMoney(row.change)}` : fmtSignedMoney(row.change)} color={row.change > 0 ? "var(--fp-mint)" : row.change < 0 ? "var(--fp-coral)" : "var(--fp-text3)"} />
                  </div>
                </div>
              ))}
              <div className="rounded-xl border p-3 font-black" style={{ borderColor: "color-mix(in srgb, var(--fp-accent) 45%, transparent)", background: "color-mix(in srgb, var(--fp-accent) 9%, var(--fp-bg))" }}>
                <p className="text-[12px]">جمع همهٔ حساب‌ها</p>
                <div className="grid grid-cols-2 gap-2 mt-3 text-[10px]">
                  <BalanceCell label="موجودی اول ماه" value={fmtSignedMoney(prevMonthReport.totals.openingBalance)} />
                  <BalanceCell label="ورودی ماه" value={faMoney(prevMonthReport.totals.totalIn)} color="var(--fp-mint)" />
                  <BalanceCell label="خروجی ماه" value={faMoney(prevMonthReport.totals.totalOut)} color="var(--fp-coral)" />
                  <BalanceCell label="موجودی آخر ماه" value={fmtSignedMoney(prevMonthReport.totals.closingBalance)} />
                  <BalanceCell label="تغییر خالص" value={prevMonthReport.totals.change > 0 ? `+${faMoney(prevMonthReport.totals.change)}` : fmtSignedMoney(prevMonthReport.totals.change)} color={prevMonthReport.totals.change > 0 ? "var(--fp-mint)" : prevMonthReport.totals.change < 0 ? "var(--fp-coral)" : "var(--fp-text3)"} />
                </div>
              </div>
            </div>
          </>
        )}
        <p className="text-[10px] font-bold leading-5 mt-4" style={{ color: "var(--fp-text3)" }}>
          موجودی اول و آخر ماه به‌صورت معکوس از موجودی فعلی هر حساب با احتساب تمام تراکنش‌ها (از جمله امانی و تسویه) و انتقال‌های کارت‌به‌کارت محاسبه می‌شود.
        </p>
      </section>

      <section className="card p-5 rise-in" data-nopdf aria-labelledby="financial-assistant-title">
        <h2 id="financial-assistant-title" className="text-[14px] font-black flex items-center gap-2">
          <MessageCircle className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} />
          دستیار مالی — «چرا پول کم آوردم؟»
        </h2>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          پرسش مالی‌ات را بپرس. فقط خلاصهٔ تجمیعی درآمد، هزینه، دسته‌ها و بودجه‌ها برای پاسخ به سرویس انتخابی فرستاده می‌شود؛ نه تاریخچهٔ خام تراکنش‌ها.
        </p>
        {!aiConfigured ? (
          <div className="mt-4 rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
            <p className="text-[12px] font-bold" style={{ color: "var(--fp-text2)" }}>
              برای استفاده، ارائه‌دهنده، مدل و کلید API را در تنظیمات وارد کنید.
            </p>
            <button className="btn btn-gold btn-sm" onClick={onOpenSettings}>رفتن به تنظیمات هوش مصنوعی</button>
          </div>
        ) : (
          <>
            {aiAnswers.length > 0 && (
              <div className="grid gap-3 mt-4 max-h-[26rem] overflow-y-auto" aria-live="polite">
                {aiAnswers.map((item, index) => (
                  <div key={`${index}-${item.question}`} className="grid gap-2">
                    <div className="justify-self-start max-w-[90%] rounded-xl px-3.5 py-2.5 text-[12px] font-bold leading-6" style={{ background: "color-mix(in srgb, var(--fp-accent) 12%, var(--fp-bg))" }}>
                      {item.question}
                    </div>
                    <div className="justify-self-end w-full rounded-xl border px-3.5 py-2.5 text-[12px] font-medium leading-7" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                      <SimpleMarkdown text={item.answer} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <form className="mt-4 grid gap-2" onSubmit={(event) => void askAI(event)}>
              <Field label="پرسش شما">
                <TInput value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="مثلاً: چرا این ماه هزینه‌ام بیشتر شد؟" disabled={aiLoading} />
              </Field>
              {aiError && <p role="alert" className="text-[11.5px] font-bold" style={{ color: "var(--fp-coral)" }}>{aiError}</p>}
              <div className="flex justify-end">
                <button className="btn btn-mint btn-sm" type="submit" disabled={aiLoading || !question.trim()}>
                  <MessageCircle className={`w-4 h-4 ${aiLoading ? "spin-slow" : ""}`} />
                  {aiLoading ? "در حال دریافت پاسخ…" : "پرسیدن از دستیار"}
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card p-5 flex flex-col items-center rise-in" style={{ ["--d" as string]: "60ms" }}>
          <h3 className="text-[14px] font-black self-start flex items-center gap-2"><Shield className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> امتیاز سلامت مالی</h3>
          <div className="my-4"><ScoreRing score={health.score} /></div>
          <div className="w-full grid gap-2.5">
            {health.parts.map((p) => (
              <div key={p.label} title={p.tip}>
                <div className="flex justify-between text-[11px] font-black mb-1">
                  <span style={{ color: "var(--fp-text2)" }}>{p.label}</span>
                  <span style={{ color: "var(--fp-accent)" }}>٪{faNum(p.pct)}</span>
                </div>
                <Bar pct={p.pct} color={p.pct >= 70 ? "var(--fp-mint)" : p.pct >= 45 ? "var(--fp-accent)" : "var(--fp-coral)"} />
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5 lg:col-span-2 rise-in" style={{ ["--d" as string]: "100ms" }}>
          <h3 className="text-[14px] font-black flex items-center gap-2"><TrendingUp className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> درآمد و هزینه — ۶ ماه اخیر + پیش‌بینی</h3>
          <div className="mt-4" dir="ltr" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--fp-text3)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--fp-text3)" }} tickFormatter={(v: number) => `${v / 1000000}M`} />
                <RTooltip contentStyle={{ background: "var(--fp-bg2)", border: "1px solid var(--fp-border)", borderRadius: 12, direction: "rtl" }} />
                <Legend />
                <RBar dataKey="درآمد" fill="var(--fp-mint)" radius={[6, 6, 0, 0]} />
                <RBar dataKey="هزینه" fill="var(--fp-coral)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] font-bold mt-2" style={{ color: "var(--fp-text3)" }}>
            پیش‌بینی ماه بعد: درآمد ~{faMoney(forecast.forecast.income)} · هزینه ~{faMoney(forecast.forecast.expense)} تومان
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5 rise-in" style={{ ["--d" as string]: "140ms" }}>
          <h3 className="text-[14px] font-black flex items-center gap-2"><Target className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> نقشهٔ حرارتی خرج (۱۴ هفته)</h3>
          <div className="mt-4 overflow-x-auto"><Heatmap txs={state.transactions} /></div>
        </div>

        <div className="card p-5 rise-in" style={{ ["--d" as string]: "180ms" }}>
          <h3 className="text-[14px] font-black flex items-center gap-2"><Sparkles className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> نشان‌ها</h3>
          <div className="grid grid-cols-2 gap-2 mt-4">
            {badges.map((b) => (
              <div key={b.id} className="rounded-xl border p-3 flex items-center gap-2.5 transition-all"
                style={{ borderColor: b.earned ? "color-mix(in srgb, var(--fp-accent) 45%, transparent)" : "var(--fp-border)", background: b.earned ? "color-mix(in srgb, var(--fp-accent) 8%, transparent)" : "var(--fp-bg)", opacity: b.earned ? 1 : 0.5 }}>
                <span className="text-xl">{b.icon}</span>
                <div className="min-w-0">
                  <p className="text-[12px] font-black">{b.title}</p>
                  <p className="text-[9.5px] font-bold truncate" style={{ color: "var(--fp-text3)" }}>{b.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "220ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><ArrowLeftRight className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> مقایسهٔ ماهانه (این ماه در برابر ماه قبل)</h3>
        {comparison.length === 0 ? (
          <p className="text-[12px] font-bold py-5 text-center" style={{ color: "var(--fp-text3)" }}>داده‌ای برای مقایسه نیست.</p>
        ) : (
          <div className="grid gap-3 mt-4">
            {comparison.map((c) => {
              const max = Math.max(c.cur, c.prev, 1);
              const diff = c.cur - c.prev;
              return (
                <div key={c.name}>
                  <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-[11.5px] font-black mb-1.5">
                    <span className="min-w-0 truncate" style={{ color: "var(--fp-text)" }}>{c.name}</span>
                    <span className="flex items-center gap-2 tabular whitespace-nowrap shrink-0">
                      <span style={{ color: "var(--fp-text3)" }}>{faMoney(c.prev)} ←</span>
                      <span style={{ color: "var(--fp-text)" }}>{faMoney(c.cur)}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap" style={{
                        background: diff === 0 ? "var(--fp-bg3)" : diff > 0 ? "color-mix(in srgb, var(--fp-coral) 15%, transparent)" : "color-mix(in srgb, var(--fp-mint) 15%, transparent)",
                        color: diff === 0 ? "var(--fp-text3)" : diff > 0 ? "var(--fp-coral)" : "var(--fp-mint)",
                      }}>
                        {diff === 0 ? "بدون تغییر" : `${diff > 0 ? "▲" : "▼"} ${faMoney(Math.abs(diff))}`}
                      </span>
                    </span>
                  </div>
                  <div className="grid gap-1">
                    <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--fp-bg3)" }}>
                      <div className="h-full rounded-full grow-x" style={{ width: `${(c.prev / max) * 100}%`, background: "var(--fp-text3)", opacity: 0.5 }} />
                    </div>
                    <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--fp-bg3)" }}>
                      <div className="h-full rounded-full grow-x" style={{ width: `${(c.cur / max) * 100}%`, background: diff > 0 ? "var(--fp-coral)" : "var(--fp-mint)" }} />
                    </div>
                  </div>
                </div>
              );
            })}
            <p className="text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>نوار کم‌رنگ: ماه قبل · نوار پررنگ: این ماه</p>
          </div>
        )}
      </div>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="گزارش هوشمند (برای تحلیل با هوش مصنوعی)" wide>
        <p className="text-[11.5px] font-bold leading-6 mb-3" style={{ color: "var(--fp-text2)" }}>
          این گزارش، خلاصهٔ کامل وضعیت مالی شماست. آن را کپی کنید و به یک هوش مصنوعی (مثل ChatGPT یا Claude) بدهید تا تحلیل و راهکار بگیرید.
        </p>
        <textarea readOnly value={reportText} dir="rtl" rows={14}
          className="input !text-[11.5px] !leading-6 resize-y" style={{ background: "var(--fp-bg)" }} />
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="btn btn-gold btn-sm" onClick={async () => { const ok = await copyText(reportText); toast(ok ? "ok" : "err", ok ? "گزارش کپی شد — حالا به هوش مصنوعی بدهید." : "کپی ناموفق بود."); }}>
            <Copy className="w-4 h-4" /> کپی گزارش
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setReportOpen(false)}>بستن</button>
        </div>
      </Modal>
    </div>
  );
}
