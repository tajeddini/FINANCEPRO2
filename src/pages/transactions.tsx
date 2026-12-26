/* ---------- صفحهٔ تراکنش‌ها ---------- */
import { useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Bot, CalendarDays, Download, PencilLine, Search, Trash2, Upload, X } from "lucide-react";
import { accById, catById, getTags, sumTx, tagById, trashInDraft, useStore, type ID, type Tx } from "../lib/data";
import { faDate, faMoney, faNum, inRange, uid } from "../lib/utils";
import { parseCSV, exportCSV, xlsxBytesToCsv } from "../excel";
import { CatGlyph, Confirm, Empty, Field, Modal, PeriodFilter, TInput, TSelect, usePeriod, useToast } from "../ui";
import { base64ToBytes, base64ToUtf8, isNativePlat, pickFileNative } from "../lib/native-files";
import { parseTransactionSearch, transactionMatchesSearch } from "../lib/smart-insights";
import TxModal from "./tx-modal";

export default function TransactionsPage({ initQuery, initCat }: { initQuery?: string; initCat?: string }) {
  const { state, mutate } = useStore();
  const toast = useToast();
  const pf = usePeriod("thisMonth");
  const [type, setType] = useState<"all" | "income" | "expense">("all");
  const [q, setQ] = useState(initQuery ?? "");
  const [catFilter, setCatFilter] = useState(initCat ?? "");
  const [tagFilter, setTagFilter] = useState<ID | "">("");
  const [accountFilter, setAccountFilter] = useState<ID | "">("");
  const [payMethodFilter, setPayMethodFilter] = useState<string | "">("");
  const [editing, setEditing] = useState<Tx | null>(null);
  const [confirmDel, setConfirmDel] = useState<Tx | null>(null);
  const [importDraft, setImportDraft] = useState<{
    rows: ReturnType<typeof parseCSV>["rows"];
    errors: number;
    label: string;
    accountId: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const range = pf.range;
  const naturalSearch = useMemo(() => parseTransactionSearch(q), [q]);
  const filtered = useMemo(() => {
    return state.transactions
      .filter((t) => (type === "all" || t.type === type))
      .filter((t) => naturalSearch.type === undefined || t.type === naturalSearch.type)
      .filter((t) => naturalSearch.range ? inRange(t.date, naturalSearch.range) : q.trim() ? true : inRange(t.date, range))
      .filter((t) => !catFilter || t.categoryId === catFilter)
      .filter((t) => !tagFilter || t.tag === tagFilter)
      .filter((t) => !accountFilter || t.accountId === accountFilter)
      .filter((t) => !payMethodFilter || t.payMethod === payMethodFilter)
      .filter((t) => !q.trim() || transactionMatchesSearch(t, naturalSearch, catById(state, t.categoryId)?.name ?? ""))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [state, type, range, catFilter, tagFilter, accountFilter, payMethodFilter, q, naturalSearch]);

  const income = sumTx(filtered, "income");
  const expense = sumTx(filtered, "expense");
  const filteredTransfers = useMemo(
    () => state.transfers
      .filter((transfer) => inRange(transfer.date, naturalSearch.range ?? range))
      .filter((transfer) => !accountFilter || transfer.from === accountFilter || transfer.to === accountFilter)
      .sort((a, b) => b.date.localeCompare(a.date)),
    [state.transfers, naturalSearch.range, range, accountFilter],
  );
  const confirmIsDebtSettlement = confirmDel?.isDebtSettlement === true ||
    confirmDel?.note === "تسویهٔ بدهی" || confirmDel?.note === "دریافت طلب";
  const confirmDeleteWarnings = [
    confirmDel?.linkedInstallmentId ? "با حذف این تراکنش، ماه قسط به وضعیت پرداخت‌نشده برمی‌گردد." : "",
    confirmIsDebtSettlement && confirmDel?.linkedDebtId ? "با تأیید، مبلغ از پرداخت‌شدهٔ بدهی/طلب کم می‌شود." : "",
    confirmDel?.reimbursable && !confirmIsDebtSettlement && confirmDel?.linkedDebtId
      ? "رکورد بدهی/طلب پیوندخورده در صفحهٔ بدهی‌ها باز می‌ماند؛ آن را آنجا ویرایش یا حذف کنید."
      : "",
  ].filter(Boolean).join(" ");

  const groups = useMemo(() => {
    const m = new Map<string, Tx[]>();
    for (const t of filtered) {
      const arr = m.get(t.date) ?? [];
      arr.push(t);
      m.set(t.date, arr);
    }
    return [...m.entries()];
  }, [filtered]);

  /* منطق مشترک پارس و ورود — هم مسیر وب و هم مسیر بومی از این استفاده می‌کنند */
  const applyCsvText = (text: string, label: string) => {
    const { rows, errors } = parseCSV(text, state);
    if (!rows.length) return toast("err", `فایل خوانا نبود${errors ? ` (${faNum(errors)} خط خطا)` : ""}.`);
    setImportDraft({ rows, errors, label, accountId: "" });
  };

  const normalizedAccountName = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const getImportedAccount = (name?: string) => {
    if (!name?.trim()) return undefined;
    const normalizedName = normalizedAccountName(name);
    return state.accounts.find((account) => normalizedAccountName(account.name) === normalizedName);
  };

  const commitImport = () => {
    if (!importDraft) return;
    const fallbackAccount = state.accounts.find((account) => account.id === importDraft.accountId);
    const resolved = importDraft.rows.map((row) => ({ row, account: getImportedAccount(row.accountName) }));
    if (resolved.some((item) => !item.account) && !fallbackAccount) {
      return toast("warn", "یک حساب مقصد برای ردیف‌های بدون حسابِ منطبق انتخاب کنید.");
    }
    const baseCreatedAt = Date.now();
    mutate((d) => {
      resolved.forEach(({ row, account }, index) => {
        d.transactions.unshift({
          id: uid(), date: row.date, type: row.type, amount: row.amount,
          title: row.title,
          categoryId: row.categoryId || d.categories.find((category) => category.type === row.type)?.id || d.categories[0]?.id || "",
          accountId: account?.id ?? fallbackAccount!.id,
          createdAt: baseCreatedAt + (resolved.length - index), source: "app",
        });
      });
    }, `ورود ${faNum(importDraft.rows.length)} تراکنش از ${importDraft.label}`);
    toast("ok", `${faNum(importDraft.rows.length)} تراکنش وارد شد${importDraft.errors ? `، ${faNum(importDraft.errors)} خط نادیده گرفته شد` : ""}.`);
    setImportDraft(null);
  };
  const matchedImportAccountCount = importDraft?.rows.filter((row) => !!getImportedAccount(row.accountName)).length ?? 0;

  /* مسیر وب/PWA */
  const onImport = (file: File) => {
    if (/\.xlsx$/i.test(file.name)) {
      void file.arrayBuffer().then(async (buf) => {
        try {
          applyCsvText(await xlsxBytesToCsv(new Uint8Array(buf)), "Excel");
        } catch {
          toast("err", "خواندن فایل Excel ناموفق بود.");
        }
      });
    } else {
      const reader = new FileReader();
      reader.onload = () => applyCsvText(String(reader.result), "CSV");
      reader.onerror = () => toast("err", "خواندن فایل CSV ناموفق بود.");
      reader.readAsText(file);
    }
  };

  /* مسیر بومی (اندروید): انتخاب فایل با FilePicker و خواندن محتوا */
  const onImportNative = async () => {
    const picked = await pickFileNative([
      "text/csv",
      "text/comma-separated-values",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/octet-stream",
    ]);
    if (!picked) return toast("warn", "فایلی انتخاب نشد.");
    try {
      let text: string;
      if (/\.xlsx$/i.test(picked.name)) {
        text = await xlsxBytesToCsv(base64ToBytes(picked.base64));
      } else {
        text = base64ToUtf8(picked.base64);
      }
      applyCsvText(text, /\.xlsx$/i.test(picked.name) ? "Excel" : "CSV");
    } catch {
      toast("err", "خواندن فایل ناموفق بود — فرمت CSV یا XLSX را بررسی کنید.");
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <h1 className="font-display text-3xl md:text-4xl">تراکنش‌ها</h1>
        <div className="flex gap-2">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { if (isNativePlat()) void onImportNative(); else fileRef.current?.click(); }}
          >
            <Upload className="w-4 h-4" /> ورود CSV/Excel
          </button>
          <input ref={fileRef} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
          <button className="btn btn-ghost btn-sm" onClick={() => { exportCSV(state); toast("ok", "خروجی CSV دانلود شد."); }}>
            <Download className="w-4 h-4" /> خروجی CSV
          </button>
        </div>
      </div>

      <PeriodFilter pf={pf} count={<>{faNum(filtered.length)} تراکنش</>} className="rise-in" />

      <div className="card p-3.5 flex flex-wrap items-center gap-2 rise-in" style={{ ["--d" as string]: "60ms" }}>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3" style={{ color: "var(--fp-text3)" }} />
          <TInput className="!ps-9" placeholder="جست‌وجو…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex gap-1.5">
          {[["all", "همه"], ["income", "درآمد"], ["expense", "هزینه"]].map(([k, l]) => (
            <button key={k} className={`chip ${type === k ? "chip-on" : ""}`} onClick={() => setType(k as "all" | "income" | "expense")}>{l}</button>
          ))}
        </div>
        <TSelect className="!w-auto" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="">همهٔ دسته‌ها</option>
          {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </TSelect>
        <TSelect className="!w-auto" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
          <option value="">همهٔ حساب‌ها</option>
          {state.accounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
        </TSelect>
        <TSelect className="!w-auto" value={payMethodFilter} onChange={(e) => setPayMethodFilter(e.target.value)}>
          <option value="">همهٔ روش‌ها</option>
          {state.payment_methods.map((pm) => <option key={pm.id} value={pm.name}>{pm.name}</option>)}
        </TSelect>
      </div>

      {q.trim() && (
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          <span className="chip chip-on !cursor-default">فیلتر فهمیده‌شده: {naturalSearch.label || "جست‌وجوی واژه‌ای در همهٔ تاریخ‌ها"}</span>
          <button type="button" className="chip" onClick={() => setQ("")} aria-label="پاک کردن جست‌وجو">
            <X className="w-3 h-3" /> پاک‌کردن
          </button>
          {type !== "all" && naturalSearch.type !== undefined && type !== naturalSearch.type && (
            <p className="basis-full text-[10px] font-bold" style={{ color: "var(--fp-text3)" }}>
              نوع فیلتر انتخاب‌شده با نوع تشخیص‌داده‌شده از متن جست‌وجو تعارض دارد.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 rise-in" style={{ ["--d" as string]: "80ms" }}>
        <button className={`chip ${tagFilter === "" ? "chip-on" : ""}`} onClick={() => setTagFilter("")}>همهٔ برچسب‌ها</button>
        {getTags(state).map((tg) => (
          <button key={tg.id} onClick={() => setTagFilter(tagFilter === tg.id ? "" : tg.id)}
            className="chip"
            style={tagFilter === tg.id ? { background: tg.color, borderColor: tg.color, color: "#071b16" } : { color: tg.color, borderColor: `color-mix(in srgb, ${tg.color} 50%, transparent)` }}>
            {tg.label}
          </button>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap items-center justify-between gap-2 rise-in" style={{ ["--d" as string]: "100ms" }}>
        <span className="text-[12px] font-black" style={{ color: "var(--fp-mint)" }}>درآمد: {faMoney(income)}</span>
        <span className="text-[12px] font-black" style={{ color: "var(--fp-coral)" }}>هزینه: {faMoney(expense)}</span>
        <span className="text-[12px] font-black" style={{ color: "var(--fp-accent)" }}>تراز: {faMoney(income - expense)}</span>
        {q.trim() && !naturalSearch.range && (
          <p className="basis-full text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
            با این جست‌وجو، جمع درآمد و هزینه همهٔ تاریخ‌ها نمایش داده می‌شود؛ بازهٔ انتخاب‌شده اعمال نمی‌شود.
          </p>
        )}
      </div>

      {groups.length === 0 && <div className="card rise-in"><Empty text="تراکنشی با این فیلترها پیدا نشد." /></div>}

      {groups.map(([date, txs]) => (
        <div key={date} className="card overflow-hidden rise-in">
          <div className="px-4 py-2.5 flex items-center justify-between" style={{ background: "var(--fp-bg3)" }}>
            <span className="text-[12px] font-black flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" style={{ color: "var(--fp-accent)" }} /> {faDate(date)}</span>
            <span className="text-[11px] font-bold tabular" style={{ color: "var(--fp-text3)" }}>{faNum(txs.length)} تراکنش</span>
          </div>
          <div>
{txs.map((tx) => {
                const c = catById(state, tx.categoryId);
                const tg = tagById(state, tx.tag);
                const acc = accById(state, tx.accountId);
                const detail = [tx.note, acc?.name ?? "حساب حذف‌شده", tx.payMethod].filter(Boolean).join(" · ");
                const hasDetail = detail.length > 0;
                const btnEdit = (
                  <button title="ویرایش" onClick={() => setEditing(tx)}
                    className="w-7 h-7 rounded-lg grid place-items-center cursor-pointer transition-all hover:scale-110 active:scale-95"
                    style={{ background: "color-mix(in srgb, var(--fp-accent) 13%, transparent)", color: "var(--fp-accent)" }}>
                    <PencilLine className="w-3.5 h-3.5" />
                  </button>
                );
                const btnDel = (
                  <button title="حذف" onClick={() => setConfirmDel(tx)}
                    className="w-7 h-7 rounded-lg grid place-items-center cursor-pointer transition-all hover:scale-110 active:scale-95"
                    style={{ background: "color-mix(in srgb, var(--fp-coral) 12%, transparent)", color: "var(--fp-coral)" }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                );
                return (
                  <div key={tx.id} className="flex items-start gap-2.5 px-4 py-2.5 border-b last:border-b-0 transition-colors hover:bg-[color-mix(in_srgb,var(--fp-mint)_3%,transparent)]" style={{ borderColor: "var(--fp-border2)" }}>
                    {/* آیکون دسته */}
                    <CatGlyph icon={c?.icon} color={c?.color} className="w-9 h-9 rounded-xl shrink-0" iconClass="w-4.5 h-4.5" />

                    {/* اطلاعات: دسکتاپ یک‌خط، موبایل/PWA دوخط خوانا */}
                    <div className="flex-1 min-w-0">
                      <p className="flex items-center gap-1.5 min-w-0 text-[13px] leading-6">
                        <span className="font-black truncate" style={{ color: "var(--fp-text)" }}>{tx.title}</span>
                        {tx.source === "bot" && <Bot className="w-3 h-3 shrink-0" style={{ color: "var(--fp-sky)" }} />}
                        {tx.isDebtSettlement && (
                          <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 shrink-0 whitespace-nowrap" style={{ background: "color-mix(in srgb, var(--fp-coral) 14%, transparent)", color: "var(--fp-coral)" }}>
                            تسویه
                          </span>
                        )}
                        {!tx.isDebtSettlement && tx.reimbursable && (
                          <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 shrink-0 whitespace-nowrap" style={{ background: "color-mix(in srgb, var(--fp-accent) 14%, transparent)", color: "var(--fp-accent)" }}>
                            امانی
                          </span>
                        )}
                        {tg && (
                          <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 shrink-0 whitespace-nowrap" style={{ background: `color-mix(in srgb, ${tg.color} 14%, transparent)`, color: tg.color }}>
                            {tg.label}
                          </span>
                        )}
                        {hasDetail && (
                          <span className="hidden md:inline text-[12px] font-medium truncate min-w-0" style={{ color: "var(--fp-text3)" }}>
                            · {detail}
                          </span>
                        )}
                      </p>
                      <div className="flex items-center gap-1 md:hidden mt-0.5">
                        {hasDetail ? (
                          <p className="flex-1 min-w-0 text-[11px] leading-5 font-medium break-words [overflow-wrap:anywhere]" style={{ color: "var(--fp-text3)" }}>{detail}</p>
                        ) : (
                          <span className="flex-1" />
                        )}
                        <div className="flex gap-1 shrink-0">{btnEdit}{btnDel}</div>
                      </div>
                    </div>

                    {/* دکمه‌ها در دسکتاپ (در موبایل زیر جزئیات‌اند) */}
                    <div className="hidden md:flex items-center gap-1 shrink-0">{btnEdit}{btnDel}</div>

                    {/* قیمت — همیشه سمت چپ */}
                    <span className="text-[13px] md:text-[13.5px] font-black tabular shrink-0 whitespace-nowrap" style={{ color: tx.type === "income" ? "var(--fp-mint)" : "var(--fp-coral)" }}>
                      {tx.type === "income" ? "+" : "−"}{faMoney(tx.amount)}
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      ))}

      <section aria-label="انتقال‌های بین حساب" className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-black flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" style={{ color: "var(--fp-accent)" }} />
            انتقال‌های بین حساب
          </h2>
          <p className="text-[10.5px] font-bold" style={{ color: "var(--fp-text3)" }}>
            انتقال‌ها در جمع درآمد و هزینه محاسبه نمی‌شوند.
          </p>
        </div>
        {filteredTransfers.length === 0 ? (
          <div className="card p-3.5 text-[11px] font-bold" style={{ color: "var(--fp-text3)" }}>
            در بازهٔ انتخاب‌شده انتقالی ثبت نشده است.
          </div>
        ) : (
          <div className="card divide-y" style={{ borderColor: "var(--fp-border2)" }}>
            {filteredTransfers.map((transfer) => {
              const from = accById(state, transfer.from)?.name ?? "حساب حذف‌شده";
              const to = accById(state, transfer.to)?.name ?? "حساب حذف‌شده";
              return (
                <div key={transfer.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <span className="text-[10.5px] font-bold shrink-0" style={{ color: "var(--fp-text3)" }}>{faDate(transfer.date)}</span>
                  <p className="min-w-0 flex-1 text-[12px] font-black truncate">از {from} به {to}</p>
                  {transfer.note && <span className="min-w-0 text-[10.5px] font-bold truncate" style={{ color: "var(--fp-text3)" }}>{transfer.note}</span>}
                  <span className="text-[12px] font-black tabular whitespace-nowrap" style={{ color: "var(--fp-accent)" }}>{faMoney(transfer.amount)} تومان</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <TxModal open={!!editing} onClose={() => setEditing(null)} editing={editing} />
      <Modal open={!!importDraft} onClose={() => setImportDraft(null)} title="تأیید ورود تراکنش‌ها">
        {importDraft && (
          <div className="grid gap-3.5">
            <p className="text-[12px] font-bold leading-6" style={{ color: "var(--fp-text2)" }}>
              {faNum(importDraft.rows.length)} ردیف معتبر از فایل {importDraft.label} آمادهٔ ورود است.
              {matchedImportAccountCount > 0 && ` حساب ${faNum(matchedImportAccountCount)} ردیف با نام حساب فایل شناسایی شد.`}
              {importDraft.errors > 0 && ` ${faNum(importDraft.errors)} ردیف نامعتبر نادیده گرفته شده است.`}
            </p>
            <p className="text-[11px] font-bold leading-5" style={{ color: "var(--fp-text3)" }}>
              اگر فایل نام حساب داشته باشد، ردیف‌ها با نام حساب منطبق تخصیص می‌یابند؛ حساب زیر برای ردیف‌های بدون نام یا نامنطبق استفاده می‌شود.
            </p>
            <Field label="حساب مقصد برای ردیف‌های نامنطبق">
              <TSelect value={importDraft.accountId} onChange={(event) => setImportDraft({ ...importDraft, accountId: event.target.value })}>
                <option value="">انتخاب حساب…</option>
                {state.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </TSelect>
            </Field>
            {state.accounts.length === 0 && (
              <p role="alert" className="text-[11px] font-bold" style={{ color: "var(--fp-coral)" }}>برای ورود، ابتدا یک حساب بسازید.</p>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setImportDraft(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={commitImport} disabled={state.accounts.length === 0}>تأیید و ورود</button>
            </div>
          </div>
        )}
      </Modal>
      <Confirm
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        onYes={() => {
          if (confirmDel) {
            mutate((draft) => {
              if (confirmIsDebtSettlement && confirmDel.linkedDebtId) {
                const debt = draft.debts.find((item) => item.id === confirmDel.linkedDebtId);
                if (debt) debt.paid = Math.max(0, debt.paid - confirmDel.amount);
              }
              if (confirmDel.linkedInstallmentId && confirmDel.linkedInstallmentIndex !== undefined) {
                const installment = draft.installments.find((item) => item.id === confirmDel.linkedInstallmentId);
                const month = installment?.schedule?.[confirmDel.linkedInstallmentIndex!];
                if (installment && month && (!month.txId || month.txId === confirmDel.id)) {
                  month.paidAt = undefined;
                  month.txId = undefined;
                  installment.paidCount = installment.schedule.filter((entry) => !!entry.paidAt).length;
                }
              }
              trashInDraft(draft, "transactions", confirmDel.id, confirmDel.note || confirmDel.title);
            }, "تراکنش حذف شد و پیوندهای مالی به‌روز شدند");
            toast("warn", confirmDel.linkedInstallmentId
              ? "تراکنش حذف شد و پرداخت قسط دوباره در دسترس است."
              : confirmIsDebtSettlement && confirmDel.linkedDebtId
                ? "تسویه حذف شد؛ مبلغ از پرداخت‌شدهٔ بدهی/طلب کم شد."
                : "حذف شد — تا ۳۰ روز از سطل زباله قابل بازگردانی است.");
          }
        }}
        title="حذف تراکنش"
        desc={`آیا از حذف «${confirmDel?.note || confirmDel?.title}» مطمئن هستید؟${confirmDeleteWarnings ? ` ${confirmDeleteWarnings}` : ""} تا ۳۰ روز از سطل زباله فرصت بازگردانی دارید.`}
        yesLabel="بله، حذف شود"
      />
    </div>
  );
}
