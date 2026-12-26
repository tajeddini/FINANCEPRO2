import { Capacitor } from "@capacitor/core";
import { toGregorian, toJalaali } from "jalaali-js";
import { ReadSMS } from "capacitor-sms-reader";
import { parse as parseBankSmsIr } from "./vendor/bank-sms-ir/src/index.js";
import { jalaliMonthLen, todayISO, toEnDigits, uid } from "./utils";

export type SmsTransactionType = "income" | "expense";

export interface SmsAccountConfig {
  accountMatch: string;
  bankLabel: string;
}

export interface SmsParse {
  id: string;
  raw: string;
  bankLabel: string;
  accountIdentifier: string;
  type: SmsTransactionType;
  amount: number;
  amountToman: number;
  date: Date;
  dateISO?: string;
  balance?: number;
  source: "resalat" | "melli" | "bank-sms-ir";
  note?: string;
  confidence: "high" | "medium" | "low";
  cardTail?: string;
  accountNo?: string;
  merchant?: string;
  balanceToman?: number;
  reference?: string;
  unit?: "rial" | "toman" | "unknown";
  unitInferred?: boolean;
  jalali?: string;
  time?: string;
  rawAmount?: number;
  notes?: string[];
}

export interface PendingSmsTransaction {
  id: string;
  raw: string;
  parsed: SmsParse;
  createdAt: number;
  status: "pending" | "used" | "ignored";
  transactionId?: string;
  usedAt?: number;
  ignoredAt?: number;
}

export const SMS_ACCOUNT_MAP: SmsAccountConfig[] = [
  { accountMatch: "10.10070145.1", bankLabel: "رسالت" },
  { accountMatch: "83008", bankLabel: "بانک ملی" },
  { accountMatch: "10.10091455.1", bankLabel: "رسالت" },
];

const BANK_PATTERNS: { pattern: RegExp; label: string; parser: (text: string) => SmsParse | null }[] = [];

const normalizeSmsText = (input: string): string =>
  toEnDigits(input)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200b-\u200f\uFEFF]/g, "")
    .replace(/[ك]/g, "ک")
    .replace(/[ي]/g, "ی")
    .replace(/[٬،]/g, ",")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim();

const parseAmount = (value: string): number => {
  const digits = toEnDigits(value).replace(/[٬،,]/g, "").replace(/[^0-9]/g, "");
  return Number(digits || "0");
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const identifierPattern = (identifier: string): string =>
  escapeRegExp(identifier).replace(/\\\./g, "\\s*\\.\\s*");

const accountEntries = (bankLabel: string): SmsAccountConfig[] =>
  SMS_ACCOUNT_MAP.filter((entry) => entry.bankLabel === bankLabel);

const findIdentifier = (line: string, entries: SmsAccountConfig[]): string | undefined =>
  entries.find((entry) => new RegExp(identifierPattern(entry.accountMatch)).test(line))?.accountMatch;

const buildDate = (value: string, format: "resalat" | "melli", receivedAt?: number): Date | null => {
  const patterns = format === "resalat"
    ? /^(\d{2})\/(\d{2})_(\d{2}):(\d{2})$/
    : /^(\d{2})(\d{2})-(\d{2}):(\d{2})$/;

  const match = value.match(patterns);
  if (!match) return null;

  const [, a, b, c, d] = match;
  const month = Number(a);
  const day = Number(b);
  const hour = Number(c);
  const minute = Number(d);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) return null;

  const hasReceivedAt = Number.isFinite(receivedAt) && (receivedAt ?? 0) > 0;
  const referenceDate = hasReceivedAt ? new Date(receivedAt!) : new Date(Date.now());
  const currentJalali = toJalaali(referenceDate);
  let jalaliYear = currentJalali.jy;
  if (!hasReceivedAt) {
    const currentYearDate = toGregorian(jalaliYear, month, Math.min(day, jalaliMonthLen(jalaliYear, month)));
    const candidateDate = new Date(currentYearDate.gy, currentYearDate.gm - 1, currentYearDate.gd);
    const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    if (candidateDate > today) jalaliYear -= 1;
  }
  if (day < 1 || day > jalaliMonthLen(jalaliYear, month)) return null;
  try {
    const gregorian = toGregorian(jalaliYear, month, day);
    const date = new Date(gregorian.gy, gregorian.gm - 1, gregorian.gd, hour, minute, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
};

const parseResalat = (text: string, accountIdentifier: string, receivedAt?: number): SmsParse | null => {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const resalatAccounts = accountEntries("رسالت");
  if (!lines[0] || findIdentifier(lines[0], resalatAccounts) !== accountIdentifier) return null;

  const amountLine = lines[1];
  const dateLine = lines[2];
  const balanceLine = lines[3];
  if (!amountLine || !dateLine || !balanceLine) return null;

  const sign = amountLine.startsWith("-") ? "-" : amountLine.startsWith("+") ? "+" : "";
  if (!sign) return null;

  const date = buildDate(dateLine, "resalat", receivedAt);
  if (!date) return null;

  const balance = balanceLine.startsWith("مانده:") ? parseAmount(balanceLine.replace(/^مانده:/, "")) : undefined;
  const amount = parseAmount(amountLine);

  return {
    id: uid(),
    raw: text,
    bankLabel: "رسالت",
    accountIdentifier,
    type: sign === "+" ? "income" : "expense",
    amount,
      amountToman: Math.round(amount / 10),
    date,
      dateISO: localDateISO(date),
    balance,
      balanceToman: balance == null ? undefined : Math.round(balance / 10),
    source: "resalat",
    confidence: "high",
    rawAmount: amount,
    notes: [],
    unit: "unknown",
    unitInferred: false,
  };
};

const parseBankMelli = (text: string, accountIdentifier: string, receivedAt?: number): SmsParse | null => {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const accountLine = new RegExp(`^حساب\\s*:\\s*${identifierPattern(accountIdentifier)}$`);
  if (!lines.some((line) => accountLine.test(line))) return null;

  const amountPattern = /^(?:(انتقال|برداشت|واریز|مبلغ|خرید\s*اینترنتی|خرید|اصلاحیه|پرداخت|کارمزد|سود|برگشت|شاپرک)(?:\s*:\s*|\s+))?([+-]?\s*[0-9][0-9,]*|[0-9][0-9,]*\s*[+-])\s*$/;
  const amountEntry = lines
    .map((line) => ({ line, match: line.match(amountPattern) }))
    .find((entry) => entry.match);
  if (!amountEntry?.match) return null;

  const [, label, amountText] = amountEntry.match;
  const signMatch = amountText.match(/[+-]/);
  const normalizedLabel = label?.replace(/\s+/g, "");
  const inferredSign = ["برداشت", "خرید", "خریداینترنتی", "پرداخت", "کارمزد"].includes(normalizedLabel ?? "")
    ? "-"
    : ["واریز", "اصلاحیه", "سود", "برگشت"].includes(normalizedLabel ?? "") ? "+" : "";
  const sign = signMatch?.[0] ?? inferredSign;
  if (!sign) return null;
  const amount = parseAmount(amountText);
  if (amount <= 0) return null;

  const balanceLine = lines.find((line) => line.startsWith("مانده:") || /مانده[:\s]*[+-]?\d/.test(line));
  const balance = balanceLine ? parseAmount(balanceLine.replace(/^مانده[:\s]*/, "")) : undefined;
  const dateLine = lines.find((line) => /^\d{4}-\d{2}:\d{2}$/.test(line) || /^\d{4}\/\d{2}\s+\d{2}:\d{2}$/.test(line));
  const date = (dateLine ? buildDate(dateLine, "melli", receivedAt) : null) ??
    (Number.isFinite(receivedAt) && (receivedAt ?? 0) > 0 ? new Date(receivedAt!) : null);
  if (!date) return null;

  return {
    id: uid(),
    raw: text,
    bankLabel: "بانک ملی",
    accountIdentifier,
    type: sign === "+" ? "income" : "expense",
    amount,
    amountToman: Math.round(amount / 10),
    date,
    dateISO: localDateISO(date),
    balance,
    balanceToman: balance == null ? undefined : Math.round(balance / 10),
    ...(label ? { note: label } : {}),
    source: "melli",
    confidence: "high",
    rawAmount: amount,
    notes: [],
    unit: "unknown",
    unitInferred: false,
  };
};

function parseWithBankSmsIr(raw: string, receivedAt?: number, sender?: string): SmsParse | null {
  const tx = parseBankSmsIr(raw, sender ? { sender } : undefined);
  if (
    !tx || tx.kind !== "transaction" ||
    (tx.direction !== "in" && tx.direction !== "out") ||
    typeof tx.amount !== "number" || tx.amount <= 0
  ) return null;
  if (sender?.trim() && tx.senderVerified !== true) return null;

  const fallbackDate = new Date(receivedAt ?? Date.now());
  const date = tx.date?.gregorian
    ? new Date(`${tx.date.gregorian}T12:00:00Z`)
    : fallbackDate;
  const balanceToman = typeof tx.balance === "number" ? Math.round(tx.balance / 10) : undefined;
  return {
    id: "",
    raw,
    bankLabel: tx.bankName || tx.bank || "بانک",
    accountIdentifier: tx.account?.last4 || tx.account?.number || tx.bank || "",
    type: tx.direction === "in" ? "income" : "expense",
    amount: tx.amount,
    amountToman: Math.round(tx.amount / 10),
    date,
    dateISO: tx.date?.gregorian || localDateISO(fallbackDate),
    balance: typeof tx.balance === "number" ? tx.balance : undefined,
    source: "bank-sms-ir",
    confidence: tx.senderVerified ? "high" : "medium",
    unit: tx.unit === "rial" ? "rial" : tx.unit === "toman" ? "toman" : "unknown",
    balanceToman,
    cardTail: tx.account?.kind === "card" ? tx.account.last4 ?? undefined : undefined,
    accountNo: tx.account?.kind === "account" ? tx.account.number ?? tx.account.last4 ?? undefined : undefined,
    merchant: tx.merchant ?? undefined,
  };
}

export function parseBankSMS(raw: string, receivedAt?: number, sender?: string): SmsParse | null {
  if (!raw || !raw.trim()) return null;
  const text = normalizeSmsText(raw);
  if (!text) return null;

  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const resalatAccounts = accountEntries("رسالت");
  const resalatIdentifier = lines[0] ? findIdentifier(lines[0], resalatAccounts) : undefined;
  if (resalatIdentifier) return parseResalat(text, resalatIdentifier, receivedAt);

  const melliAccounts = accountEntries("بانک ملی");
  const melliIdentifier = melliAccounts.find((entry) =>
    lines.some((line) => new RegExp(`^حساب\\s*:\\s*${identifierPattern(entry.accountMatch)}$`).test(line)),
  )?.accountMatch;
  if (melliIdentifier) return parseBankMelli(text, melliIdentifier, receivedAt);

  const accountMatch = SMS_ACCOUNT_MAP.find((entry) => findIdentifier(text, [entry]));
  const parsed = parseWithBankSmsIr(raw, receivedAt, sender);
  if (!parsed && !accountMatch && /(بانک|BANK|حساب)/i.test(text)) {
    console.warn("[sms] unmatched bank-like message", { text: text.slice(0, 220) });
  }
  return parsed;
}

export function getBankAccountLabelFromMessage(raw: string): string | undefined {
  const text = normalizeSmsText(raw);
  return SMS_ACCOUNT_MAP.find((entry) => findIdentifier(text, [entry]))?.bankLabel;
}

const PENDING_SMS_KEY = "fp_pending_sms_v1";

const localDateISO = (date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const stableSmsId = (raw: string, timestamp?: number): string => {
  let hash = 2166136261;
  const source = `${timestamp ?? ""}:${raw}`;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sms-${Math.abs(hash)}`;
};

const normalizeStoredSms = (item: PendingSmsTransaction): PendingSmsTransaction => {
  const amount = item.parsed.amount ?? 0;
  const balance = item.parsed.balance;
  return {
    ...item,
    status: item.status === "used" ? "used" : item.status === "ignored" ? "ignored" : "pending",
    parsed: {
      ...item.parsed,
      amountToman: Math.round(amount / 10),
      balanceToman: balance == null ? undefined : Math.round(balance / 10),
    },
  };
};

export function getSmsScanFromTimestamp(fromDate?: string): number {
  if (!fromDate) return 0;
  const trimmed = fromDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return 0;

  const [year, month, day] = trimmed.split("-").map(Number);
  if (!year || !month || !day) return 0;

  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  return Number.isNaN(start.getTime()) ? 0 : start.getTime();
}

export function loadPendingSms(): PendingSmsTransaction[] {
  try {
    const raw = localStorage.getItem(PENDING_SMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingSmsTransaction[];
    return Array.isArray(parsed) ? parsed.map(normalizeStoredSms) : [];
  } catch {
    return [];
  }
}

export function savePendingSms(items: PendingSmsTransaction[]) {
  try {
    localStorage.setItem(PENDING_SMS_KEY, JSON.stringify(items.map(normalizeStoredSms)));
    window.dispatchEvent(new CustomEvent("fp-pending-sms-changed"));
  } catch {
    // ignore
  }
}

export function markSmsUsed(id: string, transactionId: string) {
  const items = loadPendingSms();
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  item.status = "used";
  item.transactionId = transactionId;
  item.usedAt = Date.now();
  savePendingSms(items);
}

export function markSmsIgnored(id: string): void {
  const items = loadPendingSms();
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  item.status = "ignored";
  item.ignoredAt = Date.now();
  savePendingSms(items);
}

export function restoreIgnoredSms(id: string): void {
  const items = loadPendingSms();
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  item.status = "pending";
  delete item.ignoredAt;
  savePendingSms(items);
}

export function removeUsedSms(id: string): boolean {
  const items = loadPendingSms();
  const next = items.filter((item) => item.id !== id || item.status !== "used");
  if (next.length === items.length) return false;
  savePendingSms(next);
  return true;
}

export function removeIgnoredSms(id: string): boolean {
  const items = loadPendingSms();
  const next = items.filter((item) => item.id !== id || item.status !== "ignored");
  if (next.length === items.length) return false;
  savePendingSms(next);
  return true;
}

export function enqueuePendingSms(raw: string, timestamp = Date.now(), scanFromDate = todayISO(), sender?: string): PendingSmsTransaction | null {
  if (localDateISO(new Date(timestamp)) < scanFromDate) return null;
  const parsed = parseBankSMS(raw, timestamp, sender);
  if (!parsed) return null;

  const pending: PendingSmsTransaction = {
    id: stableSmsId(normalizeSmsText(raw), timestamp),
    raw,
    parsed,
    createdAt: timestamp,
    status: "pending",
  };
  parsed.id = pending.id;

  const list = loadPendingSms();
  const existing = list.find((item) =>
    item.id === pending.id || normalizeSmsText(item.raw) === normalizeSmsText(raw));
  if (existing) return existing;
  list.unshift(pending);
  savePendingSms(list);
  window.dispatchEvent(new CustomEvent("fp-open-sms-review", { detail: { pending } }));
  return pending;
}

export async function scanInboxForBankMessages(scanFromDate = todayISO()): Promise<PendingSmsTransaction[]> {
  if (!Capacitor.isNativePlatform()) return [];

  const fromTimestamp = getSmsScanFromTimestamp(scanFromDate) || new Date(`${scanFromDate}T00:00:00`).getTime();
  const inbox = await ReadSMS.getSMS({
    timestamp: String(fromTimestamp),
    pageSize: 200,
  });
  const items = Array.isArray(inbox?.value)
    ? (inbox.value ?? [])
    : [];

  const current = loadPendingSms();
  const list: PendingSmsTransaction[] = [];
  for (const message of items) {
    const messageDate = Number(message?.date ?? 0);
    if (!messageDate || messageDate < fromTimestamp) continue;

    const body = typeof message?.body === "string" ? message.body : "";
    if (!body) continue;
    if (localDateISO(new Date(messageDate)) < scanFromDate) continue;

    const sender = typeof message?.address === "string" ? message.address : undefined;
    const parsed = parseBankSMS(body, messageDate, sender);
    if (!parsed) continue;

    const normalizedBody = normalizeSmsText(body);
    const id = stableSmsId(normalizedBody, messageDate);
    if (
      current.some((entry) => entry.id === id || normalizeSmsText(entry.raw) === normalizedBody) ||
      list.some((entry) => entry.id === id || normalizeSmsText(entry.raw) === normalizedBody)
    ) continue;

    parsed.id = id;
    const item: PendingSmsTransaction = {
      id,
      raw: body,
      parsed,
      createdAt: messageDate || Date.now(),
      status: "pending",
    };
    list.push(item);
  }

  if (list.length) {
    const merged = [...list, ...current].sort((a, b) => b.createdAt - a.createdAt);
    savePendingSms(merged);
    for (const entry of list) {
      window.dispatchEvent(new CustomEvent("fp-open-sms-review", { detail: { pending: entry } }));
    }
  }

  return list;
}

export async function requestSmsPermissions(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const result = await ReadSMS.requestPermission();
    return (result?.value ?? "denied") === "granted";
  } catch {
    return false;
  }
}

export async function checkSmsPermissions(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const result = await ReadSMS.checkPermission();
    return (result?.value ?? "denied") === "granted";
  } catch {
    return false;
  }
}

export async function openSmsAppSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await ReadSMS.openAppSettings();
  } catch {
    // ignore
  }
}

export function startNativeSmsListener(scanFromDate = todayISO()): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  let remove: (() => void) | null = null;
  ReadSMS.addListener("smsReceived", ({ value }) => {
    if (!value?.body) return;
    const sender = typeof value?.address === "string" ? value.address : undefined;
    enqueuePendingSms(value.body, Number(value.date ?? Date.now()), scanFromDate, sender);
  }).then((handler) => {
    remove = () => handler.remove();
  }).catch(() => {
    remove = null;
  });

  return () => remove?.();
}

const GENERIC_WORDS = ["بانک", "حساب", "کارت", "اصلی", "جاری", "پس‌انداز", "ریال", "تومان", "ایران"];
const BANK_NAME_KEYWORDS = ["رسالت", "ملی", "ملت", "سامان", "پاسارگاد", "صادرات", "تجارت", "سپه", "کشاورزی", "بلو"];

const normalizeIdentifier = (value: string): string => toEnDigits(value).replace(/\D/g, "");

export function matchAccountByCard<T extends { name: string; smsIdentifier?: string }>(
  accounts: T[],
  cardTail?: string,
  accountNo?: string
): T | undefined {
  const hit = (tail: string) => {
    const normalizedTail = normalizeIdentifier(tail);
    if (!normalizedTail) return undefined;
    const identifierMatch = accounts.find((account) => {
      const identifier = normalizeIdentifier(account.smsIdentifier ?? "");
      return identifier.length >= 4 &&
        (identifier === normalizedTail || identifier.endsWith(normalizedTail) || normalizedTail.endsWith(identifier));
    });
    if (identifierMatch) return identifierMatch;
    return accounts.find((account) => {
      const digits = normalizeIdentifier(account.name);
      return digits.length >= 4 && (digits.endsWith(normalizedTail) || digits.includes(normalizedTail));
    });
  };
  return (cardTail && hit(cardTail)) || (accountNo && hit(accountNo)) || undefined;
}

export function matchAccountByBankName<T extends { name: string; smsIdentifier?: string }>(
  accounts: T[],
  smsText: string,
  bankLabel?: string
): T | undefined {
  const text = normalizeSmsText(`${smsText}\n${bankLabel ?? ""}`);
  const matchedBank = BANK_NAME_KEYWORDS.find((keyword) => text.includes(keyword));
  if (matchedBank) {
    const account = accounts.find((entry) => normalizeSmsText(entry.name).includes(matchedBank));
    if (account) return account;
  }
  for (const a of accounts) {
    const tokens = a.name
      .split(/[\s\-–٬,.0-9]+/)
      .filter((w) => w.length >= 3 && !GENERIC_WORDS.includes(w));
    if (tokens.some((w) => text.includes(w))) return a;
  }
  return undefined;
}

export const SMS_SAMPLES: { label: string; text: string }[] = [
  { label: "رسالت — واریز", text: "10.10070145.1\n+49,218,750\n06/17_19:04\nمانده:2,113,202,094" },
  { label: "رسالت — برداشت", text: "10.10070145.1\n-1,837,880\n06/19_01:30\nمانده:2,111,364,214" },
  { label: "بانک ملی — واریز", text: "بانك ملي ايران\nانتقال:+90,000,000\nحساب:83008\nمانده:310,654,858\n0601-12:51" },
  { label: "بانک ملی — برداشت", text: "بانك ملي ايران\nبرداشت:-16,000,000\nحساب:83008\nمانده:5,536,400\n0615-19:54" },
  { label: "بانک ملی — مبلغ بدون برچسب", text: "بانك ملي ايران\n278,335,935+\nحساب:83008\nمانده:1,248,292,308\n0929-13:42" },
  { label: "بانک ملی — خرید اینترنتی", text: "بانك ملي ايران\nخريداينترنتي:-2,573,010\nحساب:83008\nمانده:1,117,174,774\n1002-18:04" },
  { label: "بانک ملی — اصلاحیه", text: "بانك ملي ايران\nاصلاحيه:+32,021,500\nحساب:83008\nمانده:1,117,174,774\n1002-18:05" },
];
