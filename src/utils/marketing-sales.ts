export type StockAllocationRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  itemCode: string;
  itemName: string;
  issuedQty: number;
  remainingQty: number;
  date: string;
};

export type MarketingInvoiceItem = {
  id: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  rate: number;
  rowTotal: number;
};

export type MarketingInvoiceRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  invoiceNumber: string;
  partyName: string;
  phone: string;
  address: string;
  items: MarketingInvoiceItem[];
  grandTotal: number;
  createdAt: string;
};

export type MarketingPaymentRecord = {
  id: string;
  invoiceId: string;
  employeeId: string;
  amount: number;
  paymentMode: "Cash" | "UPI" | "Bank";
  remarks: string;
  date: string;
};

const STOCK_ALLOCATIONS_KEY = "ssa_marketing_sales_stock_allocations_v1";
const INVOICES_KEY = "ssa_marketing_sales_invoices_v1";
const PAYMENTS_KEY = "ssa_marketing_sales_payments_v1";

export function loadStoredStockAllocations(): StockAllocationRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STOCK_ALLOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockAllocationRecord[]) : [];
  } catch {
    return [];
  }
}

export function persistStockAllocations(records: StockAllocationRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STOCK_ALLOCATIONS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota
  }
}

export function loadStoredMarketingInvoices(): MarketingInvoiceRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(INVOICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarketingInvoiceRecord[]) : [];
  } catch {
    return [];
  }
}

export function persistMarketingInvoices(records: MarketingInvoiceRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INVOICES_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota
  }
}

export function loadStoredMarketingPayments(): MarketingPaymentRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PAYMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarketingPaymentRecord[]) : [];
  } catch {
    return [];
  }
}

export function persistMarketingPayments(records: MarketingPaymentRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PAYMENTS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota
  }
}

export function wipeAllErpData() {
  if (typeof window === "undefined") return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && (key.startsWith("ssa_") || key.includes("erp") || key.includes("marketing"))) {
      keysToRemove.push(key);
    }
  }
  for (const k of keysToRemove) {
    window.localStorage.removeItem(k);
  }
  // Clear known storage keys explicitly
  window.localStorage.removeItem("ssa_erp_sale_orders_v1");
  window.localStorage.removeItem("ssa_erp_party_phones_v1");
  window.localStorage.removeItem("ssa_erp_direct_payments_v1");
  window.localStorage.removeItem("ssa_erp_reminder_tasks_v1");
  window.localStorage.removeItem("ssa_erp_debit_credit_notes_v1");
  window.localStorage.removeItem("ssa_erp_tally_sync_state_v1");
  window.localStorage.removeItem("ssa_private_cash_inventory_v1");
  window.localStorage.removeItem("ssa_marketing_sales_stock_allocations_v1");
  window.localStorage.removeItem("ssa_marketing_sales_invoices_v1");
  window.localStorage.removeItem("ssa_marketing_sales_payments_v1");
  window.localStorage.removeItem("ssa_po_wip_draft_v1");
  window.localStorage.removeItem("ssa_erp_users_v1");
}
