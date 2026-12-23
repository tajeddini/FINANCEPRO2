import type { Prefs } from "./data";

export type AIMessage = { role: "system" | "user" | "assistant"; content: string };
export type AISettings = Pick<Prefs, "aiApiUrl" | "aiApiKey" | "aiModel">;

const PLAIN_HTTP_ERROR = "آدرس سرویس هوش مصنوعی باید HTTPS باشد (HTTP فقط برای آدرس‌های محلی مجاز است).";

function isPrivateLanIpv4(hostname: string): boolean {
  const octets = hostname.split(".");
  if (octets.length !== 4 || octets.some((part) => !/^\d{1,3}$/.test(part))) return false;
  const [first, second, third, fourth] = octets.map(Number);
  if ([first, second, third, fourth].some((part) => part < 0 || part > 255)) return false;
  return first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31);
}

export function validateAiEndpoint(url: URL): string | null {
  if (url.protocol === "https:") return null;
  if (url.protocol !== "http:") return PLAIN_HTTP_ERROR;
  const hostname = url.hostname.toLowerCase();
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1" ||
    hostname === "[::1]" || hostname === "::1" || isPrivateLanIpv4(hostname);
  return isLocal ? null : PLAIN_HTTP_ERROR;
}

export function hasAIConfig(prefs: AISettings): boolean {
  return !!(prefs.aiApiUrl?.trim() && prefs.aiApiKey?.trim() && prefs.aiModel?.trim());
}

export async function callAI(
  messages: AIMessage[],
  prefs: AISettings,
  options: { maxTokens?: number; timeoutMs?: number; responseFormat?: "json_object" } = {},
): Promise<string> {
  const baseUrl = prefs.aiApiUrl?.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  const apiKey = prefs.aiApiKey?.trim();
  const model = prefs.aiModel?.trim();
  if (!baseUrl || !apiKey || !model) {
    throw new Error("لطفاً ابتدا در تنظیمات، سرویس هوش مصنوعی، آدرس پایه، مدل و کلید معتبر وارد کنید.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(`${baseUrl}/chat/completions`);
  } catch {
    throw new Error("آدرس پایهٔ سرویس هوش مصنوعی معتبر نیست.");
  }
  const endpointError = validateAiEndpoint(endpoint);
  if (endpointError) throw new Error(endpointError);

  const controller = new AbortController();
  const timeoutMs = Number.isFinite(options.timeoutMs) && (options.timeoutMs ?? 0) > 0
    ? options.timeoutMs!
    : 30_000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const readErrorMessage = async (response: Response): Promise<string> => {
    try {
      const body = await response.json() as { error?: { message?: unknown } };
      return typeof body?.error?.message === "string" ? body.error.message.trim() : "";
    } catch {
      return "";
    }
  };
  const makeError = (message: string, detail: string) =>
    detail ? `${message} (${detail.slice(0, 240)})` : message;

  try {
    const request = async (includeResponseFormat: boolean): Promise<Response> => {
      try {
        return await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            messages,
            max_tokens: options.maxTokens ?? 1200,
            temperature: 0.4,
            ...(includeResponseFormat && options.responseFormat
              ? { response_format: { type: options.responseFormat } }
              : {}),
          }),
        });
      } catch (error) {
        if (controller.signal.aborted) throw error;
        throw new Error("اتصال به سرویس هوش مصنوعی برقرار نشد؛ اینترنت و آدرس سرویس را بررسی کنید.");
      }
    };

    let response = await request(true);
    if (!response.ok) {
      const detail = await readErrorMessage(response);
      const unsupportedFormat = !!options.responseFormat && response.status === 400 &&
        /response[_ ]format/.test(detail.toLowerCase()) &&
        /(unsupported|not supported|unrecognized|unknown|not allowed|does not support)/.test(detail.toLowerCase());
      if (unsupportedFormat) response = await request(false);
      else {
        if (response.status === 401 || response.status === 403) {
          throw new Error(makeError("کلید API معتبر نیست یا اجازهٔ دسترسی به این مدل را ندارد.", detail));
        }
        if (response.status === 429) {
          throw new Error(makeError("محدودیت درخواست یا اعتبار سرویس تمام شده است؛ کمی بعد دوباره تلاش کنید.", detail));
        }
        if (response.status >= 500) {
          throw new Error(makeError("سرویس هوش مصنوعی موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کنید.", detail));
        }
        throw new Error(makeError("درخواست پذیرفته نشد؛ آدرس، مدل و تنظیمات سرویس را بررسی کنید.", detail));
      }
    }

    if (!response.ok) {
      const detail = await readErrorMessage(response);
      throw new Error(makeError("درخواست پذیرفته نشد؛ آدرس، مدل و تنظیمات سرویس را بررسی کنید.", detail));
    }

    let result: {
      choices?: {
        text?: string;
        message?: { content?: string | { type?: string; text?: string }[] | null };
      }[];
    };
    try {
      result = await response.json() as typeof result;
    } catch {
      throw new Error("پاسخ سرویس هوش مصنوعی قابل‌خواندن نبود؛ آدرس سازگار با OpenAI را بررسی کنید.");
    }

    const choice = result.choices?.[0];
    const content = choice?.message?.content;
    const messageText = typeof content === "string"
      ? content.trim()
      : Array.isArray(content)
        ? content.map((part) => typeof part.text === "string" ? part.text : "").join("").trim()
        : "";
    const text = messageText || choice?.text?.trim();
    if (!text) {
      throw new Error("محتوای متنی از مدل دریافت نشد؛ تعداد توکن‌ها را افزایش دهید یا مدلی غیر استدلالی انتخاب کنید.");
    }
    return text;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("زمان پاسخ‌گویی سرویس به پایان رسید؛ دوباره تلاش کنید.");
    }
    if (error instanceof Error && error.message) throw error;
    throw new Error("اتصال به سرویس هوش مصنوعی برقرار نشد؛ اینترنت و آدرس سرویس را بررسی کنید.");
  } finally {
    clearTimeout(timeout);
  }
}
