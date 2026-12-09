import { supabase } from "@/integrations/supabase/client";
import {
  createEmptyPrivateState,
  roundMoney,
  roundQty,
  type PrivateCashTransaction,
  type PrivateCustomer,
  type PrivateInvoice,
  type PrivateItem,
  type PrivateLineItem,
  type PrivateModuleState,
  type PrivatePurchase,
  type PrivateSale,
  type PrivateStockMovement,
  type PrivateSupplier,
} from "./private-cash-inventory";

const LOCAL_STORAGE_KEY = "ssa_private_cash_inventory_v1";

export const PRIVATE_TABLES = [
  "private_customers",
  "private_suppliers",
  "private_items",
  "private_purchases",
  "private_sales",
  "private_cash_transactions",
  "private_stock_movements",
  "private_invoices",
  "private_settings",
] as const;

export const PRIVATE_CASH_INVENTORY_SQL = `create extension if not exists pgcrypto;

create table if not exists public.private_customers (
  id text primary key,
  customer_name text not null,
  phone_number text not null default '',
  address text not null default '',
  created_at text not null
);

create table if not exists public.private_suppliers (
  id text primary key,
  supplier_name text not null,
  phone_number text not null default '',
  address text not null default '',
  created_at text not null
);

create table if not exists public.private_items (
  id text primary key,
  item_name text not null,
  item_code text not null,
  unit text not null default 'PCS',
  purchase_rate numeric not null default 0,
  sale_rate numeric not null default 0,
  opening_stock numeric not null default 0,
  created_at text not null
);

create table if not exists public.private_purchases (
  id text primary key,
  purchase_number text not null,
  supplier_id text not null,
  supplier_name text not null,
  date text not null,
  items jsonb not null default '[]'::jsonb,
  total_amount numeric not null default 0,
  payment_mode text not null,
  paid_amount numeric not null default 0,
  balance_due numeric not null default 0,
  payment_status text not null,
  notes text,
  created_at text not null
);

create table if not exists public.private_sales (
  id text primary key,
  sale_number text not null,
  invoice_id text not null,
  invoice_number text not null,
  customer_id text not null,
  customer_name text not null,
  customer_phone text not null default '',
  customer_address text not null default '',
  date text not null,
  items jsonb not null default '[]'::jsonb,
  grand_total numeric not null default 0,
  payment_mode text not null,
  received_amount numeric not null default 0,
  balance_due numeric not null default 0,
  payment_status text not null,
  notes text,
  created_at text not null
);

create table if not exists public.private_cash_transactions (
  id text primary key,
  date text not null,
  direction text not null,
  description text not null,
  amount numeric not null default 0,
  payment_mode text not null,
  source_type text not null,
  source_id text,
  created_at text not null
);

create table if not exists public.private_stock_movements (
  id text primary key,
  item_id text not null,
  item_code text not null,
  item_name text not null,
  unit text not null default 'PCS',
  direction text not null,
  quantity numeric not null default 0,
  date text not null,
  reference text not null default '',
  created_at text not null
);

create table if not exists public.private_invoices (
  id text primary key,
  invoice_number text not null,
  sale_id text not null,
  date text not null,
  business_name text not null,
  business_logo_url text not null default '',
  customer_id text not null,
  customer_name text not null,
  customer_phone text not null default '',
  customer_address text not null default '',
  items jsonb not null default '[]'::jsonb,
  grand_total numeric not null default 0,
  payment_mode text not null,
  received_amount numeric not null default 0,
  balance_due numeric not null default 0,
  status text not null,
  notes text,
  created_at text not null
);

create table if not exists public.private_settings (
  id text primary key,
  opening_cash_balance numeric not null default 0,
  updated_at text not null
);

create index if not exists idx_private_items_code on public.private_items (item_code);
create index if not exists idx_private_purchases_date on public.private_purchases (date);
create index if not exists idx_private_sales_date on public.private_sales (date);
create index if not exists idx_private_cash_date on public.private_cash_transactions (date);
create index if not exists idx_private_stock_item on public.private_stock_movements (item_id);
create index if not exists idx_private_invoices_num on public.private_invoices (invoice_number);

alter table public.private_customers enable row level security;
alter table public.private_suppliers enable row level security;
alter table public.private_items enable row level security;
alter table public.private_purchases enable row level security;
alter table public.private_sales enable row level security;
alter table public.private_cash_transactions enable row level security;
alter table public.private_stock_movements enable row level security;
alter table public.private_invoices enable row level security;
alter table public.private_settings enable row level security;

drop policy if exists "private_customers_open_access" on public.private_customers;
create policy "private_customers_open_access" on public.private_customers for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_suppliers_open_access" on public.private_suppliers;
create policy "private_suppliers_open_access" on public.private_suppliers for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_items_open_access" on public.private_items;
create policy "private_items_open_access" on public.private_items for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_purchases_open_access" on public.private_purchases;
create policy "private_purchases_open_access" on public.private_purchases for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_sales_open_access" on public.private_sales;
create policy "private_sales_open_access" on public.private_sales for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_cash_open_access" on public.private_cash_transactions;
create policy "private_cash_open_access" on public.private_cash_transactions for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_stock_open_access" on public.private_stock_movements;
create policy "private_stock_open_access" on public.private_stock_movements for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_invoices_open_access" on public.private_invoices;
create policy "private_invoices_open_access" on public.private_invoices for all to anon, authenticated using (true) with check (true);
drop policy if exists "private_settings_open_access" on public.private_settings;
create policy "private_settings_open_access" on public.private_settings for all to anon, authenticated using (true) with check (true);

grant all on public.private_customers, public.private_suppliers, public.private_items, public.private_purchases, public.private_sales, public.private_cash_transactions, public.private_stock_movements, public.private_invoices, public.private_settings to anon, authenticated;`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const untypedSupabase = supabase as any;
let knownTablesMissing = false;

export function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export function isSupabaseEnvAvailable(): boolean {
  const url = String(
    import.meta.env["VITE_SUPABASE_URL"] ||
      (typeof process !== "undefined"
        ? process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"]
        : "") ||
      "",
  )
    .trim()
    .replace(/\/+$/, "");
  const key = String(
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
      (typeof process !== "undefined"
        ? process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]
        : "") ||
      "",
  ).trim();
  return /^https?:\/\/.+/.test(url) && key.length > 0 && !key.includes("MOCK_");
}

export function getPrivateSupabaseProjectInfo() {
  const url = String(
    import.meta.env["VITE_SUPABASE_URL"] ||
      (typeof process !== "undefined"
        ? process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"]
        : "") ||
      "",
  )
    .trim()
    .replace(/\/+$/, "");
  const match = url.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co$/i);
  const projectRef =
    match?.[1] ??
    String(
      import.meta.env["VITE_SUPABASE_PROJECT_ID"] ||
        (typeof process !== "undefined"
          ? process.env["SUPABASE_PROJECT_ID"] || process.env["VITE_SUPABASE_PROJECT_ID"]
          : "") ||
        "",
    ).trim();
  return {
    url,
    projectRef,
    sqlEditorUrl: projectRef
      ? `https://supabase.com/dashboard/project/${projectRef}/sql/new`
      : null,
  };
}

export function loadLocalPrivateState(): PrivateModuleState {
  if (typeof window === "undefined") return createEmptyPrivateState();
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createEmptyPrivateState();
    const parsed = JSON.parse(raw) as Partial<PrivateModuleState>;
    const empty = createEmptyPrivateState();
    return {
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      cashTransactions: Array.isArray(parsed.cashTransactions) ? parsed.cashTransactions : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      settings: parsed.settings ?? empty.settings,
    };
  } catch {
    return createEmptyPrivateState();
  }
}

export function saveLocalPrivateState(state: PrivateModuleState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export type CloudLoadResult = {
  state: PrivateModuleState;
  cloudConnected: boolean;
  missingTables: string[];
  errorMessage: string | null;
};

function parseLineItems(raw: unknown): PrivateLineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    return {
      id: String(row["id"] ?? ""),
      itemId: String(row["itemId"] ?? ""),
      itemCode: String(row["itemCode"] ?? ""),
      itemName: String(row["itemName"] ?? ""),
      unit: String(row["unit"] ?? "PCS"),
      quantity: roundQty(Number(row["quantity"] ?? 0)),
      rate: roundMoney(Number(row["rate"] ?? 0)),
      amount: roundMoney(Number(row["amount"] ?? 0)),
    };
  });
}

export async function loadPrivateStateFromCloud(): Promise<CloudLoadResult> {
  const localFallback = loadLocalPrivateState();
  if (!isSupabaseEnvAvailable()) {
    return {
      state: localFallback,
      cloudConnected: false,
      missingTables: [],
      errorMessage: "Cloud database credentials are not configured; saving locally.",
    };
  }

  try {
    // Probe one primary table first to avoid firing 9 parallel 404 requests before SQL setup runs.
    const probeRes = await untypedSupabase.from("private_customers").select("id").limit(1);
    if (isMissingTableError(probeRes.error)) {
      knownTablesMissing = true;
      return {
        state: localFallback,
        cloudConnected: false,
        missingTables: [...PRIVATE_TABLES],
        errorMessage: null,
      };
    }

    const [
      customersRes,
      suppliersRes,
      itemsRes,
      purchasesRes,
      salesRes,
      cashRes,
      stockRes,
      invoicesRes,
      settingsRes,
    ] = await Promise.all([
      untypedSupabase
        .from("private_customers")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase
        .from("private_suppliers")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase.from("private_items").select("*").order("created_at", { ascending: false }),
      untypedSupabase
        .from("private_purchases")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase.from("private_sales").select("*").order("created_at", { ascending: false }),
      untypedSupabase
        .from("private_cash_transactions")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase
        .from("private_stock_movements")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase
        .from("private_invoices")
        .select("*")
        .order("created_at", { ascending: false }),
      untypedSupabase.from("private_settings").select("*").eq("id", "default").maybeSingle(),
    ]);

    const checks: Array<{ name: string; error: { code?: string; message?: string } | null }> = [
      { name: "private_customers", error: customersRes.error },
      { name: "private_suppliers", error: suppliersRes.error },
      { name: "private_items", error: itemsRes.error },
      { name: "private_purchases", error: purchasesRes.error },
      { name: "private_sales", error: salesRes.error },
      { name: "private_cash_transactions", error: cashRes.error },
      { name: "private_stock_movements", error: stockRes.error },
      { name: "private_invoices", error: invoicesRes.error },
      { name: "private_settings", error: settingsRes.error },
    ];

    const missingTables = checks.filter((c) => isMissingTableError(c.error)).map((c) => c.name);

    if (missingTables.length > 0) {
      knownTablesMissing = true;
      return {
        state: localFallback,
        cloudConnected: false,
        missingTables,
        errorMessage: null,
      };
    }

    knownTablesMissing = false;

    const firstRealError = checks.find((c) => c.error)?.error;
    if (firstRealError) {
      return {
        state: localFallback,
        cloudConnected: false,
        missingTables: [],
        errorMessage: firstRealError.message ?? "Unable to load Private module data from cloud.",
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const customers: PrivateCustomer[] = (customersRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      customerName: String(r.customer_name ?? ""),
      phoneNumber: String(r.phone_number ?? ""),
      address: String(r.address ?? ""),
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const suppliers: PrivateSupplier[] = (suppliersRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      supplierName: String(r.supplier_name ?? ""),
      phoneNumber: String(r.phone_number ?? ""),
      address: String(r.address ?? ""),
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: PrivateItem[] = (itemsRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      itemName: String(r.item_name ?? ""),
      itemCode: String(r.item_code ?? ""),
      unit: String(r.unit ?? "PCS"),
      purchaseRate: roundMoney(Number(r.purchase_rate ?? 0)),
      saleRate: roundMoney(Number(r.sale_rate ?? 0)),
      openingStock: roundQty(Number(r.opening_stock ?? 0)),
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const purchases: PrivatePurchase[] = (purchasesRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      purchaseNumber: String(r.purchase_number ?? ""),
      supplierId: String(r.supplier_id ?? ""),
      supplierName: String(r.supplier_name ?? ""),
      date: String(r.date ?? ""),
      items: parseLineItems(r.items),
      totalAmount: roundMoney(Number(r.total_amount ?? 0)),
      paymentMode: (r.payment_mode ?? "Cash") as PrivatePurchase["paymentMode"],
      paidAmount: roundMoney(Number(r.paid_amount ?? 0)),
      balanceDue: roundMoney(Number(r.balance_due ?? 0)),
      paymentStatus: (r.payment_status ?? "Paid") as PrivatePurchase["paymentStatus"],
      notes: r.notes ? String(r.notes) : undefined,
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sales: PrivateSale[] = (salesRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      saleNumber: String(r.sale_number ?? ""),
      invoiceId: String(r.invoice_id ?? ""),
      invoiceNumber: String(r.invoice_number ?? ""),
      customerId: String(r.customer_id ?? ""),
      customerName: String(r.customer_name ?? ""),
      customerPhone: String(r.customer_phone ?? ""),
      customerAddress: String(r.customer_address ?? ""),
      date: String(r.date ?? ""),
      items: parseLineItems(r.items),
      grandTotal: roundMoney(Number(r.grand_total ?? 0)),
      paymentMode: (r.payment_mode ?? "Cash") as PrivateSale["paymentMode"],
      receivedAmount: roundMoney(Number(r.received_amount ?? 0)),
      balanceDue: roundMoney(Number(r.balance_due ?? 0)),
      paymentStatus: (r.payment_status ?? "Paid") as PrivateSale["paymentStatus"],
      notes: r.notes ? String(r.notes) : undefined,
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cashTransactions: PrivateCashTransaction[] = (cashRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      date: String(r.date ?? ""),
      direction: (r.direction ?? "Cash In") as PrivateCashTransaction["direction"],
      description: String(r.description ?? ""),
      amount: roundMoney(Number(r.amount ?? 0)),
      paymentMode: (r.payment_mode ?? "Cash") as PrivateCashTransaction["paymentMode"],
      sourceType: (r.source_type ?? "Manual") as PrivateCashTransaction["sourceType"],
      sourceId: r.source_id ? String(r.source_id) : undefined,
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stockMovements: PrivateStockMovement[] = (stockRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      itemId: String(r.item_id ?? ""),
      itemCode: String(r.item_code ?? ""),
      itemName: String(r.item_name ?? ""),
      unit: String(r.unit ?? "PCS"),
      direction: (r.direction ?? "Opening") as PrivateStockMovement["direction"],
      quantity: roundQty(Number(r.quantity ?? 0)),
      date: String(r.date ?? ""),
      reference: String(r.reference ?? ""),
      createdAt: String(r.created_at ?? ""),
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const invoices: PrivateInvoice[] = (invoicesRes.data ?? []).map((r: any) => ({
      id: String(r.id),
      invoiceNumber: String(r.invoice_number ?? ""),
      saleId: String(r.sale_id ?? ""),
      date: String(r.date ?? ""),
      businessName: String(r.business_name ?? "SHOBHIT SALES AGENCIES"),
      businessLogoUrl: String(r.business_logo_url ?? ""),
      customerId: String(r.customer_id ?? ""),
      customerName: String(r.customer_name ?? ""),
      customerPhone: String(r.customer_phone ?? ""),
      customerAddress: String(r.customer_address ?? ""),
      items: parseLineItems(r.items),
      grandTotal: roundMoney(Number(r.grand_total ?? 0)),
      paymentMode: (r.payment_mode ?? "Cash") as PrivateInvoice["paymentMode"],
      receivedAmount: roundMoney(Number(r.received_amount ?? 0)),
      balanceDue: roundMoney(Number(r.balance_due ?? 0)),
      status: (r.status ?? "Paid") as PrivateInvoice["status"],
      notes: r.notes ? String(r.notes) : undefined,
      createdAt: String(r.created_at ?? ""),
    }));

    const settingsRow = settingsRes.data as {
      opening_cash_balance?: number;
      updated_at?: string;
    } | null;
    const settings = {
      openingCashBalance: roundMoney(Number(settingsRow?.opening_cash_balance ?? 0)),
      updatedAt: String(settingsRow?.updated_at ?? new Date().toISOString()),
    };

    const hydrated: PrivateModuleState = {
      customers,
      suppliers,
      items,
      purchases,
      sales,
      cashTransactions,
      stockMovements,
      invoices,
      settings,
    };

    saveLocalPrivateState(hydrated);
    return {
      state: hydrated,
      cloudConnected: true,
      missingTables: [],
      errorMessage: null,
    };
  } catch (err) {
    return {
      state: localFallback,
      cloudConnected: false,
      missingTables: [],
      errorMessage: err instanceof Error ? err.message : "Failed to connect to cloud database.",
    };
  }
}

export async function cloudUpsertCustomer(customer: PrivateCustomer): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_customers").upsert({
    id: customer.id,
    customer_name: customer.customerName,
    phone_number: customer.phoneNumber,
    address: customer.address,
    created_at: customer.createdAt,
  });
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function cloudDeleteCustomer(id: string): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_customers").delete().eq("id", id);
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function cloudUpsertSupplier(supplier: PrivateSupplier): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_suppliers").upsert({
    id: supplier.id,
    supplier_name: supplier.supplierName,
    phone_number: supplier.phoneNumber,
    address: supplier.address,
    created_at: supplier.createdAt,
  });
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function cloudDeleteSupplier(id: string): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_suppliers").delete().eq("id", id);
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function cloudUpsertItem(
  item: PrivateItem,
  openingMovement?: PrivateStockMovement,
): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_items").upsert({
    id: item.id,
    item_name: item.itemName,
    item_code: item.itemCode,
    unit: item.unit,
    purchase_rate: item.purchaseRate,
    sale_rate: item.saleRate,
    opening_stock: item.openingStock,
    created_at: item.createdAt,
  });
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
  if (openingMovement) {
    const { error: movErr } = await untypedSupabase.from("private_stock_movements").upsert({
      id: openingMovement.id,
      item_id: openingMovement.itemId,
      item_code: openingMovement.itemCode,
      item_name: openingMovement.itemName,
      unit: openingMovement.unit,
      direction: openingMovement.direction,
      quantity: openingMovement.quantity,
      date: openingMovement.date,
      reference: openingMovement.reference,
      created_at: openingMovement.createdAt,
    });
    if (movErr && !isMissingTableError(movErr)) {
      throw new Error(movErr.message);
    }
  }
}

export async function cloudDeleteItem(id: string): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_items").delete().eq("id", id);
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function cloudSavePurchaseBundle(params: {
  purchase: PrivatePurchase;
  stockMovements: PrivateStockMovement[];
  cashTransaction: PrivateCashTransaction | null;
}): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { purchase, stockMovements, cashTransaction } = params;

  const { error: pErr } = await untypedSupabase.from("private_purchases").upsert({
    id: purchase.id,
    purchase_number: purchase.purchaseNumber,
    supplier_id: purchase.supplierId,
    supplier_name: purchase.supplierName,
    date: purchase.date,
    items: purchase.items,
    total_amount: purchase.totalAmount,
    payment_mode: purchase.paymentMode,
    paid_amount: purchase.paidAmount,
    balance_due: purchase.balanceDue,
    payment_status: purchase.paymentStatus,
    notes: purchase.notes ?? null,
    created_at: purchase.createdAt,
  });
  if (pErr && !isMissingTableError(pErr)) throw new Error(pErr.message);

  if (stockMovements.length > 0) {
    const { error: smErr } = await untypedSupabase.from("private_stock_movements").upsert(
      stockMovements.map((m) => ({
        id: m.id,
        item_id: m.itemId,
        item_code: m.itemCode,
        item_name: m.itemName,
        unit: m.unit,
        direction: m.direction,
        quantity: m.quantity,
        date: m.date,
        reference: m.reference,
        created_at: m.createdAt,
      })),
    );
    if (smErr && !isMissingTableError(smErr)) throw new Error(smErr.message);
  }

  if (cashTransaction) {
    await cloudSaveCashTransaction(cashTransaction);
  }
}

export async function cloudSaveSaleBundle(params: {
  sale: PrivateSale;
  invoice: PrivateInvoice;
  stockMovements: PrivateStockMovement[];
  cashTransaction: PrivateCashTransaction | null;
}): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { sale, invoice, stockMovements, cashTransaction } = params;

  const { error: sErr } = await untypedSupabase.from("private_sales").upsert({
    id: sale.id,
    sale_number: sale.saleNumber,
    invoice_id: sale.invoiceId,
    invoice_number: sale.invoiceNumber,
    customer_id: sale.customerId,
    customer_name: sale.customerName,
    customer_phone: sale.customerPhone,
    customer_address: sale.customerAddress,
    date: sale.date,
    items: sale.items,
    grand_total: sale.grandTotal,
    payment_mode: sale.paymentMode,
    received_amount: sale.receivedAmount,
    balance_due: sale.balanceDue,
    payment_status: sale.paymentStatus,
    notes: sale.notes ?? null,
    created_at: sale.createdAt,
  });
  if (sErr && !isMissingTableError(sErr)) throw new Error(sErr.message);

  const { error: iErr } = await untypedSupabase.from("private_invoices").upsert({
    id: invoice.id,
    invoice_number: invoice.invoiceNumber,
    sale_id: invoice.saleId,
    date: invoice.date,
    business_name: invoice.businessName,
    business_logo_url: invoice.businessLogoUrl,
    customer_id: invoice.customerId,
    customer_name: invoice.customerName,
    customer_phone: invoice.customerPhone,
    customer_address: invoice.customerAddress,
    items: invoice.items,
    grand_total: invoice.grandTotal,
    payment_mode: invoice.paymentMode,
    received_amount: invoice.receivedAmount,
    balance_due: invoice.balanceDue,
    status: invoice.status,
    notes: invoice.notes ?? null,
    created_at: invoice.createdAt,
  });
  if (iErr && !isMissingTableError(iErr)) throw new Error(iErr.message);

  if (stockMovements.length > 0) {
    const { error: smErr } = await untypedSupabase.from("private_stock_movements").upsert(
      stockMovements.map((m) => ({
        id: m.id,
        item_id: m.itemId,
        item_code: m.itemCode,
        item_name: m.itemName,
        unit: m.unit,
        direction: m.direction,
        quantity: m.quantity,
        date: m.date,
        reference: m.reference,
        created_at: m.createdAt,
      })),
    );
    if (smErr && !isMissingTableError(smErr)) throw new Error(smErr.message);
  }

  if (cashTransaction) {
    await cloudSaveCashTransaction(cashTransaction);
  }
}

export async function cloudSaveCashTransaction(tx: PrivateCashTransaction): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_cash_transactions").upsert({
    id: tx.id,
    date: tx.date,
    direction: tx.direction,
    description: tx.description,
    amount: tx.amount,
    payment_mode: tx.paymentMode,
    source_type: tx.sourceType,
    source_id: tx.sourceId ?? null,
    created_at: tx.createdAt,
  });
  if (error && !isMissingTableError(error)) throw new Error(error.message);
}

export async function cloudSaveSaleSettlement(params: {
  sale: PrivateSale;
  invoice: PrivateInvoice | null;
  cashTransaction: PrivateCashTransaction;
}): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { sale, invoice, cashTransaction } = params;
  const { error: sErr } = await untypedSupabase
    .from("private_sales")
    .update({
      received_amount: sale.receivedAmount,
      balance_due: sale.balanceDue,
      payment_status: sale.paymentStatus,
    })
    .eq("id", sale.id);
  if (sErr && !isMissingTableError(sErr)) throw new Error(sErr.message);

  if (invoice) {
    const { error: iErr } = await untypedSupabase
      .from("private_invoices")
      .update({
        received_amount: invoice.receivedAmount,
        balance_due: invoice.balanceDue,
        status: invoice.status,
      })
      .eq("id", invoice.id);
    if (iErr && !isMissingTableError(iErr)) throw new Error(iErr.message);
  }

  await cloudSaveCashTransaction(cashTransaction);
}

export async function cloudSavePurchaseSettlement(params: {
  purchase: PrivatePurchase;
  cashTransaction: PrivateCashTransaction;
}): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { purchase, cashTransaction } = params;
  const { error: pErr } = await untypedSupabase
    .from("private_purchases")
    .update({
      paid_amount: purchase.paidAmount,
      balance_due: purchase.balanceDue,
      payment_status: purchase.paymentStatus,
    })
    .eq("id", purchase.id);
  if (pErr && !isMissingTableError(pErr)) throw new Error(pErr.message);

  await cloudSaveCashTransaction(cashTransaction);
}

export async function cloudSaveOpeningBalance(openingCashBalance: number): Promise<void> {
  if (!isSupabaseEnvAvailable() || knownTablesMissing) return;
  const { error } = await untypedSupabase.from("private_settings").upsert({
    id: "default",
    opening_cash_balance: roundMoney(openingCashBalance),
    updated_at: new Date().toISOString(),
  });
  if (error && !isMissingTableError(error)) throw new Error(error.message);
}
