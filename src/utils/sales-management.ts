import { GST_RATE_OPTIONS, normalizeGstPercent } from "./procurement-totals";

export const SALES_BUSINESS_NAME = "SHOBHIT SALES AGENCIES";
export const SALES_BUSINESS_LOGO = "/assets/aistudio/1796112331322_e32cb9ab.jpg";

export { GST_RATE_OPTIONS, normalizeGstPercent };

export type SalesRole = "admin" | "salesperson";

export type SalesPaymentMode = "Cash" | "UPI" | "Credit";
export type SalesPaymentStatus = "PAID" | "PARTIAL PAID" | "UNPAID";

export type CompanyGstSettings = {
  companyName: string;
  logoUrl: string;
  gstin: string;
  address: string;
  phone: string;
  stateName: string;
  defaultGstPercent: number;
  updatedAt: string;
};

export type SalespersonProfile = {
  id: string;
  code: string; // SP-01 .. SP-10
  name: string;
  hindiName: string;
  phone: string;
  username: string;
  isActive: boolean;
  hasPassword: boolean;
  createdAt: string;
};

export type SalesInvoiceLineItem = {
  id: string;
  itemId?: string | undefined;
  itemCode: string;
  itemName: string;
  size?: string | undefined;
  uom: string;
  quantity: number;
  rate: number;
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
};

export type SalesPaymentEntry = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  salespersonId: string;
  salespersonName: string;
  date: string;
  amount: number;
  mode: "Cash" | "UPI";
  reference: string;
  notes?: string | undefined;
  createdAt: string;
};

export type SalesManagementInvoice = {
  id: string;
  invoiceNumber: string;
  date: string;
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  customerId?: string | undefined;
  customerCode?: string | undefined;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  isCustomCustomer: boolean;
  companyName: string;
  companyLogoUrl: string;
  companyGstin: string;
  companyAddress: string;
  companyPhone: string;
  items: SalesInvoiceLineItem[];
  subtotal: number;
  gstAmount: number;
  grandTotal: number;
  paymentSaved: boolean;
  paymentMode: SalesPaymentMode;
  paymentStatus: SalesPaymentStatus;
  receivedAmount: number;
  pendingAmount: number;
  dueDate?: string | undefined;
  paymentReference?: string | undefined;
  notes?: string | undefined;
  createdAt: string;
  updatedAt: string;
};

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

export function formatMoneyInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(baseIso: string, days: number): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? new Date(`${baseIso}T12:00:00Z`) : new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function createDefaultCompanyGstSettings(): CompanyGstSettings {
  return {
    companyName: SALES_BUSINESS_NAME,
    logoUrl: SALES_BUSINESS_LOGO,
    gstin: "09AABCS1429B1Z5",
    address: "Industrial Area, Phase-II, Main Market",
    phone: "+91 98000 00000",
    stateName: "Uttar Pradesh (09)",
    defaultGstPercent: 18,
    updatedAt: new Date().toISOString(),
  };
}

export const DEFAULT_SALESPERSONS_SEED: ReadonlyArray<{
  id: string;
  code: string;
  name: string;
  hindiName: string;
  phone: string;
  username: string;
}> = [
  {
    id: "sp-01",
    code: "SP-01",
    name: "Rahul Sharma",
    hindiName: "राहुल शर्मा",
    phone: "9810100001",
    username: "sp01",
  },
  {
    id: "sp-02",
    code: "SP-02",
    name: "Amit Verma",
    hindiName: "अमित वर्मा",
    phone: "9810100002",
    username: "sp02",
  },
  {
    id: "sp-03",
    code: "SP-03",
    name: "Priya Gupta",
    hindiName: "प्रिया गुप्ता",
    phone: "9810100003",
    username: "sp03",
  },
  {
    id: "sp-04",
    code: "SP-04",
    name: "Suresh Yadav",
    hindiName: "सुरेश यादव",
    phone: "9810100004",
    username: "sp04",
  },
  {
    id: "sp-05",
    code: "SP-05",
    name: "Neha Singh",
    hindiName: "नेहा सिंह",
    phone: "9810100005",
    username: "sp05",
  },
  {
    id: "sp-06",
    code: "SP-06",
    name: "Vikram Patel",
    hindiName: "विक्रम पटेल",
    phone: "9810100006",
    username: "sp06",
  },
  {
    id: "sp-07",
    code: "SP-07",
    name: "Pooja Joshi",
    hindiName: "पूजा जोशी",
    phone: "9810100007",
    username: "sp07",
  },
  {
    id: "sp-08",
    code: "SP-08",
    name: "Deepak Kumar",
    hindiName: "दीपक कुमार",
    phone: "9810100008",
    username: "sp08",
  },
  {
    id: "sp-09",
    code: "SP-09",
    name: "Anjali Mehta",
    hindiName: "अंजलि मेहता",
    phone: "9810100009",
    username: "sp09",
  },
  {
    id: "sp-10",
    code: "SP-10",
    name: "Rohit Tiwari",
    hindiName: "रोहित तिवारी",
    phone: "9810100010",
    username: "sp10",
  },
];

export function createDefaultSalespersons(nowIso = new Date().toISOString()): SalespersonProfile[] {
  return DEFAULT_SALESPERSONS_SEED.map((sp) => ({
    id: sp.id,
    code: sp.code,
    name: sp.name,
    hindiName: sp.hindiName,
    phone: sp.phone,
    username: sp.username,
    isActive: true,
    hasPassword: false,
    createdAt: nowIso,
  }));
}

export function calculateSalesLineItem(input: {
  id: string;
  itemId?: string | undefined;
  itemCode: string;
  itemName: string;
  size?: string | undefined;
  uom: string;
  quantity: number;
  rate: number;
  gstPercent: number;
}): SalesInvoiceLineItem {
  const quantity = Math.max(0, roundQty(input.quantity));
  const rate = Math.max(0, roundMoney(input.rate));
  const gstPercent = normalizeGstPercent(input.gstPercent);
  const taxableAmount = roundMoney(quantity * rate);
  const gstAmount = roundMoney((taxableAmount * gstPercent) / 100);
  const lineTotal = roundMoney(taxableAmount + gstAmount);

  return {
    id: input.id,
    itemId: input.itemId,
    itemCode: input.itemCode.trim(),
    itemName: input.itemName.trim(),
    size: input.size?.trim() || undefined,
    uom: input.uom.trim() || "PCS",
    quantity,
    rate,
    gstPercent,
    taxableAmount,
    gstAmount,
    lineTotal,
  };
}

export function calculateInvoiceTotals(items: SalesInvoiceLineItem[]): {
  subtotal: number;
  gstAmount: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let gstAmount = 0;
  for (const item of items) {
    subtotal = roundMoney(subtotal + item.taxableAmount);
    gstAmount = roundMoney(gstAmount + item.gstAmount);
  }
  return {
    subtotal,
    gstAmount,
    grandTotal: roundMoney(subtotal + gstAmount),
  };
}

export function computeSalesPaymentStatus(
  grandTotal: number,
  receivedAmount: number,
): SalesPaymentStatus {
  const total = Math.max(0, roundMoney(grandTotal));
  const received = Math.max(0, roundMoney(receivedAmount));
  if (total === 0 || received >= total - 0.005) return "PAID";
  if (received > 0) return "PARTIAL PAID";
  return "UNPAID";
}

export function getNextSalesMgmtInvoiceNumber(
  invoices: ReadonlyArray<Pick<SalesManagementInvoice, "invoiceNumber">>,
): string {
  let maxNum = 0;
  for (const inv of invoices) {
    const match = inv.invoiceNumber.match(/SM-INV-(\d+)/i);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `SM-INV-${String(maxNum + 1).padStart(4, "0")}`;
}

export function filterInvoicesForRole(
  invoices: SalesManagementInvoice[],
  viewer: { role: SalesRole; salespersonId?: string | undefined },
): SalesManagementInvoice[] {
  if (viewer.role === "admin") return invoices;
  if (!viewer.salespersonId) return [];
  return invoices.filter((inv) => inv.salespersonId === viewer.salespersonId);
}

export function filterPaymentsForRole(
  payments: SalesPaymentEntry[],
  viewer: { role: SalesRole; salespersonId?: string | undefined },
): SalesPaymentEntry[] {
  if (viewer.role === "admin") return payments;
  if (!viewer.salespersonId) return [];
  return payments.filter((pay) => pay.salespersonId === viewer.salespersonId);
}

export function applyInitialPaymentToInvoice(params: {
  invoice: SalesManagementInvoice;
  option: "received" | "later";
  mode?: "Cash" | "UPI" | undefined;
  receivedAmount?: number | undefined;
  paymentReference?: string | undefined;
  dueDate?: string | undefined;
  paymentId: string;
  paymentDate?: string | undefined;
}):
  | {
      ok: true;
      invoice: SalesManagementInvoice;
      paymentEntry: SalesPaymentEntry | null;
    }
  | {
      ok: false;
      error: string;
    } {
  const { invoice, option } = params;
  const nowIso = new Date().toISOString();
  const payDate = params.paymentDate?.trim() || invoice.date || getTodayIso();

  if (option === "later") {
    const dueDate = params.dueDate?.trim() ?? "";
    if (!dueDate) {
      return { ok: false, error: "Please select a Due Date for Credit / Payment Later." };
    }
    const updated: SalesManagementInvoice = {
      ...invoice,
      paymentSaved: true,
      paymentMode: "Credit",
      paymentStatus: "UNPAID",
      receivedAmount: 0,
      pendingAmount: invoice.grandTotal,
      dueDate,
      paymentReference: params.paymentReference?.trim() || undefined,
      updatedAt: nowIso,
    };
    return { ok: true, invoice: updated, paymentEntry: null };
  }

  const mode = params.mode === "UPI" ? "UPI" : "Cash";
  const received = roundMoney(Number(params.receivedAmount ?? 0));
  if (!Number.isFinite(received) || received <= 0) {
    return {
      ok: false,
      error: "Please enter Received Amount greater than 0 (or choose Payment Later).",
    };
  }
  if (received > invoice.grandTotal + 0.01) {
    return {
      ok: false,
      error: `Received Amount cannot exceed Grand Total (${formatMoneyInr(invoice.grandTotal)}).`,
    };
  }

  const clampedReceived = Math.min(invoice.grandTotal, received);
  const pendingAmount = roundMoney(Math.max(0, invoice.grandTotal - clampedReceived));
  const status = computeSalesPaymentStatus(invoice.grandTotal, clampedReceived);

  if (status === "PARTIAL PAID" && params.dueDate !== undefined && params.dueDate.trim() === "") {
    // Due date optional for partial, allow auto +7 days or blank
  }

  const updated: SalesManagementInvoice = {
    ...invoice,
    paymentSaved: true,
    paymentMode: mode,
    paymentStatus: status,
    receivedAmount: clampedReceived,
    pendingAmount,
    dueDate: pendingAmount > 0 ? params.dueDate?.trim() || invoice.dueDate : undefined,
    paymentReference: params.paymentReference?.trim() || undefined,
    updatedAt: nowIso,
  };

  const paymentEntry: SalesPaymentEntry = {
    id: params.paymentId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    salespersonId: invoice.salespersonId,
    salespersonName: invoice.salespersonName,
    date: payDate,
    amount: clampedReceived,
    mode,
    reference: params.paymentReference?.trim() || `${mode} collection`,
    createdAt: nowIso,
  };

  return { ok: true, invoice: updated, paymentEntry };
}

export function collectDuePaymentOnInvoice(params: {
  invoice: SalesManagementInvoice;
  amount: number;
  mode: "Cash" | "UPI";
  reference?: string | undefined;
  date?: string | undefined;
  paymentId: string;
}):
  | {
      ok: true;
      invoice: SalesManagementInvoice;
      paymentEntry: SalesPaymentEntry;
    }
  | {
      ok: false;
      error: string;
    } {
  const { invoice } = params;
  const amount = roundMoney(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Payment amount must be greater than 0." };
  }
  if (invoice.pendingAmount <= 0) {
    return { ok: false, error: "This invoice is already fully paid." };
  }
  if (amount > invoice.pendingAmount + 0.01) {
    return {
      ok: false,
      error: `Amount cannot exceed remaining pending due (${formatMoneyInr(invoice.pendingAmount)}).`,
    };
  }

  const nowIso = new Date().toISOString();
  const nextReceived = roundMoney(
    Math.min(invoice.grandTotal, invoice.receivedAmount + Math.min(amount, invoice.pendingAmount)),
  );
  const nextPending = roundMoney(Math.max(0, invoice.grandTotal - nextReceived));
  const nextStatus = computeSalesPaymentStatus(invoice.grandTotal, nextReceived);
  const payDate = params.date?.trim() || getTodayIso();

  const updated: SalesManagementInvoice = {
    ...invoice,
    paymentSaved: true,
    paymentMode: params.mode,
    paymentStatus: nextStatus,
    receivedAmount: nextReceived,
    pendingAmount: nextPending,
    paymentReference: params.reference?.trim() || invoice.paymentReference,
    updatedAt: nowIso,
  };

  const paymentEntry: SalesPaymentEntry = {
    id: params.paymentId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    salespersonId: invoice.salespersonId,
    salespersonName: invoice.salespersonName,
    date: payDate,
    amount: roundMoney(Math.min(amount, invoice.pendingAmount)),
    mode: params.mode,
    reference: params.reference?.trim() || `${params.mode} due collection`,
    createdAt: nowIso,
  };

  return { ok: true, invoice: updated, paymentEntry };
}

export type SalespersonMetricsSummary = {
  todaysSales: number;
  totalSales: number;
  totalCashReceived: number;
  totalUpiReceived: number;
  pendingPayments: number;
  totalInvoices: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
};

export function computeSalesMetrics(
  invoices: SalesManagementInvoice[],
  payments: SalesPaymentEntry[],
  today = getTodayIso(),
): SalespersonMetricsSummary {
  let todaysSales = 0;
  let totalSales = 0;
  let pendingPayments = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const inv of invoices) {
    totalSales = roundMoney(totalSales + inv.grandTotal);
    if (inv.date === today) {
      todaysSales = roundMoney(todaysSales + inv.grandTotal);
    }
    pendingPayments = roundMoney(pendingPayments + inv.pendingAmount);
    if (inv.paymentStatus === "PAID") paidCount += 1;
    else if (inv.paymentStatus === "PARTIAL PAID") partialCount += 1;
    else unpaidCount += 1;
  }

  let totalCashReceived = 0;
  let totalUpiReceived = 0;
  for (const pay of payments) {
    if (pay.mode === "Cash") totalCashReceived = roundMoney(totalCashReceived + pay.amount);
    else if (pay.mode === "UPI") totalUpiReceived = roundMoney(totalUpiReceived + pay.amount);
  }

  return {
    todaysSales,
    totalSales,
    totalCashReceived,
    totalUpiReceived,
    pendingPayments,
    totalInvoices: invoices.length,
    paidCount,
    partialCount,
    unpaidCount,
  };
}

export type AdminSalespersonRow = {
  salesperson: SalespersonProfile;
  todaysSales: number;
  totalSales: number;
  cashCollection: number;
  upiCollection: number;
  pendingAmount: number;
  invoiceCount: number;
};

export function computeAdminSalespersonBreakdown(
  salespersons: SalespersonProfile[],
  invoices: SalesManagementInvoice[],
  payments: SalesPaymentEntry[],
  today = getTodayIso(),
): AdminSalespersonRow[] {
  return salespersons.map((sp) => {
    const spInvoices = invoices.filter((inv) => inv.salespersonId === sp.id);
    const spPayments = payments.filter((pay) => pay.salespersonId === sp.id);
    const metrics = computeSalesMetrics(spInvoices, spPayments, today);
    return {
      salesperson: sp,
      todaysSales: metrics.todaysSales,
      totalSales: metrics.totalSales,
      cashCollection: metrics.totalCashReceived,
      upiCollection: metrics.totalUpiReceived,
      pendingAmount: metrics.pendingPayments,
      invoiceCount: metrics.totalInvoices,
    };
  });
}

export type SalesDailyReportRow = {
  date: string;
  invoiceCount: number;
  totalSales: number;
  cashReceived: number;
  upiReceived: number;
  pendingAmount: number;
};

export function buildDailySalesReport(
  invoices: SalesManagementInvoice[],
  payments: SalesPaymentEntry[],
  fromDate?: string,
  toDate?: string,
): SalesDailyReportRow[] {
  const map = new Map<string, SalesDailyReportRow>();
  const ensure = (date: string) => {
    const existing = map.get(date);
    if (existing) return existing;
    const row: SalesDailyReportRow = {
      date,
      invoiceCount: 0,
      totalSales: 0,
      cashReceived: 0,
      upiReceived: 0,
      pendingAmount: 0,
    };
    map.set(date, row);
    return row;
  };

  for (const inv of invoices) {
    if (fromDate && inv.date < fromDate) continue;
    if (toDate && inv.date > toDate) continue;
    const row = ensure(inv.date);
    row.invoiceCount += 1;
    row.totalSales = roundMoney(row.totalSales + inv.grandTotal);
    row.pendingAmount = roundMoney(row.pendingAmount + inv.pendingAmount);
  }

  for (const pay of payments) {
    if (fromDate && pay.date < fromDate) continue;
    if (toDate && pay.date > toDate) continue;
    const row = ensure(pay.date);
    if (pay.mode === "Cash") row.cashReceived = roundMoney(row.cashReceived + pay.amount);
    else row.upiReceived = roundMoney(row.upiReceived + pay.amount);
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export type SalesMonthlyReportRow = {
  month: string; // YYYY-MM
  invoiceCount: number;
  totalSales: number;
  cashReceived: number;
  upiReceived: number;
  pendingAmount: number;
};

export function buildMonthlySalesReport(
  invoices: SalesManagementInvoice[],
  payments: SalesPaymentEntry[],
  fromDate?: string,
  toDate?: string,
): SalesMonthlyReportRow[] {
  const daily = buildDailySalesReport(invoices, payments, fromDate, toDate);
  const map = new Map<string, SalesMonthlyReportRow>();

  for (const day of daily) {
    const month = day.date.slice(0, 7);
    const existing = map.get(month) ?? {
      month,
      invoiceCount: 0,
      totalSales: 0,
      cashReceived: 0,
      upiReceived: 0,
      pendingAmount: 0,
    };
    existing.invoiceCount += day.invoiceCount;
    existing.totalSales = roundMoney(existing.totalSales + day.totalSales);
    existing.cashReceived = roundMoney(existing.cashReceived + day.cashReceived);
    existing.upiReceived = roundMoney(existing.upiReceived + day.upiReceived);
    existing.pendingAmount = roundMoney(existing.pendingAmount + day.pendingAmount);
    map.set(month, existing);
  }

  return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
}

export function buildSalesCsv(
  headers: string[],
  rows: Array<Array<string | number | undefined>>,
): string {
  const esc = (val: string | number | undefined) => {
    const text = String(val ?? "");
    if (/[",\n\r]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`;
    }
    return text;
  };
  return [headers.map(esc).join(","), ...rows.map((row) => row.map(esc).join(","))].join("\n");
}
