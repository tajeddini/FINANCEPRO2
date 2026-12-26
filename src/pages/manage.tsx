/* ---------- صفحهٔ مدیریت ---------- */
import { useEffect, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { clearData, sampleFill, useStore } from "../lib/data";
import { Confirm, useToast } from "../ui";
import AccountsTab from "./manage/accounts-tab";
import BudgetsTab from "./manage/budgets-tab";
import CategoriesTab from "./manage/categories-tab";
import GoalsTab from "./manage/goals-tab";
import MethodsTab from "./manage/methods-tab";
import QuickTemplatesTab from "./manage/templates-tab";
import RecurringTab from "./manage/recurring-tab";
import SmsTab from "./manage/sms-tab";
import SubscriptionsTab from "./manage/subscriptions-tab";
import TagsTab from "./manage/tags-tab";
import VaultTab from "./manage/vault-tab";

export default function ManagePage({ orphanReassignRequest = 0 }: { orphanReassignRequest?: number }) {
  const { mutate } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState("accounts");
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSample, setConfirmSample] = useState(false);
  useEffect(() => {
    if (orphanReassignRequest) setTab("accounts");
  }, [orphanReassignRequest]);

  const tabs = [
    ["accounts", "حساب‌ها"], ["categories", "دسته‌ها"], ["tags", "برچسب‌ها"], ["budgets", "بودجه‌ها"],
    ["goals", "اهداف"], ["recurring", "دوره‌ای"], ["subscriptions", "اشتراک‌ها"], ["methods", "روش پرداخت"],
    ["templates", "تراکنش‌های پرکاربرد"], ["vault", "اطلاعات ضروری"], ["sms", "پیامک‌ها"],
  ] as const;

  return (
    <div className="grid gap-5 min-w-0 w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <h1 className="font-display text-3xl md:text-4xl">مدیریت</h1>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmSample(true)}>
            <Upload className="w-4 h-4" /> دادهٔ نمونه
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => setConfirmClear(true)}>
            <Trash2 className="w-4 h-4" /> پاک‌سازی داده‌ها
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rise-in" style={{ ["--d" as string]: "40ms" }}>
        {tabs.map(([k, l]) => (
          <button key={k} className={`chip ${tab === k ? "chip-on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "accounts" && <AccountsTab orphanReassignRequest={orphanReassignRequest} />}
      {tab === "categories" && <CategoriesTab />}
      {tab === "tags" && <TagsTab />}
      {tab === "budgets" && <BudgetsTab />}
      {tab === "goals" && <GoalsTab />}
      {tab === "recurring" && <RecurringTab />}
      {tab === "subscriptions" && <SubscriptionsTab />}
      {tab === "methods" && <MethodsTab />}
      {tab === "sms" && <SmsTab />}
      {tab === "templates" && <QuickTemplatesTab />}
      {tab === "vault" && <VaultTab />}

      <Confirm
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onYes={() => {
          mutate((d) => clearData(d), "همهٔ داده‌ها پاک‌سازی شد");
          toast("ok", "همهٔ تراکنش‌ها و داده‌ها پاک شد — ساختار (دسته‌ها، حساب‌ها، برچسب‌ها) حفظ شده.");
        }}
        title="پاک‌سازی همهٔ داده‌ها"
        desc="همهٔ تراکنش‌ها، بدهی‌ها، اقساط، بودجه‌ها، اهداف، قرارها و یادداشت‌ها حذف می‌شوند. ساختار (حساب‌ها، دسته‌ها، برچسب‌ها) حفظ می‌شود. این کار قابل بازگشت نیست. مطمئن هستید؟"
        yesLabel="بله، همه پاک شود"
      />
      <Confirm
        open={confirmSample}
        onClose={() => setConfirmSample(false)}
        onYes={() => {
          mutate((d) => sampleFill(d), "دادهٔ نمونه اضافه شد");
          toast("ok", "دادهٔ نمونه اضافه شد.");
        }}
        title="افزودن دادهٔ نمونه"
        desc="چند ماه تراکنش، بدهی، بودجه، هدف، قرار و یادداشت نمونه اضافه می‌شود تا برنامه را پر ببینید. مطمئن هستید؟"
        yesLabel="بله، اضافه شود"
      />
    </div>
  );
}
