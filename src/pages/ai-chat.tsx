import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bot, MessageCircle, Plus, RotateCcw, Send, ShieldCheck, Sparkles } from "lucide-react";
import { useStore } from "../lib/data";
import { buildFullAppContext } from "../lib/ai-context";
import { callAI, hasAIConfig, type AIMessage } from "../lib/ai";
import { SimpleMarkdown } from "../lib/simple-md";
import { uid } from "../lib/utils";

const HISTORY_KEY = "fp_ai_chat_history_v1";
const MAX_HISTORY_MESSAGES = 40;
export const AI_CHAT_HISTORY_KEY = HISTORY_KEY;
const STARTERS = [
  "موجودی هر کارتم آخر ماه قبل چقدر بود؟",
  "تحلیل مخارج این ماه و مقایسه با ماه قبل",
  "اقساط و بدهی‌های نزدیک را لیست کن",
  "چطور می‌توانم پس‌اندازم را بیشتر کنم؟",
];
const SYSTEM_PROMPT = `فقط به فارسی طبیعی پاسخ بده، مگر اینکه کاربر صریحاً زبان یا کد دیگری بخواهد. هیچ‌وقت نام خام فیلدهای داخلی یا JSON مثل accounts، debtsSummary، endOfMonthBalances و currentMonth را در پاسخ نیاور؛ به زبان طبیعی فارسی به آن‌ها اشاره کن. همهٔ مبلغ‌ها بر حسب تومان هستند؛ آن‌ها را با رقم فارسی و جداکنندهٔ هزارگان «٬» بنویس. اگر ماه درخواستی بیرون از بازهٔ داده‌های ارائه‌شده است، محدودیت را صادقانه و کوتاه توضیح بده.`;

type ChatMode = "app" | "general";
type ChatMessage = { id: string; mode: ChatMode; role: "user" | "assistant"; content: string };
export type AiChatMessage = ChatMessage;

export function validateAiChatHistory(raw: unknown): AiChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((message): message is AiChatMessage =>
    !!message &&
    typeof message === "object" &&
    typeof message.id === "string" &&
    (message.mode === "app" || message.mode === "general") &&
    (message.role === "user" || message.role === "assistant") &&
    typeof message.content === "string"
  ).slice(-MAX_HISTORY_MESSAGES);
}

function loadHistory(): ChatMessage[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return validateAiChatHistory(raw);
  } catch {
    return [];
  }
}

export function loadAiChatHistory(): AiChatMessage[] {
  return loadHistory();
}

export default function AiChatPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { state } = useStore();
  const [history, setHistory] = useState<ChatMessage[]>(loadHistory);
  const historyRef = useRef(history);
  const [mode, setMode] = useState<ChatMode>("app");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [failedPrompt, setFailedPrompt] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const visibleMessages = history.filter((message) => message.mode === mode);
  const configured = hasAIConfig(state.prefs);

  const saveHistory = (messages: ChatMessage[]) => {
    const capped = messages.slice(-MAX_HISTORY_MESSAGES);
    historyRef.current = capped;
    setHistory(capped);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(capped));
      setHistoryError("");
    } catch {
      setHistoryError("ذخیرهٔ گفت‌وگو در این دستگاه ممکن نشد؛ این گفت‌وگو ممکن است پس از بستن برنامه پاک شود.");
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [visibleMessages.length, loading]);

  const sendMessage = async (input: string, retry = false) => {
    const prompt = input.trim();
    if (!prompt || loading) return;

    const requestMode = mode;
    setError("");
    setFailedPrompt("");
    setLoading(true);

    let conversation = historyRef.current.filter((message) => message.mode === requestMode);
    const lastMessage = conversation[conversation.length - 1];
    if (!retry || lastMessage?.role !== "user" || lastMessage.content !== prompt) {
      const userMessage: ChatMessage = {
        id: uid(),
        mode: requestMode,
        role: "user",
        content: prompt,
      };
      saveHistory([...historyRef.current, userMessage]);
      conversation = [...conversation, userMessage];
    }

    try {
      const systemMessage: AIMessage = {
        role: "system",
        content: requestMode === "app"
          ? `${SYSTEM_PROMPT}\n\nاز اطلاعات برنامه و داده‌های مالی زیر برای پاسخ دقیق استفاده کن. این اطلاعات شامل موجودی‌های دقیق پایان ماه و خلاصه‌های ماهانه است؛ از آن‌ها مستقیماً استفاده کن و نگو دادهٔ تاریخی موجود نیست وقتی در داده‌ها آمده است.\n\nاطلاعات برنامه:\n${buildFullAppContext(state)}`
          : SYSTEM_PROMPT,
      };
      const messages: AIMessage[] = [
        systemMessage,
        ...conversation.map(({ role, content }) => ({ role, content })),
      ];
      const answer = await callAI(messages, state.prefs, { timeoutMs: 60_000 });
      saveHistory([...historyRef.current, {
        id: uid(),
        mode: requestMode,
        role: "assistant",
        content: answer,
      }]);
      setDraft("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "ارسال پیام ناموفق بود؛ دوباره تلاش کنید.");
      setFailedPrompt(prompt);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage(draft);
    }
  };

  const startNewChat = () => {
    saveHistory(historyRef.current.filter((message) => message.mode !== mode));
    setError("");
    setFailedPrompt("");
    setDraft("");
  };

  return (
    <section dir="rtl" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl md:text-4xl flex items-center gap-3">
          <Sparkles className="w-8 h-8" style={{ color: "var(--fp-accent)" }} /> چت هوش مصنوعی
        </h1>
        <button type="button" className="btn btn-ghost btn-sm" onClick={startNewChat} disabled={loading}>
          <Plus className="w-4 h-4" /> گفتگوی جدید
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={mode === "app"}
          onClick={() => { setMode("app"); setError(""); setFailedPrompt(""); }}
          className="rounded-full border px-3.5 py-2 text-[11.5px] font-black transition-colors"
          style={{
            borderColor: mode === "app" ? "var(--fp-accent)" : "var(--fp-border)",
            background: mode === "app" ? "color-mix(in srgb, var(--fp-accent) 14%, var(--fp-bg))" : "var(--fp-bg2)",
            color: mode === "app" ? "var(--fp-accent)" : "var(--fp-text2)",
          }}
        >با اطلاعات برنامه</button>
        <button
          type="button"
          aria-pressed={mode === "general"}
          onClick={() => { setMode("general"); setError(""); setFailedPrompt(""); }}
          className="rounded-full border px-3.5 py-2 text-[11.5px] font-black transition-colors"
          style={{
            borderColor: mode === "general" ? "var(--fp-mint)" : "var(--fp-border)",
            background: mode === "general" ? "color-mix(in srgb, var(--fp-mint) 13%, var(--fp-bg))" : "var(--fp-bg2)",
            color: mode === "general" ? "var(--fp-mint)" : "var(--fp-text2)",
          }}
        >چت عمومی</button>
        <span className="text-[10.5px] font-bold flex items-center gap-1.5" style={{ color: "var(--fp-text3)" }}>
          <ShieldCheck className="w-3.5 h-3.5" />
          {mode === "app" ? "خلاصهٔ اطلاعات مالی برنامه همراه پیام فرستاده می‌شود." : "در این حالت هیچ اطلاعات برنامه یا مالی فرستاده نمی‌شود."}
        </span>
      </div>

      {!configured ? (
        <div className="card p-6 md:p-8 text-center grid justify-items-center gap-3">
          <span className="w-12 h-12 rounded-2xl grid place-items-center" style={{ background: "color-mix(in srgb, var(--fp-accent) 12%, var(--fp-bg))", color: "var(--fp-accent)" }}>
            <Bot className="w-6 h-6" />
          </span>
          <h2 className="text-[15px] font-black">برای شروع، تنظیمات هوش مصنوعی را کامل کنید</h2>
          <p className="max-w-md text-[11.5px] font-bold leading-6" style={{ color: "var(--fp-text3)" }}>
            ارائه‌دهنده، مدل و کلید API را در تنظیمات وارد کنید. کلید فقط برای ارسال مستقیم درخواست از دستگاه شما به سرویس انتخابی استفاده می‌شود.
          </p>
          <button type="button" className="btn btn-gold btn-sm" onClick={onOpenSettings}>رفتن به تنظیمات هوش مصنوعی</button>
        </div>
      ) : (
        <div className="card flex h-[calc(100dvh-11rem)] min-h-[25rem] max-h-[54rem] flex-col overflow-hidden lg:h-[calc(100dvh-9rem)]">
          <div className="flex-1 overflow-y-auto p-3 sm:p-5" aria-live="polite">
            {visibleMessages.length === 0 ? (
              <div className="grid min-h-full content-center justify-items-center gap-4 py-8 text-center">
                <span className="w-14 h-14 rounded-2xl grid place-items-center" style={{ background: "color-mix(in srgb, var(--fp-accent) 12%, var(--fp-bg))", color: "var(--fp-accent)" }}>
                  <MessageCircle className="w-7 h-7" />
                </span>
                <div>
                  <h2 className="text-[15px] font-black">از کجا شروع کنیم؟</h2>
                  <p className="text-[11px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>
                    {mode === "app" ? "یکی از پیشنهادها را انتخاب کنید یا پرسش خودتان را بنویسید." : "هر موضوعی را بپرسید؛ اطلاعات برنامه در این حالت فرستاده نمی‌شود."}
                  </p>
                </div>
                {mode === "app" && (
                  <div className="flex max-w-3xl flex-wrap justify-center gap-2">
                    {STARTERS.map((starter) => (
                      <button key={starter} type="button" onClick={() => void sendMessage(starter)} disabled={loading} className="rounded-xl border px-3 py-2 text-[11px] font-bold transition-colors hover:border-[var(--fp-accent)]" style={{ borderColor: "var(--fp-border)", color: "var(--fp-text2)", background: "var(--fp-bg2)" }}>
                        {starter}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid gap-4">
                {visibleMessages.map((message) => (
                  <div key={message.id} className={`flex ${message.role === "user" ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-[12.5px] leading-7 ${message.role === "user" ? "rounded-tr-sm font-bold" : "rounded-tl-sm"}`}
                      style={message.role === "user"
                        ? { background: "color-mix(in srgb, var(--fp-accent) 14%, var(--fp-bg))", color: "var(--fp-text)" }
                        : { border: "1px solid var(--fp-border)", background: "var(--fp-bg2)", color: "var(--fp-text)" }}>
                      {message.role === "assistant"
                        ? <SimpleMarkdown text={message.content} />
                        : <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.content}</p>}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-end">
                    <div className="rounded-2xl rounded-tl-sm border px-4 py-3 flex items-center gap-2 text-[11.5px] font-bold" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg2)", color: "var(--fp-text3)" }}>
                      <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: "var(--fp-accent)" }} />
                      در حال نوشتن پاسخ…
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="sticky bottom-0 z-10 border-t p-3 sm:p-4" style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg2)" }}>
            {historyError && <p role="status" className="mb-2 text-[10.5px] font-bold" style={{ color: "var(--fp-coral)" }}>{historyError}</p>}
            {error && (
              <div role="alert" className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-[11px] font-bold" style={{ borderColor: "color-mix(in srgb, var(--fp-coral) 40%, transparent)", color: "var(--fp-coral)", background: "color-mix(in srgb, var(--fp-coral) 7%, var(--fp-bg))" }}>
                <span>{error}</span>
                {failedPrompt && <button type="button" className="btn btn-ghost btn-sm !py-1" onClick={() => void sendMessage(failedPrompt, true)} disabled={loading}><RotateCcw className="w-3.5 h-3.5" /> تلاش دوباره</button>}
              </div>
            )}
            <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void sendMessage(draft); }}>
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                disabled={loading}
                placeholder="پیامتان را بنویسید… (Enter برای ارسال)"
                className="input min-h-[3.25rem] max-h-36 resize-y flex-1 !py-2.5 text-[12px] leading-6"
                aria-label="پیام"
              />
              <button type="submit" className="btn btn-mint !h-11 !w-11 !p-0 shrink-0" aria-label="ارسال پیام" title="ارسال پیام" disabled={loading || !draft.trim()}>
                <Send className="w-4 h-4" />
              </button>
            </form>
            <p className="mt-1.5 px-1 text-[9.5px] font-bold" style={{ color: "var(--fp-text3)" }}>Shift+Enter برای رفتن به خط بعد</p>
          </div>
        </div>
      )}
    </section>
  );
}
