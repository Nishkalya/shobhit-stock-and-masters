import { randomUUID } from "node:crypto";
import {
  authorizeAdmin,
  getSupabaseEnvInfo,
  isMissingTableErr,
  readAllSalespersonsInternal,
  untypedSupabase,
  verifySignedToken,
} from "./salesperson-auth.server";
import {
  getNextInvoiceNumber,
  getNextPaymentNumber,
  validateInvoiceDraft,
  validatePaymentDraft,
} from "./salesperson-invoices";
import { roundMoney } from "./salesperson-stock";
import type {
  InvoiceFormInput,
  PaymentFormInput,
  SalespersonInvoice,
  SalespersonInvoiceItem,
  SalespersonPayment,
  SalespersonStockBalance,
  SalespersonStockLedgerEntry,
} from "./salesperson-types";

type InvoiceMemoryStore = {
  invoices: SalespersonInvoice[];
  payments: SalespersonPayment[];
};

const INVOICE_MEM_KEY = "__ssaSalespersonInvoicesStore";

function getInvoiceMemoryStore(): InvoiceMemoryStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[INVOICE_MEM_KEY]) {
    g[INVOICE_MEM_KEY] = {
      invoices: [],
      payments: [],
    } satisfies InvoiceMemoryStore;
  }
  return g[INVOICE_MEM_KEY] as InvoiceMemoryStore;
}

export function resetInvoiceMemoryStoreForTests() {
  const g = globalThis as Record<string, unknown>;
  delete g[INVOICE_MEM_KEY];
}

export async function checkCloudInvoiceTablesAvailable(): Promise<boolean> {
  const { configured } = getSupabaseEnvInfo();
  if (!configured) return false;
  try {
    const checks = await Promise.all([
      untypedSupabase.from("salesperson_invoices").select("id").limit(1),
      untypedSupabase.from("salesperson_invoice_items").select("id").limit(1),
      untypedSupabase.from("salesperson_payments").select("id").limit(1),
    ]);
    for (const res of checks) {
      if (res.error) {
        if (isMissingTableErr(res.error)) return false;
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function mapSupabaseInvoiceRow(
  row: Record<string, unknown>,
  itemsByInvoiceId: Map<string, SalespersonInvoiceItem[]>,
): SalespersonInvoice {
  const id = String(row["id"] ?? "");
  const grandTotal = Number(row["grand_total"] ?? 0);
  const receivedAmount = Number(row["received_amount"] ?? 0);
  const balanceDue = Number(row["balance_due"] ?? grandTotal - receivedAmount);
  const st = String(row["status"] ?? "Unpaid");
  const status = st === "Paid" || st === "Partial" || st === "Unpaid" ? st : "Unpaid";
  const pm = String(row["payment_mode"] ?? "Cash");

  return {
    id,
    invoiceNumber: String(row["invoice_number"] ?? ""),
    salespersonId: String(row["salesperson_id"] ?? ""),
    salespersonCode: String(row["salesperson_code"] ?? ""),
    salespersonName: String(row["salesperson_name"] ?? ""),
    customerName: String(row["customer_name"] ?? ""),
    customerPhone: String(row["customer_phone"] ?? ""),
    customerAddress: String(row["customer_address"] ?? ""),
    invoiceDate: String(row["invoice_date"] ?? ""),
    subtotal: Number(row["subtotal"] ?? 0),
    taxAmount: Number(row["tax_amount"] ?? 0),
    grandTotal,
    receivedAmount,
    balanceDue: roundMoney(balanceDue),
    paymentMode: pm === "UPI" || pm === "Bank Transfer" || pm === "Credit" ? pm : "Cash",
    status,
    notes: String(row["notes"] ?? ""),
    createdAt: String(row["created_at"] ?? ""),
    items: itemsByInvoiceId.get(id) ?? [],
  };
}

function mapSupabasePaymentRow(row: Record<string, unknown>): SalespersonPayment {
  const pm = String(row["payment_mode"] ?? "Cash");
  return {
    id: String(row["id"] ?? ""),
    paymentNumber: String(row["payment_number"] ?? ""),
    invoiceId: String(row["invoice_id"] ?? ""),
    invoiceNumber: String(row["invoice_number"] ?? ""),
    salespersonId: String(row["salesperson_id"] ?? ""),
    salespersonCode: String(row["salesperson_code"] ?? ""),
    salespersonName: String(row["salesperson_name"] ?? ""),
    customerName: String(row["customer_name"] ?? ""),
    amount: Number(row["amount"] ?? 0),
    paymentMode: pm === "UPI" || pm === "Bank Transfer" || pm === "Credit" ? pm : "Cash",
    referenceNumber: String(row["reference_number"] ?? ""),
    paymentDate: String(row["payment_date"] ?? ""),
    notes: String(row["notes"] ?? ""),
    createdAt: String(row["created_at"] ?? ""),
  };
}

export async function getSalespersonInvoicesAndPaymentsServer(token: string): Promise<{
  ok: boolean;
  error?: string;
  invoices: SalespersonInvoice[];
  payments: SalespersonPayment[];
  cloudTablesReady: boolean;
}> {
  const session = verifySignedToken(token);
  if (!session) {
    return {
      ok: false,
      error: "Unauthorized or session expired.",
      invoices: [],
      payments: [],
      cloudTablesReady: false,
    };
  }

  const cloudReady = await checkCloudInvoiceTablesAvailable();
  if (cloudReady) {
    try {
      let invQuery = untypedSupabase
        .from("salesperson_invoices")
        .select("*")
        .order("created_at", { ascending: false });
      let payQuery = untypedSupabase
        .from("salesperson_payments")
        .select("*")
        .order("created_at", { ascending: false });

      if (session.role === "salesperson" && session.salespersonId) {
        invQuery = invQuery.eq("salesperson_id", session.salespersonId);
        payQuery = payQuery.eq("salesperson_id", session.salespersonId);
      }

      const [invRes, payRes, itemsRes] = await Promise.all([
        invQuery,
        payQuery,
        untypedSupabase.from("salesperson_invoice_items").select("*"),
      ]);

      if (invRes.error || payRes.error || itemsRes.error) {
        throw new Error("Failed to query invoices from Cloud.");
      }

      const itemsMap = new Map<string, SalespersonInvoiceItem[]>();
      for (const itemRow of (itemsRes.data ?? []) as Record<string, unknown>[]) {
        const invId = String(itemRow["invoice_id"] ?? "");
        const list = itemsMap.get(invId) ?? [];
        list.push({
          id: String(itemRow["id"] ?? ""),
          invoiceId: invId,
          itemCode: String(itemRow["item_code"] ?? ""),
          itemName: String(itemRow["item_name"] ?? ""),
          uom: String(itemRow["uom"] ?? "PCS"),
          qty: Number(itemRow["qty"] ?? 0),
          rate: Number(itemRow["rate"] ?? 0),
          amount: Number(itemRow["amount"] ?? 0),
        });
        itemsMap.set(invId, list);
      }

      const invoices = ((invRes.data ?? []) as Record<string, unknown>[]).map((r) =>
        mapSupabaseInvoiceRow(r, itemsMap),
      );
      const payments = ((payRes.data ?? []) as Record<string, unknown>[]).map(
        mapSupabasePaymentRow,
      );

      return { ok: true, invoices, payments, cloudTablesReady: true };
    } catch {
      // fallback to memory
    }
  }

  // Memory fallback
  const mem = getInvoiceMemoryStore();
  let invoices = mem.invoices;
  let payments = mem.payments;
  if (session.role === "salesperson" && session.salespersonId) {
    invoices = invoices.filter((i) => i.salespersonId === session.salespersonId);
    payments = payments.filter((p) => p.salespersonId === session.salespersonId);
  }

  return { ok: true, invoices, payments, cloudTablesReady: false };
}

export async function createSalespersonInvoiceServer(
  token: string,
  input: InvoiceFormInput,
): Promise<{ ok: boolean; error?: string; invoice?: SalespersonInvoice }> {
  const session = verifySignedToken(token);
  if (!session) {
    return { ok: false, error: "Unauthorized or session expired." };
  }

  const salespersonId = session.role === "salesperson" ? session.salespersonId : undefined;
  if (!salespersonId) {
    return { ok: false, error: "Only salespersons can create selling invoices from their portal." };
  }

  const { rows: salespersons } = await readAllSalespersonsInternal();
  const sp = salespersons.find((s) => s.id === salespersonId);
  if (!sp) {
    return { ok: false, error: "Salesperson record not found." };
  }

  // Fetch current stock balances for salesperson
  const { getSalespersonOwnStockServer, deductSalespersonStockForSaleServer } =
    await import("./salesperson-stock.server");
  const stockData = await getSalespersonOwnStockServer(sp.id);
  const balances = stockData.balances;

  const validation = validateInvoiceDraft(input, balances, sp.status);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const cloudReady = await checkCloudInvoiceTablesAvailable();
  const now = new Date().toISOString();

  // Get existing invoices for number generation
  const existingRes = await getSalespersonInvoicesAndPaymentsServer(token);
  const invoiceNumber = getNextInvoiceNumber(existingRes.invoices);

  let subtotal = 0;
  const invoiceItems: SalespersonInvoiceItem[] = [];
  const invoiceId = randomUUID();

  for (const line of input.items) {
    const qty = Number(line.qty);
    const rate = Number(line.rate);
    const amount = roundMoney(qty * rate);
    subtotal += amount;
    invoiceItems.push({
      id: randomUUID(),
      invoiceId,
      itemCode: line.itemCode.trim(),
      itemName: line.itemName.trim() || line.itemCode.trim(),
      uom: line.uom.trim() || "PCS",
      qty,
      rate,
      amount,
    });
  }

  const grandTotal = roundMoney(subtotal);
  const initialPayment = roundMoney(Math.min(grandTotal, Math.max(0, input.initialPayment)));
  const balanceDue = roundMoney(grandTotal - initialPayment);
  const status = balanceDue <= 0 ? "Paid" : initialPayment > 0 ? "Partial" : "Unpaid";

  const newInvoice: SalespersonInvoice = {
    id: invoiceId,
    invoiceNumber,
    salespersonId: sp.id,
    salespersonCode: sp.code,
    salespersonName: sp.name,
    customerName: input.customerName.trim(),
    customerPhone: (input.customerPhone ?? "").trim(),
    customerAddress: (input.customerAddress ?? "").trim(),
    invoiceDate: input.invoiceDate.trim() || new Date().toISOString().slice(0, 10),
    subtotal: roundMoney(subtotal),
    taxAmount: 0,
    grandTotal,
    receivedAmount: initialPayment,
    balanceDue,
    paymentMode: input.paymentMode,
    status,
    notes: (input.notes ?? "").trim(),
    createdAt: now,
    items: invoiceItems,
  };

  let newPayment: SalespersonPayment | undefined;
  if (initialPayment > 0) {
    const payNum = getNextPaymentNumber(existingRes.payments);
    newPayment = {
      id: randomUUID(),
      paymentNumber: payNum,
      invoiceId,
      invoiceNumber,
      salespersonId: sp.id,
      salespersonCode: sp.code,
      salespersonName: sp.name,
      customerName: newInvoice.customerName,
      amount: initialPayment,
      paymentMode: input.paymentMode,
      referenceNumber: "Initial Payment",
      paymentDate: newInvoice.invoiceDate,
      notes: "Auto-recorded on invoice creation",
      createdAt: now,
    };
  }

  // Deduct salesperson stock and record ledger Sold movements
  const deductResult = await deductSalespersonStockForSaleServer({
    salespersonId: sp.id,
    salespersonCode: sp.code,
    salespersonName: sp.name,
    invoiceNumber,
    invoiceDate: newInvoice.invoiceDate,
    items: invoiceItems.map((it) => ({
      itemCode: it.itemCode,
      itemName: it.itemName,
      qty: it.qty,
      rate: it.rate,
    })),
  });

  if (!deductResult.ok) {
    return { ok: false, error: deductResult.error };
  }

  if (cloudReady) {
    try {
      const invRow = {
        id: newInvoice.id,
        invoice_number: newInvoice.invoiceNumber,
        salesperson_id: newInvoice.salespersonId,
        salesperson_code: newInvoice.salespersonCode,
        salesperson_name: newInvoice.salespersonName,
        customer_name: newInvoice.customerName,
        customer_phone: newInvoice.customerPhone,
        customer_address: newInvoice.customerAddress,
        invoice_date: newInvoice.invoiceDate,
        subtotal: newInvoice.subtotal,
        tax_amount: newInvoice.taxAmount,
        grand_total: newInvoice.grandTotal,
        received_amount: newInvoice.receivedAmount,
        balance_due: newInvoice.balanceDue,
        payment_mode: newInvoice.paymentMode,
        status: newInvoice.status,
        notes: newInvoice.notes,
        created_at: newInvoice.createdAt,
      };

      const itemRows = invoiceItems.map((it) => ({
        id: it.id,
        invoice_id: it.invoiceId,
        item_code: it.itemCode,
        item_name: it.itemName,
        uom: it.uom,
        qty: it.qty,
        rate: it.rate,
        amount: it.amount,
      }));

      const { error: invErr } = await untypedSupabase.from("salesperson_invoices").insert(invRow);
      if (invErr) throw invErr;

      const { error: itemsErr } = await untypedSupabase
        .from("salesperson_invoice_items")
        .insert(itemRows);
      if (itemsErr) throw itemsErr;

      if (newPayment) {
        const payRow = {
          id: newPayment.id,
          payment_number: newPayment.paymentNumber,
          invoice_id: newPayment.invoiceId,
          invoice_number: newPayment.invoiceNumber,
          salesperson_id: newPayment.salespersonId,
          salesperson_code: newPayment.salespersonCode,
          salesperson_name: newPayment.salespersonName,
          customer_name: newPayment.customerName,
          amount: newPayment.amount,
          payment_mode: newPayment.paymentMode,
          reference_number: newPayment.referenceNumber,
          payment_date: newPayment.paymentDate,
          notes: newPayment.notes,
          created_at: newPayment.createdAt,
        };
        await untypedSupabase.from("salesperson_payments").insert(payRow);
      }

      return { ok: true, invoice: newInvoice };
    } catch {
      // fallback to memory storage
    }
  }

  const mem = getInvoiceMemoryStore();
  mem.invoices.unshift(newInvoice);
  if (newPayment) {
    mem.payments.unshift(newPayment);
  }

  return { ok: true, invoice: newInvoice };
}

export async function createSalespersonPaymentServer(
  token: string,
  input: PaymentFormInput,
): Promise<{ ok: boolean; error?: string; payment?: SalespersonPayment }> {
  const session = verifySignedToken(token);
  if (!session) {
    return { ok: false, error: "Unauthorized or session expired." };
  }

  const invRes = await getSalespersonInvoicesAndPaymentsServer(token);
  const invoice = invRes.invoices.find((i) => i.id === input.invoiceId);
  if (!invoice) {
    return { ok: false, error: "Target invoice not found." };
  }

  if (session.role === "salesperson" && invoice.salespersonId !== session.salespersonId) {
    return {
      ok: false,
      error: "Unauthorized to record payment for another salesperson's invoice.",
    };
  }

  const validation = validatePaymentDraft(input, invoice);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const cloudReady = await checkCloudInvoiceTablesAvailable();
  const now = new Date().toISOString();
  const paymentNumber = getNextPaymentNumber(invRes.payments);

  const amount = roundMoney(input.amount);
  const newPayment: SalespersonPayment = {
    id: randomUUID(),
    paymentNumber,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    salespersonId: invoice.salespersonId,
    salespersonCode: invoice.salespersonCode,
    salespersonName: invoice.salespersonName,
    customerName: invoice.customerName,
    amount,
    paymentMode: input.paymentMode,
    referenceNumber: (input.referenceNumber ?? "").trim(),
    paymentDate: (input.paymentDate ?? "").trim() || now.slice(0, 10),
    notes: (input.notes ?? "").trim(),
    createdAt: now,
  };

  const updatedReceived = roundMoney(invoice.receivedAmount + amount);
  const updatedBalance = roundMoney(invoice.grandTotal - updatedReceived);
  const updatedStatus = updatedBalance <= 0 ? "Paid" : updatedReceived > 0 ? "Partial" : "Unpaid";

  if (cloudReady) {
    try {
      const payRow = {
        id: newPayment.id,
        payment_number: newPayment.paymentNumber,
        invoice_id: newPayment.invoiceId,
        invoice_number: newPayment.invoiceNumber,
        salesperson_id: newPayment.salespersonId,
        salesperson_code: newPayment.salespersonCode,
        salesperson_name: newPayment.salespersonName,
        customer_name: newPayment.customerName,
        amount: newPayment.amount,
        payment_mode: newPayment.paymentMode,
        reference_number: newPayment.referenceNumber,
        payment_date: newPayment.paymentDate,
        notes: newPayment.notes,
        created_at: newPayment.createdAt,
      };

      const { error: payErr } = await untypedSupabase.from("salesperson_payments").insert(payRow);
      if (payErr) throw payErr;

      const { error: invErr } = await untypedSupabase
        .from("salesperson_invoices")
        .update({
          received_amount: updatedReceived,
          balance_due: updatedBalance,
          status: updatedStatus,
        })
        .eq("id", invoice.id);
      if (invErr) throw invErr;

      return { ok: true, payment: newPayment };
    } catch {
      // fallback to memory
    }
  }

  const mem = getInvoiceMemoryStore();
  mem.payments.unshift(newPayment);
  const targetInv = mem.invoices.find((i) => i.id === invoice.id);
  if (targetInv) {
    targetInv.receivedAmount = updatedReceived;
    targetInv.balanceDue = updatedBalance;
    targetInv.status = updatedStatus;
  }

  return { ok: true, payment: newPayment };
}
