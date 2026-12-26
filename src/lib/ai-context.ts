import { isReportableTx, type AppState } from "./data";
import {
  addJalaliMonths,
  isoToJalali,
  jalaliMonthRange,
  jalaliToday,
  MONTHS_FA,
  nextAnnualJalaliDate,
  todayISO,
} from "./utils";

function jalaliDate(iso: string): string {
  const { jy, jm, jd } = isoToJalali(iso);
  return `${String(jy).padStart(4, "0")}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`;
}

export function buildFullAppContext(state: AppState): string {
  const today = todayISO();
  const jalali = jalaliToday();
  const currentMonthName = MONTHS_FA[jalali.jm - 1];
  const months = Array.from({ length: 6 }, (_, index) => {
    const { jy, jm } = addJalaliMonths(jalali.jy, jalali.jm, index - 5);
    const range = jalaliMonthRange(jy, jm);
    return {
      label: `${MONTHS_FA[jm - 1]} ${jy}`,
      startISO: range.from,
      endISO: range.to,
      endJalali: jalaliDate(range.to),
    };
  });

  const categoriesById = new Map(state.categories.map((category) => [category.id, category.name]));
  const accountsById = new Map(state.accounts.map((account) => [account.id, account.name]));
  const reportableTransactions = state.transactions.filter(isReportableTx);

  const accounts = state.accounts.map((account) => ({
    name: account.name,
    type: account.type,
    currentBalance: account.balance,
    endOfMonthBalances: months.map((month) => {
      let balance = account.balance;
      for (const tx of state.transactions) {
        if (tx.accountId !== account.id || tx.date <= month.endISO) continue;
        if (tx.type === "income") balance -= tx.amount;
        else if (tx.type === "expense") balance += tx.amount;
      }
      for (const transfer of state.transfers) {
        if (transfer.date <= month.endISO) continue;
        if (transfer.from === account.id) balance += transfer.amount;
        if (transfer.to === account.id) balance -= transfer.amount;
      }
      return { month: month.label, endDateJalali: month.endJalali, balance };
    }),
  }));

  const monthlySummaries = months.map((month) => {
    const transactions = reportableTransactions.filter((tx) =>
      tx.date >= month.startISO && tx.date <= month.endISO
    );
    const income = transactions
      .filter((tx) => tx.type === "income")
      .reduce((sum, tx) => sum + tx.amount, 0);
    const expenses = transactions.filter((tx) => tx.type === "expense");
    const expense = expenses.reduce((sum, tx) => sum + tx.amount, 0);
    const categoryTotals = new Map<string, { name: string; amount: number }>();
    for (const tx of expenses) {
      const name = categoriesById.get(tx.categoryId) ?? "بدون دسته";
      const current = categoryTotals.get(tx.categoryId) ?? { name, amount: 0 };
      current.amount += tx.amount;
      categoryTotals.set(tx.categoryId, current);
    }
    const topCategories = [...categoryTotals.values()]
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
      .slice(0, 5);
    return { month: month.label, income, expense, net: income - expense, topCategories };
  });

  const recentTransactions = [...state.transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 80)
    .map((tx) => ({
      date: jalaliDate(tx.date),
      title: tx.title,
      type: tx.type,
      amount: tx.amount,
      category: categoriesById.get(tx.categoryId) ?? "بدون دسته",
      account: accountsById.get(tx.accountId) ?? "نامشخص",
      ...(tx.isDebtSettlement ? { isDebtSettlement: true } : {}),
      ...(tx.reimbursable ? { reimbursable: true } : {}),
    }));

  const recentTransfers = [...state.transfers]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30)
    .map((transfer) => ({
      date: jalaliDate(transfer.date),
      from: accountsById.get(transfer.from) ?? "نامشخص",
      to: accountsById.get(transfer.to) ?? "نامشخص",
      amount: transfer.amount,
      ...(transfer.note ? { note: transfer.note } : {}),
    }));

  const currentMonth = months[months.length - 1];
  const currentMonthExpenses = new Map<string, number>();
  for (const tx of reportableTransactions) {
    if (tx.type !== "expense" || tx.date < currentMonth.startISO || tx.date > currentMonth.endISO) continue;
    currentMonthExpenses.set(tx.categoryId, (currentMonthExpenses.get(tx.categoryId) ?? 0) + tx.amount);
  }
  const budgets = state.budgets.map((budget) => {
    const spent = currentMonthExpenses.get(budget.categoryId) ?? 0;
    return {
      category: categoriesById.get(budget.categoryId) ?? "بدون دسته",
      limit: budget.limit,
      spent,
      remaining: budget.limit - spent,
    };
  });

  const debts = state.debts
    .map((debt) => ({ debt, remaining: Math.max(0, debt.amount - debt.paid) }))
    .filter(({ remaining }) => remaining > 0)
    .map(({ debt, remaining }) => ({
      kind: debt.kind,
      person: debt.person,
      amount: debt.amount,
      paid: debt.paid,
      remaining,
      ...(debt.due ? { due: jalaliDate(debt.due) } : {}),
    }));

  const installments = state.installments.map((installment) => {
    const unpaidMonths = installment.schedule
      .filter((month) => !month.paidAt)
      .sort((a, b) => a.due.localeCompare(b.due));
    return {
      title: installment.title,
      remainingCount: unpaidMonths.length,
      totalRemaining: unpaidMonths.reduce((sum, month) => sum + month.amount, 0),
      nextUnpaidMonths: unpaidMonths.slice(0, 3).map((month) => ({
        due: jalaliDate(month.due),
        amount: month.amount,
      })),
    };
  });

  const savingsGoals = state.savings_goals.map((goal) => ({
    name: goal.title,
    current: goal.saved,
    target: goal.target,
    ...(goal.deadline ? { deadline: jalaliDate(goal.deadline) } : {}),
  }));

  const recurring = state.recurring.map((item) => ({
    title: item.title,
    type: item.type,
    amount: item.amount,
    category: categoriesById.get(item.categoryId) ?? "بدون دسته",
    account: accountsById.get(item.accountId) ?? "نامشخص",
    dayOfMonth: item.dayOfMonth,
    ...(item.lastRun ? { lastRun: item.lastRun } : {}),
  }));

  const upcomingAppointments = state.appointments
    .filter((appointment) => !appointment.done && appointment.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .slice(0, 10)
    .map((appointment) => ({
      date: jalaliDate(appointment.date),
      time: appointment.time,
      title: appointment.title,
    }));

  const openDailyTasks = state.daily_tasks
    .filter((task) => !task.done)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .slice(0, 15)
    .map((task) => ({ title: task.title, date: jalaliDate(task.date) }));

  const upcomingImportantDates = state.important_dates
    .map((item) => ({
      item,
      occurrence: item.annual ? nextAnnualJalaliDate(item.date, today) : item.date,
    }))
    .filter(({ occurrence }) => occurrence >= today)
    .sort((a, b) => a.occurrence.localeCompare(b.occurrence))
    .slice(0, 10)
    .map(({ item, occurrence }) => ({
      title: item.title,
      category: item.category,
      date: jalaliDate(occurrence),
    }));

  const notes = state.notes.map((note) => ({
    title: note.title,
    category: note.cat ?? "",
  }));

  return JSON.stringify({
    today: {
      iso: today,
      jalali: jalaliDate(today),
      currentMonth: `${currentMonthName} ${jalali.jy}`,
    },
    months,
    accounts,
    monthlySummaries,
    recentTransactions,
    recentTransfers,
    budgets,
    debts,
    installments,
    savingsGoals,
    recurring,
    upcomingAppointments,
    openDailyTasks,
    upcomingImportantDates,
    notes,
  });
}
