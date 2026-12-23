/* ---------- مدل داده + Store مرکزی + تشخیص هوشمند + تگ‌ها و یادداشت‌ها ---------- */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  addDaysISO, addJalaliMonths, isoToJalali, jalaliMonthLen, jalaliToISO, jalaliToday,
  toEnDigits, todayISO, uid,
} from "./utils";

export type ID = string;

export interface Account { id: ID; name: string; type: string; initial: number; color: string; balance: number; smsIdentifier?: string; }
export interface Category { id: ID; name: string; type: "income" | "expense"; color: string; icon?: string; }

/* ---------- برچسب‌های تراکنش ---------- */
export interface TagDef { id: ID; label: string; color: string; desc?: string; builtin?: boolean; }

export const DEFAULT_TAGS: TagDef[] = [
  { id: "essential", label: "ضروری", color: "#ff7a6b", desc: "خرجی که چاره‌ای جز پرداختش نبود", builtin: true },
  { id: "fun", label: "تفریحی", color: "#e8b04b", desc: "برای خوش‌گذرانی و تفریح", builtin: true },
  { id: "later", label: "میشد بعدا هم خرید", color: "#5ec8de", desc: "عجله‌ای نداشت؛ می‌شد عقب انداخت", builtin: true },
  { id: "cheap", label: "معمولی و قیمتش کم بود خریدم", color: "#57d9a3", desc: "ارزان بود و نیاز معمولی", builtin: true },
];

export interface Tx {
  id: ID; date: string; type: "income" | "expense"; amount: number; title: string;
  note?: string; tag?: ID; categoryId: ID; accountId: ID; payMethod?: string;
  createdAt: number; updatedAt?: number;
  source?: "app" | "bot";
  reimbursable?: boolean; linkedDebtId?: ID; isDebtSettlement?: boolean;
  linkedInstallmentId?: ID; linkedInstallmentIndex?: number;
}

export interface QuickTemplate {
  id: ID; title: string; type: "income" | "expense"; categoryId: ID; tag?: ID;
}

export interface ChecklistItem { id: ID; text: string; done: boolean; }
export interface Checklist { id: ID; title: string; items: ChecklistItem[]; createdAt: number; }
export interface VaultEntry {
  id: ID; label: string; value: string; kind: "card" | "sheba" | "id" | "other"; note?: string;
}

export interface ExpenseSplit {
  id: ID; title: string; total: number; parts: number;
  date?: string; members?: { name: string; share: number; debtId?: ID }[];
}

export interface Transfer { id: ID; date: string; from: ID; to: ID; amount: number; note?: string; }
export interface Debt { id: ID; kind: "debt" | "credit" | "custody"; person: string; amount: number; paid: number; due?: string; note?: string; linkedTransactionId?: ID; }

/* ---------- اقساط با برنامهٔ ماهانه ---------- */
export interface InstallmentMonth {
  due: string;
  amount: number;
  paidAt?: number;
  txId?: ID;
}
export interface Installment {
  id: ID; title: string; total: number; months: number; amountPerMonth: number;
  start: string; accountId: ID; categoryId?: ID;
  paidCount: number;
  schedule: InstallmentMonth[];
}

export function buildSchedule(
  inst: { start: string; months: number; amountPerMonth: number; total: number },
  paidCount = 0
): InstallmentMonth[] {
  const out: InstallmentMonth[] = [];
  const j = isoToJalali(inst.start);
  const n = Math.max(1, inst.months | 0);
  for (let i = 0; i < n; i++) {
    const m = addJalaliMonths(j.jy, j.jm, i);
    const day = Math.min(j.jd, jalaliMonthLen(m.jy, m.jm));
    const due = jalaliToISO(m.jy, m.jm, day);
    const isLast = i === n - 1;
    const rest = inst.total - inst.amountPerMonth * (n - 1);
    const amount = isLast && rest > 0 ? rest : inst.amountPerMonth;
    out.push({ due, amount, paidAt: i < paidCount ? new Date(due + "T12:00:00").getTime() : undefined });
  }
  return out;
}

export function normalizeInstallments(s: AppState) {
  for (const inst of s.installments) {
    if (!Array.isArray(inst.schedule) || inst.schedule.length !== inst.months) {
      inst.schedule = buildSchedule(inst, inst.paidCount ?? 0);
    }
    inst.paidCount = inst.schedule.filter((m) => !!m.paidAt).length;
  }
}

export interface Budget { id: ID; categoryId: ID; limit: number; }
export interface PayMethod { id: ID; name: string; }
export interface Recurring { id: ID; title: string; type: "income" | "expense"; amount: number; categoryId: ID; accountId: ID; dayOfMonth: number; lastRun?: string; }
export interface Goal { id: ID; title: string; target: number; saved: number; deadline?: string; }
export interface Appointment { id: ID; date: string; time: string; title: string; note?: string; done?: boolean; }
export interface DailyTask { id: ID; title: string; date: string; done: boolean; createdAt: number; }
export interface ImportantDate {
  id: ID; title: string; date: string;
  category: "birthday" | "insurance" | "car" | "contract" | "other";
  annual: boolean; remindDaysBefore: number; note?: string;
}
export interface Note { id: ID; title: string; body: string; date: string; color: string; cat?: string; pinned?: boolean; createdAt: number; }
export interface Cheque { id: ID; kind: "in" | "out"; bank: string; amount: number; date: string; person: string; status: "pending" | "cashed" | "bounced"; }
export interface Challenge { id: ID; title: string; target: number; saved: number; perDay: number; }
export interface Currency { id: ID; name: string; symbol: string; rate: number; qty: number; }
export interface Asset { id: ID; name: string; buyPrice: number; nowPrice: number; qty: number; }
export interface Subscription { id: ID; name: string; amount: number; cycle: "monthly" | "yearly"; renew: string; }
export interface ActivityLog { id: ID; at: number; text: string; }
export interface TelegramUser { id: ID; name: string; username: string; joined: number; }
export interface TrashEntry { key: string; table: string; item: unknown; deletedAt?: number; until: number; label: string; }
export interface Tombstone { table: TableName; id: ID; at: number; }
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface Prefs {
  theme: "dark" | "light";
  accent?: string;
  pin?: string;
  pinEnabled?: boolean;
  notifyEnabled?: boolean;
  /** یادآورهای بومی (اندروید) — سررسید بدهی/قسط و هشدار بودجه */
  nativeReminders?: boolean;
  smsAutoImport?: boolean;
  smsPermissionGranted?: boolean;
  smsScanFromDate?: string;
  botToken?: string;
  syncId?: string;
  syncUrl?: string;
  syncKey?: string;
  aiApiUrl?: string;
  aiApiKey?: string;
  aiModel?: string;
  aiProvider?: "gemini" | "openrouter" | "custom";
}

export interface AppState {
  accounts: Account[]; categories: Category[]; tags: TagDef[]; transactions: Tx[]; transfers: Transfer[];
  debts: Debt[]; installments: Installment[]; budgets: Budget[]; payment_methods: PayMethod[];
  recurring: Recurring[]; savings_goals: Goal[]; appointments: Appointment[]; daily_tasks: DailyTask[];
  important_dates: ImportantDate[]; notes: Note[]; cheques: Cheque[];
  splits: ExpenseSplit[];
  quick_templates: QuickTemplate[];
  checklists: Checklist[];
  vault: VaultEntry[];
  challenges: Challenge[]; currencies: Currency[]; assets: Asset[]; subscriptions: Subscription[];
  activity_logs: ActivityLog[]; telegram_users: TelegramUser[];
  trash: TrashEntry[]; tombstones: Tombstone[]; prefs: Prefs; lastSync: number; rev: number;
}

/* ---------- نگاشت نام دسته به آیکون پیش‌فرض ---------- */
const CATEGORY_ICON_BY_NAME: Record<string, string> = {
  "خوراک": "food", "سوپرمارکت": "food", "رستوران": "food", "فست‌فود": "food",
  "میوه": "apple", "نان": "croissant", "نان و شیرینی": "croissant", "گوشت": "beef", "گوشت و پروتئین": "beef",
  "کافه": "cup-soda", "قهوه": "coffee", "دانهٔ قهوه": "coffee",
  "رفت‌وآمد": "car", "اسنپ": "car", "تاکسی": "car", "سوخت": "fuel", "بنزین": "fuel", "حمل‌ونقل عمومی": "bus",
  "خانه و اجاره": "home", "قبوض": "receipt", "قبض": "receipt", "اینترنت": "wifi",
  "سلامت": "health", "داروخانه": "medical", "پزشکی": "medical", "ورزش": "fitness", "باشگاه": "fitness",
  "تفریح": "game", "سینما": "film", "موسیقی": "music", "سفر": "plane",
  "پوشاک": "shirt", "لباس": "shirt",
  "آموزش": "graduation", "کتاب": "book",
  "اشتراک": "film", "فیلم": "film",
  "هدیه": "gift", "کودک": "baby", "حیوان خانگی": "paw",
  "تعمیرات": "wrench", "پراپ تریدینگ": "candlestick",
  "مرد": "male", "شخص (مرد)": "male", "زن": "female", "شخص (زن)": "female",
  "وام و تسهیلات": "landmark", "وام": "landmark",
  "حقوق": "coins", "پروژه": "briefcase", "متفرقه": "wallet",
};

/* ---------- دادهٔ اولیه ---------- */
function seed(): AppState {
  const t = todayISO();
  const d = (n: number) => addDaysISO(t, -n);
  const cat = (name: string, type: "income" | "expense", color: string): Category => ({
    id: uid(), name, type, color, icon: CATEGORY_ICON_BY_NAME[name] ?? "wallet",
  });
  const cFood = cat("خوراک", "expense", "#e8b04b");
  const cTrans = cat("رفت‌وآمد", "expense", "#5ec8de");
  const cHome = cat("خانه و اجاره", "expense", "#8f7ae8");
  const cHealth = cat("سلامت", "expense", "#ff7a6b");
  const cFun = cat("تفریح", "expense", "#57d9a3");
  const cCloth = cat("پوشاک", "expense", "#f28fc0");
  const cEdu = cat("آموزش", "expense", "#7ab8f2");
  const cSub = cat("اشتراک", "expense", "#c0e85e");
  const cMisc = cat("متفرقه", "expense", "#a3b8ac");
  const iSalary = cat("حقوق", "income", "#57d9a3");
  const iProject = cat("پروژه", "income", "#e8b04b");
  const iGift = cat("هدیه", "income", "#f28fc0");
  const categories = [cFood, cTrans, cHome, cHealth, cFun, cCloth, cEdu, cSub, cMisc, iSalary, iProject, iGift];

  const a1: Account = { id: uid(), name: "بانک ملت", type: "کارت بانکی", initial: 5200000, color: "#57d9a3", balance: 0 };
  const a2: Account = { id: uid(), name: "بانک سامان", type: "کارت بانکی", initial: 1800000, color: "#5ec8de", balance: 0 };
  const a3: Account = { id: uid(), name: "صندوق طلا", type: "سرمایه‌گذاری", initial: 2500000, color: "#e8b04b", balance: 0 };
  const accounts = [a1, a2, a3];

  const tx = (n: number, type: "income" | "expense", title: string, amount: number, categoryId: Category, accountId: Account, payMethod = "کارت", source: "app" | "bot" = "app", tag?: ID): Tx => ({
    id: uid(), date: d(n), type, title, amount, categoryId: categoryId.id, accountId: accountId.id, payMethod, createdAt: Date.now() - n * 86400000, source, tag,
  });

  const transactions: Tx[] = [
    tx(85, "income", "واریز حقوق", 18500000, iSalary, a1, "شبا"),
    tx(83, "expense", "اجارهٔ خانه", 4500000, cHome, a1, "شبا", "app", "essential"),
    tx(80, "expense", "خرید سوپرمارکت", 680000, cFood, a1, "کارت", "app", "essential"),
    tx(76, "expense", "اسنپ تا شرکت", 95000, cTrans, a1, "نقد", "bot", "essential"),
    tx(74, "expense", "رستوران با خانواده", 540000, cFood, a1, "کارت", "app", "fun"),
    tx(70, "expense", "داروخانه", 240000, cHealth, a2, "کارت", "app", "essential"),
    tx(66, "income", "پروژهٔ طراحی سایت", 3200000, iProject, a2, "شبا"),
    tx(63, "expense", "قبض برق و گاز", 380000, cHome, a1, "شبا", "app", "essential"),
    tx(60, "expense", "بلیت سینما", 160000, cFun, a2, "کارت", "app", "fun"),
    tx(58, "expense", "خرید میوه", 210000, cFood, a1, "نقد", "bot", "cheap"),
    tx(55, "income", "واریز حقوق", 18500000, iSalary, a1, "شبا"),
    tx(52, "expense", "قسط وام بانک ملت", 1450000, cMisc, a1, "شبا", "app", "essential"),
    tx(49, "expense", "بنزین", 300000, cTrans, a1, "کارت", "app", "essential"),
    tx(45, "expense", "کافه با دوستان", 145000, cFun, a2, "کارت", "bot", "fun"),
    tx(41, "expense", "خرید پوشاک", 890000, cCloth, a1, "کارت", "app", "later"),
    tx(38, "expense", "خرید ماهانهٔ سوپر", 920000, cFood, a1, "کارت", "app", "essential"),
    tx(35, "expense", "شارژ ساختمان", 350000, cHome, a1, "کارت", "app", "essential"),
    tx(32, "income", "هدیهٔ تولد", 500000, iGift, a2, "نقد"),
    tx(29, "expense", "اشتراک فیلم", 79000, cSub, a1, "کارت", "app", "later"),
    tx(26, "expense", "ویزیت دکتر", 350000, cHealth, a2, "کارت", "app", "essential"),
    tx(25, "income", "واریز حقوق", 18500000, iSalary, a1, "شبا"),
    tx(22, "expense", "اجارهٔ خانه", 4500000, cHome, a1, "شبا", "app", "essential"),
    tx(19, "expense", "کلاس زبان", 750000, cEdu, a2, "کارت", "app", "later"),
    tx(16, "expense", "خرید سوپرمارکت", 540000, cFood, a1, "کارت", "app", "essential"),
    tx(13, "expense", "تاکسی اینترنتی", 120000, cTrans, a1, "نقد", "bot", "essential"),
    tx(10, "expense", "رستوران ناهار", 285000, cFood, a1, "کارت", "app", "fun"),
    tx(8, "income", "پروژهٔ فریلنسری", 1800000, iProject, a2, "شبا", "bot"),
    tx(6, "expense", "باشگاه ورزشی", 400000, cHealth, a2, "کارت", "app", "fun"),
    tx(4, "expense", "خرید قهوه", 98000, cFood, a2, "نقد", "bot", "cheap"),
    tx(2, "expense", "خرید کتاب", 185000, cEdu, a1, "کارت", "app", "later"),
    tx(1, "expense", "سوپرمارکت یاس", 265000, cFood, a1, "کارت", "app", "essential"),
    tx(0, "expense", "اسنپ — جلسه", 88000, cTrans, a1, "نقد", "bot", "essential"),
  ];

  const state: AppState = {
    accounts, categories, tags: JSON.parse(JSON.stringify(DEFAULT_TAGS)), transactions,
    transfers: [{ id: uid(), date: d(12), from: a1.id, to: a3.id, amount: 1000000, note: "پس‌انداز طلا" }],
    debts: [
      { id: uid(), kind: "debt", person: "رضا محمدی", amount: 1500000, paid: 500000, due: addDaysISO(t, 12), note: "قرض تعمیر ماشین" },
      { id: uid(), kind: "credit", person: "مریم احمدی", amount: 800000, paid: 0, due: addDaysISO(t, 5), note: "پول بلیت کنسرت" },
    ],
    installments: [
      { id: uid(), title: "وام خرید لپ‌تاپ", total: 14500000, months: 10, amountPerMonth: 1450000, start: d(150), paidCount: 5, accountId: a1.id, schedule: [] },
    ],
    budgets: [
      { id: uid(), categoryId: cFood.id, limit: 3000000 },
      { id: uid(), categoryId: cTrans.id, limit: 1200000 },
      { id: uid(), categoryId: cFun.id, limit: 800000 },
      { id: uid(), categoryId: cHome.id, limit: 5500000 },
    ],
    payment_methods: [{ id: uid(), name: "کارت" }, { id: uid(), name: "نقد" }, { id: uid(), name: "شبا" }, { id: uid(), name: "ارز دیجیتال" }],
    recurring: [
      { id: uid(), title: "اجارهٔ خانه", type: "expense", amount: 4500000, categoryId: cHome.id, accountId: a1.id, dayOfMonth: 1 },
      { id: uid(), title: "اشتراک فیلم", type: "expense", amount: 79000, categoryId: cSub.id, accountId: a1.id, dayOfMonth: 5 },
    ],
    savings_goals: [
      { id: uid(), title: "سفر شیراز", target: 6000000, saved: 3850000, deadline: addDaysISO(t, 60) },
      { id: uid(), title: "لپ‌تاپ جدید", target: 45000000, saved: 12000000 },
    ],
    appointments: [
      { id: uid(), date: t, time: "17:30", title: "جلسه با تیم محصول", note: "لینک جلسه در تلگرام" },
      { id: uid(), date: t, time: "20:00", title: "ورزش — دویدن" },
      { id: uid(), date: addDaysISO(t, 2), time: "10:00", title: "ویزیت دندانپزشکی", note: "کلینیک دکتر راد" },
      { id: uid(), date: addDaysISO(t, 5), time: "18:00", title: "شام با مریم و رضا", note: "رستوران شاندیز" },
    ],
    daily_tasks: [],
    important_dates: [],
    notes: [
      { id: uid(), title: "ایدهٔ پس‌انداز", body: "هر ماه ۱۰٪ از حقوق را همان روز به صندوق طلا منتقل کنم.", date: d(3), color: "#ffd76b", createdAt: Date.now() - 3 * 86400000 },
    ],
    cheques: [
      { id: uid(), kind: "out", bank: "ملت", amount: 1450000, date: addDaysISO(t, 9), person: "بانک ملت — قسط ۶", status: "pending" },
    ],
    splits: [],
    quick_templates: [],
    checklists: [],
    vault: [],
    challenges: [{ id: uid(), title: "چالش ۳۰ روزهٔ پس‌انداز", target: 1500000, saved: 950000, perDay: 50000 }],
    currencies: [
      { id: uid(), name: "دلار آمریکا", symbol: "USD", rate: 625000, qty: 40 },
    ],
    assets: [
      { id: uid(), name: "سکهٔ بهار آزادی", buyPrice: 42000000, nowPrice: 51000000, qty: 1 },
    ],
    subscriptions: [
      { id: uid(), name: "فیلم‌نت", amount: 79000, cycle: "monthly", renew: addDaysISO(t, 20) },
    ],
    activity_logs: [
      { id: uid(), at: Date.now() - 3600000, text: "دفترکل نمونه ساخته شد" },
    ],
    telegram_users: [],
    trash: [],
    tombstones: [],
    prefs: { theme: "dark" },
    lastSync: Date.now(),
    rev: Date.now(),
  };
  normalizeInstallments(state);
  recomputeBalances(state);
  return state;
}

/* ---------- state خالی (برای کاربر موجود در مرورگر جدید) ---------- */
export function emptyState(): AppState {
  const s = seed();
  s.transactions = [];
  s.transfers = [];
  s.quick_templates = [];
  s.checklists = [];
  s.vault = [];
  s.debts = [];
  s.installments = [];
  s.budgets = [];
  s.recurring = [];
  s.savings_goals = [];
  s.appointments = [];
  s.daily_tasks = [];
  s.important_dates = [];
  s.notes = [];
  s.cheques = [];
  s.challenges = [];
  s.currencies = [];
  s.assets = [];
  s.subscriptions = [];
  s.activity_logs = [];
  recomputeBalances(s);
  return s;
}

/* ---------- مهاجرت داده‌های بارگذاری‌شده ---------- */
export function migrateLoadedState(parsed: AppState): AppState {
  if (typeof parsed.rev !== "number") parsed.rev = 0;
  if (!Array.isArray(parsed.notes)) parsed.notes = [];
  if (!Array.isArray(parsed.daily_tasks)) parsed.daily_tasks = [];
  if (!Array.isArray(parsed.important_dates)) parsed.important_dates = [];
  if (!Array.isArray(parsed.checklists)) parsed.checklists = [];
  else parsed.checklists = parsed.checklists.map((checklist) => ({
    id: checklist.id,
    title: checklist.title,
    createdAt: typeof checklist.createdAt === "number" ? checklist.createdAt : Date.now(),
    items: Array.isArray(checklist.items) ? checklist.items.map((item) => ({
      id: item.id,
      text: item.text,
      done: !!item.done,
    })) : [],
  }));
  if (!Array.isArray(parsed.vault)) parsed.vault = [];
  if (!Array.isArray(parsed.quick_templates)) parsed.quick_templates = [];
  else {
    parsed.quick_templates = parsed.quick_templates.map((template) => ({
      id: template.id,
      title: template.title,
      type: template.type,
      categoryId: template.categoryId,
      tag: template.tag,
    }));
  }
  if (!Array.isArray(parsed.splits)) parsed.splits = [];
  if (!Array.isArray(parsed.tombstones)) parsed.tombstones = [];
  if (!Array.isArray(parsed.tags) || parsed.tags.length === 0) {
    parsed.tags = JSON.parse(JSON.stringify(DEFAULT_TAGS));
  }
  if (!parsed.prefs) parsed.prefs = { theme: "dark" };
  for (const c of parsed.categories ?? []) {
    if (!c.icon) c.icon = CATEGORY_ICON_BY_NAME[c.name] ?? "wallet";
  }
  return parsed;
}

/* ---------- بازمحاسبهٔ ماندهٔ حساب‌ها ---------- */
const txContentJson = (t: Tx): string => JSON.stringify({ ...t, updatedAt: 0 });

export function recomputeBalances(s: AppState) {
  const map = new Map(s.accounts.map((a) => [a.id, a.initial]));
  const accountIds = new Set(map.keys());
  let orphanCount = 0;
  for (const tr of s.transfers) {
    const fromExists = accountIds.has(tr.from);
    const toExists = accountIds.has(tr.to);
    if (!fromExists || !toExists) orphanCount++;
    if (fromExists) map.set(tr.from, map.get(tr.from)! - tr.amount);
    if (toExists) map.set(tr.to, map.get(tr.to)! + tr.amount);
  }
  for (const t of s.transactions) {
    if (!accountIds.has(t.accountId)) {
      orphanCount++;
      continue;
    }
    map.set(t.accountId, map.get(t.accountId)! + (t.type === "income" ? t.amount : -t.amount));
  }
  for (const a of s.accounts) a.balance = map.get(a.id) ?? a.initial;
  return orphanCount;
}

export interface EntityReferences {
  transactions: number;
  transfers: number;
  installments: number;
  recurring: number;
  budgets: number;
}

export function getReferences(state: AppState, table: "accounts" | "categories", id: ID): EntityReferences {
  return {
    transactions: state.transactions.filter((item) => table === "accounts" ? item.accountId === id : item.categoryId === id).length,
    transfers: table === "accounts" ? state.transfers.filter((item) => item.from === id || item.to === id).length : 0,
    installments: state.installments.filter((item) => table === "accounts" ? item.accountId === id : item.categoryId === id).length,
    recurring: state.recurring.filter((item) => table === "accounts" ? item.accountId === id : item.categoryId === id).length,
    budgets: table === "categories" ? state.budgets.filter((item) => item.categoryId === id).length : 0,
  };
}

export function getOrphanCount(state: AppState): number {
  const accountIds = new Set(state.accounts.map((account) => account.id));
  return state.transactions.filter((transaction) => !accountIds.has(transaction.accountId)).length +
    state.transfers.filter((transfer) => !accountIds.has(transfer.from) || !accountIds.has(transfer.to)).length;
}

/* ---------- تشخیص هوشمند مبلغ، دسته و حساب از متن ---------- */
const AMOUNT_HINTS: [string, string[]][] = [
  ["خوراک", ["سوپر", "رستوران", "کافه", "قهوه", "میوه", "نان", "غذا", "فست‌فود", "پیتزا", "کباب", "شیرینی"]],
  ["رفت‌وآمد", ["اسنپ", "تاکسی", "مترو", "اتوبوس", "بنزین", "پمپ بنزین", "پارکینگ", "قطار", "هواپیما"]],
  ["خانه و اجاره", ["اجاره", "قبض", "برق", "گاز", "آب", "شارژ", "اینترنت"]],
  ["سلامت", ["دارو", "داروخانه", "دکتر", "ویزیت", "بیمارستان", "باشگاه", "ورزش", "دندان"]],
  ["تفریح", ["سینما", "کنسرت", "بازی", "سفر", "تئاتر", "شهربازی"]],
  ["پوشاک", ["لباس", "کفش", "پیراهن", "مانتو", "پوشاک"]],
  ["آموزش", ["کتاب", "کلاس", "دوره", "آموزش", "زبان", "شهریه"]],
  ["اشتراک", ["اشتراک", "فیلم", "موزیک", "اسپاتیفای", "فیلیمو", "فیلم‌نت"]],
  ["حقوق", ["حقوق", "دستمزد", "واریز شرکت"]],
  ["پروژه", ["پروژه", "فریلنس", "طراحی سایت", "قرارداد"]],
  ["هدیه", ["هدیه", "عیدی", "تولد"]],
];

export interface SmartDetect {
  amount: number;
  categoryId?: ID;
  accountId?: ID;
  income?: boolean;
}

export function detectSmart(text: string, categories: Category[], accounts?: Account[]): SmartDetect {
  const en = toEnDigits(text);
  const lower = text.toLowerCase();

  let amount = 0;
  const m = en.match(/([\d,،٬]+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار|هزارت|تومن|تومان|توم|ت)?/);
  if (m) {
    const base = parseFloat(m[1].replace(/[,،٬]/g, "")) || 0;
    const unit = m[2] ?? "";
    if (unit.startsWith("میلیارد")) amount = base * 1_000_000_000;
    else if (unit.startsWith("میلیون")) amount = base * 1_000_000;
    else if (unit.startsWith("هزار")) amount = base * 1_000;
    else amount = base;
  }

  let categoryId: ID | undefined;
  for (const [name, hints] of AMOUNT_HINTS) {
    if (hints.some((h) => lower.includes(h))) {
      const c = categories.find((x) => x.name === name);
      if (c) { categoryId = c.id; break; }
    }
  }

  const income = /(درآمد|واریز|حقوق|دریافت|طلب|فروش)/.test(lower);

  let accountId: ID | undefined;
  if (accounts?.length) {
    for (const a of accounts) {
      const name = a.name.toLowerCase();
      if (lower.includes(name)) { accountId = a.id; break; }
      const bankHints = name.replace(/بانک|کارت/g, "").trim();
      if (bankHints.length > 1 && lower.includes(bankHints)) { accountId = a.id; break; }
    }
    if (!accountId && /نقد/.test(lower)) {
      const cash = accounts.find((a) => /نقد/.test(a.name));
      if (cash) accountId = cash.id;
    }
  }

  return { amount, categoryId, accountId, income: income || undefined };
}

/* ---------- اجرای تراکنش‌های دوره‌ای سررسیدشده ---------- */
function applyRecurring(s: AppState) {
  const t = jalaliToday();
  const monthKey = `${t.jy}-${String(t.jm).padStart(2, "0")}`;
  for (const r of s.recurring) {
    if (r.lastRun === monthKey) continue;
    const day = Math.min(r.dayOfMonth, jalaliMonthLen(t.jy, t.jm));
    if (t.jd >= day) {
      s.transactions.unshift({
        id: uid(), date: jalaliToISO(t.jy, t.jm, day), type: r.type, amount: r.amount,
        title: `${r.title} (دوره‌ای)`, categoryId: r.categoryId, accountId: r.accountId,
        payMethod: "کارت", createdAt: Date.now(), source: "app",
      });
      r.lastRun = monthKey;
      s.activity_logs.unshift({ id: uid(), at: Date.now(), text: `تراکنش دوره‌ای «${r.title}» خودکار ثبت شد` });
    }
  }
}

/* ---------- Store ---------- */
export type TableName = keyof Pick<
  AppState,
  "accounts" | "categories" | "tags" | "transactions" | "transfers" | "debts" | "installments" |
  "budgets" | "payment_methods" | "recurring" | "savings_goals" | "appointments" | "daily_tasks" |
  "important_dates" | "notes" | "cheques" | "splits" | "quick_templates" | "checklists" | "vault" |
  "challenges" | "currencies" | "assets" | "subscriptions" |
  "activity_logs" | "telegram_users"
>;

function recordTombstones(d: AppState, items: { table: TableName; id: ID }[], at = Date.now()) {
  const tombstones = new Map((d.tombstones ?? []).map((tb) => [`${tb.table}\0${tb.id}`, tb]));
  for (const item of items) {
    tombstones.set(`${item.table}\0${item.id}`, { ...item, at });
  }
  d.tombstones = [...tombstones.values()];
}

export function trashInDraft(d: AppState, table: TableName, id: string, label: string) {
  const arr = d[table] as { id: ID }[];
  const item = arr.find((x) => x.id === id);
  if (!item) return;
  const deletedAt = Date.now();
  d[table] = arr.filter((x) => x.id !== id) as never;
  d.trash = [...d.trash.filter((e) => e.table !== table || (e.item as { id: ID }).id !== id), {
    key: uid(), table, item, deletedAt, until: deletedAt + TRASH_RETENTION_MS, label,
  }];
  recordTombstones(d, [{ table, id }]);
}

interface Store {
  state: AppState;
  recoveryNotice: { at: number; raw: string } | null;
  dismissRecoveryNotice: () => void;
  storageError: { at: number; message: string } | null;
  mutate: (fn: (draft: AppState) => void, log?: string) => void;
  getSyncSnapshot: () => { dirty: boolean; generation: number };
  markSyncClean: (generation: number) => void;
  trashItem: (table: TableName, id: string, label: string) => void;
  orphanCount: number;
  restore: (key: string) => void;
  discardTrash: (key: string) => void;
  purgeTrash: () => void;
}

const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

interface LoadedData {
  state: AppState;
  recoveryNotice: { at: number; raw: string } | null;
  storageError: { at: number; message: string } | null;
  persistInitialState: boolean;
}

function saveCorruptBackup(storageKey: string, raw: string, at: number): boolean {
  const backupPrefix = `${storageKey}__corrupt_`;
  try {
    const existing: { key: string; at: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(backupPrefix)) continue;
      const timestamp = Number(key.slice(backupPrefix.length));
      if (Number.isFinite(timestamp)) existing.push({ key, at: timestamp });
    }
    existing.sort((a, b) => b.at - a.at);
    let backupKey = existing.slice(0, 3).find((backup) => localStorage.getItem(backup.key) === raw)?.key ?? null;
    if (!backupKey) {
      backupKey = `${backupPrefix}${at}`;
      while (localStorage.getItem(backupKey) !== null) {
        backupKey = `${backupPrefix}${Number(backupKey.slice(backupPrefix.length)) + 1}`;
      }
      localStorage.setItem(backupKey, raw);
    }
  } catch (error) {
    console.error("Could not preserve corrupt local ledger data:", error);
    return false;
  }

  try {
    const backups: { key: string; at: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(backupPrefix)) continue;
      const timestamp = Number(key.slice(backupPrefix.length));
      if (Number.isFinite(timestamp)) backups.push({ key, at: timestamp });
    }
    backups.sort((a, b) => b.at - a.at);
    for (const backup of backups.slice(3)) localStorage.removeItem(backup.key);
  } catch (error) {
    console.error("Could not prune old corrupt ledger backups:", error);
  }
  return true;
}

function loadStoredData(storageKey: string, fresh: boolean): LoadedData {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storageKey);
  } catch (error) {
    console.error("Could not read local ledger data:", error);
    return {
      state: fresh ? seed() : emptyState(),
      recoveryNotice: null,
      storageError: { at: Date.now(), message: "ذخیره‌سازی محلی قابل‌خواندن نیست." },
      persistInitialState: false,
    };
  }

  if (raw === null) {
    return {
      state: fresh ? seed() : emptyState(),
      recoveryNotice: null,
      storageError: null,
      persistInitialState: true,
    };
  }

  let parsed: AppState;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Stored ledger data must be a JSON object.");
    }
    parsed = value as AppState;
  } catch (error) {
    console.error("Could not parse local ledger data:", error);
    const at = Date.now();
    const recoveryNotice = { at, raw };
    const backupSaved = saveCorruptBackup(storageKey, raw, at);
    return {
      state: fresh ? seed() : emptyState(),
      recoveryNotice,
      storageError: backupSaved ? null : { at, message: "نسخهٔ پشتیبان دادهٔ خراب ذخیره نشد." },
      persistInitialState: backupSaved,
    };
  }

  const postProcess = (name: string, step: () => void) => {
    try {
      step();
    } catch (error) {
      console.error(`Could not ${name} local ledger data:`, error);
    }
  };
  postProcess("migrate", () => { parsed = migrateLoadedState(parsed); });
  postProcess("apply recurring transactions to", () => applyRecurring(parsed));
  postProcess("normalize installments in", () => normalizeInstallments(parsed));
  postProcess("recompute balances in", () => recomputeBalances(parsed));
  return { state: parsed, recoveryNotice: null, storageError: null, persistInitialState: false };
}

export function DataProvider({ userId, fresh = false, children }: {
  userId: string;
  fresh?: boolean;
  children: ReactNode;
}) {
  const storageKey = `fp_data_${userId}`;
  const syncDirtyKey = `fp_sync_dirty_${userId}`;
  const [loadedData] = useState(() => loadStoredData(storageKey, fresh));
  const [recoveryNotice, setRecoveryNotice] = useState(loadedData.recoveryNotice);
  const [storageError, setStorageError] = useState(loadedData.storageError);
  const lastStorageErrorAtRef = useRef(0);
  const lastPersistAttemptStateRef = useRef<AppState | null>(null);
  const persistBlockedRef = useRef(loadedData.storageError !== null);
  const syncGenerationRef = useRef(0);
  const syncDirtyRef = useRef<boolean | null>(null);
  if (syncDirtyRef.current === null) {
    try {
      syncDirtyRef.current = localStorage.getItem(syncDirtyKey) === "1";
    } catch {
      syncDirtyRef.current = false;
    }
  }
  const [state, setState] = useState<AppState>(loadedData.state);

  useEffect(() => {
    if (lastPersistAttemptStateRef.current === state) return;
    lastPersistAttemptStateRef.current = state;
    if (state === loadedData.state && !loadedData.persistInitialState) return;
    const reportStorageError = (error: unknown) => {
      const at = Date.now();
      if (at - lastStorageErrorAtRef.current >= 3000) {
        lastStorageErrorAtRef.current = at;
        console.error("Could not persist local ledger data:", error);
        setStorageError({ at, message: error instanceof Error ? error.message : String(error) });
      }
    };
    if (persistBlockedRef.current) {
      if (loadedData.recoveryNotice) {
        if (!saveCorruptBackup(storageKey, loadedData.recoveryNotice.raw, loadedData.recoveryNotice.at)) {
          reportStorageError(new Error("Could not save corrupt ledger backup."));
          return;
        }
      } else {
        try {
          if (localStorage.getItem(storageKey) !== null) return;
        } catch (error) {
          reportStorageError(error);
          return;
        }
      }
      persistBlockedRef.current = false;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      lastStorageErrorAtRef.current = 0;
      setStorageError(null);
    } catch (error) {
      reportStorageError(error);
    }
  }, [loadedData, state, storageKey]);

  const markDirty = () => {
    syncDirtyRef.current = true;
    syncGenerationRef.current += 1;
    try {
      localStorage.setItem(syncDirtyKey, "1");
    } catch { /* سینک بعدی دوباره وضعیت را بررسی می‌کند */ }
  };

  const getSyncSnapshot = () => ({
    dirty: syncDirtyRef.current === true,
    generation: syncGenerationRef.current,
  });

  const markSyncClean = (generation: number) => {
    if (generation !== syncGenerationRef.current) return;
    syncDirtyRef.current = false;
    try {
      localStorage.removeItem(syncDirtyKey);
    } catch { /* وضعیت در حافظه پاک شد؛ ذخیره‌سازی محلی ممکن نیست */ }
  };

  const mutate = (fn: (draft: AppState) => void, log?: string) => {
    markDirty();
    setState((prev) => {
      const draft: AppState = JSON.parse(JSON.stringify(prev));
      fn(draft);
      normalizeInstallments(draft);
      recomputeBalances(draft);
      {
        const prevTxs = new Map(prev.transactions.map((t) => [t.id, txContentJson(t)]));
        const stamp = Date.now();
        for (const t of draft.transactions) {
          if (prevTxs.get(t.id) !== txContentJson(t)) t.updatedAt = stamp;
        }
      }
      draft.rev = Date.now();
      if (log) {
        draft.activity_logs.unshift({ id: uid(), at: Date.now(), text: log });
        draft.activity_logs = draft.activity_logs.slice(0, 80);
      }
      draft.lastSync = Date.now();
      return draft;
    });
  };

  const trashItem = (table: TableName, id: string, label: string) => {
    mutate((d) => {
      trashInDraft(d, table, id, label);
    });
  };

  const restore = (key: string) => {
    mutate((d) => {
      const entry = d.trash.find((e) => e.key === key);
      if (!entry) return;
      (d[entry.table as TableName] as unknown[]).push(entry.item);
      d.trash = d.trash.filter((e) => e.key !== key);
      const restoredItem = entry.item as { id: ID };
      d.tombstones = d.tombstones.filter((tb) => tb.table !== entry.table || tb.id !== restoredItem.id);
      if (entry.table === "transactions") {
        const tx = entry.item as Tx;
        tx.updatedAt = Date.now();
        const isDebtSettlement = tx.isDebtSettlement === true ||
          tx.note === "تسویهٔ بدهی" || tx.note === "دریافت طلب";
        if (isDebtSettlement && tx.linkedDebtId) {
          const debt = d.debts.find((item) => item.id === tx.linkedDebtId);
          if (debt) debt.paid = Math.min(debt.amount, Math.max(0, debt.paid + tx.amount));
        }
        if (tx.linkedInstallmentId && tx.linkedInstallmentIndex !== undefined) {
          const installment = d.installments.find((item) => item.id === tx.linkedInstallmentId);
          const month = installment?.schedule?.[tx.linkedInstallmentIndex];
          if (installment && month && (!month.txId || month.txId === tx.id)) {
            month.txId = tx.id;
            month.paidAt = tx.createdAt || Date.now();
            installment.paidCount = installment.schedule.filter((item) => !!item.paidAt).length;
          }
        }
      }
      d.activity_logs.unshift({ id: uid(), at: Date.now(), text: `«${entry.label}» بازگردانی شد` });
    });
  };

  const discardTrash = (key: string) => {
    mutate((d) => {
      d.trash = d.trash.filter((entry) => entry.key !== key);
    });
  };

  const purgeTrash = () => {
    setState((prev) => {
      if (!prev.trash.some((e) => e.until <= Date.now())) return prev;
      const draft: AppState = JSON.parse(JSON.stringify(prev));
      draft.trash = draft.trash.filter((e) => e.until > Date.now());
      return draft;
    });
  };

  return (
    <Ctx.Provider value={{
      state,
      orphanCount: getOrphanCount(state),
      recoveryNotice,
      dismissRecoveryNotice: () => setRecoveryNotice(null),
      storageError,
      mutate,
      getSyncSnapshot,
      markSyncClean,
      trashItem,
      restore,
      discardTrash,
      purgeTrash,
    }}>
      {children}
    </Ctx.Provider>
  );
}

/* ---------- گزینش‌گرها ---------- */
export const isReportableTx = (t: Tx) => !t.reimbursable;

export const sumTx = (txs: Tx[], type?: "income" | "expense") =>
  txs.filter((t) => isReportableTx(t) && (!type || t.type === type)).reduce((s, t) => s + t.amount, 0);

export const catById = (s: AppState, id: ID) => s.categories.find((c) => c.id === id);
export const accById = (s: AppState, id: ID) => s.accounts.find((a) => a.id === id);
export const tagById = (s: AppState, id?: ID) => (id ? getTags(s).find((t) => t.id === id) : undefined);

export const getTags = (s: AppState): TagDef[] =>
  Array.isArray(s.tags) && s.tags.length > 0 ? s.tags : DEFAULT_TAGS;

/* ---------- دادهٔ نمونهٔ اختیاری ---------- */
export function sampleFill(d: AppState) {
  const t = todayISO();
  const dd = (n: number) => addDaysISO(t, -n);
  const cat = (name: string, type: "income" | "expense", color: string): Category => {
    const found = d.categories.find((c) => c.name === name);
    if (found) return found;
    const c: Category = { id: uid(), name, type, color, icon: CATEGORY_ICON_BY_NAME[name] ?? "wallet" };
    d.categories.push(c);
    return c;
  };
  const cFood = cat("خوراک", "expense", "#e8b04b");
  const cTrans = cat("رفت‌وآمد", "expense", "#5ec8de");
  const cHome = cat("خانه و اجاره", "expense", "#8f7ae8");
  const cHealth = cat("سلامت", "expense", "#ff7a6b");
  const cFun = cat("تفریح", "expense", "#57d9a3");
  const iSalary = cat("حقوق", "income", "#57d9a3");
  const iProject = cat("پروژه", "income", "#e8b04b");

  const acc = (name: string, initial: number, color: string): Account => {
    const found = d.accounts.find((a) => a.name === name);
    if (found) return found;
    const a: Account = { id: uid(), name, type: "کارت بانکی", initial, color, balance: 0 };
    d.accounts.push(a);
    return a;
  };
  const a1 = acc("بانک ملت", 5200000, "#57d9a3");
  const a2 = acc("بانک سامان", 1800000, "#5ec8de");

  const tx = (n: number, type: "income" | "expense", title: string, amount: number, c: Category, a: Account, tag?: ID): Tx => ({
    id: uid(), date: dd(n), type, title, amount, categoryId: c.id, accountId: a.id, payMethod: "کارت",
    createdAt: Date.now() - n * 86400000, source: "app", tag,
  });

  d.transactions.unshift(
    tx(62, "income", "واریز حقوق", 18500000, iSalary, a1),
    tx(60, "expense", "اجارهٔ خانه", 4500000, cHome, a1, "essential"),
    tx(55, "expense", "خرید سوپرمارکت", 720000, cFood, a1, "essential"),
    tx(50, "expense", "اسنپ تا شرکت", 95000, cTrans, a1, "essential"),
    tx(45, "income", "پروژهٔ طراحی سایت", 3200000, iProject, a2),
    tx(40, "expense", "داروخانه", 240000, cHealth, a2, "essential"),
    tx(35, "expense", "رستوران با خانواده", 540000, cFood, a1, "fun"),
    tx(30, "income", "واریز حقوق", 18500000, iSalary, a1),
    tx(24, "expense", "خرید پوشاک", 890000, cFood, a1, "later"),
    tx(20, "expense", "کافه با دوستان", 145000, cFun, a2, "fun"),
    tx(8, "expense", "خرید میوه", 210000, cFood, a1, "cheap"),
    tx(2, "expense", "سوپرمارکت یاس", 265000, cFood, a1, "essential"),
    tx(1, "income", "پروژهٔ فریلنسری", 1800000, iProject, a2),
  );

  d.debts.push(
    { id: uid(), kind: "debt", person: "رضا محمدی", amount: 1500000, paid: 500000, due: addDaysISO(t, 12), note: "قرض تعمیر ماشین" },
  );
  d.budgets.push(
    { id: uid(), categoryId: cFood.id, limit: 3000000 },
    { id: uid(), categoryId: cTrans.id, limit: 1200000 },
  );
  d.savings_goals.push(
    { id: uid(), title: "سفر شیراز", target: 6000000, saved: 3850000, deadline: addDaysISO(t, 60) },
  );
  d.appointments.push(
    { id: uid(), date: t, time: "20:00", title: "ورزش — دویدن" },
    { id: uid(), date: addDaysISO(t, 2), time: "10:00", title: "ویزیت دندانپزشکی", note: "کلینیک دکتر راد" },
  );
  d.notes.push(
    { id: uid(), title: "ایدهٔ پس‌انداز", body: "هر ماه ۱۰٪ از حقوق را پس‌انداز کنم.", date: dd(3), color: "#ffd76b", createdAt: Date.now() - 3 * 86400000 },
  );
  recomputeBalances(d);
}

/** پاک‌سازی همهٔ داده‌ها — ساختار حفظ می‌شود */
export function clearData(d: AppState) {
  const clearedTables: TableName[] = [
    "transactions", "transfers", "debts", "installments", "budgets", "recurring",
    "savings_goals", "appointments", "daily_tasks", "important_dates", "notes", "cheques", "splits", "challenges",
    "currencies", "assets", "subscriptions", "quick_templates", "checklists", "vault",
  ];
  const clearedAt = Date.now();
  recordTombstones(d, clearedTables.flatMap((table) =>
    (d[table] as { id: ID }[]).map(({ id }) => ({ table, id }))
  ), clearedAt);
  for (const table of clearedTables) d[table] = [] as never;
  d.trash = [];
  for (const a of d.accounts) a.balance = a.initial;
  recomputeBalances(d);
}

export { jalaliToday, todayISO };
