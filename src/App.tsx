/* ---------- پوسته: مسیریابی، ورود/ثبت‌نام، جستجو، یادآوری، نوار بازگشت ----------
   صفحه‌ها با React.lazy بارگذاری می‌شوند تا هر صفحه فقط هنگام بازدید دانلود شود. */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3, CalendarDays, Coins, Download, LayoutDashboard, List, LogOut, Moon,
  PieChart, Plus, RotateCcw, Settings, SlidersHorizontal, Sparkles, StickyNote, Sun, Sunrise, X,
} from "lucide-react";
import { App as CapacitorApp } from "@capacitor/app";
import { THEMES, applyAccent, readAccent, themeById } from "./lib/themes";
import {
  pushToCloud, pullFromCloud, effectivePrefs, getCloud, saveCloud, envCloud,
  isEmptyLedgerState, mergePulledState, sameLedgerContent,
  readSyncStatus, writeSyncStatus, type SyncStatus,
} from "./lib/cloud";
import { DataProvider, useStore, type QuickTemplate } from "./lib/data";
import { sanitizeStateForExport } from "./lib/backup-sanitize";
import {
  deleteAccount, getSession, guestLogin, login, logout, onAuthStateChange, signup, type User,
} from "./lib/auth";
import { faNum, faTime, fireNotification, hashPin, jalaliDateStr, localISODate, playChime, recordBackupExport, relTime, toEnDigits, todayISO, useNow, verifyPin } from "./lib/utils";
import { ToastProvider, useToast, TInput, Field } from "./ui";
import { GlobalSearch } from "./components/global-search";
import { rescheduleReminders } from "./lib/reminders";
import { isNativePlat } from "./lib/native-files";
import { checkSmsPermissions, loadPendingSms, scanInboxForBankMessages, startNativeSmsListener } from "./lib/sms";
import type { PendingSmsTransaction } from "./lib/sms";
import type { TransactionDraft } from "./lib/ai-transaction";
import { dl } from "./pages/shared";
import TxModal from "./pages/tx-modal";

/* بارگذاری تنبل صفحه‌ها — هر صفحه فقط وقتی باز شود دانلود می‌شود */
const DashboardPage = lazy(() => import("./pages/dashboard"));
const DailyPage = lazy(() => import("./pages/daily"));
const TransactionsPage = lazy(() => import("./pages/transactions"));
const CategoriesPage = lazy(() => import("./pages/categories"));
const DebtsPage = lazy(() => import("./pages/debts"));
const AppointmentsPage = lazy(() => import("./pages/appointments"));
const NotesPage = lazy(() => import("./pages/notes"));
const ReportsPage = lazy(() => import("./pages/reports"));
const AiChatPage = lazy(() => import("./pages/ai-chat"));
const ManagePage = lazy(() => import("./pages/manage"));
const SettingsPage = lazy(() => import("./pages/settings"));

function PageLoader() {
  return (
    <div className="grid place-items-center py-24 rise-in">
      <span className="w-10 h-10 rounded-full border-[3px] border-t-transparent animate-spin" style={{ borderColor: "var(--fp-border2)", borderTopColor: "transparent" }} />
      <p className="text-[12px] font-bold mt-3" style={{ color: "var(--fp-text3)" }}>در حال بارگذاری صفحه…</p>
    </div>
  );
}

type PageId = "dashboard" | "daily" | "transactions" | "categories" | "debts" | "appointments" | "notes" | "reports" | "ai" | "manage" | "settings";

const NAV: { id: PageId; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "داشبورد", icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
  { id: "daily", label: "روزانه", icon: <Sunrise className="w-[18px] h-[18px]" /> },
  { id: "transactions", label: "تراکنش‌ها", icon: <List className="w-[18px] h-[18px]" /> },
  { id: "categories", label: "گزارش دسته‌ها", icon: <PieChart className="w-[18px] h-[18px]" /> },
  { id: "debts", label: "بدهی‌ها", icon: <Coins className="w-[18px] h-[18px]" /> },
  { id: "appointments", label: "قرارها", icon: <CalendarDays className="w-[18px] h-[18px]" /> },
  { id: "notes", label: "یادداشت‌ها", icon: <StickyNote className="w-[18px] h-[18px]" /> },
  { id: "reports", label: "گزارش‌ها", icon: <BarChart3 className="w-[18px] h-[18px]" /> },
  { id: "ai", label: "چت هوش مصنوعی", icon: <Sparkles className="w-[18px] h-[18px]" /> },
  { id: "manage", label: "مدیریت", icon: <SlidersHorizontal className="w-[18px] h-[18px]" /> },
  { id: "settings", label: "تنظیمات", icon: <Settings className="w-[18px] h-[18px]" /> },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [gen, setGen] = useState(0);
  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => {};
    const subscribe = () => {
      unsubscribe();
      try {
        unsubscribe = onAuthStateChange((nextUser) => {
          if (!active) return;
          setUser(nextUser);
          setAuthReady(true);
        });
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : "Supabase نشست listener راه‌اندازی نشد.");
        setAuthReady(true);
      }
    };
    subscribe();
    window.addEventListener("fp-cloud-config", subscribe);
    window.addEventListener("fp-auth-configured", subscribe);
    void getSession().then((currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setAuthReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      setAuthError(error instanceof Error ? error.message : "بازیابی نشست سوپابیس ناموفق بود.");
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("fp-cloud-config", subscribe);
      window.removeEventListener("fp-auth-configured", subscribe);
    };
  }, []);
  const consumeFresh = () => {
    try {
      const f = sessionStorage.getItem("fp_fresh_signup") === "1";
      sessionStorage.removeItem("fp_fresh_signup");
      return f;
    } catch { return false; }
  };
  if (!authReady) {
    return <div className="min-h-screen grid place-items-center">در حال بررسی نشست…</div>;
  }
  return (
    <ToastProvider>
      {user ? (
        <DataProvider key={`${user.id}:${gen}`} userId={user.id} fresh={consumeFresh()}>
          <Shell user={user} onLogout={() => { void logout(!!user.guest).then(() => setUser(null)).catch((error: unknown) => console.error("Supabase sign-out failed:", error)); }} onDelete={async () => { await deleteAccount(user.id, !!user.guest); setUser(null); }} />
        </DataProvider>
      ) : (
        <AuthScreen initialError={authError} onAuthed={(u) => { setUser(u); setGen((g) => g + 1); }} />
      )}
    </ToastProvider>
  );
}

/* ================= صفحهٔ ورود ================= */
function AuthScreen({ initialError, onAuthed }: { initialError: string; onAuthed: (u: User) => void }) {
  const toast = useToast();
  useEffect(() => { applyAccent(readAccent()); }, []);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const r = mode === "login" ? await login(email, pass) : await signup(name, email, pass);
    setBusy(false);
    if (r.error) return toast("err", r.error);
    try {
      if (mode === "signup") sessionStorage.setItem("fp_fresh_signup", "1");
      else sessionStorage.removeItem("fp_fresh_signup");
    } catch { /* ignore */ }
    toast("ok", mode === "login"
      ? `خوش آمدید، ${r.user!.name}!`
      : "حساب ساخته شد — دفترکل نمونه برایتان آماده است (از مدیریت قابل پاک‌کردن است).");
    onAuthed(r.user!);
  };

  return (
    <div className="min-h-screen app-texture relative overflow-hidden">
      <div className="absolute inset-0 grid-lines" />
      <div className="noise-layer" />
      <div className="relative z-10 mx-auto max-w-6xl px-5 min-h-screen grid lg:grid-cols-2 items-center gap-10 py-10">
        <div className="rise-in">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <p className="font-display text-4xl leading-none">فایننس‌پرو</p>
              <p className="text-[11.5px] font-black tracking-wide mt-1" style={{ color: "var(--fp-text3)" }} dir="ltr">FinancePro — Digital Ledger</p>
            </div>
          </div>
          <h1 className="font-display text-[42px] md:text-6xl leading-[1.2] mt-7">
            دفترکلِ دیجیتالِ
            <br />
            <span style={{ color: "var(--fp-accent)" }}>پولِ شما</span> — به فارسی
          </h1>
          <p className="text-[14px] font-bold leading-8 mt-4 max-w-md" style={{ color: "var(--fp-text2)" }}>
            تقویم شمسی، اعداد فارسی، ربات تلگرام و همگام‌سازی ابری —
            همهٔ درآمد و خرج‌تان یک‌جا، حتی آفلاین.
          </p>
          <div className="flex flex-wrap gap-2 mt-6">
            {["تقویم شمسی", "PWA و آفلاین", "ربات تلگرام", "خروجی اکسل", "سطل زباله با نگه‌داری ۳۰روزه"].map((f) => (
              <span key={f} className="chip !cursor-default !py-1.5">{f}</span>
            ))}
          </div>
          <div className="card p-4 mt-8 max-w-sm flex items-center gap-3.5">
            <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: "color-mix(in srgb, var(--fp-mint) 14%, transparent)", color: "var(--fp-mint)" }}>
              <CalendarDays className="w-5 h-5" />
            </span>
            <div>
              <p className="text-[12.5px] font-black">{jalaliDateStr()}</p>
              <p className="text-[10.5px] font-bold mt-0.5" style={{ color: "var(--fp-text3)" }}>ذخیره به میلادی، نمایش به شمسی — همیشه.</p>
            </div>
          </div>
        </div>

        <div className="card p-6 md:p-8 rise-in" style={{ ["--d" as string]: "120ms" }}>
          <div className="flex rounded-xl p-1 gap-1 mb-6" style={{ background: "var(--fp-bg)" }}>
            {(["login", "signup"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)}
                className="flex-1 rounded-lg py-2.5 text-[13px] font-black transition-all cursor-pointer"
                style={{ background: mode === m ? "var(--fp-accent)" : "transparent", color: mode === m ? "#071b16" : "var(--fp-text3)" }}>
                {m === "login" ? "ورود" : "ثبت‌نام"}
              </button>
            ))}
          </div>
          <div className="grid gap-4">
            {mode === "signup" && (
              <Field label="نام و نام خانوادگی"><TInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: سارا رضایی" /></Field>
            )}
            <Field label="ایمیل"><TInput dir="ltr" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></Field>
            <Field label="رمز عبور"><TInput dir="ltr" type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="••••••" onKeyDown={(e) => e.key === "Enter" && submit()} /></Field>
            <button className="btn btn-gold !py-3 !text-[14px]" onClick={submit} disabled={busy}>
              {busy ? "در حال بررسی…" : mode === "login" ? "ورود به دفترکل" : "ساخت حساب و شروع"}
            </button>

            <CloudConnectBox />

            <button className="btn btn-ghost" onClick={() => onAuthed(guestLogin())}>
              ادامه به‌صورت مهمان — بدون ثبت‌نام
            </button>
            {initialError && <p className="text-[11px] font-bold text-center" style={{ color: "var(--fp-danger)" }}>{initialError}</p>}
            <p className="text-[10.5px] font-bold text-center leading-5" style={{ color: "var(--fp-text3)" }}>
              کاربران با ایمیل وارد می‌شوند؛ رمز عبور به‌صورت امن توسط Supabase مدیریت می‌شود.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CloudConnectBox() {
  const toast = useToast();
  /* اتصال مؤثر: اولویت با تنظیم دستیِ ذخیره‌شده در مرورگر، بعد متغیرهای محیطی Vercel */
  const envCfg = envCloud();
  const [localCfg, setLocalCfg] = useState(() => getCloud());
  const cfg = localCfg ?? envCfg;
  const source: "manual" | "env" | null = localCfg ? "manual" : envCfg ? "env" : null;
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");

  const save = () => {
    const u = url.trim();
    const k = key.trim();
    if (!u || !k) return toast("warn", "آدرس پروژه و کلید anon را کامل وارد کنید.");
    saveCloud({ url: u, key: k });
    setLocalCfg({ url: u, key: k });
    setOpen(false);
    toast("ok", "اتصال Supabase فعال شد — حالا با حساب دستگاه دیگر وارد شوید.");
  };

  /* بازکردن فرم با مقادیر مؤثر فعلی تا کاربر چیزی را از دست ندهد */
  const openForm = () => {
    setUrl(cfg?.url ?? "");
    setKey(cfg?.key ?? "");
    setOpen((o) => !o);
  };

  return (
    <div
      className="rounded-xl border p-3.5"
      style={{
        borderColor: cfg ? "color-mix(in srgb, var(--fp-mint) 45%, transparent)" : "color-mix(in srgb, var(--fp-accent) 45%, transparent)",
        background: cfg ? "color-mix(in srgb, var(--fp-mint) 7%, transparent)" : "color-mix(in srgb, var(--fp-accent) 6%, transparent)",
      }}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-black flex items-center gap-1.5"
          style={{ color: cfg ? "var(--fp-mint)" : "var(--fp-accent)" }}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg ? "pulse-soft" : "blink-dot"}`} style={{ background: "currentColor" }} />
          {source === "env"
            ? "اتصال ابری فعال — از متغیرهای محیطی Vercel ✅"
            : source === "manual"
              ? "اتصال ابری فعال — ورود از همهٔ دستگاه‌ها"
              : "اتصال ابری (اختیاری) — برای سینک بین دستگاه‌ها"}
        </span>
        <button className="text-[10.5px] font-black underline underline-offset-2 cursor-pointer"
          style={{ color: "var(--fp-text3)" }}
          onClick={openForm}>
          {cfg ? "ویرایش" : "فعال‌سازی"}
        </button>
      </div>
      {source === "env" && !open && (
        <p className="text-[10.5px] font-bold mt-1.5 leading-5" style={{ color: "var(--fp-text3)" }}>
          آدرس و کلید Supabase به‌طور خودکار خوانده شدند — نیازی به وارد کردن دستی نیست.
        </p>
      )}
      {!cfg && !open && (
        <p className="text-[10.5px] font-bold mt-1.5 leading-5" style={{ color: "var(--fp-text3)" }}>
          بدون اتصال، حساب‌ها فقط در همین مرورگر ذخیره می‌شوند.
        </p>
      )}
      {open && (
        <div className="grid gap-2 mt-3">
          <input dir="ltr" className="input !py-2 !text-[11.5px]" placeholder="https://xxx.supabase.co"
            value={url} onChange={(e) => setUrl(e.target.value)} />
          <input dir="ltr" type="password" className="input !py-2 !text-[11.5px]" placeholder="anon public key (eyJ…)"
            value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn btn-mint btn-sm" onClick={save}>ذخیرهٔ اتصال</button>
        </div>
      )}
    </div>
  );
}

export function BrandMark() {
  return (
    <svg viewBox="0 0 48 48" className="w-12 h-12 shrink-0">
      <rect width="48" height="48" rx="12" fill="var(--fp-pine)" />
      <rect x="1" y="1" width="46" height="46" rx="11" fill="none" stroke="var(--fp-border2)" />
      <path d="M14 32V18l10 9 10-9v14" stroke="var(--fp-accent)" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="12" r="2.4" fill="var(--fp-mint)" />
    </svg>
  );
}

/* ================= پوستهٔ اصلی ================= */
function Shell({ user, onLogout, onDelete }: { user: User; onLogout: () => void; onDelete: () => Promise<void> }) {
  const {
    state, recoveryNotice, dismissRecoveryNotice, storageError,
    mutate, getSyncSnapshot, markSyncClean, restore, purgeTrash,
  } = useStore();
  const toast = useToast();
  const now = useNow();
  const [page, setPage] = useState<PageId>(() =>
    new URLSearchParams(window.location.search).get("page") === "daily" ? "daily" : "dashboard");
  const [orphanReassignRequest, setOrphanReassignRequest] = useState(0);
  const [drill, setDrill] = useState<{ cat?: string; query?: string; key: number }>({ key: 0 });
  const [quickAdd, setQuickAdd] = useState(false);
  const [smsReview, setSmsReview] = useState<PendingSmsTransaction | null>(null);
  const [transactionDraft, setTransactionDraft] = useState<TransactionDraft | null>(null);
  const [presetDraft, setPresetDraft] = useState<QuickTemplate | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinErr, setPinErr] = useState(false);
  const [installEvt, setInstallEvt] = useState<Event | null>(null);
  const [installed, setInstalled] = useState(false);
  const remindedIdsRef = useRef<Set<string>>(new Set());
  const stateRef = useRef(state);
  stateRef.current = state;
  const mutateRef = useRef(mutate);
  mutateRef.current = mutate;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const reconciledRef = useRef(false);
  const pushedRef = useRef("");
  const backPressAtRef = useRef(0);
  const hardwareBackHandlerRef = useRef<() => void>(() => {});

  useEffect(() => {
    applyAccent(state.prefs.accent ?? readAccent());
  }, [state.prefs.accent]);

  useEffect(() => {
    const t = state.prefs.theme ?? "dark";
    document.documentElement.classList.toggle("light", t === "light");
    try { localStorage.setItem("fp_theme", t); } catch { /* ignore */ }
  }, [state.prefs.theme]);

  /* نصب PWA */
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", h);
    const hi = () => setInstalled(true);
    window.addEventListener("appinstalled", hi);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", hi); };
  }, []);
  const doInstall = async () => {
    if (!installEvt) return;
    const e = installEvt as Event & { prompt: () => Promise<void> };
    await e.prompt();
    setInstallEvt(null);
  };
  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(sanitizeStateForExport(state), null, 2)], { type: "application/json" });
    dl(blob, `financepro-backup-${todayISO()}.json`);
    recordBackupExport();
  };
  const exportCorruptBackup = () => {
    if (!recoveryNotice) return;
    const blob = new Blob([recoveryNotice.raw], { type: "application/json" });
    dl(blob, `financepro-corrupt-backup-${recoveryNotice.at}.json`);
  };

  const syncOn = (() => {
    const ep = effectivePrefs(state.prefs);
    return !!(ep.syncUrl && ep.syncKey);
  })();

  /* سازش‌گیری: ابتدا بخوان؛ دفترکل خالی هرگز جایگزین دادهٔ موجود ابر نمی‌شود. */
  const reconcile = useCallback(async () => {
    if (user.guest) return;
    const s = stateRef.current;
    const ep = effectivePrefs(s.prefs);
    if (!ep.syncUrl || !ep.syncKey) return;
    try {
      const pull = await pullFromCloud(ep);
      let statusMessage = pull.message;
      let syncOk = pull.ok;
      if (pull.ok && pull.state) {
        const current = stateRef.current;
        const localSync = getSyncSnapshot();
        if (isEmptyLedgerState(current) || (pull.state.rev ?? 0) > (current.rev ?? 0)) {
          const sameContent = sameLedgerContent(current, pull.state);
          if (!sameContent) {
            mutateRef.current((d) => { mergePulledState(d, pull.state!); }, "بازیابی داده‌ها از ابر");
            toastRef.current("ok", "تراکنش‌های شما از ابر بازیابی شد.");
          }
          if (isEmptyLedgerState(current) || !localSync.dirty || sameContent) {
            markSyncClean(getSyncSnapshot().generation);
          }
        } else if (localSync.dirty) {
          const push = await pushToCloud(current, ep);
          statusMessage = push.message;
          syncOk = push.ok;
          if (push.ok) markSyncClean(localSync.generation);
        }
      } else if (pull.ok) {
        const localSync = getSyncSnapshot();
        const push = await pushToCloud(stateRef.current, ep);
        statusMessage = push.message;
        syncOk = push.ok;
        if (push.ok) markSyncClean(localSync.generation);
      }
      writeSyncStatus({ ok: syncOk, at: Date.now(), message: statusMessage });
    } catch {
      writeSyncStatus({ ok: false, at: Date.now(), message: "خطا در سینک" });
    }
    reconciledRef.current = true;
    pushedRef.current = JSON.stringify(stateRef.current);
  }, [user.id, user.guest, getSyncSnapshot, markSyncClean]);

  /* هنگام بارگذاری: یک‌بار سازش‌گیری */
  useEffect(() => {
    if (!syncOn || reconciledRef.current) return;
    void reconcile();
  }, [syncOn, reconcile]);

  /* بعد از سازش‌گیری، هر تغییر محلی با دیباونس سازش‌گیری می‌کند */
  useEffect(() => {
    if (!syncOn || !reconciledRef.current) return;
    const id = setTimeout(() => {
      const json = JSON.stringify(stateRef.current);
      if (json === pushedRef.current) return;
      pushedRef.current = json;
      void reconcile();
    }, 3500);
    return () => clearTimeout(id);
  }, [state, syncOn, reconcile]);

  /* پولینگ هر ۹۰ ثانیه */
  useEffect(() => {
    if (!syncOn) return;
    const id = setInterval(() => { void reconcile(); }, 90000);
    return () => clearInterval(id);
  }, [syncOn, reconcile]);

  /* سینک دستی با کلیک روی نشانگر */
  useEffect(() => {
    const h = () => { void reconcile(); };
    window.addEventListener("fp-sync-now", h);
    return () => window.removeEventListener("fp-sync-now", h);
  }, [reconcile]);

  /* یادآوری قرارها (یک‌ساعت‌قبل) */
  useEffect(() => {
    const today = localISODate(now);
    const soon = state.appointments.find((a) => {
      if (a.date !== today || a.done || remindedIdsRef.current.has(a.id)) return false;
      const [h, m] = a.time.split(":").map(Number);
      const mins = h * 60 + m - (now.getHours() * 60 + now.getMinutes());
      return mins >= 0 && mins <= 60;
    });
    if (soon) {
      remindedIdsRef.current.add(soon.id);
      toast("warn", `یادآوری: «${soon.title}» ساعت ${faNum(soon.time)} — تا یک ساعت دیگر`);
    }
  }, [state.appointments, now, toast]);

  /* زنگِ سرِ ساعت */
  useEffect(() => {
    if (!state.prefs.notifyEnabled) return;
    const today = localISODate(now);
    const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    for (const a of state.appointments) {
      if (a.date !== today || a.done) continue;
      const [h, m] = a.time.split(":").map(Number);
      const at = h * 3600 + m * 60;
      const key = `fp_ring_${a.id}_${a.date}`;
      if (nowSec >= at && nowSec < at + 60 && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        playChime(3);
        toast("warn", `🔔 وقتِ «${a.title}» رسید — ساعت ${faNum(a.time)}`);
        void fireNotification(`وقتِ «${a.title}» رسید`, `ساعت ${faNum(a.time)} — فایننس‌پرو`);
      }
    }
  }, [now, state.appointments, state.prefs.notifyEnabled, toast]);

  /* توست «فایل ذخیره شد» — توسط exportFile در اندروید منتشر می‌شود */
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ where: string; name: string }>).detail;
      toastRef.current("ok", `«${d.name}» در ${d.where} ذخیره شد — می‌توانید ارسالش هم بکنید.`);
    };
    window.addEventListener("fp-file-saved", h);
    return () => window.removeEventListener("fp-file-saved", h);
  }, []);

  useEffect(() => {
    if (!state.prefs.smsAutoImport) return;
    return startNativeSmsListener(state.prefs.smsScanFromDate ?? todayISO());
  }, [state.prefs.smsAutoImport, state.prefs.smsScanFromDate]);

  useEffect(() => {
    const h = (e: Event) => {
      const pending = (e as CustomEvent<{ pending?: PendingSmsTransaction }>).detail?.pending;
      if (pending) setSmsReview(pending);
    };
    window.addEventListener("fp-open-sms-review", h);
    return () => window.removeEventListener("fp-open-sms-review", h);
  }, []);

  /* باززمان‌بندی یادآورهای بومی (اندروید) — با دیباونس تا با هر تغییر داده،
     اعلان‌ها دوباره ساخته شوند. فقط وقتی یادآورهای بومی فعال باشند. */
  useEffect(() => {
    /* خودِ rescheduleReminders تصمیم می‌گیرد کدام اعلان‌ها لازم است؛
       اگر هیچ‌کدام فعال نباشد بی‌صدا برمی‌گردد. */
    const id = setTimeout(() => {
      void rescheduleReminders(state);
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.prefs.nativeReminders,
    state.prefs.notifyEnabled,
    state.debts,
    state.installments,
    state.budgets,
    state.transactions,
    state.appointments,
  ]);

  const tryPin = async () => {
    const en = toEnDigits(pinInput);
    const ok = await verifyPin(en, state.prefs.pin);
    if (ok) {
      if (state.prefs.pin && !state.prefs.pin.startsWith("sha256:")) {
        const hashedPin = await hashPin(en);
        mutate((d) => { d.prefs.pin = hashedPin; });
      }
      setLocked(false); setPinInput("");
    } else {
      setPinErr(true); setPinInput("");
      setTimeout(() => setPinErr(false), 500);
    }
  };

  const go = (p: PageId) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); };

  useEffect(() => {
    backPressAtRef.current = 0;
  }, [page]);

  hardwareBackHandlerRef.current = () => {
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    if (dialogs.length) {
      backPressAtRef.current = 0;
      const topDialog = dialogs[dialogs.length - 1];
      topDialog.querySelector<HTMLButtonElement>('button[title="بستن"], button[aria-label="بستن"]')?.click();
      return;
    }
    if (quickAdd || smsReview || transactionDraft || presetDraft) {
      backPressAtRef.current = 0;
      setQuickAdd(false);
      setSmsReview(null);
      setTransactionDraft(null);
      setPresetDraft(null);
      return;
    }
    if (page !== "dashboard") {
      backPressAtRef.current = 0;
      go("dashboard");
      return;
    }
    const now = Date.now();
    if (now - backPressAtRef.current <= 2000) {
      backPressAtRef.current = 0;
      void CapacitorApp.exitApp().catch((error: unknown) => console.error("Could not exit the native app:", error));
      return;
    }
    backPressAtRef.current = now;
    toastRef.current("warn", "برای خروج دوباره دکمه بازگشت را بزنید");
  };

  useEffect(() => {
    if (!isNativePlat()) return;
    let active = true;
    let removeListener: (() => Promise<void>) | undefined;
    void CapacitorApp.addListener("backButton", () => hardwareBackHandlerRef.current())
      .then((listener) => {
        if (!active) {
          void listener.remove().catch((error: unknown) => console.error("Could not remove native back button listener:", error));
          return;
        }
        removeListener = () => listener.remove();
      })
      .catch((error: unknown) => console.error("Could not register native back button listener:", error));
    return () => {
      active = false;
      if (removeListener) {
        void removeListener().catch((error: unknown) => console.error("Could not remove native back button listener:", error));
      }
    };
  }, []);

  useEffect(() => {
    if (!isNativePlat()) return;
    let active = true;
    let removeListener: (() => Promise<void>) | undefined;
    const openRoute = async (rawUrl: string) => {
      try {
        const url = new URL(rawUrl, window.location.href);
        if (url.searchParams.get("action") === "latest-sms") {
          go("dashboard");
          setQuickAdd(false);
          setSmsReview(null);
          setTransactionDraft(null);
          setPresetDraft(null);

          if (!await checkSmsPermissions()) {
            toastRef.current("warn", "دسترسی خواندن پیامک فعال نیست؛ از بخش مدیریت ← پیامک‌ها فعالش کنید.");
            return;
          }

          let scanned: PendingSmsTransaction[] = [];
          try {
            scanned = await scanInboxForBankMessages(stateRef.current.prefs.smsScanFromDate);
          } catch (error) {
            console.warn("Could not scan SMS inbox; checking saved pending messages:", error);
          }
          if (!active) return;

          const pendingById = new Map(
            [...loadPendingSms(), ...scanned]
              .filter((item) => item.status === "pending")
              .map((item) => [item.id, item]),
          );
          const latestPending = [...pendingById.values()]
            .sort((a, b) => b.createdAt - a.createdAt)[0];
          if (latestPending) setSmsReview(latestPending);
          else toastRef.current("warn", "پیامک بانکی ثبت‌نشده‌ای پیدا نشد.");
        } else if (url.searchParams.get("page") === "daily") {
          setQuickAdd(false);
          setSmsReview(null);
          setTransactionDraft(null);
          setPresetDraft(null);
          go("daily");
        }
      } catch (error) {
        console.error("Could not open native app route:", error);
        toastRef.current("err", "باز کردن میان‌بر ناموفق بود؛ دوباره تلاش کنید.");
      }
    };
    void CapacitorApp.getLaunchUrl()
      .then((launch) => { if (active && launch?.url) void openRoute(launch.url); })
      .catch((error: unknown) => console.error("Could not read the app launch URL:", error));
    void CapacitorApp.addListener("appUrlOpen", ({ url }) => { void openRoute(url); })
      .then((listener) => {
        if (!active) {
          void listener.remove().catch((error: unknown) => console.error("Could not remove app URL listener:", error));
          return;
        }
        removeListener = () => listener.remove();
      })
      .catch((error: unknown) => console.error("Could not register app URL listener:", error));
    return () => {
      active = false;
      if (removeListener) {
        void removeListener().catch((error: unknown) => console.error("Could not remove app URL listener:", error));
      }
    };
  }, []);

  if (locked) {
    return (
      <div className="min-h-screen grid place-items-center app-texture relative">
        <div className="absolute inset-0 grid-lines" />
        <div className={`card p-8 w-full max-w-xs text-center relative z-10 ${pinErr ? "shake-x" : ""} pop-in`}>
          <BrandMark />
          <p className="font-display text-2xl mt-4">قفل پین</p>
          <p className="text-[11.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>برای باز کردن دفترکل، پین را وارد کنید</p>
          <TInput
            dir="ltr" type="password" inputMode="numeric" className="text-center !text-xl !tracking-[0.5em] mt-5"
            value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/[^\d۰-۹٠-٩]/g, "").slice(0, 6))}
            onKeyDown={(e) => e.key === "Enter" && tryPin()} autoFocus
          />
          <button className="btn btn-gold w-full mt-4" onClick={tryPin}>باز کردن</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-texture relative">
      <div className="fixed inset-0 grid-lines pointer-events-none" />
      <div className="noise-layer" />

      <div className="relative z-10 flex">
        <aside className="hidden lg:flex flex-col w-60 shrink-0 sticky top-0 h-screen border-e no-print" style={{ borderColor: "var(--fp-border)", background: "color-mix(in srgb, var(--fp-bg) 82%, transparent)" }}>
          <div className="flex items-center gap-2.5 px-5 pt-6 pb-5">
            <BrandMark />
            <div>
              <p className="font-display text-xl leading-none">فایننس‌پرو</p>
              <p className="text-[9.5px] font-black mt-1" style={{ color: "var(--fp-text3)" }} dir="ltr">FINANCEPRO v1.0</p>
            </div>
          </div>
          <nav className="grid gap-1 px-3">
            {NAV.map((n) => (
              <button key={n.id} onClick={() => go(n.id)}
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-black transition-all duration-200 cursor-pointer"
                style={{
                  background: page === n.id ? "color-mix(in srgb, var(--fp-accent) 14%, transparent)" : "transparent",
                  color: page === n.id ? "var(--fp-accent)" : "var(--fp-text2)",
                  borderInlineStart: page === n.id ? "3px solid var(--fp-accent)" : "3px solid transparent",
                }}>
                {n.icon}{n.label}
              </button>
            ))}
          </nav>
          <div className="mt-auto p-4">
            <div className="card p-3.5 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl grid place-items-center font-display text-lg shrink-0" style={{ background: "color-mix(in srgb, var(--fp-mint) 15%, transparent)", color: "var(--fp-mint)" }}>
                {user.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-black truncate">{user.name}</p>
                <p className="text-[10px] font-bold truncate" style={{ color: "var(--fp-text3)" }} dir="ltr">{user.email || "حساب مهمان"}</p>
              </div>
              <button className="icon-btn !w-8 !h-8" title="خروج" onClick={onLogout}><LogOut className="w-4 h-4" /></button>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-40 border-b backdrop-blur-md no-print" style={{ borderColor: "var(--fp-border)", background: "color-mix(in srgb, var(--fp-bg) 78%, transparent)" }}>
            <div className="flex items-center gap-2.5 px-4 lg:px-8 h-16">
              <span className="lg:hidden"><BrandMark /></span>
              <p className="font-display text-xl hidden sm:block">{NAV.find((n) => n.id === page)?.label}</p>

              <GlobalSearch onNavigate={(p, d) => { setDrill({ ...d, key: Date.now() }); setPage(p as PageId); }} />

              <SyncBadge />
              {installEvt && !installed && (
                <button className="btn btn-mint btn-sm" onClick={doInstall} title="نصب روی دستگاه">
                  <Download className="w-4 h-4" /> <span className="hidden sm:inline">نصب اپ</span>
                </button>
              )}
              <ThemeToggle />
              <AccentCycle />
              <button className="icon-btn" onClick={() => go("ai")} title="چت هوش مصنوعی" aria-label="چت هوش مصنوعی">
                <Sparkles className="w-[18px] h-[18px]" />
              </button>
              <button className="btn btn-gold btn-sm" onClick={() => setQuickAdd(true)}>
                <Plus className="w-4 h-4" strokeWidth={3} /> <span className="hidden sm:inline">ثبت</span>
              </button>
              <button className="icon-btn lg:hidden" onClick={onLogout} title="خروج"><LogOut className="w-[18px] h-[18px]" /></button>
            </div>
          </header>

          <main className="flex-1 min-w-0 px-4 lg:px-8 py-6 pb-28 lg:pb-10 max-w-[1200px] w-full mx-auto">
            {recoveryNotice && (
              <div role="alert" className="rounded-xl border p-3.5 mb-4 flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: "color-mix(in srgb, var(--fp-accent) 55%, transparent)", background: "color-mix(in srgb, var(--fp-accent) 8%, var(--fp-bg))" }}>
                <p className="text-[12px] font-bold leading-6 flex-1 min-w-[220px]">
                  داده‌های ذخیره‌شدهٔ این دستگاه قابل‌خواندن نبود. یک نسخهٔ پشتیبان از آن نگه داشته شد.
                </p>
                <div className="flex items-center gap-2">
                  <button className="btn btn-ghost btn-sm" onClick={exportCorruptBackup}>
                    <Download className="w-4 h-4" /> دانلود نسخهٔ پشتیبان
                  </button>
                  <button className="icon-btn !w-8 !h-8" title="بستن پیام" aria-label="بستن پیام" onClick={dismissRecoveryNotice}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            {storageError && (
              <div role="alert" className="rounded-xl border p-3.5 mb-4 flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: "color-mix(in srgb, var(--fp-coral) 55%, transparent)", background: "color-mix(in srgb, var(--fp-coral) 8%, var(--fp-bg))" }}>
                <p className="text-[12px] font-bold leading-6 flex-1 min-w-[220px]">
                  ذخیره‌سازی روی این دستگاه ناموفق بود (حافظه پر یا مسدود است). از تنظیمات یک فایل پشتیبان بگیرید.
                </p>
                <button className="btn btn-ghost btn-sm" onClick={exportBackup}>
                  <Download className="w-4 h-4" /> دانلود پشتیبان JSON
                </button>
              </div>
            )}
            <Suspense fallback={<PageLoader />}>
            <div key={page + drill.key} className="min-w-0">
              {page === "dashboard" && (
                <DashboardPage
                  onQuickAdd={() => setQuickAdd(true)}
                  onOpenSmsReview={(pending, template) => { setTransactionDraft(null); setSmsReview(pending); setPresetDraft(template ?? null); }}
                  onOpenTransactionDraft={(draft) => setTransactionDraft(draft)}
                  onOpenSettings={() => go("settings")}
                  onExportBackup={exportBackup}
                  onReassignOrphans={() => {
                    setPage("manage");
                    setOrphanReassignRequest((request) => request + 1);
                  }}
                />
              )}
              {page === "daily" && <DailyPage />}
              {page === "transactions" && <TransactionsPage initQuery={drill.query} initCat={drill.cat} />}
              {page === "categories" && <CategoriesPage />}
              {page === "debts" && <DebtsPage />}
              {page === "appointments" && <AppointmentsPage />}
              {page === "notes" && <NotesPage />}
              {page === "reports" && <ReportsPage onOpenSettings={() => go("settings")} />}
              {page === "ai" && <AiChatPage onOpenSettings={() => go("settings")} />}
              {page === "manage" && <ManagePage orphanReassignRequest={orphanReassignRequest} />}
              {page === "settings" && (
                <SettingsPage user={user} onLogout={onLogout} onDelete={onDelete} onLock={() => setLocked(true)} />
              )}
            </div>
            </Suspense>
          </main>
        </div>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-md no-print"
        style={{ borderColor: "var(--fp-border)", background: "color-mix(in srgb, var(--fp-bg) 85%, transparent)" }}>
        <div className="flex overflow-x-auto px-2 py-1.5 gap-1">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => go(n.id)}
              className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[9.5px] font-black shrink-0 transition-all cursor-pointer"
              style={{ color: page === n.id ? "var(--fp-accent)" : "var(--fp-text3)", background: page === n.id ? "color-mix(in srgb, var(--fp-accent) 12%, transparent)" : "transparent" }}>
              {n.icon}{n.label}
            </button>
          ))}
        </div>
      </nav>

      <UndoBar onBrowse={() => setPage("settings")} />
      <TxModal
        open={quickAdd || !!smsReview || !!transactionDraft || !!presetDraft}
        onClose={() => { setSmsReview(null); setTransactionDraft(null); setPresetDraft(null); setQuickAdd(false); }}
        initialSms={smsReview ?? undefined}
        initialTransaction={transactionDraft ?? undefined}
        initialTemplate={presetDraft ?? undefined}
      />
    </div>
  );
}

function SyncBadge() {
  const { state } = useStore();
  const e = effectivePrefs(state.prefs);
  const on = !!e.syncUrl && !!e.syncKey;
  const [status, setStatus] = useState<SyncStatus | null>(() => readSyncStatus());
  const now = useNow(15000);
  void now;

  useEffect(() => {
    const h = () => setStatus(readSyncStatus());
    window.addEventListener("fp-sync-status", h);
    return () => window.removeEventListener("fp-sync-status", h);
  }, []);

  if (!on) {
    return (
      <span className="hidden md:flex items-center gap-1.5 text-[10.5px] font-black px-2.5 py-1.5 rounded-full border"
        style={{ borderColor: "var(--fp-border)", color: "var(--fp-text3)" }}
        title="سینک ابری غیرفعال — از تنظیمات وصل کنید">
        <span className="w-1.5 h-1.5 rounded-full blink-dot" style={{ background: "currentColor" }} />
        آفلاین
      </span>
    );
  }

  const ok = status?.ok !== false;
  const ago = status ? relTime(status.at) : relTime(state.lastSync);
  return (
    <button
      onClick={() => window.dispatchEvent(new CustomEvent("fp-sync-now"))}
      className="hidden md:flex items-center gap-1.5 text-[10.5px] font-black px-2.5 py-1.5 rounded-full border cursor-pointer transition-transform hover:scale-105 active:scale-95"
      style={{
        borderColor: ok ? "color-mix(in srgb, var(--fp-mint) 45%, transparent)" : "color-mix(in srgb, var(--fp-coral) 55%, transparent)",
        color: ok ? "var(--fp-mint)" : "var(--fp-coral)",
        background: ok ? "color-mix(in srgb, var(--fp-mint) 7%, transparent)" : "color-mix(in srgb, var(--fp-coral) 9%, transparent)",
      }}
      title={ok
        ? `آخرین سینک موفق: ${ago}${status?.message ? " — " + status.message : ""} · برای سینک دستی کلیک کنید`
        : `سینک ناموفق (${ago}) — ${status?.message ?? "خطای نامشخص"} · برای تلاش دوباره کلیک کنید`}>
      <span className={`w-1.5 h-1.5 rounded-full ${ok ? "pulse-soft" : ""}`} style={{ background: "currentColor" }} />
      {ok ? "همگام" : "خطای سینک"}
      {!ok && <RotateCcw className="w-3 h-3" />}
    </button>
  );
}

function ThemeToggle() {
  const { state, mutate } = useStore();
  const dark = state.prefs.theme !== "light";
  return (
    <button
      className="icon-btn"
      title={dark ? "تم روشن" : "تم تیره"}
      onClick={() => mutate((d) => { d.prefs.theme = dark ? "light" : "dark"; }, dark ? "تم روشن شد" : "تم تیره شد")}>
      {dark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
    </button>
  );
}

function AccentCycle() {
  const { state, mutate } = useStore();
  const cur = themeById(state.prefs.accent);
  const next = THEMES[(THEMES.findIndex((t) => t.id === cur.id) + 1) % THEMES.length];
  return (
    <button
      className="icon-btn"
      title={`تم رنگی: ${cur.name} — تغییر به ${next.name}`}
      onClick={() => {
        applyAccent(next.id);
        mutate((d) => { d.prefs.accent = next.id; }, `تم رنگی «${next.name}» فعال شد`);
      }}>
      <span className="brand-swatch w-5 h-5 rounded-full block transition-transform duration-200 hover:scale-110"
        style={{ background: `linear-gradient(135deg, ${next.accent} 0 52%, ${next.mint} 52%)`, boxShadow: "inset 0 0 0 1.5px rgba(0,0,0,0.3)" }} />
    </button>
  );
}

function UndoBar({ onBrowse }: { onBrowse: () => void }) {
  const { state, restore, purgeTrash } = useStore();
  const now = useNow(1000);
  const purgeMinute = Math.floor(now.getTime() / 60000);
  useEffect(() => { purgeTrash(); }, [purgeMinute, purgeTrash]);
  const latest = state.trash
    .filter((entry) => entry.until > now.getTime())
    .sort((a, b) => (b.deletedAt ?? b.until - 30000) - (a.deletedAt ?? a.until - 30000))[0];
  const deletedAt = latest?.deletedAt ?? (latest ? latest.until - 30000 : 0);
  if (!latest || now.getTime() - deletedAt > 10000) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-6 inset-x-0 z-[110] px-4 pointer-events-none no-print">
      <div className="pointer-events-auto max-w-lg mx-auto rounded-2xl border slide-up shadow-2xl"
        style={{ background: "var(--fp-bg2)", borderColor: "color-mix(in srgb, var(--fp-accent) 50%, transparent)" }}>
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="w-8 h-8 rounded-lg grid place-items-center shrink-0" style={{ background: "color-mix(in srgb, var(--fp-accent) 15%, transparent)", color: "var(--fp-accent)" }}>
            <RotateCcw className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-black truncate">«{latest.label}» حذف شد</p>
            <p className="text-[10.5px] font-bold tabular mt-0.5" style={{ color: "var(--fp-accent)" }}>
              تا ۳۰ روز در سطل زباله قابل بازیابی است
            </p>
          </div>
          <button className="btn btn-gold btn-sm" onClick={() => restore(latest.key)}>بازگردانی</button>
          <button className="btn btn-ghost btn-sm" onClick={onBrowse}>سطل زباله</button>
        </div>
      </div>
    </div>
  );
}
