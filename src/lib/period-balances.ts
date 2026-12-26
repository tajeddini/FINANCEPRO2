import type { AppState } from "./data";

export interface AccountPeriodBalance {
  accountId: string;
  accountName: string;
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  change: number;
  activityCount: number;
}

export interface AccountPeriodBalanceTotals {
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  change: number;
}

export interface AccountPeriodBalances {
  accounts: AccountPeriodBalance[];
  totals: AccountPeriodBalanceTotals;
}

export function computeAccountPeriodBalances(
  s: AppState,
  range: { from: string; to: string },
): AccountPeriodBalances {
  const isInRange = (date: string) =>
    (!range.from || date >= range.from) && (!range.to || date <= range.to);

  const accounts = s.accounts.map((account): AccountPeriodBalance => {
    let closingBalance = account.balance;
    if (range.to) {
      for (const tx of s.transactions) {
        if (tx.accountId !== account.id || tx.date <= range.to) continue;
        if (tx.type === "income") closingBalance -= tx.amount;
        else if (tx.type === "expense") closingBalance += tx.amount;
      }
      for (const transfer of s.transfers) {
        if (transfer.date <= range.to) continue;
        if (transfer.from === account.id) closingBalance += transfer.amount;
        if (transfer.to === account.id) closingBalance -= transfer.amount;
      }
    }

    const transactions = s.transactions.filter((tx) => tx.accountId === account.id && isInRange(tx.date));
    const transfers = s.transfers.filter((transfer) =>
      isInRange(transfer.date) && (transfer.from === account.id || transfer.to === account.id));
    const txIn = transactions
      .filter((tx) => tx.type === "income")
      .reduce((sum, tx) => sum + tx.amount, 0);
    const txOut = transactions
      .filter((tx) => tx.type === "expense")
      .reduce((sum, tx) => sum + tx.amount, 0);
    const transferIn = transfers
      .filter((transfer) => transfer.to === account.id)
      .reduce((sum, transfer) => sum + transfer.amount, 0);
    const transferOut = transfers
      .filter((transfer) => transfer.from === account.id)
      .reduce((sum, transfer) => sum + transfer.amount, 0);
    const totalIn = txIn + transferIn;
    const totalOut = txOut + transferOut;
    const openingBalance = closingBalance - totalIn + totalOut;

    return {
      accountId: account.id,
      accountName: account.name,
      openingBalance,
      totalIn,
      totalOut,
      closingBalance,
      change: closingBalance - openingBalance,
      activityCount: transactions.length + transfers.length,
    };
  });

  const totals = accounts.reduce<AccountPeriodBalanceTotals>((sum, account) => ({
    openingBalance: sum.openingBalance + account.openingBalance,
    totalIn: sum.totalIn + account.totalIn,
    totalOut: sum.totalOut + account.totalOut,
    closingBalance: sum.closingBalance + account.closingBalance,
    change: sum.change + account.change,
  }), { openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, change: 0 });

  return { accounts, totals };
}
