import type { getReferences } from "../../lib/data";
import { faNum } from "../../lib/utils";

export function referenceSummary(refs: ReturnType<typeof getReferences>) {
  return [
    refs.transactions ? `${faNum(refs.transactions)} تراکنش` : "",
    refs.transfers ? `${faNum(refs.transfers)} انتقال` : "",
    refs.installments ? `${faNum(refs.installments)} قسط` : "",
    refs.recurring ? `${faNum(refs.recurring)} مورد دوره‌ای` : "",
    refs.budgets ? `${faNum(refs.budgets)} بودجه` : "",
  ].filter(Boolean).join("، ");
}
