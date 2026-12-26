/* ---------- صفحهٔ تنظیمات ---------- */
import { useEffect, useRef, useState } from "react";
import { Bell, Bot, Cloud, Copy, Download, Eye, EyeOff, KeyRound, Lock, Moon, Palette, RefreshCw, RotateCcw, Shield, Sparkles, Sun, Trash2, Upload } from "lucide-react";
import { migrateLoadedState, useStore, type AppState } from "../lib/data";
import { copyText, faNum, hashPin, recordBackupExport, todayISO, toEnDigits } from "../lib/utils";
import type { User } from "../lib/auth";
import {
  decodeState, effectivePrefs, encodeState, isEmptyLedgerState, mergePulledState, pullFromCloud,
  pushToCloud, sameLedgerContent, saveCloud, testConnection,
} from "../lib/cloud";
import { applyAccent, THEMES } from "../lib/themes";
import { Field, TInput, TSelect, useToast } from "../ui";
import { callAI, fetchOpenRouterFreeModels, validateAiEndpoint, type OpenRouterFreeModel } from "../lib/ai";
import { sanitizeStateForExport } from "../lib/backup-sanitize";
import { base64ToUtf8, isNativePlat, pickFileNative } from "../lib/native-files";
import { requestNotificationPermission, rescheduleReminders } from "../lib/reminders";
import { checkSmsPermissions, loadPendingSms, openSmsAppSettings, requestSmsPermissions, savePendingSms, type PendingSmsTransaction } from "../lib/sms";
import { dl } from "./shared";
import { AI_CHAT_HISTORY_KEY, loadAiChatHistory, validateAiChatHistory, type AiChatMessage } from "./ai-chat";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export default function SettingsPage({ user, onLogout, onDelete, onLock }: {
  user: User; onLogout: () => void; onDelete: () => Promise<void>; onLock: () => void;
}) {
  const { state, mutate, getSyncSnapshot, markSyncClean, restore, discardTrash } = useStore();
  const toast = useToast();
  const p = state.prefs;
  const [syncUrl, setSyncUrl] = useState(p.syncUrl ?? "");
  const [syncKey, setSyncKey] = useState(p.syncKey ?? "");
  const [pin, setPin] = useState(p.pin?.startsWith("sha256:") ? "" : (p.pin ?? ""));
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const existingAiUrl = p.aiApiUrl?.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "") ?? "";
  const inferredProvider = p.aiProvider ??
    (existingAiUrl.includes("generativelanguage.googleapis.com") ? "gemini"
      : existingAiUrl.includes("openrouter.ai") ? "openrouter" : "custom");
  const [aiProvider, setAiProvider] = useState<"gemini" | "openrouter" | "custom">(inferredProvider);
  const [aiApiUrl, setAiApiUrl] = useState(existingAiUrl);
  const [aiApiKey, setAiApiKey] = useState(p.aiApiKey ?? "");
  const [aiModel, setAiModel] = useState(p.aiModel ?? "");
  const [showAiKey, setShowAiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMessage, setAiTestMessage] = useState("");
  const [aiTestOk, setAiTestOk] = useState<boolean | null>(null);
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterFreeModel[]>([]);
  const [loadingOpenRouterModels, setLoadingOpenRouterModels] = useState(false);
  const [openRouterModelsError, setOpenRouterModelsError] = useState("");
  const [openRouterModelsRefresh, setOpenRouterModelsRefresh] = useState(0);
  const [botToken, setBotToken] = useState(p.botToken ?? "");
  const [transferCode, setTransferCode] = useState("");
  const [importCode, setImportCode] = useState("");
  const [trashPage, setTrashPage] = useState(0);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (aiProvider !== "openrouter") return;
    let active = true;
    setLoadingOpenRouterModels(true);
    setOpenRouterModelsError("");
    void fetchOpenRouterFreeModels()
      .then((models) => {
        if (active) setOpenRouterModels(models);
      })
      .catch((error: unknown) => {
        if (active) {
          setOpenRouterModelsError(error instanceof Error ? error.message : "دریافت مدل‌های رایگان ناموفق بود.");
        }
      })
      .finally(() => {
        if (active) setLoadingOpenRouterModels(false);
      });
    return () => { active = false; };
  }, [aiProvider, openRouterModelsRefresh]);

  const saveAi = () => {
    if (aiApiUrl.trim()) {
      try {
        const endpointError = validateAiEndpoint(new URL(aiApiUrl.trim()));
        if (endpointError) {
          setAiTestMessage(endpointError);
          setAiTestOk(false);
          toast("err", endpointError);
          return;
        }
      } catch {
        const message = "آدرس پایهٔ سرویس هوش مصنوعی معتبر نیست.";
        setAiTestMessage(message);
        setAiTestOk(false);
        toast("err", message);
        return;
      }
    }
    mutate((d) => {
      d.prefs.aiProvider = aiProvider;
      d.prefs.aiApiUrl = aiApiUrl.trim();
      d.prefs.aiApiKey = aiApiKey.trim();
      d.prefs.aiModel = aiModel.trim();
    }, "تنظیمات هوش مصنوعی ذخیره شد");
    toast("ok", "تنظیمات هوش مصنوعی ذخیره شد.");
  };

  const selectAIProvider = (provider: "gemini" | "openrouter" | "custom") => {
    const switchingProvider = provider !== aiProvider;
    setAiProvider(provider);
    setAiTestMessage("");
    setAiTestOk(null);
    if (provider === "gemini") {
      setAiApiUrl("https://generativelanguage.googleapis.com/v1beta/openai/");
      if (!aiModel.trim() || switchingProvider) setAiModel("gemini-2.5-flash");
    } else if (provider === "openrouter") {
      setAiApiUrl("https://openrouter.ai/api/v1");
      if (switchingProvider) setAiModel("");
    } else {
      setAiApiUrl("");
      if (switchingProvider) setAiModel("");
    }
  };

  const testAI = async () => {
    setTestingAi(true);
    setAiTestMessage("");
    setAiTestOk(null);
    try {
      if (aiApiUrl.trim()) {
        let endpoint: URL;
        try {
          endpoint = new URL(aiApiUrl.trim());
        } catch {
          throw new Error("آدرس پایهٔ سرویس هوش مصنوعی معتبر نیست.");
        }
        const endpointError = validateAiEndpoint(endpoint);
        if (endpointError) throw new Error(endpointError);
      }
      await callAI(
        [{ role: "user", content: "فقط بنویس: اتصال موفق است." }],
        { aiApiUrl, aiApiKey, aiModel },
      );
      setAiTestMessage("اتصال موفق بود؛ پاسخ از مدل دریافت شد.");
      setAiTestOk(true);
    } catch (error) {
      setAiTestMessage(error instanceof Error ? error.message : "آزمایش اتصال ناموفق بود.");
      setAiTestOk(false);
    } finally {
      setTestingAi(false);
    }
  };

  const saveBot = () => {
    mutate((d) => { d.prefs.botToken = botToken.trim(); }, "توکن ربات تلگرام ذخیره شد");
    toast("ok", "توکن ربات تلگرام ذخیره شد.");
  };

  const makeTransferCode = () => {
    setTransferCode(encodeState(sanitizeStateForExport(state)));
    toast("ok", "کد انتقال ساخته شد — آن را در مرورگر دیگر وارد کنید.");
  };

  const doImportCode = () => {
    if (!importCode.trim()) return toast("warn", "کد انتقال را وارد کنید.");
    const data = decodeState(importCode.trim());
    if (!data) return toast("err", "کد انتقال معتبر نیست.");
    mutate((d) => { Object.assign(d, migrateLoadedState(data), { prefs: d.prefs }); }, "انتقال داده از مرورگر دیگر");
    setImportCode("");
    toast("ok", "داده‌ها از مرورگر دیگر منتقل شد — تنظیمات این دستگاه حفظ شد.");
  };

  const saveSync = () => {
    mutate((d) => { d.prefs.syncUrl = syncUrl.trim(); d.prefs.syncKey = syncKey.trim(); }, "تنظیمات سینک ذخیره شد");
    saveCloud({ url: syncUrl.trim(), key: syncKey.trim() });
    toast("ok", "تنظیمات سینک ذخیره شد.");
  };

  const doTest = async () => {
    if (user.guest) return toast("warn", "همگام‌سازی ابری برای حساب مهمان فعال نیست.");
    setTesting(true);
    const r = await testConnection({ ...p, syncUrl: syncUrl.trim(), syncKey: syncKey.trim() });
    setTesting(false);
    toast(r.ok ? "ok" : "err", r.message);
  };

  const doSync = async () => {
    if (user.guest) return toast("warn", "همگام‌سازی ابری برای حساب مهمان فعال نیست.");
    const ep = effectivePrefs({ ...p, syncUrl: syncUrl.trim(), syncKey: syncKey.trim() });
    if (!ep.syncUrl || !ep.syncKey) return toast("warn", "ابتدا آدرس و کلید را پر و ذخیره کنید.");
    setSyncing(true);
    const pull = await pullFromCloud(ep);
    if (pull.ok && pull.state && (isEmptyLedgerState(state) || (pull.state.rev ?? 0) > (state.rev ?? 0))) {
      const localSync = getSyncSnapshot();
      const sameContent = sameLedgerContent(state, pull.state);
      if (!sameContent) {
        mutate((d) => { mergePulledState(d, pull.state!); }, "دریافت داده از ابر");
        toast("ok", "نسخهٔ جدیدتر از Supabase دریافت شد.");
      } else {
        toast("ok", "داده‌ها از قبل همگام بودند.");
      }
      if (isEmptyLedgerState(state) || !localSync.dirty || sameContent) {
        markSyncClean(getSyncSnapshot().generation);
      }
    } else if (pull.ok) {
      const syncSnapshot = getSyncSnapshot();
      let push = await pushToCloud(state, ep);
      if (
        !push.ok &&
        push.requiresConfirmation &&
        window.confirm("دادهٔ محلی خالی است اما ابر داده دارد. ارسال را تأیید می‌کنید؟ این کار دادهٔ ابری را جایگزین می‌کند.")
      ) {
        push = await pushToCloud(state, ep, true);
      }
      if (push.ok) markSyncClean(syncSnapshot.generation);
      toast(push.ok ? "ok" : "err", push.ok ? "دفترکل با Supabase همگام شد." : push.message);
    } else {
      toast("err", pull.message);
    }
    setSyncing(false);
  };

  const exportBackup = () => {
    const payload = {
      ...sanitizeStateForExport(state),
      pendingSms: loadPendingSms(),
      aiChatHistory: loadAiChatHistory(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    dl(blob, `financepro-backup-${todayISO()}.json`);
    recordBackupExport();
    toast("ok", "پشتیبان JSON دانلود شد.");
  };

  /* منطق مشترک پارس پشتیبان — هم وب و هم بومی */
  const applyBackupText = (text: string) => {
    try {
      const raw = JSON.parse(text) as AppState & { pendingSms?: unknown; aiChatHistory?: unknown };
      if (!Array.isArray(raw.transactions) || !Array.isArray(raw.accounts)) throw new Error("bad");
      const { pendingSms, aiChatHistory, ...stateData } = raw;
      mutate((d) => { Object.assign(d, migrateLoadedState(stateData), { prefs: d.prefs }); }, "بازیابی از پشتیبان");
      if (Array.isArray(pendingSms)) savePendingSms(pendingSms as PendingSmsTransaction[]);
      let aiChatHistorySaveFailed = false;
      if (Array.isArray(aiChatHistory)) {
        const valid: AiChatMessage[] = validateAiChatHistory(aiChatHistory);
        try {
          localStorage.setItem(AI_CHAT_HISTORY_KEY, JSON.stringify(valid));
        } catch {
          aiChatHistorySaveFailed = true;
        }
      }
      toast(aiChatHistorySaveFailed ? "warn" : "ok", aiChatHistorySaveFailed
        ? "پشتیبان بازیابی شد، اما ذخیرهٔ تاریخچهٔ گفت‌وگوی هوش مصنوعی ناموفق بود."
        : "پشتیبان بازیابی شد — تنظیمات و اتصال ابری این دستگاه حفظ شد.");
    } catch {
      toast("err", "فایل پشتیبان معتبر نیست.");
    }
  };

  /* مسیر وب/PWA */
  const importBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => applyBackupText(String(reader.result));
    reader.onerror = () => toast("err", "خواندن فایل پشتیبان ناموفق بود.");
    reader.readAsText(file);
  };

  /* مسیر بومی (اندروید): انتخاب فایل پشتیبان با FilePicker */
  const restoreBackupNative = async () => {
    const picked = await pickFileNative(["application/json", "application/octet-stream", "text/plain"]);
    if (!picked) return toast("warn", "فایلی انتخاب نشد.");
    applyBackupText(base64ToUtf8(picked.base64));
  };

  const isNative = isNativePlat();
  const activeTrash = state.trash
    .filter((entry) => entry.until > Date.now())
    .sort((a, b) => (b.deletedAt ?? b.until - THIRTY_DAYS_MS) - (a.deletedAt ?? a.until - THIRTY_DAYS_MS));
  const trashPageSize = 25;
  const trashPageCount = Math.ceil(activeTrash.length / trashPageSize);
  const currentTrashPage = Math.min(trashPage, Math.max(0, trashPageCount - 1));
  const visibleTrash = activeTrash.slice(currentTrashPage * trashPageSize, (currentTrashPage + 1) * trashPageSize);
  useEffect(() => {
    if (trashPage !== currentTrashPage) setTrashPage(currentTrashPage);
  }, [trashPage, currentTrashPage]);

  const deleteAccountConfirmed = async () => {
    if (!window.confirm("حذف حساب غیرقابل‌بازگشت است. داده‌های ابری و محلی این حساب حذف و از نشست خارج می‌شوید. ادامه می‌دهید؟")) return;
    setDeletingAccount(true);
    try {
      await onDelete();
    } catch (error) {
      toast("err", error instanceof Error ? error.message : "حذف حساب انجام نشد.");
    } finally {
      setDeletingAccount(false);
    }
  };
  const toggleNativeReminders = async () => {
    const turningOn = !p.nativeReminders;
    if (turningOn) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        toast("warn", "اجازهٔ اعلان داده نشد — از تنظیمات اندروید اجازه بدهید.");
        return;
      }
    }
    mutate((d) => { d.prefs.nativeReminders = turningOn; }, turningOn ? "یادآورهای بومی فعال شد" : "یادآورهای بومی غیرفعال شد");
    toast("ok", turningOn ? "یادآورهای بومی فعال شد — سررسیدها اطلاع‌رسانی می‌شوند." : "یادآورهای بومی خاموش شد.");
    if (turningOn) void rescheduleReminders(state);
  };

  const toggleSmsImport = async () => {
    const turningOn = !p.smsAutoImport;
    if (turningOn) {
      const granted = await requestSmsPermissions();
      if (!granted) {
        const status = await checkSmsPermissions();
        if (!status) {
          toast("warn", "دسترسی پیامک‌ها به‌صورت دائمی رد شده است — از تنظیمات اندروید اجازه بدهید.");
          await openSmsAppSettings();
          return;
        }
        toast("warn", "اجازهٔ دسترسی به پیامک‌ها داده نشد — برای ثبت خودکار تراکنش‌ها باید اجازه بدهید.");
        return;
      }
    }
    mutate((d) => {
      d.prefs.smsAutoImport = turningOn;
      d.prefs.smsPermissionGranted = turningOn;
    }, turningOn ? "خواندن پیامک‌های بانکی فعال شد" : "خواندن پیامک‌های بانکی غیرفعال شد");
    toast("ok", turningOn
      ? "برای ثبت خودکار تراکنش‌ها از پیامک بانک، دسترسی فعال شد."
      : "دسترسی پیامک‌های بانکی خاموش شد.");
  };

  return (
    <div className="grid gap-5 max-w-3xl">
      <h1 className="font-display text-3xl md:text-4xl rise-in">تنظیمات</h1>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "40ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Palette className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> ظاهر</h3>
        <div className="grid gap-4 mt-4">
          <Field label="تم روشن / تیره">
            <div className="flex gap-2">
              <button className={`chip ${p.theme !== "light" ? "chip-on" : ""}`} onClick={() => mutate((d) => { d.prefs.theme = "dark"; }, "تم تیره شد")}><Moon className="w-3.5 h-3.5" /> تیره</button>
              <button className={`chip ${p.theme === "light" ? "chip-on" : ""}`} onClick={() => mutate((d) => { d.prefs.theme = "light"; }, "تم روشن شد")}><Sun className="w-3.5 h-3.5" /> روشن</button>
            </div>
          </Field>
          <Field label="تم رنگی ترکیبی">
            <div className="flex flex-wrap gap-2">
              {THEMES.map((th) => (
                <button key={th.id} title={th.name}
                  onClick={() => { applyAccent(th.id); mutate((d) => { d.prefs.accent = th.id; }, `تم «${th.name}» فعال شد`); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black cursor-pointer transition-all hover:scale-105"
                  style={{
                    background: (p.accent ?? "emerald") === th.id ? `color-mix(in srgb, ${th.accent} 22%, transparent)` : "var(--fp-bg)",
                    border: `1.5px solid ${(p.accent ?? "emerald") === th.id ? th.accent : "var(--fp-border)"}`,
                    color: (p.accent ?? "emerald") === th.id ? th.accent : "var(--fp-text2)",
                  }}>
                  <span className="w-4 h-4 rounded-full" style={{ background: `linear-gradient(135deg, ${th.accent} 0 52%, ${th.mint} 52%)` }} />
                  {th.name}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "80ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Lock className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> امنیت</h3>
        <div className="grid gap-4 mt-4">
          <Field label="پین ورود (۴ تا ۶ رقم)" hint="وقتی فعال باشد، هر بار ورود پین می‌خواهد.">
            <div className="flex gap-2">
              <TInput dir="ltr" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/[^\d۰-۹٠-٩]/g, "").slice(0, 6))} placeholder="••••" />
              <button className="btn btn-ghost btn-sm shrink-0" onClick={async () => {
                const en = toEnDigits(pin);
                if (en && en.length < 4) return toast("warn", "پین باید ۴ تا ۶ رقم باشد.");
                const hashedPin = en ? await hashPin(en) : undefined;
                mutate((d) => { d.prefs.pin = hashedPin; d.prefs.pinEnabled = !!hashedPin; }, en ? "پین تنظیم شد" : "پین حذف شد");
                setPin("");
                toast("ok", hashedPin ? "پین فعال شد." : "پین حذف شد.");
              }}>ذخیرهٔ پین</button>
            </div>
          </Field>
          {p.pinEnabled && (
            <button className="btn btn-ghost btn-sm self-start" onClick={onLock}><Lock className="w-4 h-4" /> قفل کردن اکنون</button>
          )}
        </div>
      </div>

      {isNative && (
        <>
          <div className="card p-5 rise-in" style={{ ["--d" as string]: "100ms" }}>
            <h3 className="text-[14px] font-black flex items-center gap-2"><Bell className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> مجوز پیامک‌های بانکی</h3>
            <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
              برای ثبت خودکار تراکنش‌ها از پیامک بانک، اجازهٔ خواندن پیام‌ها را فعال کنید. پیام‌ها فقط روی دستگاه شما بررسی می‌شوند و بدون تأیید نهایی ذخیره نمی‌شوند.
            </p>
            <div className="flex items-center justify-between mt-4">
              <span className="text-[12.5px] font-bold">{p.smsAutoImport ? "فعال است" : "غیرفعال"}</span>
              <button className={`chip ${p.smsAutoImport ? "chip-on" : ""}`} onClick={toggleSmsImport}>
                <Bell className="w-3.5 h-3.5" /> {p.smsAutoImport ? "خاموش کردن" : "فعال‌سازی"}
              </button>
            </div>
          </div>

          <div className="card p-5 rise-in" style={{ ["--d" as string]: "110ms" }}>
            <h3 className="text-[14px] font-black flex items-center gap-2"><Bell className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> یادآورهای بومی (اندروید)</h3>
            <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
              برای یادآوری سررسید بدهی‌ها و اقساط و هشدار عبور از سقف بودجه، اعلان محلی دریافت کنید.
            </p>
            <div className="flex items-center justify-between mt-4">
              <span className="text-[12.5px] font-bold">{p.nativeReminders ? "فعال است" : "غیرفعال"}</span>
              <button className={`chip ${p.nativeReminders ? "chip-on" : ""}`} onClick={toggleNativeReminders}>
                <Bell className="w-3.5 h-3.5" /> {p.nativeReminders ? "خاموش کردن" : "فعال‌سازی"}
              </button>
            </div>
          </div>
        </>
      )}

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "120ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Cloud className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> همگام‌سازی ابری (Supabase)</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          آدرس پروژه و کلید anon را از داشبورد Supabase (Settings → API) بگیرید. کلید هرگز به ابر فرستاده نمی‌شود.
        </p>
        <div className="grid gap-3 mt-4">
          <Field label="آدرس پروژه (SUPABASE_URL)"><TInput dir="ltr" value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} placeholder="https://xxx.supabase.co" /></Field>
          <Field label="کلید anon (SUPABASE_KEY)"><TInput dir="ltr" type="password" value={syncKey} onChange={(e) => setSyncKey(e.target.value)} placeholder="eyJhbGciOi…" /></Field>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-gold btn-sm" onClick={saveSync}>ذخیره</button>
            <button className="btn btn-ghost btn-sm" onClick={doTest} disabled={testing}><RefreshCw className={`w-4 h-4 ${testing ? "spin-slow" : ""}`} /> آزمایش اتصال</button>
            <button className="btn btn-mint btn-sm" onClick={doSync} disabled={syncing}><Cloud className="w-4 h-4" /> {syncing ? "در حال سینک…" : "سینک اکنون"}</button>
          </div>
          <p className="text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
            شناسهٔ حساب Supabase شما: <span dir="ltr" className="tabular">{user.id}</span> — داده‌ها براساس حساب احراز هویت‌شده همگام می‌شوند.
          </p>
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "140ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Sparkles className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> تنظیمات هوش مصنوعی</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          تنظیمات و کلید فقط در حافظهٔ محلی این دستگاه ذخیره می‌شوند و به سینک ابری فرستاده نمی‌شوند. درخواست‌ها مستقیماً از دستگاه شما به ارائه‌دهنده فرستاده می‌شوند.
        </p>
        <div className="grid gap-3 mt-4">
          <Field label="ارائه‌دهنده">
            <TSelect value={aiProvider} onChange={(e) => {
              const value = e.target.value;
              if (value === "gemini" || value === "openrouter" || value === "custom") selectAIProvider(value);
            }}>
              <option value="gemini">Gemini (Google)</option>
              <option value="openrouter">OpenRouter</option>
              <option value="custom">سفارشی</option>
            </TSelect>
          </Field>
          <Field label="آدرس پایه (Base URL)">
            <TInput dir="ltr" value={aiApiUrl} onChange={(e) => setAiApiUrl(e.target.value)} placeholder="https://api.example.com/v1" autoComplete="url" />
          </Field>
          <Field label="کلید API">
            <div className="flex gap-2">
              <TInput dir="ltr" type={showAiKey ? "text" : "password"} value={aiApiKey} onChange={(e) => setAiApiKey(e.target.value)} placeholder="کلید API" autoComplete="new-password" className="flex-1 min-w-0" />
              <button type="button" className="btn btn-ghost shrink-0" onClick={() => setShowAiKey((visible) => !visible)} title={showAiKey ? "پنهان‌کردن کلید" : "نمایش کلید"} aria-label={showAiKey ? "پنهان‌کردن کلید" : "نمایش کلید"}>
                {showAiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </Field>
          <Field label="نام مدل">
            {aiProvider === "openrouter" && <>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenRouterModelsRefresh((value) => value + 1)} disabled={loadingOpenRouterModels}>
                  <RefreshCw className={`w-4 h-4 ${loadingOpenRouterModels ? "spin-slow" : ""}`} />
                  {loadingOpenRouterModels ? "در حال بارگذاری…" : "بارگذاری مدل‌های رایگان"}
                </button>
                {loadingOpenRouterModels && <span className="text-[11px] font-bold" style={{ color: "var(--fp-text3)" }}>در حال دریافت فهرست مدل‌ها…</span>}
              </div>
              {openRouterModelsError && <p role="status" className="text-[11px] font-bold mb-2" style={{ color: "var(--fp-coral)" }}>{openRouterModelsError}</p>}
              {openRouterModels.length > 0 && <TSelect className="mb-2" value="" onChange={(event) => {
                const model = openRouterModels.find((item) => item.id === event.target.value);
                if (model) setAiModel(model.id);
              }}>
                <option value="">انتخاب مدل رایگان…</option>
                {openRouterModels.map((model) => <option key={model.id} value={model.id}>
                  {model.name}{model.contextLength ? ` — ${faNum(model.contextLength)} توکن` : ""}
                </option>)}
              </TSelect>}
            </>}
            <TInput dir="ltr" value={aiModel} onChange={(e) => setAiModel(e.target.value)} placeholder={aiProvider === "gemini" ? "gemini-2.5-flash" : aiProvider === "openrouter" ? "نام مدل رایگان" : "نام مدل ارائه‌دهنده"} autoComplete="off" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-gold btn-sm" onClick={saveAi}>ذخیرهٔ تنظیمات</button>
            <button className="btn btn-ghost btn-sm" onClick={() => void testAI()} disabled={testingAi}>
              <RefreshCw className={`w-4 h-4 ${testingAi ? "spin-slow" : ""}`} /> {testingAi ? "در حال آزمایش…" : "تست اتصال"}
            </button>
          </div>
          {aiTestMessage && <p role="status" className="text-[11.5px] font-bold" style={{ color: aiTestOk ? "var(--fp-mint)" : "var(--fp-coral)" }}>{aiTestMessage}</p>}
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "150ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Bot className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> ربات تلگرام</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          توکن ربات را از BotFather بگیرید و اینجا ذخیره کنید تا بتوانید از تلگرام تراکنش ثبت کنید. راهنمای کامل در VPS-GUIDE.md است.
        </p>
        <div className="grid gap-3 mt-4">
          <Field label="توکن ربات (BOT_TOKEN)"><TInput dir="ltr" type="password" value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder="123456:ABC-DEF…" /></Field>
          <button className="btn btn-gold btn-sm self-start" onClick={saveBot}>ذخیرهٔ توکن ربات</button>
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "160ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Download className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> پشتیبان‌گیری</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          کلیدها، توکن‌ها و پین برای حفظ امنیت در فایل پشتیبان قرار نمی‌گیرند.
        </p>
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="btn btn-ghost btn-sm" onClick={exportBackup}><Download className="w-4 h-4" /> دانلود پشتیبان JSON</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { if (isNativePlat()) void restoreBackupNative(); else fileRef.current?.click(); }}><Upload className="w-4 h-4" /> بازیابی از پشتیبان</button>
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importBackup(f); e.target.value = ""; }} />
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "180ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><KeyRound className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> انتقال بین مرورگر</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          اگر سینک ابری ندارید، می‌توانید داده‌ها را با یک کد از این مرورگر به مرورگر دیگر منتقل کنید.
        </p>
        <div className="grid gap-3 mt-4">
          <button className="btn btn-mint btn-sm self-start" onClick={makeTransferCode}><KeyRound className="w-4 h-4" /> ساخت کد انتقال از این مرورگر</button>
          {transferCode && (
            <div>
              <p className="text-[10.5px] font-black mb-1" style={{ color: "var(--fp-text3)" }}>این کد را کپی و در مرورگر دیگر وارد کنید:</p>
              <textarea readOnly value={transferCode} dir="ltr" rows={3} className="input !text-[10px] !leading-5 resize-y" style={{ background: "var(--fp-bg)" }} />
              <button className="btn btn-ghost btn-sm mt-2" onClick={async () => { const ok = await copyText(transferCode); toast(ok ? "ok" : "err", ok ? "کد کپی شد." : "کپی ناموفق بود."); }}><Copy className="w-4 h-4" /> کپی کد</button>
            </div>
          )}
          <Field label="وارد کردن کد انتقال (از مرورگر دیگر)">
            <textarea value={importCode} onChange={(e) => setImportCode(e.target.value)} dir="ltr" rows={3} className="input !text-[10px] !leading-5 resize-y" style={{ background: "var(--fp-bg)" }} placeholder="کد را اینجا بچسبانید…" />
          </Field>
          <button className="btn btn-gold btn-sm self-start" onClick={doImportCode}><Upload className="w-4 h-4" /> انتقال به این مرورگر</button>
        </div>
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "190ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Trash2 className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> سطل زباله</h3>
        <p className="text-[11px] font-bold mt-1 leading-5" style={{ color: "var(--fp-text3)" }}>
          موارد حذف‌شده تا ۳۰ روز نگه‌داری می‌شوند؛ پس از آن به‌طور خودکار برای همیشه پاک می‌شوند.
        </p>
        {activeTrash.length === 0 ? (
          <p className="text-[12px] font-bold mt-4" style={{ color: "var(--fp-text3)" }}>سطل زباله خالی است.</p>
        ) : (
          <>
            <div className="grid gap-2 mt-4">
              {visibleTrash.map((entry) => {
                const deletedAt = entry.deletedAt ?? entry.until - THIRTY_DAYS_MS;
                return (
                  <div key={entry.key} className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
                    style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                    <div className="min-w-0 flex-1">
                      <p className="min-w-0 text-[12px] font-black truncate">{entry.label}</p>
                      <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>
                        حذف‌شده در {new Date(deletedAt).toLocaleString("fa-IR")}
                      </p>
                    </div>
                    <button className="btn btn-mint btn-sm" onClick={() => restore(entry.key)}>
                      <RotateCcw className="w-3.5 h-3.5" /> بازگردانی
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => {
                      if (window.confirm(`«${entry.label}» برای همیشه حذف شود؟`)) discardTrash(entry.key);
                    }}>
                      <Trash2 className="w-3.5 h-3.5" /> حذف دائم
                    </button>
                  </div>
                );
              })}
            </div>
            {trashPageCount > 1 && (
              <div className="flex items-center justify-center gap-3 mt-4">
                <button className="btn btn-ghost btn-sm" disabled={currentTrashPage === 0} onClick={() => setTrashPage((page) => Math.max(0, page - 1))}>قبلی</button>
                <span className="text-[11px] font-bold tabular" style={{ color: "var(--fp-text3)" }}>
                  صفحهٔ {faNum(currentTrashPage + 1)} از {faNum(trashPageCount)}
                </span>
                <button className="btn btn-ghost btn-sm" disabled={currentTrashPage >= trashPageCount - 1} onClick={() => setTrashPage((page) => Math.min(trashPageCount - 1, page + 1))}>بعدی</button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="card p-5 rise-in" style={{ ["--d" as string]: "200ms" }}>
        <h3 className="text-[14px] font-black flex items-center gap-2"><Shield className="w-4.5 h-4.5" style={{ color: "var(--fp-accent)" }} /> حساب کاربری</h3>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <span className="w-12 h-12 rounded-xl grid place-items-center font-display text-xl shrink-0" style={{ background: "color-mix(in srgb, var(--fp-mint) 15%, transparent)", color: "var(--fp-mint)" }}>{user.name.slice(0, 1)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-black">{user.name} {user.guest && <span className="chip !cursor-default" style={{ color: "var(--fp-accent)" }}>مهمان</span>}</p>
            <p className="text-[11px] font-bold" style={{ color: "var(--fp-text3)" }} dir="ltr">{user.email || "حساب مهمان"}</p>
          </div>
          <button className="btn btn-ghost btn-sm shrink-0" onClick={onLogout}>خروج</button>
        </div>
        {!user.guest && (
          <button className="btn btn-danger btn-sm mt-4" onClick={() => { void deleteAccountConfirmed(); }} disabled={deletingAccount}>
            <Trash2 className="w-4 h-4" /> {deletingAccount ? "در حال حذف…" : "حذف حساب و داده‌ها"}
          </button>
        )}
      </div>
    </div>
  );
}
