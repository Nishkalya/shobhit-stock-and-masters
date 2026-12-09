import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Banknote,
  BarChart3,
  Boxes,
  Check,
  CircleAlert,
  ClipboardCheck,
  Copy,
  Database,
  Plus,
  RefreshCw,
  Search,
  Users,
  Scale,
  Layers,
  ListTodo,
  LogOut,
  ChevronRight,
  Pencil,
  Menu,
  Receipt,
  Send,
  ShieldCheck,
  Truck,
  UserCheck,
  Wallet,
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { SEED_ITEM_RECORDS, SEED_UOM_RECORDS, SEED_PARTY_RECORDS } from "@/data/seed-masters";
import {
  ProcurementWorkflow,
  type POItem,
  type ProcurementStatus,
  type PurchaseOrder,
} from "@/components/ProcurementWorkflow";
import {
  PurchaseReceivingModule,
  type GoodsReceipt,
  type GoodsReceiptItem,
} from "@/components/PurchaseReceivingModule";
import { SalesOrderModule } from "@/components/SalesOrderModule";
import { PaymentModule } from "@/components/PaymentModule";
import { ReportsModule } from "@/components/ReportsModule";
import { PrivateCashInventoryModule } from "@/components/PrivateCashInventoryModule";
import { ReminderTasksModule } from "@/components/ReminderTasksModule";
import { DebitCreditNoteModule } from "@/components/DebitCreditNoteModule";
import { BillingTallyPunchModule } from "@/components/BillingTallyPunchModule";
import { ItemLedgerView } from "@/components/ItemLedgerView";
import { LoginAuthGate, useUserAuth } from "@/components/LoginAuthGate";
import { UserManagementModule } from "@/components/UserManagementModule";
import { MarketingSalesModule } from "@/components/MarketingSalesModule";
import { MarketingSalesAdminModule } from "@/components/MarketingSalesAdminModule";
import { getFirstAllowedModule, type ErpModuleKey } from "@/utils/user-management";
import {
  loadStoredDirectPayments,
  persistDirectPayments,
  type DirectPaymentEntry,
} from "@/utils/payments";
import {
  loadStoredReminderTasks,
  persistReminderTasks,
  type ReminderTask,
} from "@/utils/reminder-tasks";
import {
  loadStoredDebitCreditNotes,
  persistDebitCreditNotes,
  type DebitCreditNoteRecord,
} from "@/utils/debit-credit-notes";
import {
  loadStoredTallyState,
  persistTallyState,
  type TallyPersistedState,
} from "@/utils/tally-punch";
import {
  getProcurementStatusLabel,
  validatePurchaseRequestEditMutation,
  validatePurchaseRequestReopen,
} from "@/utils/procurement-lock";
import { getPendingItemsForPI } from "@/utils/receiving-balance";
import {
  buildLinkedSaleOrderFromDirectShipment,
  buildSaleOrderDbRow,
  buildVendorBillFromReceipt,
  canEditGoodsReceiptQuantities,
  getNextCreditNoteNumber,
  getNextSaleOrderNumber,
  mapSaleOrderFromDbRow,
  mergeSaleOrdersWithReceipts,
  parseReceiptNotes,
  serializeReceiptNotes,
  syncLinkedSaleOrderWithAdjustedReceipt,
  validateDirectShipmentReceipt,
  validateSaleOrderDraft,
  type ReceivingMode,
  type SaleOrder,
  type SaleOrderItem,
  type SaleOrderStatus,
  type SalesInvoicePaymentRecord,
  type ShortageCreditNote,
  type VendorBillRecord,
} from "@/utils/sale-orders";

import {
  validatePIStatusTransition,
  validateGRNReceiptEligibility,
  validateSendBillEligibility,
  findActiveMasterVendor,
  findActiveMasterItem,
} from "@/utils/workflow-integrity";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type MasterCategory = "Items" | "Party" | "UoM" | "Category";
type PartyType = "Customer" | "Vendor" | "Both";
type RecordStatus = "Active" | "Inactive";
type Module = ErpModuleKey;
type MovementDirection = "Receive" | "Issue";

type MasterRecord = {
  id: string;
  code: string;
  name: string;
  size?: string | undefined;
  rate?: number | undefined;
  category: MasterCategory;
  partyType?: PartyType | undefined;
  phone?: string | undefined;
  itemCategory?: string | undefined;
  uom?: string | undefined;
  updatedAt: string;
  status: RecordStatus;
};

const PARTY_PHONES_STORAGE_KEY = "ssa_erp_party_phones_v1";

function loadStoredPartyPhones(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PARTY_PHONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveStoredPartyPhone(id: string, name: string, phone: string | undefined) {
  if (typeof window === "undefined") return;
  try {
    const map = loadStoredPartyPhones();
    const cleanPhone = phone?.trim();
    const normName = name.trim().toLowerCase();
    if (cleanPhone) {
      if (id) map[`id:${id}`] = cleanPhone;
      if (normName) map[`name:${normName}`] = cleanPhone;
    } else {
      if (id) delete map[`id:${id}`];
      if (normName) delete map[`name:${normName}`];
    }
    window.localStorage.setItem(PARTY_PHONES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

type InventoryItem = {
  id: string;
  code: string;
  name: string;
  onHand: number;
  reorderAt: number;
  location: string;
};

type StockMovement = {
  id: string;
  itemName: string;
  code: string;
  direction: MovementDirection;
  quantity: number;
  reference: string;
  date: string;
};

const navigation = [
  { id: "masters", label: "Master Creation", icon: Database },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "procurement", label: "Purchase Orders (PO)", icon: ClipboardCheck },
  { id: "receiving", label: "Purchase Receiving", icon: ArrowDownToLine },
  { id: "sales", label: "Sale Orders (SO)", icon: Receipt },
  { id: "payment", label: "Payment", icon: Wallet },
  { id: "billing-tally", label: "Billing & Punch to Tally", icon: Send },
  { id: "debit-credit-notes", label: "Debit & Credit Notes", icon: Scale },
  { id: "report", label: "Report", icon: BarChart3 },
  { id: "reminder-tasks", label: "Reminder Tasks", icon: ListTodo },
  { id: "private-cash-inventory", label: "Private Cash & Inventory", icon: Banknote },
  { id: "user-management", label: "User Management", icon: ShieldCheck },
  { id: "marketing-sales", label: "Marketing Sales", icon: UserCheck },
  { id: "marketing-sales-admin", label: "Marketing Sales Admin", icon: ShieldCheck },
] as const;

const masterCategories: MasterCategory[] = ["Items", "Party", "UoM", "Category"];

const connectedSupabaseUrl = String(
  import.meta.env["VITE_SUPABASE_URL"] ||
    (typeof process !== "undefined"
      ? process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"]
      : "") ||
    "",
)
  .trim()
  .replace(/\/+$/, "");
const connectedSupabaseKey = String(
  import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    (typeof process !== "undefined"
      ? process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : "") ||
    "",
).trim();
const isSupabaseConfigured =
  /^https?:\/\/.+/.test(connectedSupabaseUrl) &&
  connectedSupabaseKey.length > 0 &&
  !connectedSupabaseKey.includes("MOCK_");
const connectedProjectRef = (() => {
  const match = connectedSupabaseUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co$/i);
  return (
    match?.[1] ??
    String(
      import.meta.env["VITE_SUPABASE_PROJECT_ID"] ||
        (typeof process !== "undefined"
          ? process.env["SUPABASE_PROJECT_ID"] || process.env["VITE_SUPABASE_PROJECT_ID"]
          : "") ||
        "",
    ).trim()
  );
})();
const supabaseSqlEditorUrl = connectedProjectRef
  ? `https://supabase.com/dashboard/project/${connectedProjectRef}/sql/new`
  : null;

const SUPABASE_SETUP_SQL = `create extension if not exists pgcrypto;

create table if not exists public.masters (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  size text,
  rate numeric,
  category text not null,
  party_type text,
  phone text,
  item_category text,
  uom text,
  updated_at text not null,
  status text not null default 'Active'
);

alter table public.masters add column if not exists size text;
alter table public.masters add column if not exists rate numeric;
alter table public.masters add column if not exists party_type text;
alter table public.masters add column if not exists phone text;
alter table public.masters add column if not exists item_category text;
alter table public.masters add column if not exists uom text;

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  on_hand integer not null default 0,
  reorder_at integer not null default 5,
  location text not null default 'Unassigned'
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_name text not null,
  code text not null,
  direction text not null,
  quantity integer not null,
  reference text not null default '—',
  date text not null
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null,
  supplier_name text not null,
  date text not null,
  status text not null default 'Pending',
  items jsonb not null default '[]'::jsonb
);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  po_number text not null,
  supplier_name text not null,
  date text not null,
  items jsonb not null default '[]'::jsonb,
  notes text not null default ''
);

create table if not exists public.sale_orders (
  id uuid primary key default gen_random_uuid(),
  so_number text not null,
  party_id text,
  party_name text,
  customer_name text not null,
  customer_phone text,
  customer_address text,
  date text not null,
  status text not null default 'Confirmed',
  backing_source text,
  notes text,
  source_grn_id text,
  source_grn_number text,
  source_pi_numbers jsonb not null default '[]'::jsonb,
  items jsonb not null default '[]'::jsonb,
  invoice_payment jsonb,
  payments jsonb not null default '[]'::jsonb,
  credit_notes jsonb not null default '[]'::jsonb
);

alter table public.sale_orders add column if not exists party_id text;
alter table public.sale_orders add column if not exists party_name text;
alter table public.sale_orders add column if not exists backing_source text;
alter table public.sale_orders add column if not exists notes text;
alter table public.sale_orders add column if not exists source_grn_id text;
alter table public.sale_orders add column if not exists source_grn_number text;
alter table public.sale_orders add column if not exists source_pi_numbers jsonb default '[]'::jsonb;
alter table public.sale_orders add column if not exists invoice_payment jsonb;

create table if not exists public.erp_profiles (
  id text primary key,
  user_id text not null unique,
  full_name text not null,
  role text not null default 'Staff',
  status text not null default 'Active',
  permissions jsonb not null default '{}'::jsonb,
  approvals jsonb not null default '{}'::jsonb,
  created_at text not null default now()::text,
  updated_at text not null default now()::text
);

create table if not exists public.direct_payments (
  id uuid primary key default gen_random_uuid(),
  party_name text not null,
  payment_type text not null,
  amount numeric not null,
  mode text not null,
  date text not null,
  notes text
);

create table if not exists public.reminder_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  due_date text not null,
  priority text not null,
  status text not null,
  assigned_to text,
  notes text
);

create table if not exists public.debit_credit_notes (
  id uuid primary key default gen_random_uuid(),
  note_number text not null,
  note_type text not null,
  party_name text not null,
  date text not null,
  amount numeric not null,
  reason text,
  status text not null
);

create table if not exists public.marketing_stock_allocations (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null,
  employee_name text not null,
  item_code text not null,
  item_name text not null,
  issued_qty integer not null,
  remaining_qty integer not null,
  date text not null
);

create table if not exists public.marketing_invoices (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null,
  employee_name text not null,
  invoice_number text not null,
  party_name text not null,
  phone text,
  address text,
  items jsonb not null default '[]'::jsonb,
  grand_total numeric not null,
  created_at text not null
);

create table if not exists public.marketing_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id text not null,
  employee_id text not null,
  amount numeric not null,
  payment_mode text not null,
  remarks text,
  date text not null
);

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

create index if not exists idx_masters_category_status on public.masters (category, status);
create index if not exists idx_masters_code on public.masters (code);
create index if not exists idx_inventory_code on public.inventory (code);
create index if not exists idx_stock_movements_code on public.stock_movements (code);
create index if not exists idx_purchase_orders_po_number on public.purchase_orders (po_number);
create index if not exists idx_goods_receipts_po_number on public.goods_receipts (po_number);
create index if not exists idx_sale_orders_so_number on public.sale_orders (so_number);
create index if not exists idx_erp_profiles_user_id on public.erp_profiles (user_id);
create index if not exists idx_marketing_stock_employee on public.marketing_stock_allocations (employee_id);
create index if not exists idx_marketing_invoices_employee on public.marketing_invoices (employee_id);

alter table public.masters enable row level security;
alter table public.inventory enable row level security;
alter table public.stock_movements enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.sale_orders enable row level security;
alter table public.erp_profiles enable row level security;
alter table public.direct_payments enable row level security;
alter table public.reminder_tasks enable row level security;
alter table public.debit_credit_notes enable row level security;
alter table public.marketing_stock_allocations enable row level security;
alter table public.marketing_invoices enable row level security;
alter table public.marketing_payments enable row level security;
alter table public.private_customers enable row level security;
alter table public.private_suppliers enable row level security;
alter table public.private_items enable row level security;
alter table public.private_purchases enable row level security;
alter table public.private_sales enable row level security;
alter table public.private_cash_transactions enable row level security;
alter table public.private_stock_movements enable row level security;
alter table public.private_invoices enable row level security;
alter table public.private_settings enable row level security;

grant usage on schema public to anon, authenticated;
grant all on table public.masters to anon, authenticated;
grant all on table public.inventory to anon, authenticated;
grant all on table public.stock_movements to anon, authenticated;
grant all on table public.purchase_orders to anon, authenticated;
grant all on table public.goods_receipts to anon, authenticated;
grant all on table public.sale_orders to anon, authenticated;
grant all on table public.erp_profiles to anon, authenticated;
grant all on table public.direct_payments to anon, authenticated;
grant all on table public.reminder_tasks to anon, authenticated;
grant all on table public.debit_credit_notes to anon, authenticated;
grant all on table public.marketing_stock_allocations to anon, authenticated;
grant all on table public.marketing_invoices to anon, authenticated;
grant all on table public.marketing_payments to anon, authenticated;
grant all on table public.private_customers to anon, authenticated;
grant all on table public.private_suppliers to anon, authenticated;
grant all on table public.private_items to anon, authenticated;
grant all on table public.private_purchases to anon, authenticated;
grant all on table public.private_sales to anon, authenticated;
grant all on table public.private_cash_transactions to anon, authenticated;
grant all on table public.private_stock_movements to anon, authenticated;
grant all on table public.private_invoices to anon, authenticated;
grant all on table public.private_settings to anon, authenticated;

grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

drop policy if exists "Allow public read/write on masters" on public.masters;
create policy "Allow public read/write on masters" on public.masters for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on inventory" on public.inventory;
create policy "Allow public read/write on inventory" on public.inventory for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on stock_movements" on public.stock_movements;
create policy "Allow public read/write on stock_movements" on public.stock_movements for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on purchase_orders" on public.purchase_orders;
create policy "Allow public read/write on purchase_orders" on public.purchase_orders for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on goods_receipts" on public.goods_receipts;
create policy "Allow public read/write on goods_receipts" on public.goods_receipts for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on sale_orders" on public.sale_orders;
create policy "Allow public read/write on sale_orders" on public.sale_orders for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on erp_profiles" on public.erp_profiles;
create policy "Allow public read/write on erp_profiles" on public.erp_profiles for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on direct_payments" on public.direct_payments;
create policy "Allow public read/write on direct_payments" on public.direct_payments for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on reminder_tasks" on public.reminder_tasks;
create policy "Allow public read/write on reminder_tasks" on public.reminder_tasks for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on debit_credit_notes" on public.debit_credit_notes;
create policy "Allow public read/write on debit_credit_notes" on public.debit_credit_notes for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on marketing_stock_allocations" on public.marketing_stock_allocations;
create policy "Allow public read/write on marketing_stock_allocations" on public.marketing_stock_allocations for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on marketing_invoices" on public.marketing_invoices;
create policy "Allow public read/write on marketing_invoices" on public.marketing_invoices for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on marketing_payments" on public.marketing_payments;
create policy "Allow public read/write on marketing_payments" on public.marketing_payments for all to anon, authenticated using (true) with check (true);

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

notify pgrst, 'reload schema';`;

const INITIAL_MASTER_RECORDS: MasterRecord[] = [
  ...SEED_UOM_RECORDS.map((u) => ({
    id: u.id,
    code: u.code,
    name: u.name,
    category: u.category as MasterCategory,
    updatedAt: "Today",
    status: u.status as RecordStatus,
  })),
  ...SEED_PARTY_RECORDS.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    category: p.category as MasterCategory,
    partyType: p.partyType as PartyType,
    updatedAt: "Today",
    status: p.status as RecordStatus,
  })),
  ...SEED_ITEM_RECORDS.map((i) => ({
    id: i.id,
    code: i.code,
    name: i.name,
    size: i.size,
    rate: i.rate,
    uom: i.uom,
    category: i.category as MasterCategory,
    updatedAt: "Today",
    status: i.status as RecordStatus,
  })),
];

const INITIAL_INVENTORY_RECORDS: InventoryItem[] = SEED_ITEM_RECORDS.map((i) => ({
  id: i.id,
  code: i.code,
  name: i.name,
  onHand: 0,
  reorderAt: 10,
  location: "Godown A",
}));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SHOBHIT SALES AGENCIES" },
      {
        name: "description",
        content: "A clear, straightforward workspace for ERP master records and inventory.",
      },
      { property: "og:title", content: "SHOBHIT SALES AGENCIES" },
      {
        property: "og:description",
        content: "Manage master records and stock in a simple ERP workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ErpApplication,
});

const SALE_ORDERS_STORAGE_KEY = "ssa_erp_sale_orders_v1";

function loadStoredSaleOrders(): SaleOrder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SALE_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SaleOrder[]) : [];
  } catch {
    return [];
  }
}

function persistSaleOrders(orders: SaleOrder[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SALE_ORDERS_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage quota errors
  }
}

function ErpApplication() {
  return (
    <LoginAuthGate>
      <ErpApplicationContent />
    </LoginAuthGate>
  );
}

function ErpApplicationContent() {
  const { currentUser, signOut, canView, canCreate, canEdit, canApprove } = useUserAuth();
  const [activeModule, setActiveModule] = useState<Module>("masters");
  const visibleNavigation = useMemo(() => navigation.filter((item) => canView(item.id)), [canView]);

  useEffect(() => {
    if (!currentUser) return;
    if (!canView(activeModule)) {
      const firstAllowed = getFirstAllowedModule(
        currentUser,
        navigation.map((n) => n.id),
      );
      if (firstAllowed && firstAllowed !== activeModule) {
        setActiveModule(firstAllowed);
      }
    }
  }, [currentUser, activeModule, canView]);
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>(INITIAL_MASTER_RECORDS);
  const [inventoryRecords, setInventoryRecords] =
    useState<InventoryItem[]>(INITIAL_INVENTORY_RECORDS);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [saleOrders, setSaleOrders] = useState<SaleOrder[]>(() => loadStoredSaleOrders());
  const [directPayments, setDirectPayments] = useState<DirectPaymentEntry[]>(() =>
    loadStoredDirectPayments(),
  );
  const [reminderTasks, setReminderTasks] = useState<ReminderTask[]>(() =>
    loadStoredReminderTasks(),
  );
  const [debitCreditNotes, setDebitCreditNotes] = useState<DebitCreditNoteRecord[]>(() =>
    loadStoredDebitCreditNotes(),
  );
  const [tallyState, setTallyState] = useState<TallyPersistedState>(() => loadStoredTallyState());
  const [focusedSaleOrderId, setFocusedSaleOrderId] = useState<string | null>(null);
  const [isSavingReceiving, setIsSavingReceiving] = useState(false);
  const [masterCategoryTab, setMasterCategoryTab] = useState<"All" | MasterCategory>("All");
  const [masterStatusFilter, setMasterStatusFilter] = useState<
    "All" | RecordStatus | "Base Units" | PartyType
  >("All");
  const [uomCreateMode, setUomCreateMode] = useState<"converter" | "base-unit">("converter");
  const [masterSearch, setMasterSearch] = useState("");
  const [masterDialogOpen, setMasterDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [newMasterCategory, setNewMasterCategory] = useState<MasterCategory>("Items");
  const [newMasterStatus, setNewMasterStatus] = useState<RecordStatus>("Active");
  const [newPartyType, setNewPartyType] = useState<PartyType | "">("");
  const [partyDragOver, setPartyDragOver] = useState(false);
  const [newMasterCode, setNewMasterCode] = useState("");
  const [newMasterName, setNewMasterName] = useState("");
  const [newMasterPhone, setNewMasterPhone] = useState("");
  const [newMasterSize, setNewMasterSize] = useState("");
  const [newMasterRate, setNewMasterRate] = useState("");
  const [editMasterRate, setEditMasterRate] = useState("");
  const [newMasterItemCategory, setNewMasterItemCategory] = useState("");
  const [newMasterUom, setNewMasterUom] = useState("");
  const [newMasterUomBaseQty, setNewMasterUomBaseQty] = useState("1");
  const [newMasterUomConvQty, setNewMasterUomConvQty] = useState("10");
  const [editMasterUomBaseQty, setEditMasterUomBaseQty] = useState("1");
  const [editMasterUomConvQty, setEditMasterUomConvQty] = useState("10");
  const [createFeedback, setCreateFeedback] = useState<string | null>(null);
  const [isSavingMaster, setIsSavingMaster] = useState(false);
  const [movementDirection, setMovementDirection] = useState<MovementDirection>("Receive");
  const [movementItemId, setMovementItemId] = useState("");
  const [masterDetailPage, setMasterDetailPage] = useState<MasterCategory | null>(null);
  const [editingRecord, setEditingRecord] = useState<MasterRecord | null>(null);
  const [editMasterCode, setEditMasterCode] = useState("");
  const [editMasterName, setEditMasterName] = useState("");
  const [editMasterPhone, setEditMasterPhone] = useState("");
  const [editMasterStatus, setEditMasterStatus] = useState<RecordStatus>("Active");
  const [editPartyType, setEditPartyType] = useState<PartyType>("Customer");
  const [editMasterSize, setEditMasterSize] = useState("");
  const [editMasterItemCategory, setEditMasterItemCategory] = useState("");
  const [editMasterUom, setEditMasterUom] = useState("");
  const [isUpdatingMaster, setIsUpdatingMaster] = useState(false);
  const [isSavingMovement, setIsSavingMovement] = useState(false);
  const [isSavingProcurement, setIsSavingProcurement] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [copiedSetupSql, setCopiedSetupSql] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [masterCreatePageOpen, setMasterCreatePageOpen] = useState(false);
  const [masterEditPageOpen, setMasterEditPageOpen] = useState(false);

  const [itemLedgerFullScreen, setItemLedgerFullScreen] = useState(false);
  const [finishedGoodsLedgerOpen, setFinishedGoodsLedgerOpen] = useState(false);
  const [stockLedgerOpen, setStockLedgerOpen] = useState(false);
  const [selectedKundliItemCode, setSelectedKundliItemCode] = useState<string | null>(null);
  const [screenSearch, setScreenSearch] = useState("");

  function dedupeMasterOptionsByName(records: MasterRecord[]): MasterRecord[] {
    const seen = new Set<string>();
    const unique: MasterRecord[] = [];
    for (const record of records) {
      const cleanName = record.name.trim();
      const normalized = cleanName.toLowerCase();
      if (!cleanName || seen.has(normalized)) continue;
      seen.add(normalized);
      unique.push(cleanName === record.name ? record : { ...record, name: cleanName });
    }
    return unique;
  }

  const activeCategoryRecords = masterRecords.filter(
    (r) => r.category === "Category" && r.status === "Active",
  );
  const categoryMasterOptions = dedupeMasterOptionsByName(
    activeCategoryRecords.length > 0
      ? activeCategoryRecords
      : masterRecords.filter((r) => r.category === "Category"),
  );

  function isUomConverter(record: MasterRecord): boolean {
    if (record.category !== "UoM") return false;
    return Boolean(
      (record.uom && record.uom.includes("=")) || (record.size && record.itemCategory),
    );
  }

  const activeUomRecords = masterRecords.filter(
    (r) => r.category === "UoM" && r.status === "Active",
  );
  const uomMasterOptions = dedupeMasterOptionsByName(
    activeUomRecords.length > 0
      ? activeUomRecords
      : masterRecords.filter((r) => r.category === "UoM"),
  );
  const uomBaseUnitRecords = masterRecords.filter(
    (r) => r.category === "UoM" && !isUomConverter(r),
  );
  const activeUomBaseUnits = uomBaseUnitRecords.filter((r) => r.status === "Active");
  const uomBaseUnitOptions = dedupeMasterOptionsByName(
    activeUomBaseUnits.length > 0 ? activeUomBaseUnits : uomBaseUnitRecords,
  );

  const vendorPartyRecords = masterRecords.filter(
    (r) => r.category === "Party" && (r.partyType === "Vendor" || r.partyType === "Both"),
  );
  const activeVendorParties = vendorPartyRecords.filter((r) => r.status === "Active");
  const vendorProcurementOptions =
    activeVendorParties.length > 0 ? activeVendorParties : vendorPartyRecords;

  const itemMasterRecords = masterRecords.filter((r) => r.category === "Items");
  const activeItemMasterRecords = itemMasterRecords.filter((r) => r.status === "Active");
  const itemProcurementOptions =
    activeItemMasterRecords.length > 0 ? activeItemMasterRecords : itemMasterRecords;

  const allPartyMasterRecords = masterRecords.filter((r) => r.category === "Party");
  const activePartyMasterRecords = allPartyMasterRecords.filter((r) => r.status === "Active");
  const partySaleOptions = (
    activePartyMasterRecords.length > 0 ? activePartyMasterRecords : allPartyMasterRecords
  ).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    partyType: p.partyType,
  }));

  const salespersonInventorySnapshot = useMemo(() => {
    const itemMetaByCode = new Map<string, MasterRecord>();
    for (const item of itemMasterRecords) {
      itemMetaByCode.set(item.code.trim().toLowerCase(), item);
    }
    return inventoryRecords.map((inv) => {
      const meta = itemMetaByCode.get(inv.code.trim().toLowerCase());
      return {
        id: inv.id,
        code: inv.code,
        name: inv.name,
        onHand: inv.onHand,
        reorderAt: inv.reorderAt,
        location: inv.location,
        uom: meta?.uom || "PCS",
        rate: meta?.rate ?? 0,
      };
    });
  }, [inventoryRecords, itemMasterRecords]);

  function resetCreateMasterForm(targetCategory?: MasterCategory) {
    if (targetCategory) {
      setNewMasterCategory(targetCategory);
    }
    setNewPartyType("");
    setPartyDragOver(false);
    setNewMasterCode("");
    setNewMasterName("");
    setNewMasterPhone("");
    setNewMasterSize("");
    setNewMasterRate("");
    setNewMasterItemCategory("");
    setNewMasterUom("");
    setNewMasterUomBaseQty("1");
    setNewMasterUomConvQty("10");
    setNewMasterStatus("Active");
  }

  function openEditMasterPage(record: MasterRecord) {
    setEditingRecord(record);
    setEditMasterCode(record.code);
    setEditMasterName(record.name);
    setEditMasterPhone(record.phone ?? "");
    setEditMasterStatus(record.status);
    setEditPartyType(record.partyType ?? "Customer");
    setEditMasterSize(record.size ?? "");
    setEditMasterRate(record.rate !== undefined ? String(record.rate) : "");
    setEditMasterItemCategory(record.itemCategory ?? "");
    setEditMasterUom(record.uom ?? "");
    if (record.category === "UoM" && record.uom) {
      const match = record.uom.match(/^(\d+(?:\.\d+)?)\s*.*?\s*=\s*(\d+(?:\.\d+)?)\s*.*$/);
      if (match) {
        setEditMasterUomBaseQty(match[1] ?? "1");
        setEditMasterUomConvQty(match[2] ?? "10");
      } else {
        setEditMasterUomBaseQty("1");
        setEditMasterUomConvQty("10");
      }
    } else {
      setEditMasterUomBaseQty("1");
      setEditMasterUomConvQty("10");
    }
    setMasterCreatePageOpen(false);
    setMasterEditPageOpen(true);
  }

  function closeEditMasterPage() {
    setMasterEditPageOpen(false);
    setEditingRecord(null);
  }

  function mapMasterRow(rec: Record<string, unknown>): MasterRecord {
    const rawCategory = String(rec["category"] ?? "Items");
    const itemCategoryRaw = rec["item_category"] ?? rec["itemCategory"];
    const partyTypeRaw = rec["party_type"] ?? rec["partyType"] ?? itemCategoryRaw;
    const uomRaw = rec["uom"];
    const sizeRaw = rec["size"];
    const rateRaw = rec["rate"] ?? rec["unit_rate"] ?? rec["unitRate"];
    const rate =
      rateRaw !== undefined && rateRaw !== null && !isNaN(Number(rateRaw))
        ? Number(rateRaw)
        : undefined;

    let category: MasterCategory = "Items";
    let partyType: PartyType | undefined = undefined;
    if (rawCategory === "Customers") {
      category = "Party";
      partyType = "Customer";
    } else if (rawCategory === "Suppliers") {
      category = "Party";
      partyType = "Vendor";
    } else if (rawCategory === "Party") {
      category = "Party";
      const normalizedPartyType = String(partyTypeRaw ?? "").trim();
      partyType =
        normalizedPartyType === "Vendor"
          ? "Vendor"
          : normalizedPartyType === "Both"
            ? "Both"
            : "Customer";
    } else if (rawCategory === "UoM" || rawCategory === "Category" || rawCategory === "Items") {
      category = rawCategory;
    }

    const recId = String(rec["id"] ?? "");
    const recName = String(rec["name"] ?? "");
    const storedPhones = category === "Party" ? loadStoredPartyPhones() : {};
    const rawPhone = rec["phone"] ?? (category === "Party" && uomRaw ? uomRaw : undefined);
    const resolvedPhone =
      category === "Party"
        ? (rawPhone ? String(rawPhone).trim() : undefined) ||
          storedPhones[`id:${recId}`] ||
          storedPhones[`name:${recName.trim().toLowerCase()}`] ||
          undefined
        : undefined;

    return {
      id: recId,
      code: String(rec["code"] ?? ""),
      name: recName,
      size: sizeRaw ? String(sizeRaw) : undefined,
      rate,
      category,
      partyType,
      phone: resolvedPhone,
      itemCategory:
        category === "Party" ? undefined : itemCategoryRaw ? String(itemCategoryRaw) : undefined,
      uom: category === "Party" ? undefined : uomRaw ? String(uomRaw) : undefined,
      updatedAt: String(rec["updated_at"] || rec["updatedAt"] || "Today"),
      status: (rec["status"] as RecordStatus) || "Active",
    };
  }

  function normalizeProcurementStatus(rawStatus: string | null | undefined): ProcurementStatus {
    if (rawStatus === "Completed / Fully Received") {
      return "Completed / Fully Received";
    }
    if (rawStatus === "Sent to Vendor") {
      return "Sent to Vendor";
    }
    if (rawStatus === "Approved") {
      return "Approved";
    }
    return "Purchase Request Created";
  }

  function isMissingOptionalColumnError(
    error: { code?: string; message?: string } | null,
  ): boolean {
    if (!error) return false;
    const msg = (error.message ?? "").toLowerCase();
    return (
      error.code === "PGRST204" ||
      msg.includes("could not find the") ||
      (msg.includes("column") &&
        (msg.includes("rate") ||
          msg.includes("size") ||
          msg.includes("phone") ||
          msg.includes("item_category") ||
          msg.includes("party_type") ||
          msg.includes("uom") ||
          msg.includes("party_id") ||
          msg.includes("party_name") ||
          msg.includes("backing_source") ||
          msg.includes("source_grn_id") ||
          msg.includes("source_grn_number") ||
          msg.includes("source_pi_numbers") ||
          msg.includes("invoice_payment")))
    );
  }

  function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    const msg = (error.message ?? "").toLowerCase();
    return (
      error.code === "PGRST205" || msg.includes("schema cache") || msg.includes("does not exist")
    );
  }

  function formatWriteError(tableName: string, error: { code?: string; message?: string }): string {
    if (isMissingTableError(error)) {
      setMissingTables((prev) => (prev.includes(tableName) ? prev : [...prev, tableName]));
      return `Table "public.${tableName}" is not created in Supabase yet. Run the Setup SQL in Supabase SQL Editor and click Re-check.`;
    }
    const msg = (error.message ?? "").toLowerCase();
    if (msg.includes("invalid api key") || msg.includes("jwt") || error.code === "401") {
      return "Database authentication failed (401 Invalid API key). Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.";
    }
    return error.message || `Database error on ${tableName}.`;
  }

  function ensureDatabaseConfigured(): boolean {
    if (isSupabaseConfigured) return true;
    toast.error(
      "Database credentials are not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to connect.",
    );
    return false;
  }

  async function copySetupSql() {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSetupSql(true);
      toast.success("SQL script copied. Paste and run it in Supabase SQL Editor.");
      setTimeout(() => setCopiedSetupSql(false), 2500);
    } catch {
      toast.error("Could not copy automatically. Expand the SQL preview below to copy manually.");
    }
  }

  function handlePurgeLegacyCacheAndResync() {
    try {
      const keysToPurge = [
        "ssa_erp_sale_orders_v1",
        "ssa_erp_party_phones_v1",
        "ssa_erp_direct_payments_v1",
        "ssa_erp_reminder_tasks_v1",
        "ssa_erp_debit_credit_notes_v1",
        "ssa_erp_tally_sync_state_v1",
        "ssa_private_cash_inventory_v1",
        "ssa_marketing_sales_stock_allocations_v1",
        "ssa_marketing_sales_invoices_v1",
        "ssa_marketing_sales_payments_v1",
        "ssa_po_wip_draft_v1",
      ];
      for (const k of keysToPurge) {
        window.localStorage.removeItem(k);
      }
      toast.success("Legacy cache purged. Re-syncing freshly from active Supabase project...");
      void fetchAllSupabaseData(true);
    } catch (err) {
      toast.error(
        "Failed to purge legacy cache: " + (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  function toDeterministicUuid(id: string): string {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return id;
    }
    let hex = "";
    for (let i = 0; i < id.length; i++) {
      hex += id.charCodeAt(i).toString(16);
    }
    hex = hex.padEnd(32, "0").slice(0, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  async function syncMissingSeedsToSupabase(seeds: MasterRecord[]) {
    if (!isSupabaseConfigured || seeds.length === 0) return;
    try {
      const fullPayload = seeds.map((s) => ({
        id: toDeterministicUuid(s.id),
        code: s.code,
        name: s.name,
        category: s.category,
        size: s.size ?? null,
        rate: s.rate ?? null,
        item_category: s.itemCategory ?? null,
        party_type: s.partyType ?? null,
        uom: s.uom ?? null,
        updated_at: s.updatedAt,
        status: s.status,
      }));
      const { error } = await supabase.from("masters").upsert(fullPayload, { onConflict: "id" });
      if (error && isMissingOptionalColumnError(error)) {
        const minimalFallback = seeds.map((s) => ({
          id: toDeterministicUuid(s.id),
          code: s.code,
          name: s.name,
          category: s.category,
          updated_at: s.updatedAt,
          status: s.status,
        }));
        await supabase.from("masters").upsert(minimalFallback, { onConflict: "id" });
      }
    } catch (err) {
      console.warn("[Supabase] Seed sync note:", err);
    }
  }

  async function syncMissingInventoryToSupabase(invList: InventoryItem[]) {
    if (!isSupabaseConfigured || invList.length === 0) return;
    try {
      const payload = invList.map((i) => ({
        id: toDeterministicUuid(i.id),
        code: i.code,
        name: i.name,
        on_hand: i.onHand,
        reorder_at: i.reorderAt,
        location: i.location,
      }));
      await supabase.from("inventory").upsert(payload, { onConflict: "id" });
    } catch (err) {
      console.warn("[Supabase] Inventory seed sync note:", err);
    }
  }

  async function syncSaleOrderToSupabase(order: SaleOrder) {
    if (!isSupabaseConfigured) return;
    try {
      const payloads = buildSaleOrderDbRow(order);
      const { error } = await supabase
        .from("sale_orders")
        .upsert(payloads.full as never, { onConflict: "id" });
      if (error && isMissingOptionalColumnError(error)) {
        await supabase.from("sale_orders").upsert(payloads.legacy as never, { onConflict: "id" });
      }
    } catch (err) {
      console.warn("[Supabase] Sale order sync note:", err);
    }
  }

  async function syncSaleOrdersListToSupabase(orders: SaleOrder[]) {
    if (!isSupabaseConfigured || orders.length === 0) return;
    for (const order of orders) {
      await syncSaleOrderToSupabase(order);
    }
  }

  async function deleteSaleOrderFromSupabase(saleOrderId: string) {
    if (!isSupabaseConfigured) return;
    try {
      await supabase.from("sale_orders").delete().eq("id", saleOrderId);
    } catch (err) {
      console.warn("[Supabase] Sale order delete note:", err);
    }
  }

  const fetchAllSupabaseData = useCallback(async (showErrorToast = true): Promise<boolean> => {
    setIsLoadingData(true);
    setDbError(null);
    setMissingTables([]);

    if (!isSupabaseConfigured) {
      setMasterRecords(INITIAL_MASTER_RECORDS);
      setInventoryRecords(INITIAL_INVENTORY_RECORDS);
      setStockMovements([]);
      setPurchaseOrders([]);
      setGoodsReceipts([]);
      setIsLoadingData(false);
      return true;
    }

    try {
      const [mastersRes, invRes, movRes, poRes, grnRes, soRes] = await Promise.all([
        supabase.from("masters").select("*"),
        supabase.from("inventory").select("*"),
        supabase.from("stock_movements").select("*"),
        supabase.from("purchase_orders").select("*"),
        supabase.from("goods_receipts").select("*"),
        supabase.from("sale_orders").select("*"),
      ]);

      const loadErrors: string[] = [];
      const missing: string[] = [];

      const seedByCode = new Map(
        INITIAL_MASTER_RECORDS.map((s) => [s.code.trim().toLowerCase(), s]),
      );

      if (mastersRes.error) {
        if (isMissingTableError(mastersRes.error)) {
          missing.push("masters");
        } else {
          console.error("[Supabase] Failed to load masters:", mastersRes.error);
          loadErrors.push(`masters (${mastersRes.error.message})`);
        }
      } else {
        const loadedMasters = (mastersRes.data ?? []).map((m) => {
          const mapped = mapMasterRow(m as Record<string, unknown>);
          const seed = seedByCode.get(mapped.code.trim().toLowerCase());
          if (!seed) return mapped;
          return {
            ...mapped,
            size: mapped.size ?? seed.size,
            rate: mapped.rate ?? seed.rate,
            uom: mapped.uom ?? seed.uom,
          };
        });
        if (loadedMasters.length === 0) {
          setMasterRecords(INITIAL_MASTER_RECORDS);
          void syncMissingSeedsToSupabase(INITIAL_MASTER_RECORDS);
        } else {
          const existingCodes = new Set(loadedMasters.map((m) => m.code.toLowerCase()));
          const missingSeeds = INITIAL_MASTER_RECORDS.filter(
            (s) => !existingCodes.has(s.code.toLowerCase()),
          );
          if (missingSeeds.length > 0) {
            setMasterRecords([...loadedMasters, ...missingSeeds]);
            void syncMissingSeedsToSupabase(missingSeeds);
          } else {
            setMasterRecords(loadedMasters);
          }
        }
      }

      if (invRes.error) {
        if (isMissingTableError(invRes.error)) {
          missing.push("inventory");
        } else {
          console.error("[Supabase] Failed to load inventory:", invRes.error);
          loadErrors.push(`inventory (${invRes.error.message})`);
        }
      } else {
        const mappedInventory: InventoryItem[] = (invRes.data ?? []).map((i) => ({
          id: i.id,
          code: i.code,
          name: i.name,
          onHand: Number(i.on_hand ?? 0),
          reorderAt: Number(i.reorder_at ?? 5),
          location: i.location || "Unassigned",
        }));
        if (mappedInventory.length === 0) {
          setInventoryRecords(INITIAL_INVENTORY_RECORDS);
          void syncMissingInventoryToSupabase(INITIAL_INVENTORY_RECORDS);
        } else {
          const existingCodes = new Set(mappedInventory.map((i) => i.code.toLowerCase()));
          const missingInv = INITIAL_INVENTORY_RECORDS.filter(
            (s) => !existingCodes.has(s.code.toLowerCase()),
          );
          const merged = [...mappedInventory, ...missingInv];
          setInventoryRecords(merged);
          if (missingInv.length > 0) {
            void syncMissingInventoryToSupabase(missingInv);
          }
        }
        setMovementItemId((prev) =>
          mappedInventory.some((item) => item.id === prev)
            ? prev
            : (mappedInventory[0]?.id ?? INITIAL_INVENTORY_RECORDS[0]?.id ?? ""),
        );
      }

      if (movRes.error) {
        if (isMissingTableError(movRes.error)) {
          missing.push("stock_movements");
        } else {
          console.error("[Supabase] Failed to load stock_movements:", movRes.error);
          loadErrors.push(`stock_movements (${movRes.error.message})`);
        }
      } else {
        setStockMovements(
          (movRes.data ?? []).map((s) => ({
            id: s.id,
            itemName: s.item_name,
            code: s.code,
            direction: (s.direction as MovementDirection) || "Receive",
            quantity: Number(s.quantity ?? 0),
            reference: s.reference || "—",
            date: s.date || "Today",
          })),
        );
      }

      if (poRes.error) {
        if (isMissingTableError(poRes.error)) {
          missing.push("purchase_orders");
        } else {
          console.error("[Supabase] Failed to load purchase_orders:", poRes.error);
          loadErrors.push(`purchase_orders (${poRes.error.message})`);
        }
      } else {
        const mappedOrders: PurchaseOrder[] = (poRes.data ?? []).map((p) => {
          const normalizedStatus = normalizeProcurementStatus(p.status);
          const rawItems = Array.isArray(p.items)
            ? (p.items as unknown as Array<Record<string, unknown>>)
            : [];
          const items: POItem[] = rawItems.map((it) => {
            const expectedQty = Number(
              it["expectedQty"] ?? it["packedQty"] ?? it["indentQty"] ?? 0,
            );
            const indentQty = it["indentQty"] !== undefined ? Number(it["indentQty"]) : expectedQty;
            const rawRate = it["rate"];
            const rate =
              rawRate !== undefined &&
              rawRate !== null &&
              rawRate !== "" &&
              Number.isFinite(Number(rawRate))
                ? Number(rawRate)
                : undefined;
            const rawGst = it["gstPercent"];
            const gstPercent =
              rawGst !== undefined &&
              rawGst !== null &&
              rawGst !== "" &&
              Number.isFinite(Number(rawGst))
                ? Number(rawGst)
                : undefined;
            return {
              id: String(it["id"] ?? globalThis.crypto.randomUUID()),
              itemName: String(it["itemName"] ?? ""),
              code: String(it["code"] ?? ""),
              expectedQty,
              indentQty,
              indentSize: it["indentSize"] ? String(it["indentSize"]) : undefined,
              uom: it["uom"] ? String(it["uom"]) : undefined,
              rate,
              gstPercent,
            };
          });
          return {
            id: p.id,
            poNumber: p.po_number,
            supplierName: p.supplier_name,
            date: p.date || "Today",
            status: normalizedStatus,
            items,
          };
        });
        setPurchaseOrders(mappedOrders);
      }

      let loadedCloudSaleOrders: SaleOrder[] = [];
      let saleOrdersTableExists = true;
      if (soRes.error) {
        if (isMissingTableError(soRes.error)) {
          missing.push("sale_orders");
          saleOrdersTableExists = false;
        } else {
          console.error("[Supabase] Failed to load sale_orders:", soRes.error);
          loadErrors.push(`sale_orders (${soRes.error.message})`);
        }
      } else {
        loadedCloudSaleOrders = (soRes.data ?? []).map((row) =>
          mapSaleOrderFromDbRow(row as Record<string, unknown>),
        );
      }

      if (grnRes.error) {
        if (isMissingTableError(grnRes.error)) {
          missing.push("goods_receipts");
        } else {
          console.error("[Supabase] Failed to load goods_receipts:", grnRes.error);
          loadErrors.push(`goods_receipts (${grnRes.error.message})`);
        }
      } else {
        const mappedReceipts: GoodsReceipt[] = (grnRes.data ?? []).map((r) => {
          const rawItems = Array.isArray(r.items)
            ? (r.items as unknown as Array<Record<string, unknown>>)
            : [];
          const items: GoodsReceiptItem[] = rawItems.map((it) => {
            const rawRate = it["rate"];
            const rate =
              rawRate !== undefined &&
              rawRate !== null &&
              rawRate !== "" &&
              Number.isFinite(Number(rawRate))
                ? Number(rawRate)
                : undefined;
            const piNum = String(it["piNumber"] ?? r.po_number ?? "");
            return {
              id: String(it["id"] ?? globalThis.crypto.randomUUID()),
              piNumber: piNum,
              piItemId: String(it["piItemId"] ?? ""),
              supplierName: String(it["supplierName"] ?? r.supplier_name ?? ""),
              itemName: String(it["itemName"] ?? ""),
              code: String(it["code"] ?? ""),
              size: it["size"] ? String(it["size"]) : undefined,
              uom: it["uom"] ? String(it["uom"]) : undefined,
              rate,
              orderedQty: Number(it["orderedQty"] ?? 0),
              receivedQty: Number(it["receivedQty"] ?? 0),
              isExtraItem: Boolean(it["isExtraItem"] || piNum.trim().toUpperCase() === "EXTRA"),
            };
          });

          const poNumbers = r.po_number
            ? r.po_number
                .split(",")
                .map((s: string) => s.trim())
                .filter(Boolean)
            : Array.from(new Set(items.map((i) => i.piNumber)));

          const supplierNames = r.supplier_name
            ? r.supplier_name
                .split(",")
                .map((s: string) => s.trim())
                .filter(Boolean)
            : Array.from(new Set(items.map((i) => i.supplierName)));

          const parsedMeta = parseReceiptNotes(r.notes, r.id);

          return {
            id: r.id,
            grnNumber: parsedMeta.grnNumber,
            poNumbers,
            supplierNames,
            date: r.date || "Today",
            notes: parsedMeta.displayNotes,
            receivingMode: parsedMeta.receivingMode,
            approvalStatus: parsedMeta.approvalStatus,
            creditNotes: parsedMeta.creditNotes,
            vendorBill: parsedMeta.vendorBill,
            targetPartyId: parsedMeta.targetPartyId,
            targetPartyName: parsedMeta.targetPartyName,
            partyConfirmationNote: parsedMeta.partyConfirmationNote,
            linkedSaleOrderId: parsedMeta.linkedSaleOrderId,
            linkedSaleOrderNumber: parsedMeta.linkedSaleOrderNumber,
            items,
          };
        });
        setGoodsReceipts(mappedReceipts);

        const rateMap = new Map<string, number>();
        const rateSource =
          !mastersRes.error && Array.isArray(mastersRes.data) && mastersRes.data.length > 0
            ? mastersRes.data.map((m) => mapMasterRow(m as Record<string, unknown>))
            : INITIAL_MASTER_RECORDS;
        for (const rec of rateSource) {
          if (rec.category === "Items" && rec.rate !== undefined) {
            rateMap.set(rec.code.trim().toLowerCase(), rec.rate);
          }
        }
        setSaleOrders((prev) => {
          const combinedMap = new Map<string, SaleOrder>();
          for (const so of loadedCloudSaleOrders) {
            combinedMap.set(so.id, so);
          }
          const localOnlyToSync: SaleOrder[] = [];
          for (const localSo of prev) {
            if (!combinedMap.has(localSo.id)) {
              combinedMap.set(localSo.id, localSo);
              localOnlyToSync.push(localSo);
            }
          }
          const combined = Array.from(combinedMap.values());
          const merged = mergeSaleOrdersWithReceipts(combined, mappedReceipts, rateMap);
          persistSaleOrders(merged);
          if (saleOrdersTableExists && localOnlyToSync.length > 0) {
            void syncSaleOrdersListToSupabase(localOnlyToSync);
          }
          return merged;
        });
      }

      if (grnRes.error && !soRes.error) {
        setSaleOrders((prev) => {
          const combinedMap = new Map<string, SaleOrder>();
          for (const so of loadedCloudSaleOrders) {
            combinedMap.set(so.id, so);
          }
          const localOnlyToSync: SaleOrder[] = [];
          for (const localSo of prev) {
            if (!combinedMap.has(localSo.id)) {
              combinedMap.set(localSo.id, localSo);
              localOnlyToSync.push(localSo);
            }
          }
          const merged = Array.from(combinedMap.values());
          persistSaleOrders(merged);
          if (localOnlyToSync.length > 0) {
            void syncSaleOrdersListToSupabase(localOnlyToSync);
          }
          return merged;
        });
      }

      if (missing.length > 0) {
        console.warn(
          `[Supabase] Setup required — missing table(s) in schema cache: ${missing.join(", ")}`,
        );
        setMissingTables(missing);
      }

      if (loadErrors.length > 0) {
        const summary = `Database load error: ${loadErrors[0]}`;
        setDbError(summary);
        if (showErrorToast) {
          toast.error(summary);
        }
        return false;
      }
      return missing.length === 0;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to connect to Supabase.";
      console.error("[Supabase] Unexpected load failure:", err);
      setDbError(message);
      if (showErrorToast) {
        toast.error(`Database connection failed: ${message}`);
      }
      return false;
    } finally {
      setIsLoadingData(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void fetchAllSupabaseData(false);
  }, [fetchAllSupabaseData]);

  async function toggleStatus(id: string, currentStatus: RecordStatus) {
    if (!ensureDatabaseConfigured()) return;
    const newStatus: RecordStatus = currentStatus === "Active" ? "Inactive" : "Active";
    const updatedAt = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    try {
      const { error } = await supabase
        .from("masters")
        .update({ status: newStatus, updated_at: updatedAt })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.warn("[Supabase] Failed to toggle status:", error);
        toast.error(formatWriteError("masters", error));
        return;
      }

      setMasterRecords((records) =>
        records.map((r) => (r.id === id ? { ...r, status: newStatus, updatedAt } : r)),
      );
      toast.success(`Status updated to ${newStatus}.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Status update exception:", e);
      toast.error(`Failed to update status: ${message}`);
    }
  }

  async function updateMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingRecord) return;
    if (!ensureDatabaseConfigured()) return;
    const code = editMasterCode.trim();
    const name = editMasterName.trim();
    const status = editMasterStatus;
    if (!code || !name) return;

    setIsUpdatingMaster(true);

    const updatedAt = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    const editingUomConverter = editingRecord.category === "UoM" && isUomConverter(editingRecord);
    const finalUom = editingUomConverter
      ? `${editMasterUomBaseQty || "1"} ${editMasterSize || "unit"} = ${editMasterUomConvQty || "1"} ${editMasterItemCategory || "unit"}`
      : editingRecord.category === "Items"
        ? editMasterUom
        : undefined;

    const updated: MasterRecord = {
      ...editingRecord,
      code,
      name,
      status,
      ...(editingRecord.category === "Items" || editingUomConverter
        ? {
            size: editMasterSize.trim() || undefined,
            itemCategory: editMasterItemCategory.trim() || undefined,
            uom: finalUom || undefined,
          }
        : editingRecord.category === "Party"
          ? {
              partyType: editPartyType,
              phone: editMasterPhone.trim() || undefined,
            }
          : editingRecord.category === "UoM"
            ? {
                size: undefined,
                itemCategory: undefined,
                uom: undefined,
              }
            : {}),
      updatedAt,
    };

    try {
      const baseUpdate = {
        code: updated.code,
        name: updated.name,
        category: updated.category,
        status: updated.status,
        updated_at: updated.updatedAt,
      };
      const fallbackPartyUpdate =
        updated.category === "Party"
          ? {
              ...baseUpdate,
              item_category: updated.partyType ?? "Customer",
              uom: updated.phone ?? null,
            }
          : baseUpdate;
      const extendedUpdate =
        updated.category === "Items" || updated.category === "UoM"
          ? {
              ...baseUpdate,
              size: updated.size ?? null,
              item_category: updated.itemCategory ?? null,
              uom: updated.uom ?? null,
            }
          : updated.category === "Party"
            ? {
                ...fallbackPartyUpdate,
                party_type: updated.partyType ?? "Customer",
                phone: updated.phone ?? null,
              }
            : baseUpdate;

      if (updated.category === "Party") {
        saveStoredPartyPhone(updated.id, updated.name, updated.phone);
      }

      let { data: savedRow, error } = await supabase
        .from("masters")
        .update(extendedUpdate)
        .eq("id", updated.id)
        .select()
        .single();

      if (
        error &&
        (updated.category === "Items" ||
          updated.category === "UoM" ||
          updated.category === "Party") &&
        isMissingOptionalColumnError(error)
      ) {
        const fallback = await supabase
          .from("masters")
          .update(updated.category === "Party" ? fallbackPartyUpdate : baseUpdate)
          .eq("id", updated.id)
          .select()
          .single();
        savedRow = fallback.data;
        error = fallback.error;
      }

      if (error) {
        console.warn("[Supabase] Failed to update master record:", error);
        toast.error(formatWriteError("masters", error));
        return;
      }

      if (updated.category === "Items") {
        const { error: invSyncError } = await supabase
          .from("inventory")
          .update({ code: updated.code, name: updated.name })
          .eq("id", updated.id);
        if (invSyncError) {
          console.error("[Supabase] Failed to sync inventory item:", invSyncError);
          toast.error(`Record saved, but inventory sync failed: ${invSyncError.message}`);
        } else {
          setInventoryRecords((items) =>
            items.map((item) =>
              item.id === updated.id ? { ...item, code: updated.code, name: updated.name } : item,
            ),
          );
        }
      }

      const confirmedRecord = savedRow
        ? mapMasterRow(savedRow as Record<string, unknown>)
        : updated;

      setMasterRecords((records) =>
        records.map((r) => (r.id === confirmedRecord.id ? confirmedRecord : r)),
      );
      toast.success(`${confirmedRecord.name} updated.`);
      closeEditMasterPage();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Update exception:", e);
      toast.error(`Failed to save changes: ${message}`);
    } finally {
      setIsUpdatingMaster(false);
    }
  }

  const filteredMasters = masterRecords.filter((record) => {
    const matchesCategory =
      masterDetailPage === null
        ? masterCategoryTab === "All" || record.category === masterCategoryTab
        : record.category === masterCategoryTab;
    let matchesStatus = true;
    if (masterDetailPage === "UoM") {
      if (masterStatusFilter === "Base Units") {
        matchesStatus = !isUomConverter(record);
      } else {
        matchesStatus =
          isUomConverter(record) &&
          (masterStatusFilter === "All" || record.status === masterStatusFilter);
      }
    } else if (masterDetailPage === "Party") {
      if (
        masterStatusFilter === "Customer" ||
        masterStatusFilter === "Vendor" ||
        masterStatusFilter === "Both"
      ) {
        matchesStatus = record.partyType === masterStatusFilter;
      } else if (masterStatusFilter === "Active" || masterStatusFilter === "Inactive") {
        matchesStatus = record.status === masterStatusFilter;
      }
    } else if (masterDetailPage !== null && masterStatusFilter !== "All") {
      matchesStatus = record.status === masterStatusFilter;
    }
    const search = masterSearch.trim().toLowerCase();
    const matchesSearch =
      search.length === 0 ||
      record.code.toLowerCase().includes(search) ||
      record.name.toLowerCase().includes(search) ||
      record.category.toLowerCase().includes(search) ||
      (record.partyType?.toLowerCase().includes(search) ?? false) ||
      (record.partyType === "Both" && ("customer".includes(search) || "vendor".includes(search))) ||
      (record.size?.toLowerCase().includes(search) ?? false) ||
      (record.itemCategory?.toLowerCase().includes(search) ?? false) ||
      (record.uom?.toLowerCase().includes(search) ?? false);
    return matchesCategory && matchesStatus && matchesSearch;
  });

  async function saveMasterRecord(options: {
    code: string;
    name: string;
    size?: string | undefined;
    category: MasterCategory;
    partyType?: PartyType | undefined;
    phone?: string | undefined;
    status: RecordStatus;
    itemCategory?: string | undefined;
    uom?: string | undefined;
    stayOnPage?: boolean | undefined;
  }): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;
    const code = options.code.trim();
    const name = options.name.trim();
    if (!code || !name) return false;

    setIsSavingMaster(true);
    setCreateFeedback(null);

    const newRecord: MasterRecord = {
      id: globalThis.crypto.randomUUID(),
      code,
      name,
      category: options.category,
      ...(options.category === "Party"
        ? {
            partyType: options.partyType ?? "Customer",
            phone: options.phone?.trim() || undefined,
          }
        : {}),
      ...(options.category === "Items" || options.category === "UoM"
        ? {
            size: options.size?.trim() || undefined,
            itemCategory: options.itemCategory?.trim() || undefined,
            uom: options.uom || undefined,
          }
        : {}),
      updatedAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      status: options.status,
    };

    try {
      const basePayload = {
        id: newRecord.id,
        code: newRecord.code,
        name: newRecord.name,
        category: newRecord.category,
        updated_at: newRecord.updatedAt,
        status: newRecord.status,
      };
      const fallbackPartyPayload =
        newRecord.category === "Party"
          ? {
              ...basePayload,
              item_category: newRecord.partyType ?? "Customer",
              uom: newRecord.phone ?? null,
            }
          : basePayload;
      const extendedPayload =
        newRecord.category === "Items" || newRecord.category === "UoM"
          ? {
              ...basePayload,
              size: newRecord.size ?? null,
              item_category: newRecord.itemCategory ?? null,
              uom: newRecord.uom ?? null,
            }
          : newRecord.category === "Party"
            ? {
                ...fallbackPartyPayload,
                party_type: newRecord.partyType ?? "Customer",
                phone: newRecord.phone ?? null,
              }
            : basePayload;

      if (newRecord.category === "Party") {
        saveStoredPartyPhone(newRecord.id, newRecord.name, newRecord.phone);
      }

      let { data: savedMaster, error: masterErr } = await supabase
        .from("masters")
        .upsert(extendedPayload, { onConflict: "id" })
        .select()
        .single();

      if (
        masterErr &&
        (newRecord.category === "Items" ||
          newRecord.category === "UoM" ||
          newRecord.category === "Party") &&
        isMissingOptionalColumnError(masterErr)
      ) {
        const fallback = await supabase
          .from("masters")
          .upsert(newRecord.category === "Party" ? fallbackPartyPayload : basePayload, {
            onConflict: "id",
          })
          .select()
          .single();
        savedMaster = fallback.data;
        masterErr = fallback.error;
      }

      if (masterErr) {
        console.warn("[Supabase] Masters save failed:", masterErr);
        toast.error(formatWriteError("masters", masterErr));
        return false;
      }

      let confirmedInventoryItem: InventoryItem | null = null;
      if (newRecord.category === "Items") {
        const newInvItem: InventoryItem = {
          id: newRecord.id,
          code,
          name,
          onHand: 0,
          reorderAt: 5,
          location: "Unassigned",
        };
        const { data: savedInv, error: invErr } = await supabase
          .from("inventory")
          .upsert(
            {
              id: newInvItem.id,
              code: newInvItem.code,
              name: newInvItem.name,
              on_hand: newInvItem.onHand,
              reorder_at: newInvItem.reorderAt,
              location: newInvItem.location,
            },
            { onConflict: "id" },
          )
          .select()
          .single();

        if (invErr) {
          console.error("[Supabase] Inventory insert failed:", invErr);
          await supabase.from("masters").delete().eq("id", newRecord.id);
          toast.error(`Failed to initialize inventory for item: ${invErr.message}`);
          return false;
        }

        confirmedInventoryItem = savedInv
          ? {
              id: savedInv.id,
              code: savedInv.code,
              name: savedInv.name,
              onHand: Number(savedInv.on_hand ?? 0),
              reorderAt: Number(savedInv.reorder_at ?? 5),
              location: savedInv.location || "Unassigned",
            }
          : newInvItem;
      }

      const confirmedMaster = savedMaster
        ? mapMasterRow(savedMaster as Record<string, unknown>)
        : newRecord;

      setMasterRecords((records) => [confirmedMaster, ...records]);
      if (confirmedInventoryItem) {
        setInventoryRecords((records) => [confirmedInventoryItem, ...records]);
      }

      setMasterCategoryTab(confirmedMaster.category);
      setMasterSearch("");
      resetCreateMasterForm(confirmedMaster.category);
      setMasterDialogOpen(false);
      toast.success(`${confirmedMaster.name} (${confirmedMaster.code}) saved to database.`);
      if (options.stayOnPage) {
        setCreateFeedback(`${confirmedMaster.name} (${confirmedMaster.code}) saved.`);
      } else {
        setMasterCreatePageOpen(false);
      }
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Masters save exception:", e);
      toast.error(`Failed to save record: ${message}`);
      return false;
    } finally {
      setIsSavingMaster(false);
    }
  }

  async function addMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const stayOnPage = submitter?.dataset?.["action"] === "save-and-add";

    const code = masterCreatePageOpen
      ? newMasterCode
      : String(formData.get("code") ?? newMasterCode);
    const name = masterCreatePageOpen
      ? newMasterName
      : String(formData.get("name") ?? newMasterName);

    if (newMasterCategory === "Party" && !newPartyType) {
      toast.error("Please select whether this Party is a Customer, Vendor, or Both.");
      return;
    }

    const isCreatingUomConverter = newMasterCategory === "UoM" && uomCreateMode === "converter";
    if (isCreatingUomConverter && (!newMasterSize.trim() || !newMasterItemCategory.trim())) {
      toast.error("Please select both Base Unit and Converter Unit.");
      return;
    }
    const finalUom = isCreatingUomConverter
      ? `${newMasterUomBaseQty || "1"} ${newMasterSize || "unit"} = ${newMasterUomConvQty || "1"} ${newMasterItemCategory || "unit"}`
      : newMasterCategory === "Items"
        ? newMasterUom
        : undefined;

    const phoneValue = masterCreatePageOpen
      ? newMasterPhone
      : String(formData.get("phone") ?? newMasterPhone);

    const saved = await saveMasterRecord({
      code,
      name,
      size: newMasterCategory === "Items" || isCreatingUomConverter ? newMasterSize : undefined,
      category: newMasterCategory,
      partyType: newMasterCategory === "Party" ? (newPartyType as PartyType) : undefined,
      phone: newMasterCategory === "Party" ? phoneValue : undefined,
      status: newMasterStatus,
      itemCategory:
        newMasterCategory === "Items" || isCreatingUomConverter ? newMasterItemCategory : undefined,
      uom: finalUom,
      stayOnPage,
    });
    if (saved) {
      if (newMasterCategory === "UoM" && !stayOnPage) {
        setMasterStatusFilter(uomCreateMode === "base-unit" ? "Base Units" : "All");
      }
      formElement.reset();
    }
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ensureDatabaseConfigured()) return;
    const formData = new FormData(event.currentTarget);
    const quantity = Number(formData.get("quantity"));
    const reference = String(formData.get("reference") ?? "").trim();
    const dateValue = String(formData.get("date") ?? "");
    const item = inventoryRecords.find((record) => record.id === movementItemId);
    if (!item || !Number.isFinite(quantity) || quantity <= 0 || !dateValue) return;

    setIsSavingMovement(true);

    const movementDate = new Date(`${dateValue}T12:00:00`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const movement: StockMovement = {
      id: globalThis.crypto.randomUUID(),
      itemName: item.name,
      code: item.code,
      direction: movementDirection,
      quantity,
      reference: reference || "—",
      date: movementDate,
    };

    const change = movementDirection === "Receive" ? quantity : -quantity;
    const newOnHand = item.onHand + change;

    try {
      const { data: savedMov, error: movErr } = await supabase
        .from("stock_movements")
        .insert({
          id: movement.id,
          item_name: movement.itemName,
          code: movement.code,
          direction: movement.direction,
          quantity: movement.quantity,
          reference: movement.reference,
          date: movement.date,
        })
        .select()
        .single();

      if (movErr) {
        console.warn("[Supabase] Stock movement insert failed:", movErr);
        toast.error(formatWriteError("stock_movements", movErr));
        return;
      }

      const { error: invErr } = await supabase
        .from("inventory")
        .update({ on_hand: newOnHand })
        .eq("id", item.id)
        .select()
        .single();

      if (invErr) {
        console.warn("[Supabase] Inventory balance update failed:", invErr);
        await supabase.from("stock_movements").delete().eq("id", movement.id);
        toast.error(formatWriteError("inventory", invErr));
        return;
      }

      const confirmedMovement: StockMovement = savedMov
        ? {
            id: savedMov.id,
            itemName: savedMov.item_name,
            code: savedMov.code,
            direction: (savedMov.direction as MovementDirection) || movement.direction,
            quantity: Number(savedMov.quantity ?? movement.quantity),
            reference: savedMov.reference || "—",
            date: savedMov.date || movement.date,
          }
        : movement;

      setInventoryRecords((records) =>
        records.map((record) =>
          record.id === item.id ? { ...record, onHand: newOnHand } : record,
        ),
      );
      setStockMovements((movements) => [confirmedMovement, ...movements]);
      toast.success("Stock movement saved.");
      setMovementDialogOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Stock movement exception:", e);
      toast.error(`Failed to save stock movement: ${message}`);
    } finally {
      setIsSavingMovement(false);
    }
  }

  async function handleQuickCreateItemMaster(payload: {
    code: string;
    name: string;
    size?: string | undefined;
    uom?: string | undefined;
  }): Promise<ItemMasterOption | null> {
    if (!ensureDatabaseConfigured()) return null;
    const code = payload.code.trim();
    const name = payload.name.trim();
    if (!code || !name) return null;

    const newRecord: MasterRecord = {
      id: globalThis.crypto.randomUUID(),
      code,
      name,
      category: "Items",
      size: payload.size?.trim() || undefined,
      uom: payload.uom?.trim() || undefined,
      updatedAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      status: "Active",
    };

    try {
      const basePayload = {
        id: newRecord.id,
        code: newRecord.code,
        name: newRecord.name,
        category: newRecord.category,
        updated_at: newRecord.updatedAt,
        status: newRecord.status,
      };
      const extendedPayload = {
        ...basePayload,
        size: newRecord.size ?? null,
        item_category: null,
        uom: newRecord.uom ?? null,
      };

      let { data: savedMaster, error: masterErr } = await supabase
        .from("masters")
        .upsert(extendedPayload, { onConflict: "id" })
        .select()
        .single();

      if (masterErr && isMissingOptionalColumnError(masterErr)) {
        const fallback = await supabase
          .from("masters")
          .upsert(basePayload, { onConflict: "id" })
          .select()
          .single();
        savedMaster = fallback.data;
        masterErr = fallback.error;
      }

      if (masterErr) {
        toast.error(formatWriteError("masters", masterErr));
        return null;
      }

      const newInvItem: InventoryItem = {
        id: newRecord.id,
        code,
        name,
        onHand: 0,
        reorderAt: 5,
        location: "Unassigned",
      };
      const { data: savedInv, error: invErr } = await supabase
        .from("inventory")
        .upsert(
          {
            id: newInvItem.id,
            code: newInvItem.code,
            name: newInvItem.name,
            on_hand: newInvItem.onHand,
            reorder_at: newInvItem.reorderAt,
            location: newInvItem.location,
          },
          { onConflict: "id" },
        )
        .select()
        .single();

      if (invErr) {
        await supabase.from("masters").delete().eq("id", newRecord.id);
        toast.error(`Failed to initialize inventory for item: ${invErr.message}`);
        return null;
      }

      const confirmedMaster = savedMaster
        ? mapMasterRow(savedMaster as Record<string, unknown>)
        : newRecord;
      const confirmedInventoryItem: InventoryItem = savedInv
        ? {
            id: savedInv.id,
            code: savedInv.code,
            name: savedInv.name,
            onHand: Number(savedInv.on_hand ?? 0),
            reorderAt: Number(savedInv.reorder_at ?? 5),
            location: savedInv.location || "Unassigned",
          }
        : newInvItem;

      setMasterRecords((records) => [confirmedMaster, ...records]);
      setInventoryRecords((records) => [confirmedInventoryItem, ...records]);
      toast.success(`${confirmedMaster.name} (${confirmedMaster.code}) saved to Item Master.`);
      return {
        id: confirmedMaster.id,
        code: confirmedMaster.code,
        name: confirmedMaster.name,
        size: confirmedMaster.size,
        rate: confirmedMaster.rate,
        uom: confirmedMaster.uom,
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to create item master: ${message}`);
      return null;
    }
  }

  async function handleCreateIndent(payload: {
    indentNumber: string;
    supplierName: string;
    date: string;
    items: POItem[];
  }): Promise<PurchaseOrder | null> {
    if (!ensureDatabaseConfigured()) return null;
    setIsSavingProcurement(true);
    const newOrder: PurchaseOrder = {
      id: globalThis.crypto.randomUUID(),
      poNumber: payload.indentNumber,
      supplierName: payload.supplierName,
      date: payload.date,
      status: "Purchase Request Created",
      items: payload.items,
    };

    try {
      const { error } = await supabase
        .from("purchase_orders")
        .insert({
          id: newOrder.id,
          po_number: newOrder.poNumber,
          supplier_name: newOrder.supplierName,
          date: newOrder.date,
          status: newOrder.status,
          items: newOrder.items as unknown as Json,
        })
        .select()
        .single();

      if (error) {
        console.warn("[Supabase] Purchase Order insert failed:", error);
        toast.error(formatWriteError("purchase_orders", error));
        return null;
      }

      setPurchaseOrders((prev) => [newOrder, ...prev]);
      toast.success(
        `Purchase Order (PO) ${newOrder.poNumber} created for ${newOrder.supplierName}.`,
      );
      return newOrder;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to save Purchase Order: ${message}`);
      return null;
    } finally {
      setIsSavingProcurement(false);
    }
  }

  async function handleUpdateIndent(
    orderId: string,
    payload: {
      supplierName: string;
      date: string;
      items: POItem[];
    },
  ): Promise<PurchaseOrder | null> {
    if (!ensureDatabaseConfigured()) return null;

    const existingOrder = purchaseOrders.find((o) => o.id === orderId);
    if (!existingOrder) {
      toast.error("Purchase Order not found.");
      return null;
    }

    const localLockCheck = validatePurchaseRequestEditMutation({
      order: existingOrder,
      goodsReceipts,
      saleOrders,
    });
    if (!localLockCheck.allowed) {
      toast.error(localLockCheck.error);
      return null;
    }

    setIsSavingProcurement(true);
    try {
      // Backend / database lock verification before applying mutation
      const { data: dbOrder, error: fetchErr } = await supabase
        .from("purchase_orders")
        .select("id, po_number, status")
        .eq("id", orderId)
        .single();

      if (fetchErr || !dbOrder) {
        toast.error("Could not verify Purchase Order status in database.");
        return null;
      }

      if (dbOrder.status !== "Purchase Request Created") {
        toast.error(
          `Edit rejected: ${dbOrder.po_number} is already ${getProcurementStatusLabel(dbOrder.status)} and locked in the database.`,
        );
        await loadData(false);
        return null;
      }

      const { data: updatedRow, error: updateErr } = await supabase
        .from("purchase_orders")
        .update({
          supplier_name: payload.supplierName,
          date: payload.date,
          items: payload.items as unknown as Json,
        })
        .eq("id", orderId)
        .eq("status", "Purchase Request Created")
        .select()
        .single();

      if (updateErr || !updatedRow) {
        console.warn("[Supabase] Purchase Order update rejected:", updateErr);
        toast.error(
          updateErr
            ? formatWriteError("purchase_orders", updateErr)
            : "Edit rejected: Purchase Order status changed and is now locked.",
        );
        await loadData(false);
        return null;
      }

      const updatedOrder: PurchaseOrder = {
        ...existingOrder,
        supplierName: payload.supplierName,
        date: payload.date,
        items: payload.items,
      };
      setPurchaseOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
      toast.success(`Purchase Order ${existingOrder.poNumber} updated.`);
      return updatedOrder;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to update Purchase Order: ${message}`);
      return null;
    } finally {
      setIsSavingProcurement(false);
    }
  }

  async function handleReopenPurchaseRequest(
    orderId: string,
    authorizedByRole: boolean,
  ): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingOrder = purchaseOrders.find((o) => o.id === orderId);
    if (!existingOrder) {
      toast.error("Purchase Order not found.");
      return false;
    }

    const reopenCheck = validatePurchaseRequestReopen({
      order: existingOrder,
      goodsReceipts,
      saleOrders,
      authorizedByRole,
    });
    if (!reopenCheck.allowed) {
      toast.error(reopenCheck.error);
      return false;
    }

    setIsSavingProcurement(true);
    try {
      const { data: updatedRow, error } = await supabase
        .from("purchase_orders")
        .update({ status: "Purchase Request Created" })
        .eq("id", orderId)
        .in("status", ["Approved", "Sent to Vendor"])
        .select()
        .single();

      if (error || !updatedRow) {
        console.warn("[Supabase] Reopen PO failed:", error);
        toast.error(
          error
            ? formatWriteError("purchase_orders", error)
            : "Cannot reopen Purchase Order because its status changed.",
        );
        return false;
      }

      setPurchaseOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: "Purchase Request Created" } : o)),
      );
      toast.success(
        `${existingOrder.poNumber} reopened to Pending Approval and unlocked for editing.`,
      );
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to reopen Purchase Order: ${message}`);
      return false;
    } finally {
      setIsSavingProcurement(false);
    }
  }

  async function handleApprovePurchaseRequest(orderId: string): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;
    const targetOrder = purchaseOrders.find((o) => o.id === orderId);
    if (targetOrder) {
      const transitionCheck = validatePIStatusTransition(targetOrder.status, "Approved");
      if (!transitionCheck.allowed) {
        toast.error(transitionCheck.error);
        return false;
      }
    }
    setIsSavingProcurement(true);
    try {
      const { error } = await supabase
        .from("purchase_orders")
        .update({ status: "Approved" })
        .eq("id", orderId)
        .select()
        .single();

      if (error) {
        console.warn("[Supabase] Purchase Order approval failed:", error);
        toast.error(formatWriteError("purchase_orders", error));
        return false;
      }

      setPurchaseOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: "Approved" } : o)),
      );
      toast.success("Purchase Order (PO) approved successfully.");
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to approve Purchase Order: ${message}`);
      return false;
    } finally {
      setIsSavingProcurement(false);
    }
  }

  async function handleSaveVendorPhone(payload: {
    vendorId?: string | undefined;
    supplierName: string;
    phone: string;
  }): Promise<string | null> {
    const cleanPhone = payload.phone.trim();
    const cleanName = payload.supplierName.trim();
    if (!cleanPhone || !cleanName) return null;

    const existingParty = masterRecords.find(
      (r) =>
        r.category === "Party" &&
        ((payload.vendorId && r.id === payload.vendorId) ||
          r.name.trim().toLowerCase() === cleanName.toLowerCase()),
    );

    if (existingParty) {
      saveStoredPartyPhone(existingParty.id, existingParty.name, cleanPhone);
      if (isSupabaseConfigured) {
        const updatedAt = new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const { error } = await supabase
          .from("masters")
          .update({ phone: cleanPhone, updated_at: updatedAt })
          .eq("id", existingParty.id);
        if (error && isMissingOptionalColumnError(error)) {
          await supabase
            .from("masters")
            .update({ uom: cleanPhone, updated_at: updatedAt })
            .eq("id", existingParty.id);
        }
      }
      setMasterRecords((records) =>
        records.map((r) => (r.id === existingParty.id ? { ...r, phone: cleanPhone } : r)),
      );
      toast.success(`Saved WhatsApp number for ${existingParty.name} in Party Master.`);
      return cleanPhone;
    }

    const vendorCode = `VND-${String(masterRecords.filter((r) => r.category === "Party").length + 101)}`;
    const saved = await saveMasterRecord({
      code: vendorCode,
      name: cleanName,
      category: "Party",
      partyType: "Vendor",
      phone: cleanPhone,
      status: "Active",
      stayOnPage: true,
    });
    return saved ? cleanPhone : null;
  }

  async function handleSendToVendor(orderId: string): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;
    const targetOrder = purchaseOrders.find((o) => o.id === orderId);
    if (targetOrder) {
      const transitionCheck = validatePIStatusTransition(targetOrder.status, "Sent to Vendor");
      if (!transitionCheck.allowed) {
        toast.error(transitionCheck.error);
        return false;
      }
    }
    setIsSavingProcurement(true);
    try {
      const { error } = await supabase
        .from("purchase_orders")
        .update({ status: "Sent to Vendor" })
        .eq("id", orderId)
        .select()
        .single();

      if (error) {
        console.warn("[Supabase] Send to Vendor failed:", error);
        toast.error(formatWriteError("purchase_orders", error));
        return false;
      }

      setPurchaseOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: "Sent to Vendor" } : o)),
      );
      toast.success("Purchase Order (PO) sent to vendor.");
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to update status: ${message}`);
      return false;
    } finally {
      setIsSavingProcurement(false);
    }
  }

  async function handleSaveReceiving(receipt: {
    grnNumber: string;
    poNumbers: string[];
    supplierNames: string[];
    date: string;
    notes: string;
    receivingMode: ReceivingMode;
    targetPartyId?: string | undefined;
    targetPartyName?: string | undefined;
    partyConfirmationNote?: string | undefined;
    items: GoodsReceiptItem[];
  }): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;
    const grnEligibility = validateGRNReceiptEligibility(receipt.poNumbers, purchaseOrders);
    if (!grnEligibility.allowed) {
      toast.error(grnEligibility.error);
      return false;
    }

    const isDirectShipment = receipt.receivingMode === "Direct Shipment";

    if (isDirectShipment) {
      const dsCheck = validateDirectShipmentReceipt({
        targetPartyName: receipt.targetPartyName,
        items: receipt.items,
        purchaseOrders,
        goodsReceipts,
      });
      if (!dsCheck.valid) {
        toast.error(dsCheck.error);
        return false;
      }
    }

    setIsSavingReceiving(true);

    const newReceiptId = globalThis.crypto.randomUUID();
    const linkedSaleOrderId = isDirectShipment ? globalThis.crypto.randomUUID() : undefined;
    const linkedSaleOrderNumber = isDirectShipment ? getNextSaleOrderNumber(saleOrders) : undefined;

    const fullNotes = serializeReceiptNotes(receipt.grnNumber, receipt.notes, {
      mode: receipt.receivingMode,
      approvalStatus: "Pending Approval",
      creditNotes: [],
      vendorBill: undefined,
      targetPartyId: receipt.targetPartyId,
      targetPartyName: receipt.targetPartyName,
      partyConfirmationNote: receipt.partyConfirmationNote,
      linkedSaleOrderId,
      linkedSaleOrderNumber,
    });
    const poNumbersStr = receipt.poNumbers.join(", ");
    const supplierNamesStr = receipt.supplierNames.join(", ");

    const newReceipt: GoodsReceipt = {
      id: newReceiptId,
      grnNumber: receipt.grnNumber,
      poNumbers: receipt.poNumbers,
      supplierNames: receipt.supplierNames,
      date: receipt.date,
      notes: receipt.notes,
      receivingMode: receipt.receivingMode,
      approvalStatus: "Pending Approval",
      creditNotes: [],
      vendorBill: undefined,
      targetPartyId: receipt.targetPartyId,
      targetPartyName: receipt.targetPartyName,
      partyConfirmationNote: receipt.partyConfirmationNote,
      linkedSaleOrderId,
      linkedSaleOrderNumber,
      items: receipt.items,
    };

    try {
      const { error: grnErr } = await supabase.from("goods_receipts").insert({
        id: newReceipt.id,
        po_number: poNumbersStr,
        supplier_name: supplierNamesStr,
        date: newReceipt.date,
        notes: fullNotes,
        items: newReceipt.items as unknown as Json,
      });

      if (grnErr) {
        console.warn("[Supabase] Goods receipt insert failed:", grnErr);
        toast.error(formatWriteError("goods_receipts", grnErr));
        return false;
      }

      // Only update warehouse inventory & stock movements for standard Warehouse Receiving.
      // Direct Shipments go straight from vendor to target party without touching godown stock.
      const movementsToAdd: StockMovement[] = [];
      let updatedInventory = [...inventoryRecords];

      if (!isDirectShipment) {
        for (const it of receipt.items) {
          if (it.receivedQty <= 0) continue;

          const movementId = globalThis.crypto.randomUUID();
          const movement: StockMovement = {
            id: movementId,
            itemName: it.itemName,
            code: it.code,
            direction: "Receive",
            quantity: it.receivedQty,
            reference: `${receipt.grnNumber} (${it.piNumber})`,
            date: receipt.date,
          };
          movementsToAdd.push(movement);

          try {
            await supabase.from("stock_movements").insert({
              id: movement.id,
              item_name: movement.itemName,
              code: movement.code,
              direction: movement.direction,
              quantity: movement.quantity,
              reference: movement.reference,
              date: movement.date,
            });
          } catch (movErr) {
            console.warn("[Supabase] Failed to log stock movement for receiving:", movErr);
          }

          const existingInv = updatedInventory.find(
            (inv) => inv.code.toLowerCase() === it.code.toLowerCase(),
          );

          if (existingInv) {
            const newQty = existingInv.onHand + it.receivedQty;
            updatedInventory = updatedInventory.map((inv) =>
              inv.id === existingInv.id ? { ...inv, onHand: newQty } : inv,
            );

            try {
              await supabase.from("inventory").update({ on_hand: newQty }).eq("id", existingInv.id);
            } catch (invUpErr) {
              console.warn("[Supabase] Failed to update inventory stock:", invUpErr);
            }
          } else {
            const newInv: InventoryItem = {
              id: globalThis.crypto.randomUUID(),
              code: it.code,
              name: it.itemName,
              onHand: it.receivedQty,
              reorderAt: 10,
              location: "Godown A",
            };
            updatedInventory.push(newInv);

            try {
              await supabase.from("inventory").insert({
                id: newInv.id,
                code: newInv.code,
                name: newInv.name,
                on_hand: newInv.onHand,
                reorder_at: newInv.reorderAt,
                location: newInv.location,
              });
            } catch (invInErr) {
              console.warn("[Supabase] Failed to insert new inventory item:", invInErr);
            }
          }
        }
      }

      const updatedReceipts = [newReceipt, ...goodsReceipts];
      const completedOrderIds = new Set<string>();

      for (const poNumber of receipt.poNumbers) {
        const matchingPO = purchaseOrders.find(
          (po) => po.poNumber.trim().toLowerCase() === poNumber.trim().toLowerCase(),
        );
        if (!matchingPO) continue;
        const remainingPending = getPendingItemsForPI(matchingPO, updatedReceipts);
        if (remainingPending.length === 0 && matchingPO.status !== "Completed / Fully Received") {
          completedOrderIds.add(matchingPO.id);
          try {
            await supabase
              .from("purchase_orders")
              .update({ status: "Completed / Fully Received" })
              .eq("id", matchingPO.id);
          } catch (poStatusErr) {
            console.warn(
              "[Supabase] Failed to mark PI as Completed / Fully Received:",
              poStatusErr,
            );
          }
        }
      }

      setGoodsReceipts(updatedReceipts);
      if (completedOrderIds.size > 0) {
        setPurchaseOrders((prev) =>
          prev.map((po) =>
            completedOrderIds.has(po.id) ? { ...po, status: "Completed / Fully Received" } : po,
          ),
        );
      }

      if (!isDirectShipment) {
        setInventoryRecords(updatedInventory);
        setStockMovements((prev) => [...movementsToAdd, ...prev]);
        toast.success(
          completedOrderIds.size > 0
            ? `Goods Receipt ${receipt.grnNumber} saved, inventory updated, and ${completedOrderIds.size} PO marked Completed / Fully Received!`
            : `Goods Receipt ${receipt.grnNumber} saved successfully. Warehouse inventory updated!`,
        );
      } else if (receipt.targetPartyName && linkedSaleOrderId && linkedSaleOrderNumber) {
        const rateMap = new Map<string, number>();
        for (const rec of masterRecords) {
          if (rec.category === "Items" && rec.rate !== undefined) {
            rateMap.set(rec.code.trim().toLowerCase(), rec.rate);
          }
        }
        const linkedOrder = buildLinkedSaleOrderFromDirectShipment(
          {
            grnId: newReceipt.id,
            grnNumber: newReceipt.grnNumber,
            poNumbers: newReceipt.poNumbers,
            date: newReceipt.date,
            targetPartyId: receipt.targetPartyId,
            targetPartyName: receipt.targetPartyName,
            partyConfirmationNote: receipt.partyConfirmationNote,
            items: newReceipt.items,
          },
          linkedSaleOrderId,
          linkedSaleOrderNumber,
          rateMap,
        );
        setSaleOrders((prev) => {
          const next = [linkedOrder, ...prev];
          persistSaleOrders(next);
          return next;
        });
        void syncSaleOrderToSupabase(linkedOrder);
        setFocusedSaleOrderId(linkedOrder.id);
        toast.success(
          `Direct Shipment ${receipt.grnNumber} recorded & Sale Order ${linkedSaleOrderNumber} created for ${receipt.targetPartyName} (warehouse stock unchanged).`,
        );
      }

      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to save Goods Receipt: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  async function handleUpdateReceivingQuantities(payload: {
    receiptId: string;
    updatedItems: GoodsReceiptItem[];
    adjustmentNote?: string | undefined;
  }): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingReceipt = goodsReceipts.find((r) => r.id === payload.receiptId);
    if (!existingReceipt) {
      toast.error("Could not find the selected goods receipt.");
      return false;
    }

    const lockCheck = canEditGoodsReceiptQuantities(existingReceipt.approvalStatus);
    if (!lockCheck.allowed) {
      toast.error(lockCheck.error);
      return false;
    }

    // Validate non-negative quantities (over-quantity receiving allowed on Draft GRNs)
    for (const newItem of payload.updatedItems) {
      if (!Number.isFinite(newItem.receivedQty) || newItem.receivedQty < 0) {
        toast.error(`Adjusted quantity for ${newItem.itemName} must be 0 or greater.`);
        return false;
      }
    }

    const isDirectShipment = existingReceipt.receivingMode === "Direct Shipment";

    // Pre-check warehouse stock availability when reducing quantities on a Warehouse receipt
    const itemDeltas = payload.updatedItems.map((newItem) => {
      const origItem = existingReceipt.items.find((it) => it.id === newItem.id);
      const oldQty = origItem ? origItem.receivedQty : 0;
      return {
        newItem,
        oldQty,
        delta: newItem.receivedQty - oldQty,
      };
    });

    if (!isDirectShipment) {
      const netDeltaByCode = new Map<string, { delta: number; itemName: string }>();
      for (const entry of itemDeltas) {
        if (entry.delta === 0) continue;
        const normCode = entry.newItem.code.trim().toLowerCase();
        const current = netDeltaByCode.get(normCode);
        netDeltaByCode.set(normCode, {
          delta: (current?.delta ?? 0) + entry.delta,
          itemName: entry.newItem.itemName,
        });
      }

      for (const [normCode, info] of netDeltaByCode.entries()) {
        if (info.delta < 0) {
          const existingInv = inventoryRecords.find(
            (inv) => inv.code.trim().toLowerCase() === normCode,
          );
          const currentOnHand = existingInv?.onHand ?? 0;
          if (currentOnHand + info.delta < 0) {
            toast.error(
              `Cannot reduce ${info.itemName} by ${Math.abs(info.delta)}: only ${currentOnHand} units remain on hand in warehouse inventory.`,
            );
            return false;
          }
        }
      }
    }

    setIsSavingReceiving(true);

    const trimmedAdjNote = payload.adjustmentNote?.trim() ?? "";
    const existingDisplayNotes = (existingReceipt.notes ?? "").trim();
    const adjEntry = trimmedAdjNote ? `Shortage/Adj: ${trimmedAdjNote}` : "";
    const nextDisplayNotes = [existingDisplayNotes, adjEntry].filter(Boolean).join(" | ");

    const fullNotes = serializeReceiptNotes(existingReceipt.grnNumber, nextDisplayNotes, {
      mode: existingReceipt.receivingMode ?? "Warehouse",
      approvalStatus: existingReceipt.approvalStatus ?? "Pending Approval",
      creditNotes: existingReceipt.creditNotes,
      vendorBill: existingReceipt.vendorBill,
      targetPartyId: existingReceipt.targetPartyId,
      targetPartyName: existingReceipt.targetPartyName,
      partyConfirmationNote: existingReceipt.partyConfirmationNote,
      linkedSaleOrderId: existingReceipt.linkedSaleOrderId,
      linkedSaleOrderNumber: existingReceipt.linkedSaleOrderNumber,
    });

    const updatedReceipt: GoodsReceipt = {
      ...existingReceipt,
      notes: nextDisplayNotes,
      items: payload.updatedItems,
    };

    try {
      // Verify current approval status in database before persisting adjustment
      const { data: currentDbGrn, error: fetchGrnErr } = await supabase
        .from("goods_receipts")
        .select("notes")
        .eq("id", existingReceipt.id)
        .single();

      if (fetchGrnErr || !currentDbGrn) {
        toast.error("Could not verify Goods Receipt lock state in database.");
        return false;
      }

      const dbParsed = parseReceiptNotes(currentDbGrn.notes, existingReceipt.id);
      const dbLockCheck = canEditGoodsReceiptQuantities(dbParsed.approvalStatus);
      if (!dbLockCheck.allowed) {
        toast.error(dbLockCheck.error);
        await loadData(false);
        return false;
      }

      const { error: grnUpdateErr } = await supabase
        .from("goods_receipts")
        .update({
          items: payload.updatedItems as unknown as Json,
          notes: fullNotes,
        })
        .eq("id", existingReceipt.id);

      if (grnUpdateErr) {
        console.warn("[Supabase] Goods receipt quantity update failed:", grnUpdateErr);
        toast.error(formatWriteError("goods_receipts", grnUpdateErr));
        return false;
      }

      const movementsToAdd: StockMovement[] = [];
      let updatedInventory = [...inventoryRecords];
      const adjustmentDate = new Date().toISOString().slice(0, 10);

      if (!isDirectShipment) {
        for (const { newItem, delta } of itemDeltas) {
          if (delta === 0) continue;

          const movement: StockMovement = {
            id: globalThis.crypto.randomUUID(),
            itemName: newItem.itemName,
            code: newItem.code,
            direction: delta > 0 ? "Receive" : "Issue",
            quantity: Math.abs(delta),
            reference: `${existingReceipt.grnNumber} Qty Adj (${newItem.piNumber})`,
            date: adjustmentDate,
          };
          movementsToAdd.push(movement);

          try {
            await supabase.from("stock_movements").insert({
              id: movement.id,
              item_name: movement.itemName,
              code: movement.code,
              direction: movement.direction,
              quantity: movement.quantity,
              reference: movement.reference,
              date: movement.date,
            });
          } catch (movErr) {
            console.warn("[Supabase] Failed to log stock adjustment movement:", movErr);
          }

          const existingInv = updatedInventory.find(
            (inv) => inv.code.trim().toLowerCase() === newItem.code.trim().toLowerCase(),
          );

          if (existingInv) {
            const nextOnHand = Math.max(0, existingInv.onHand + delta);
            updatedInventory = updatedInventory.map((inv) =>
              inv.id === existingInv.id ? { ...inv, onHand: nextOnHand } : inv,
            );
            try {
              await supabase
                .from("inventory")
                .update({ on_hand: nextOnHand })
                .eq("id", existingInv.id);
            } catch (invUpErr) {
              console.warn("[Supabase] Failed to update inventory on qty adjustment:", invUpErr);
            }
          } else if (delta > 0) {
            const newInv: InventoryItem = {
              id: globalThis.crypto.randomUUID(),
              code: newItem.code,
              name: newItem.itemName,
              onHand: delta,
              reorderAt: 10,
              location: "Godown A",
            };
            updatedInventory.push(newInv);
            try {
              await supabase.from("inventory").insert({
                id: newInv.id,
                code: newInv.code,
                name: newInv.name,
                on_hand: newInv.onHand,
                reorder_at: newInv.reorderAt,
                location: newInv.location,
              });
            } catch (invInErr) {
              console.warn("[Supabase] Failed to insert inventory on qty adjustment:", invInErr);
            }
          }
        }
      }

      const updatedReceipts = goodsReceipts.map((r) =>
        r.id === existingReceipt.id ? updatedReceipt : r,
      );

      // Re-evaluate all linked PIs: mark completed if pending == 0, or reopen if a shortage created pending qty
      const poStatusUpdates = new Map<string, ProcurementStatus>();
      let completedCount = 0;
      let reopenedCount = 0;

      for (const poNumber of existingReceipt.poNumbers) {
        const matchingPO = purchaseOrders.find(
          (po) => po.poNumber.trim().toLowerCase() === poNumber.trim().toLowerCase(),
        );
        if (!matchingPO) continue;
        const remainingPending = getPendingItemsForPI(matchingPO, updatedReceipts);

        if (remainingPending.length === 0 && matchingPO.status !== "Completed / Fully Received") {
          poStatusUpdates.set(matchingPO.id, "Completed / Fully Received");
          completedCount += 1;
          try {
            await supabase
              .from("purchase_orders")
              .update({ status: "Completed / Fully Received" })
              .eq("id", matchingPO.id);
          } catch (poErr) {
            console.warn("[Supabase] Failed to update PO status after adjustment:", poErr);
          }
        } else if (
          remainingPending.length > 0 &&
          matchingPO.status === "Completed / Fully Received"
        ) {
          poStatusUpdates.set(matchingPO.id, "Sent to Vendor");
          reopenedCount += 1;
          try {
            await supabase
              .from("purchase_orders")
              .update({ status: "Sent to Vendor" })
              .eq("id", matchingPO.id);
          } catch (poErr) {
            console.warn("[Supabase] Failed to reopen PO status after shortage adjustment:", poErr);
          }
        }
      }

      setGoodsReceipts(updatedReceipts);

      if (poStatusUpdates.size > 0) {
        setPurchaseOrders((prev) =>
          prev.map((po) => {
            const nextStatus = poStatusUpdates.get(po.id);
            return nextStatus ? { ...po, status: nextStatus } : po;
          }),
        );
      }

      if (!isDirectShipment) {
        if (movementsToAdd.length > 0) {
          setInventoryRecords(updatedInventory);
          setStockMovements((prev) => [...movementsToAdd, ...prev]);
        }
      } else {
        const rateMap = new Map<string, number>();
        for (const rec of masterRecords) {
          if (rec.category === "Items" && rec.rate !== undefined) {
            rateMap.set(rec.code.trim().toLowerCase(), rec.rate);
          }
        }
        setSaleOrders((prev) => {
          const next = syncLinkedSaleOrderWithAdjustedReceipt(prev, updatedReceipt, rateMap);
          persistSaleOrders(next);
          void syncSaleOrdersListToSupabase(next);
          return next;
        });
      }

      const statusFragments: string[] = [];
      if (isDirectShipment && existingReceipt.linkedSaleOrderNumber) {
        statusFragments.push(`Sale Order ${existingReceipt.linkedSaleOrderNumber} synced`);
      } else if (!isDirectShipment && movementsToAdd.length > 0) {
        statusFragments.push("warehouse inventory adjusted");
      }
      if (reopenedCount > 0) {
        statusFragments.push(`${reopenedCount} PO reopened for pending balance`);
      }
      if (completedCount > 0) {
        statusFragments.push(`${completedCount} PO marked Completed`);
      }

      toast.success(
        statusFragments.length > 0
          ? `Updated ${existingReceipt.grnNumber} (${statusFragments.join(", ")}).`
          : `Updated quantities on ${existingReceipt.grnNumber}.`,
      );
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to adjust receipt quantities: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  async function handleApproveReceipt(receiptId: string): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingReceipt = goodsReceipts.find((r) => r.id === receiptId);
    if (!existingReceipt) {
      toast.error("Goods Receipt not found.");
      return false;
    }

    if (existingReceipt.approvalStatus === "Approved") {
      toast.info(`${existingReceipt.grnNumber} is already Approved / Locked.`);
      return true;
    }

    setIsSavingReceiving(true);
    try {
      const fullNotes = serializeReceiptNotes(
        existingReceipt.grnNumber,
        existingReceipt.notes ?? "",
        {
          mode: existingReceipt.receivingMode ?? "Warehouse",
          approvalStatus: "Approved",
          creditNotes: existingReceipt.creditNotes,
          vendorBill: existingReceipt.vendorBill,
          targetPartyId: existingReceipt.targetPartyId,
          targetPartyName: existingReceipt.targetPartyName,
          partyConfirmationNote: existingReceipt.partyConfirmationNote,
          linkedSaleOrderId: existingReceipt.linkedSaleOrderId,
          linkedSaleOrderNumber: existingReceipt.linkedSaleOrderNumber,
        },
      );

      const { error } = await supabase
        .from("goods_receipts")
        .update({ notes: fullNotes })
        .eq("id", existingReceipt.id);

      if (error) {
        console.warn("[Supabase] Approve receipt failed:", error);
        toast.error(formatWriteError("goods_receipts", error));
        return false;
      }

      setGoodsReceipts((prev) =>
        prev.map((r) => (r.id === receiptId ? { ...r, approvalStatus: "Approved" } : r)),
      );
      toast.success(`${existingReceipt.grnNumber} approved and locked against quantity edits.`);
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to approve Goods Receipt: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  async function handleSaveVendorBill(
    receiptId: string,
    vendorBill: VendorBillRecord,
  ): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingReceipt = goodsReceipts.find((r) => r.id === receiptId);
    if (!existingReceipt) {
      toast.error("Goods Receipt not found.");
      return false;
    }

    setIsSavingReceiving(true);
    try {
      const fullNotes = serializeReceiptNotes(
        existingReceipt.grnNumber,
        existingReceipt.notes ?? "",
        {
          mode: existingReceipt.receivingMode ?? "Warehouse",
          approvalStatus: existingReceipt.approvalStatus ?? "Approved",
          creditNotes: existingReceipt.creditNotes,
          vendorBill,
          targetPartyId: existingReceipt.targetPartyId,
          targetPartyName: existingReceipt.targetPartyName,
          partyConfirmationNote: existingReceipt.partyConfirmationNote,
          linkedSaleOrderId: existingReceipt.linkedSaleOrderId,
          linkedSaleOrderNumber: existingReceipt.linkedSaleOrderNumber,
        },
      );

      const { error } = await supabase
        .from("goods_receipts")
        .update({ notes: fullNotes })
        .eq("id", existingReceipt.id);

      if (error) {
        console.warn("[Supabase] Vendor bill save failed:", error);
        toast.error(formatWriteError("goods_receipts", error));
        return false;
      }

      setGoodsReceipts((prev) => prev.map((r) => (r.id === receiptId ? { ...r, vendorBill } : r)));
      toast.success(
        `Vendor Bill ${vendorBill.billNumber} saved for ${existingReceipt.grnNumber} (${vendorBill.paymentStatus}).`,
      );
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to save Vendor Bill: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  async function handleSendBillFromReceipt(receiptId: string): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingReceipt = goodsReceipts.find((r) => r.id === receiptId);
    if (!existingReceipt) {
      toast.error("Goods Receipt not found.");
      return false;
    }

    const sendBillCheck = validateSendBillEligibility(existingReceipt);
    if (!sendBillCheck.allowed) {
      toast.error(sendBillCheck.error);
      return false;
    }

    setIsSavingReceiving(true);
    try {
      const rateMap = new Map<string, number>();
      for (const rec of masterRecords) {
        if (rec.category === "Items" && rec.rate !== undefined && Number.isFinite(rec.rate)) {
          if (rec.code) rateMap.set(rec.code.trim().toLowerCase(), rec.rate);
          if (rec.name) rateMap.set(rec.name.trim().toLowerCase(), rec.rate);
        }
      }
      const existingBills = goodsReceipts
        .map((r) => r.vendorBill)
        .filter((b): b is VendorBillRecord => Boolean(b));

      const bill = buildVendorBillFromReceipt({
        receipt: existingReceipt,
        purchaseOrders,
        itemRateByCodeOrName: rateMap,
        existingBills,
        billDate: new Date().toISOString().slice(0, 10),
        billId: existingReceipt.vendorBill?.id ?? globalThis.crypto.randomUUID(),
      });

      const fullNotes = serializeReceiptNotes(
        existingReceipt.grnNumber,
        existingReceipt.notes ?? "",
        {
          mode: existingReceipt.receivingMode ?? "Warehouse",
          approvalStatus: "Approved",
          creditNotes: existingReceipt.creditNotes,
          vendorBill: bill,
          targetPartyId: existingReceipt.targetPartyId,
          targetPartyName: existingReceipt.targetPartyName,
          partyConfirmationNote: existingReceipt.partyConfirmationNote,
          linkedSaleOrderId: existingReceipt.linkedSaleOrderId,
          linkedSaleOrderNumber: existingReceipt.linkedSaleOrderNumber,
        },
      );

      const { error } = await supabase
        .from("goods_receipts")
        .update({ notes: fullNotes })
        .eq("id", existingReceipt.id);

      if (error) {
        console.warn("[Supabase] Send bill failed:", error);
        toast.error(formatWriteError("goods_receipts", error));
        return false;
      }

      setGoodsReceipts((prev) =>
        prev.map((r) =>
          r.id === receiptId ? { ...r, approvalStatus: "Approved", vendorBill: bill } : r,
        ),
      );
      setActiveModule("payment");
      toast.success(`Bill ${bill.billNumber} sent for ${existingReceipt.grnNumber} to Payment.`);
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to send Vendor Bill: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  async function handleAddShortageCreditNote(payload: {
    receiptId: string;
    itemId: string;
    shortageQty: number;
    reason: string;
  }): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;

    const existingReceipt = goodsReceipts.find((r) => r.id === payload.receiptId);
    if (!existingReceipt) {
      toast.error("Goods Receipt not found.");
      return false;
    }

    const targetItem = existingReceipt.items.find((it) => it.id === payload.itemId);
    if (!targetItem) {
      toast.error("Selected item not found on this Goods Receipt.");
      return false;
    }

    if (
      !Number.isFinite(payload.shortageQty) ||
      payload.shortageQty <= 0 ||
      payload.shortageQty > targetItem.receivedQty
    ) {
      toast.error(
        `Shortage quantity must be between 1 and ${targetItem.receivedQty} for ${targetItem.itemName}.`,
      );
      return false;
    }

    const cleanReason = payload.reason.trim();
    if (!cleanReason) {
      toast.error("Please enter a shortage reason or credit note reference.");
      return false;
    }

    setIsSavingReceiving(true);
    try {
      const allExistingNotes = goodsReceipts.flatMap((r) => r.creditNotes ?? []);
      const nextCnNumber = getNextCreditNoteNumber(allExistingNotes);
      const newCreditNote: ShortageCreditNote = {
        id: globalThis.crypto.randomUUID(),
        creditNoteNumber: nextCnNumber,
        date: new Date().toISOString().slice(0, 10),
        itemId: targetItem.id,
        itemName: targetItem.itemName,
        code: targetItem.code,
        piNumber: targetItem.piNumber,
        shortageQty: payload.shortageQty,
        reason: cleanReason,
      };
      const nextCreditNotes = [...(existingReceipt.creditNotes ?? []), newCreditNote];

      const fullNotes = serializeReceiptNotes(
        existingReceipt.grnNumber,
        existingReceipt.notes ?? "",
        {
          mode: existingReceipt.receivingMode ?? "Warehouse",
          approvalStatus: existingReceipt.approvalStatus ?? "Approved",
          creditNotes: nextCreditNotes,
          vendorBill: existingReceipt.vendorBill,
          targetPartyId: existingReceipt.targetPartyId,
          targetPartyName: existingReceipt.targetPartyName,
          partyConfirmationNote: existingReceipt.partyConfirmationNote,
          linkedSaleOrderId: existingReceipt.linkedSaleOrderId,
          linkedSaleOrderNumber: existingReceipt.linkedSaleOrderNumber,
        },
      );

      const { error } = await supabase
        .from("goods_receipts")
        .update({ notes: fullNotes })
        .eq("id", existingReceipt.id);

      if (error) {
        console.warn("[Supabase] Credit/Shortage Note save failed:", error);
        toast.error(formatWriteError("goods_receipts", error));
        return false;
      }

      setGoodsReceipts((prev) =>
        prev.map((r) => (r.id === existingReceipt.id ? { ...r, creditNotes: nextCreditNotes } : r)),
      );
      toast.success(
        `Recorded ${nextCnNumber} (Short: ${payload.shortageQty} ${targetItem.itemName}) on ${existingReceipt.grnNumber}.`,
      );
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      toast.error(`Failed to record Credit / Shortage Note: ${message}`);
      return false;
    } finally {
      setIsSavingReceiving(false);
    }
  }

  function handleCreateSaleOrder(payload: {
    soNumber: string;
    partyId?: string | undefined;
    partyName: string;
    date: string;
    backingSource: "PI" | "Stock";
    notes?: string | undefined;
    sourcePiNumbers?: string[] | undefined;
    items: SaleOrderItem[];
  }): boolean {
    const validation = validateSaleOrderDraft({
      backingSource: payload.backingSource,
      items: payload.items,
      purchaseOrders,
      goodsReceipts,
      inventoryItems: inventoryRecords,
      existingSaleOrders: saleOrders,
    });

    if (!validation.valid) {
      toast.error(validation.error);
      return false;
    }

    const newOrder: SaleOrder = {
      id: globalThis.crypto.randomUUID(),
      soNumber: payload.soNumber,
      partyId: payload.partyId,
      partyName: payload.partyName,
      date: payload.date,
      status: "Confirmed",
      backingSource: payload.backingSource,
      notes: payload.notes,
      sourcePiNumbers: payload.sourcePiNumbers,
      items: payload.items,
    };
    setSaleOrders((prev) => {
      const next = [newOrder, ...prev];
      persistSaleOrders(next);
      return next;
    });
    void syncSaleOrderToSupabase(newOrder);
    setFocusedSaleOrderId(newOrder.id);
    toast.success(`Sale Order ${newOrder.soNumber} created for ${newOrder.partyName}.`);
    return true;
  }

  async function handleUpdateSaleOrderStatus(saleOrderId: string, status: SaleOrderStatus) {
    const targetOrder = saleOrders.find((so) => so.id === saleOrderId);
    if (!targetOrder) return;

    const isDispatchingStockOrder =
      status === "Dispatched" &&
      targetOrder.status !== "Dispatched" &&
      (targetOrder.backingSource === "Stock" ||
        (!targetOrder.backingSource &&
          !targetOrder.sourceGrnId &&
          !targetOrder.sourcePiNumbers?.length));

    if (isDispatchingStockOrder) {
      // Verify warehouse stock is still sufficient before deducting
      let updatedInv = [...inventoryRecords];
      const movementsToAdd: StockMovement[] = [];

      for (const item of targetOrder.items) {
        const idx = updatedInv.findIndex(
          (inv) => inv.code.trim().toLowerCase() === item.code.trim().toLowerCase(),
        );
        const invRecord = idx >= 0 ? updatedInv[idx] : undefined;
        if (!invRecord || invRecord.onHand < item.qty) {
          toast.error(
            `Insufficient warehouse stock for ${item.itemName} (available: ${invRecord?.onHand ?? 0}, required: ${item.qty}).`,
          );
          return;
        }
        const nextOnHand = invRecord.onHand - item.qty;
        updatedInv = updatedInv.map((inv) =>
          inv.id === invRecord.id ? { ...inv, onHand: nextOnHand } : inv,
        );

        const movement: StockMovement = {
          id: globalThis.crypto.randomUUID(),
          itemName: item.itemName,
          code: item.code,
          direction: "Issue",
          quantity: item.qty,
          reference: `Sale Order ${targetOrder.soNumber}`,
          date: targetOrder.date,
        };
        movementsToAdd.push(movement);

        if (isSupabaseConfigured) {
          void supabase.from("inventory").update({ on_hand: nextOnHand }).eq("id", invRecord.id);
          void supabase.from("stock_movements").insert({
            id: movement.id,
            item_name: movement.itemName,
            code: movement.code,
            direction: movement.direction,
            quantity: movement.quantity,
            reference: movement.reference,
            date: movement.date,
          });
        }
      }

      setInventoryRecords(updatedInv);
      setStockMovements((prev) => [...movementsToAdd, ...prev]);
    }

    const updatedOrder: SaleOrder = { ...targetOrder, status };
    setSaleOrders((prev) => {
      const next = prev.map((so) => (so.id === saleOrderId ? updatedOrder : so));
      persistSaleOrders(next);
      return next;
    });
    void syncSaleOrderToSupabase(updatedOrder);
    toast.success(
      isDispatchingStockOrder
        ? `Sale Order ${targetOrder.soNumber} dispatched and warehouse stock updated.`
        : `Sale Order status updated to ${status}.`,
    );
  }

  function handleSaveSalesInvoicePayment(
    saleOrderId: string,
    record: SalesInvoicePaymentRecord,
  ): boolean {
    const targetOrder = saleOrders.find((so) => so.id === saleOrderId);
    if (!targetOrder) {
      toast.error("Sale Order not found.");
      return false;
    }
    const updatedOrder: SaleOrder = { ...targetOrder, invoicePayment: record };
    setSaleOrders((prev) => {
      const next = prev.map((so) => (so.id === saleOrderId ? updatedOrder : so));
      persistSaleOrders(next);
      return next;
    });
    void syncSaleOrderToSupabase(updatedOrder);
    toast.success(`Sales Invoice ${record.invoiceNumber} payment saved (${record.paymentStatus}).`);
    return true;
  }

  function handleAddDirectPayment(entry: DirectPaymentEntry) {
    setDirectPayments((prev) => {
      const next = [entry, ...prev];
      persistDirectPayments(next);
      return next;
    });
    toast.success(
      `${entry.type} voucher ${entry.voucherNumber} recorded for ${entry.counterpartyName}.`,
    );
  }

  const totalUnits = inventoryRecords.reduce((total, item) => total + item.onHand, 0);
  const lowStockCount = inventoryRecords.filter((item) => item.onHand <= item.reorderAt).length;

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-background text-foreground">
      {/* Mobile Top Header with Responsive Slide Menu */}
      <div className="flex lg:hidden items-center justify-between border-b border-border bg-card px-4 py-3 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="size-8 shrink-0 overflow-hidden rounded-md border border-border/60 bg-card">
            <img
              src="/assets/aistudio/1796112331322_e32cb9ab.jpg"
              alt="Shobhit Sales Agencies SA logo"
              className="size-full object-cover"
            />
          </div>
          <div>
            <p className="text-xs font-semibold leading-tight">SHOBHIT SALES AGENCIES</p>
            <p className="text-[10px] text-muted-foreground">ERP Workspace</p>
          </div>
        </div>
        <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9"
              aria-label="Open navigation menu"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 bg-sidebar p-5 flex flex-col overflow-hidden">
            <div className="flex items-center gap-3 px-1 mb-4 shrink-0">
              <div className="size-10 shrink-0 overflow-hidden rounded-md border border-border/60 bg-card">
                <img
                  src="/assets/aistudio/1796112331322_e32cb9ab.jpg"
                  alt="Shobhit Sales Agencies SA logo"
                  className="size-full object-cover"
                />
              </div>
              <div>
                <p className="text-sm font-semibold leading-5">SHOBHIT SALES AGENCIES</p>
                <p className="mt-1 text-xs text-muted-foreground">Business workspace</p>
              </div>
            </div>
            <div className="relative mb-3 shrink-0">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search screens"
                placeholder="Search screens..."
                value={screenSearch}
                onChange={(e) => setScreenSearch(e.target.value)}
                className="h-9 pl-8 text-xs bg-background"
              />
            </div>
            <p className="mb-2 px-2 text-xs font-medium text-muted-foreground shrink-0">
              WORKSPACE
            </p>
            <nav
              aria-label="Mobile navigation modules"
              className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 -mr-1"
            >
              {visibleNavigation
                .filter((item) =>
                  item.label.toLowerCase().includes(screenSearch.trim().toLowerCase()),
                )
                .map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <Button
                      key={item.id}
                      type="button"
                      variant={isActive ? "default" : "ghost"}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => {
                        setActiveModule(item.id);
                        setMasterCreatePageOpen(false);
                        closeEditMasterPage();
                        setMobileSidebarOpen(false);
                      }}
                      className="h-10 w-full justify-start gap-2.5 px-3 text-sm"
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Button>
                  );
                })}
              {screenSearch.trim() &&
                canView("inventory") &&
                "item ledger".includes(screenSearch.trim().toLowerCase()) && (
                  <Button
                    type="button"
                    variant={
                      activeModule === "inventory" && itemLedgerFullScreen ? "default" : "ghost"
                    }
                    onClick={() => {
                      setActiveModule("inventory");
                      setItemLedgerFullScreen(true);
                      setStockLedgerOpen(false);
                      setFinishedGoodsLedgerOpen(false);
                      if (!selectedKundliItemCode && inventoryRecords.length > 0) {
                        setSelectedKundliItemCode(inventoryRecords[0]?.code ?? null);
                      }
                      setMobileSidebarOpen(false);
                    }}
                    className="h-10 w-full justify-start gap-2.5 px-3 text-sm"
                  >
                    <ClipboardCheck aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">Item Ledger</span>
                  </Button>
                )}
            </nav>
            <div className="mt-3 shrink-0 border-t border-sidebar-border px-2 pt-3 space-y-2.5">
              {currentUser && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {currentUser.fullName}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">
                    {currentUser.userId} · {currentUser.role}
                  </p>
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  signOut();
                }}
                className="h-8 w-full justify-start gap-2 text-xs cursor-pointer"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                Sign Out
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-sidebar-border bg-sidebar px-5 py-5 sticky top-0 h-screen overflow-hidden flex-col">
        <div className="flex items-center gap-3 px-1 shrink-0">
          <div className="size-10 shrink-0 overflow-hidden rounded-md border border-border/60 bg-card">
            <img
              src="/assets/aistudio/1796112331322_e32cb9ab.jpg"
              alt="Shobhit Sales Agencies SA logo"
              className="size-full object-cover"
            />
          </div>
          <div>
            <p className="text-sm font-semibold leading-5">SHOBHIT SALES AGENCIES</p>
            <p className="mt-1 text-xs text-muted-foreground">Business workspace</p>
          </div>
        </div>

        <div className="relative mt-5 shrink-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search screens"
            placeholder="Search screens..."
            value={screenSearch}
            onChange={(e) => setScreenSearch(e.target.value)}
            className="h-9 pl-8 text-xs bg-background"
          />
        </div>

        <p className="mb-2 mt-4 px-2 text-xs font-medium text-muted-foreground shrink-0">
          WORKSPACE
        </p>
        <nav
          aria-label="Main modules"
          className="mt-1 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 -mr-1"
        >
          {visibleNavigation
            .filter((item) => item.label.toLowerCase().includes(screenSearch.trim().toLowerCase()))
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <Button
                  key={item.id}
                  type="button"
                  variant={isActive ? "default" : "ghost"}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    setActiveModule(item.id);
                    setMasterCreatePageOpen(false);
                    closeEditMasterPage();
                  }}
                  className="h-10 w-full justify-start gap-2.5 px-3 text-sm cursor-pointer"
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Button>
              );
            })}
          {screenSearch.trim() &&
            canView("inventory") &&
            "item ledger".includes(screenSearch.trim().toLowerCase()) && (
              <Button
                type="button"
                variant={activeModule === "inventory" && itemLedgerFullScreen ? "default" : "ghost"}
                onClick={() => {
                  setActiveModule("inventory");
                  setItemLedgerFullScreen(true);
                  setStockLedgerOpen(false);
                  setFinishedGoodsLedgerOpen(false);
                  if (!selectedKundliItemCode && inventoryRecords.length > 0) {
                    setSelectedKundliItemCode(inventoryRecords[0]?.code ?? null);
                  }
                }}
                className="h-10 w-full justify-start gap-2.5 px-3 text-sm cursor-pointer"
              >
                <ClipboardCheck aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">Item Ledger</span>
              </Button>
            )}
        </nav>

        <div className="mt-3 shrink-0 border-t border-sidebar-border px-2 pt-3 space-y-2.5">
          {currentUser && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">
                {currentUser.fullName}
              </p>
              <p className="text-[11px] text-muted-foreground font-mono truncate">
                {currentUser.userId} · {currentUser.role}
              </p>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={signOut}
            className="h-8 w-full justify-start gap-2 text-xs cursor-pointer"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-clip">
        <div
          className={
            activeModule === "masters" &&
            (masterCreatePageOpen || (masterEditPageOpen && editingRecord !== null))
              ? "w-full px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10"
              : activeModule === "inventory" && itemLedgerFullScreen
                ? "w-full px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10"
                : activeModule === "masters"
                  ? "w-full px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10"
                  : "mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10"
          }
        >
          {(!isSupabaseConfigured || missingTables.length > 0) && (
            <div
              role="region"
              aria-label="Database setup required"
              className="mt-4 mb-2 rounded-md border border-warning/40 bg-warning/10 p-4 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <Database className="size-4 text-warning shrink-0" aria-hidden="true" />
                    {!isSupabaseConfigured
                      ? "Database Connection Required"
                      : "Database Tables Setup Required"}
                    {connectedProjectRef && (
                      <span className="font-mono text-[11px] font-normal text-muted-foreground">
                        ({connectedProjectRef})
                      </span>
                    )}
                  </p>
                  {!isSupabaseConfigured ? (
                    <p className="text-muted-foreground">
                      Set <span className="font-mono text-foreground">VITE_SUPABASE_URL</span>,{" "}
                      <span className="font-mono text-foreground">VITE_SUPABASE_PROJECT_ID</span>,
                      and{" "}
                      <span className="font-mono text-foreground">
                        VITE_SUPABASE_PUBLISHABLE_KEY
                      </span>{" "}
                      in your environment, then run the Setup SQL below in your database SQL Editor.
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      Missing table(s) in{" "}
                      <span className="font-mono text-foreground">{connectedSupabaseUrl}</span> (
                      <span className="font-mono text-foreground">{missingTables.join(", ")}</span>
                      ). Run the SQL script in that project&apos;s SQL Editor, then click Re-check.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void copySetupSql()}
                    className="h-7 px-2.5 text-xs gap-1.5 bg-background cursor-pointer"
                  >
                    {copiedSetupSql ? (
                      <>
                        <Check className="size-3.5 text-success" aria-hidden="true" />
                        Copied SQL
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy Setup SQL
                      </>
                    )}
                  </Button>
                  {supabaseSqlEditorUrl && (
                    <Button
                      asChild
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs bg-background"
                    >
                      <a href={supabaseSqlEditorUrl} target="_blank" rel="noreferrer">
                        Open SQL Editor
                      </a>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={isLoadingData}
                    onClick={() => void fetchAllSupabaseData(true)}
                    className="h-7 px-2.5 text-xs gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`size-3.5 ${isLoadingData ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Re-check
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLoadingData}
                    onClick={handlePurgeLegacyCacheAndResync}
                    className="h-7 px-2.5 text-xs gap-1.5 bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Purge local cached data from older database connections and re-sync freshly from the active Supabase project"
                  >
                    <Trash2 className="size-3 text-destructive" aria-hidden="true" />
                    Purge Legacy Cache
                  </Button>
                </div>
              </div>
              <details className="mt-2.5">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                  View SQL script
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded border border-border bg-background p-3 font-mono text-[11px] leading-relaxed text-foreground">
                  {SUPABASE_SETUP_SQL}
                </pre>
              </details>
            </div>
          )}
          {dbError && (
            <div
              role="alert"
              className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{dbError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoadingData}
                onClick={() => void fetchAllSupabaseData(true)}
                className="h-7 px-2.5 text-xs gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <RefreshCw
                  className={`size-3.5 ${isLoadingData ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Retry
              </Button>
            </div>
          )}
          {activeModule === "masters" ? (
            masterEditPageOpen && editingRecord ? (
              <div className="w-full space-y-5">
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-3 px-3 py-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-3 border-b border-border sm:flex-row sm:items-center">
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={closeEditMasterPage}
                      className="mb-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      ← Back to {editingRecord.category} Directory
                    </Button>
                    <h1 className="text-2xl font-semibold leading-tight">
                      Edit{" "}
                      {editingRecord.category === "UoM"
                        ? isUomConverter(editingRecord)
                          ? "Unit Converter"
                          : "Base Unit"
                        : editingRecord.category === "Party"
                          ? editPartyType === "Both"
                            ? "Party (Both · Customer & Vendor)"
                            : `Party (${editPartyType})`
                          : editingRecord.category === "Category"
                            ? "Category"
                            : "Item"}
                    </h1>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Record Code:{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {editingRecord.code}
                    </span>
                  </div>
                </header>

                <div className="w-full rounded-lg border border-border bg-card p-6 sm:p-8 shadow-xs">
                  <form onSubmit={updateMasterRecord} className="space-y-6">
                    {editingRecord.category === "Items" ? (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField label="Code / SKU" htmlFor="edit-master-code">
                          <Input
                            id="edit-master-code"
                            name="code"
                            placeholder="e.g. ITM-2050"
                            value={editMasterCode}
                            onChange={(e) => setEditMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Item Name" htmlFor="edit-master-name">
                          <Input
                            id="edit-master-name"
                            name="name"
                            placeholder="Enter item name"
                            value={editMasterName}
                            onChange={(e) => setEditMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Size" htmlFor="edit-master-size">
                          <Input
                            id="edit-master-size"
                            name="size"
                            placeholder="e.g. Standard, 15-inch, 500ml"
                            value={editMasterSize}
                            onChange={(e) => setEditMasterSize(e.target.value)}
                            className="h-10 w-full"
                          />
                        </FormField>
                        <FormField label="Category" htmlFor="edit-item-category">
                          <Select
                            value={editMasterItemCategory}
                            onValueChange={setEditMasterItemCategory}
                          >
                            <SelectTrigger id="edit-item-category" className="h-10 w-full">
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                              {editMasterItemCategory &&
                                !categoryMasterOptions.some(
                                  (cat) => cat.name === editMasterItemCategory,
                                ) && (
                                  <SelectItem value={editMasterItemCategory}>
                                    {editMasterItemCategory}
                                  </SelectItem>
                                )}
                              {categoryMasterOptions.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Unit of Measurement" htmlFor="edit-item-uom">
                          <Select value={editMasterUom} onValueChange={setEditMasterUom}>
                            <SelectTrigger id="edit-item-uom" className="h-10 w-full">
                              <SelectValue placeholder="Select UoM" />
                            </SelectTrigger>
                            <SelectContent>
                              {editMasterUom &&
                                !uomMasterOptions.some((uom) => uom.name === editMasterUom) && (
                                  <SelectItem value={editMasterUom}>{editMasterUom}</SelectItem>
                                )}
                              {uomMasterOptions.map((uom) => (
                                <SelectItem key={uom.id} value={uom.name}>
                                  {uom.name} ({uom.code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Status" htmlFor="edit-master-status">
                          <Select
                            value={editMasterStatus}
                            onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger
                              id="edit-master-status"
                              aria-label="Record status"
                              className="h-10 w-full"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    ) : editingRecord.category === "UoM" && isUomConverter(editingRecord) ? (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField
                            label="What is your converter name (Converter Name)"
                            htmlFor="edit-uom-name"
                          >
                            <Input
                              id="edit-uom-name"
                              name="name"
                              placeholder="e.g. Box to Meter Converter"
                              value={editMasterName}
                              onChange={(e) => setEditMasterName(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="UoM Code / Symbol" htmlFor="edit-uom-code">
                            <Input
                              id="edit-uom-code"
                              name="code"
                              placeholder="e.g. BOX-MTR"
                              value={editMasterCode}
                              onChange={(e) => setEditMasterCode(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField label="First base unit (Base Unit)" htmlFor="edit-uom-base">
                            <Select value={editMasterSize} onValueChange={setEditMasterSize}>
                              <SelectTrigger id="edit-uom-base" className="h-10 w-full">
                                <SelectValue placeholder="Select base unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {editMasterSize &&
                                  !uomBaseUnitOptions.some((u) => u.name === editMasterSize) && (
                                    <SelectItem value={editMasterSize}>{editMasterSize}</SelectItem>
                                  )}
                                {uomBaseUnitOptions.length === 0 && !editMasterSize ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                          <FormField
                            label="Second converter unit (Converter Unit)"
                            htmlFor="edit-uom-conv"
                          >
                            <Select
                              value={editMasterItemCategory}
                              onValueChange={setEditMasterItemCategory}
                            >
                              <SelectTrigger id="edit-uom-conv" className="h-10 w-full">
                                <SelectValue placeholder="Select converter unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {editMasterItemCategory &&
                                  !uomBaseUnitOptions.some(
                                    (u) => u.name === editMasterItemCategory,
                                  ) && (
                                    <SelectItem value={editMasterItemCategory}>
                                      {editMasterItemCategory}
                                    </SelectItem>
                                  )}
                                {uomBaseUnitOptions.length === 0 && !editMasterItemCategory ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                          <FormField
                            label="Define number first: Base Qty"
                            htmlFor="edit-uom-base-qty"
                          >
                            <Input
                              id="edit-uom-base-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="1"
                              value={editMasterUomBaseQty}
                              onChange={(e) => setEditMasterUomBaseQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Converter Qty" htmlFor="edit-uom-conv-qty">
                            <Input
                              id="edit-uom-conv-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="10"
                              value={editMasterUomConvQty}
                              onChange={(e) => setEditMasterUomConvQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Status" htmlFor="edit-master-status">
                            <Select
                              value={editMasterStatus}
                              onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                            >
                              <SelectTrigger id="edit-master-status" className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="Inactive">Inactive</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                      </div>
                    ) : editingRecord.category === "Party" ? (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
                        <FormField label="Party Type" htmlFor="edit-party-type">
                          <Select
                            value={editPartyType}
                            onValueChange={(value) => setEditPartyType(value as PartyType)}
                          >
                            <SelectTrigger id="edit-party-type" className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Customer">Customer</SelectItem>
                              <SelectItem value="Vendor">Vendor</SelectItem>
                              <SelectItem value="Both">Both (Customer & Vendor)</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Party Code" htmlFor="edit-master-code">
                          <Input
                            id="edit-master-code"
                            name="code"
                            placeholder="e.g. PTY-101"
                            value={editMasterCode}
                            onChange={(e) => setEditMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Party Name" htmlFor="edit-master-name">
                          <Input
                            id="edit-master-name"
                            name="name"
                            placeholder="Enter customer or vendor name"
                            value={editMasterName}
                            onChange={(e) => setEditMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Phone / WhatsApp Number" htmlFor="edit-master-phone">
                          <Input
                            id="edit-master-phone"
                            name="phone"
                            type="tel"
                            placeholder="e.g. 9876543210"
                            value={editMasterPhone}
                            onChange={(e) => setEditMasterPhone(e.target.value)}
                            className="h-10 w-full font-mono"
                          />
                        </FormField>
                        <FormField label="Status" htmlFor="edit-master-status">
                          <Select
                            value={editMasterStatus}
                            onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger
                              id="edit-master-status"
                              aria-label="Record status"
                              className="h-10 w-full"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                        <FormField label="Code" htmlFor="edit-master-code">
                          <Input
                            id="edit-master-code"
                            name="code"
                            placeholder="Enter code"
                            value={editMasterCode}
                            onChange={(e) => setEditMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Name" htmlFor="edit-master-name">
                          <Input
                            id="edit-master-name"
                            name="name"
                            placeholder="Enter name"
                            value={editMasterName}
                            onChange={(e) => setEditMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Status" htmlFor="edit-master-status">
                          <Select
                            value={editMasterStatus}
                            onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger
                              id="edit-master-status"
                              aria-label="Record status"
                              className="h-10 w-full"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={closeEditMasterPage}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isUpdatingMaster}
                        className="cursor-pointer"
                      >
                        <Check aria-hidden="true" /> Save Changes
                      </Button>
                    </div>
                  </form>
                </div>
              </div>
            ) : masterDetailPage === null ? (
              <>
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-3 px-3 py-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-background/95 backdrop-blur-sm flex flex-col gap-3 border-b border-border">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <div>
                      <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
                        Master Creation Dashboard
                      </h1>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>
                        Total: <strong className="text-foreground">{masterRecords.length}</strong>
                      </span>
                      <span>
                        Active:{" "}
                        <strong className="text-success">
                          {masterRecords.filter((r) => r.status === "Active").length}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 pb-1">
                    {(["Items", "Party", "UoM", "Category"] as MasterCategory[]).map((category) => {
                      const catRecords = masterRecords.filter((r) => r.category === category);
                      const count = catRecords.length;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => {
                            setMasterCategoryTab(category);
                            setMasterDetailPage(category);
                            setMasterStatusFilter("All");
                            setMasterSearch("");
                          }}
                          className="flex items-center justify-between gap-1.5 rounded-md border border-border bg-card px-2.5 py-2 text-left transition-all hover:border-primary/50 hover:bg-muted/40 shadow-2xs group cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="grid size-6 shrink-0 place-items-center rounded bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                              {category === "Items" ? (
                                <Boxes className="size-3.5" />
                              ) : category === "Party" ? (
                                <Users className="size-3.5" />
                              ) : category === "UoM" ? (
                                <Scale className="size-3.5" />
                              ) : (
                                <Layers className="size-3.5" />
                              )}
                            </div>
                            <div className="flex items-baseline gap-1 min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {category}
                              </span>
                              <span className="text-xs font-bold text-muted-foreground tabular-nums">
                                ({count})
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="size-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </header>

                <section className="pt-6">
                  <div className="space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-xl font-semibold">
                          {masterCategoryTab === "All"
                            ? "All Master Records"
                            : `${masterCategoryTab} Directory`}
                        </h2>
                      </div>
                      <div className="relative w-full sm:w-80">
                        <Search
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                          aria-label="Search master records"
                          placeholder={
                            masterCategoryTab === "All"
                              ? "Search all records by code, name, size, or type"
                              : `Search ${masterCategoryTab.toLowerCase()} by code or name`
                          }
                          value={masterSearch}
                          onChange={(event) => setMasterSearch(event.target.value)}
                          className="h-10 pl-9"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["All", "Items", "Party", "UoM", "Category"] as const).map((tab) => {
                        const tabCount =
                          tab === "All"
                            ? masterRecords.length
                            : masterRecords.filter((r) => r.category === tab).length;
                        return (
                          <Button
                            key={tab}
                            type="button"
                            size="sm"
                            variant={masterCategoryTab === tab ? "secondary" : "ghost"}
                            onClick={() => setMasterCategoryTab(tab)}
                            className="h-8 px-2.5 text-xs whitespace-nowrap cursor-pointer"
                          >
                            {tab} ({tabCount})
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-5 overflow-hidden rounded-md border border-border bg-card">
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[690px] border-collapse text-left text-sm">
                        <thead className="bg-muted/70 text-xs font-medium text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3.5 sm:px-5">Code</th>
                            <th className="px-4 py-3.5 sm:px-5">Name</th>
                            <th className="px-4 py-3.5 sm:px-5">Type</th>
                            <th className="px-4 py-3.5 sm:px-5">Last updated</th>
                            <th className="px-4 py-3.5 sm:px-5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {filteredMasters.map((record) => (
                            <tr key={record.id} className="transition-colors hover:bg-muted/40">
                              <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-medium text-muted-foreground sm:px-5">
                                {record.code}
                              </td>
                              <td className="px-4 py-4 font-medium sm:px-5">
                                <div className="space-y-0.5">
                                  <p className="font-medium text-foreground">{record.name}</p>
                                  {(record.size || record.uom) && (
                                    <p className="text-xs font-normal text-muted-foreground">
                                      {[
                                        record.size ? `Size: ${record.size}` : null,
                                        record.uom ? record.uom : null,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </p>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-muted-foreground sm:px-5">
                                {record.category === "Party"
                                  ? record.partyType === "Both"
                                    ? "Party · Customer & Vendor"
                                    : `Party · ${record.partyType ?? "Customer"}`
                                  : record.category}
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-muted-foreground sm:px-5">
                                {record.updatedAt}
                              </td>
                              <td className="px-4 py-4 sm:px-5">
                                <StatusPill status={record.status} />
                              </td>
                            </tr>
                          ))}
                          {filteredMasters.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className="px-5 py-12 text-center text-sm text-muted-foreground"
                              >
                                No records found.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-border md:hidden">
                      {filteredMasters.map((record) => (
                        <div key={record.id} className="px-4 py-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="break-words font-medium">{record.name}</p>
                              <p className="mt-1 font-mono text-xs text-muted-foreground">
                                {record.code}
                              </p>
                            </div>
                            <StatusPill status={record.status} />
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
                            <span>
                              {record.category === "Party"
                                ? record.partyType === "Both"
                                  ? "Party · Customer & Vendor"
                                  : `Party · ${record.partyType ?? "Customer"}`
                                : record.category}
                            </span>
                            <span>Updated {record.updatedAt}</span>
                          </div>
                        </div>
                      ))}
                      {filteredMasters.length === 0 && (
                        <p className="px-5 py-12 text-center text-sm text-muted-foreground">
                          No records found.
                        </p>
                      )}
                    </div>
                    <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
                      Showing {filteredMasters.length} of {masterRecords.length} records
                    </div>
                  </div>
                </section>
              </>
            ) : masterCreatePageOpen ? (
              <div className="w-full space-y-5">
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-3 px-3 py-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-3 border-b border-border sm:flex-row sm:items-center">
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        resetCreateMasterForm();
                        setCreateFeedback(null);
                        setMasterCreatePageOpen(false);
                      }}
                      className="mb-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      ← Back to {masterDetailPage} Directory
                    </Button>
                    <h1 className="text-2xl font-semibold leading-tight">
                      Create New{" "}
                      {masterDetailPage === "UoM"
                        ? uomCreateMode === "base-unit"
                          ? "Base Unit"
                          : "Unit Converter"
                        : masterDetailPage === "Party"
                          ? newPartyType
                            ? newPartyType === "Both"
                              ? "Party (Customer & Vendor)"
                              : `Party (${newPartyType})`
                            : "Party"
                          : masterDetailPage === "Category"
                            ? "Category"
                            : "Item"}
                    </h1>
                  </div>
                </header>

                <div className="w-full rounded-lg border border-border bg-card p-6 sm:p-8 shadow-xs">
                  <form onSubmit={addMasterRecord} className="space-y-6">
                    {masterDetailPage === "Items" ? (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField label="Code / SKU" htmlFor="create-master-code">
                          <Input
                            id="create-master-code"
                            name="code"
                            placeholder="e.g. ITM-2050"
                            value={newMasterCode}
                            onChange={(e) => setNewMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Item Name" htmlFor="create-master-name">
                          <Input
                            id="create-master-name"
                            name="name"
                            placeholder="Enter item name"
                            value={newMasterName}
                            onChange={(e) => setNewMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Size" htmlFor="create-master-size">
                          <Input
                            id="create-master-size"
                            name="size"
                            placeholder="e.g. Standard, 15-inch, 500ml"
                            value={newMasterSize}
                            onChange={(e) => setNewMasterSize(e.target.value)}
                            className="h-10 w-full"
                          />
                        </FormField>
                        <FormField label="Category" htmlFor="create-item-category">
                          <Select
                            value={newMasterItemCategory}
                            onValueChange={setNewMasterItemCategory}
                            required={categoryMasterOptions.length > 0}
                          >
                            <SelectTrigger id="create-item-category" className="h-10 w-full">
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                              {categoryMasterOptions.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Unit of Measurement" htmlFor="create-item-uom">
                          <Select
                            value={newMasterUom}
                            onValueChange={setNewMasterUom}
                            required={uomMasterOptions.length > 0}
                          >
                            <SelectTrigger id="create-item-uom" className="h-10 w-full">
                              <SelectValue placeholder="Select UoM" />
                            </SelectTrigger>
                            <SelectContent>
                              {uomMasterOptions.map((uom) => (
                                <SelectItem key={uom.id} value={uom.name}>
                                  {uom.name} ({uom.code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Status" htmlFor="create-master-status">
                          <Select
                            value={newMasterStatus}
                            onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger id="create-master-status" className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    ) : masterDetailPage === "UoM" && uomCreateMode === "converter" ? (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField
                            label="What is your converter name (Converter Name)"
                            htmlFor="create-uom-name"
                          >
                            <Input
                              id="create-uom-name"
                              name="name"
                              placeholder="e.g. Box to Meter Converter"
                              value={newMasterName}
                              onChange={(e) => setNewMasterName(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="UoM Code / Symbol" htmlFor="create-uom-code">
                            <Input
                              id="create-uom-code"
                              name="code"
                              placeholder="e.g. BOX-MTR"
                              value={newMasterCode}
                              onChange={(e) => setNewMasterCode(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField label="First base unit (Base Unit)" htmlFor="create-uom-base">
                            <Select
                              value={newMasterSize}
                              onValueChange={setNewMasterSize}
                              required={uomBaseUnitOptions.length > 0}
                            >
                              <SelectTrigger id="create-uom-base" className="h-10 w-full">
                                <SelectValue placeholder="Select base unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {uomBaseUnitOptions.length === 0 ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                          <FormField
                            label="Second converter unit (Converter Unit)"
                            htmlFor="create-uom-conv"
                          >
                            <Select
                              value={newMasterItemCategory}
                              onValueChange={setNewMasterItemCategory}
                              required={uomBaseUnitOptions.length > 0}
                            >
                              <SelectTrigger id="create-uom-conv" className="h-10 w-full">
                                <SelectValue placeholder="Select converter unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {uomBaseUnitOptions.length === 0 ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                          <FormField
                            label="Define number first: Base Qty"
                            htmlFor="create-uom-base-qty"
                          >
                            <Input
                              id="create-uom-base-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="1"
                              value={newMasterUomBaseQty}
                              onChange={(e) => setNewMasterUomBaseQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Converter Qty" htmlFor="create-uom-conv-qty">
                            <Input
                              id="create-uom-conv-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="10"
                              value={newMasterUomConvQty}
                              onChange={(e) => setNewMasterUomConvQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Status" htmlFor="create-master-status">
                            <Select
                              value={newMasterStatus}
                              onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                            >
                              <SelectTrigger id="create-master-status" className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="Inactive">Inactive</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                      </div>
                    ) : masterDetailPage === "Party" ? (
                      <div className="space-y-6">
                        {!newPartyType ? (
                          <div className="space-y-5">
                            <div className="space-y-1">
                              <h2 className="text-lg font-semibold text-foreground">
                                Step 1: Select Party Type
                              </h2>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-3">
                              {(
                                [
                                  {
                                    type: "Customer" as PartyType,
                                    title: "Customer",
                                    desc: "Buyer or client you sell products and services to.",
                                    icon: Users,
                                  },
                                  {
                                    type: "Vendor" as PartyType,
                                    title: "Vendor",
                                    desc: "Supplier you send Purchase Orders (PO) to.",
                                    icon: Truck,
                                  },
                                  {
                                    type: "Both" as PartyType,
                                    title: "Both (Customer & Vendor)",
                                    desc: "Acts as both a Customer and a Vendor across Sales and Procurement.",
                                    icon: ArrowLeftRight,
                                  },
                                ] as const
                              ).map((option) => {
                                const Icon = option.icon;
                                return (
                                  <button
                                    key={option.type}
                                    type="button"
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData("text/plain", option.type);
                                    }}
                                    onClick={() => setNewPartyType(option.type)}
                                    className="flex items-start gap-4 rounded-lg border border-border bg-background p-5 text-left transition-colors hover:border-primary hover:bg-primary/5 cursor-pointer"
                                  >
                                    <div className="grid size-11 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                                      <Icon className="size-5" aria-hidden="true" />
                                    </div>
                                    <div className="space-y-1">
                                      <p className="text-base font-semibold text-foreground">
                                        {option.title}
                                      </p>
                                      <p className="text-xs text-muted-foreground">{option.desc}</p>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            <div
                              onDragOver={(e) => {
                                e.preventDefault();
                                setPartyDragOver(true);
                              }}
                              onDragLeave={() => setPartyDragOver(false)}
                              onDrop={(e) => {
                                e.preventDefault();
                                setPartyDragOver(false);
                                const dropped = e.dataTransfer.getData("text/plain");
                                if (
                                  dropped === "Customer" ||
                                  dropped === "Vendor" ||
                                  dropped === "Both"
                                ) {
                                  setNewPartyType(dropped);
                                }
                              }}
                              className={`rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm transition-colors ${
                                partyDragOver
                                  ? "border-primary bg-primary/5 text-foreground"
                                  : "border-border text-muted-foreground"
                              }`}
                            >
                              Drag & drop <strong className="text-foreground">Customer</strong>,{" "}
                              <strong className="text-foreground">Vendor</strong>, or{" "}
                              <strong className="text-foreground">Both</strong> here, or click any
                              option above.
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
                              <div className="flex items-center gap-2.5 text-sm">
                                <span className="text-muted-foreground">Creating Party as:</span>
                                <span className="font-semibold text-foreground">
                                  {newPartyType === "Both"
                                    ? "Both (Customer & Vendor)"
                                    : newPartyType}
                                </span>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setNewPartyType("")}
                                className="h-8 px-3 text-xs cursor-pointer"
                              >
                                Switch Party Type
                              </Button>
                            </div>

                            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
                              <FormField label="Party Type" htmlFor="create-party-type">
                                <Select
                                  value={newPartyType}
                                  onValueChange={(value) => setNewPartyType(value as PartyType)}
                                >
                                  <SelectTrigger id="create-party-type" className="h-10 w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="Customer">Customer</SelectItem>
                                    <SelectItem value="Vendor">Vendor</SelectItem>
                                    <SelectItem value="Both">Both (Customer & Vendor)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </FormField>
                              <FormField label="Party Code" htmlFor="create-master-code">
                                <Input
                                  id="create-master-code"
                                  name="code"
                                  placeholder={
                                    newPartyType === "Customer"
                                      ? "e.g. CUST-101"
                                      : newPartyType === "Vendor"
                                        ? "e.g. VND-101"
                                        : "e.g. PTY-101"
                                  }
                                  value={newMasterCode}
                                  onChange={(e) => setNewMasterCode(e.target.value)}
                                  className="h-10 w-full"
                                  required
                                />
                              </FormField>
                              <FormField
                                label={
                                  newPartyType === "Both" ? "Party Name" : `${newPartyType} Name`
                                }
                                htmlFor="create-master-name"
                              >
                                <Input
                                  id="create-master-name"
                                  name="name"
                                  placeholder={
                                    newPartyType === "Both"
                                      ? "Enter party name"
                                      : `Enter ${newPartyType.toLowerCase()} name`
                                  }
                                  value={newMasterName}
                                  onChange={(e) => setNewMasterName(e.target.value)}
                                  className="h-10 w-full"
                                  required
                                />
                              </FormField>
                              <FormField
                                label="Phone / WhatsApp Number"
                                htmlFor="create-master-phone"
                              >
                                <Input
                                  id="create-master-phone"
                                  name="phone"
                                  type="tel"
                                  placeholder="e.g. 9876543210"
                                  value={newMasterPhone}
                                  onChange={(e) => setNewMasterPhone(e.target.value)}
                                  className="h-10 w-full font-mono"
                                />
                              </FormField>
                              <FormField label="Status" htmlFor="create-master-status">
                                <Select
                                  value={newMasterStatus}
                                  onValueChange={(value) =>
                                    setNewMasterStatus(value as RecordStatus)
                                  }
                                >
                                  <SelectTrigger id="create-master-status" className="h-10 w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="Active">Active</SelectItem>
                                    <SelectItem value="Inactive">Inactive</SelectItem>
                                  </SelectContent>
                                </Select>
                              </FormField>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                        <FormField label="Code" htmlFor="create-master-code">
                          <Input
                            id="create-master-code"
                            name="code"
                            placeholder={
                              masterDetailPage === "UoM" ? "e.g. KG, PCS, MTR" : "Enter code"
                            }
                            value={newMasterCode}
                            onChange={(e) => setNewMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Name" htmlFor="create-master-name">
                          <Input
                            id="create-master-name"
                            name="name"
                            placeholder={
                              masterDetailPage === "UoM"
                                ? "e.g. Kilogram, Piece, Meter"
                                : "Enter name"
                            }
                            value={newMasterName}
                            onChange={(e) => setNewMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Status" htmlFor="create-master-status">
                          <Select
                            value={newMasterStatus}
                            onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger id="create-master-status" className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <div className="text-xs font-medium text-success">
                        {createFeedback && (
                          <span className="inline-flex items-center gap-1.5">
                            <Check className="size-3.5" aria-hidden="true" />
                            {createFeedback}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            resetCreateMasterForm();
                            setCreateFeedback(null);
                            setMasterCreatePageOpen(false);
                          }}
                        >
                          Cancel
                        </Button>
                        {!(masterDetailPage === "Party" && !newPartyType) && (
                          <>
                            <Button
                              type="submit"
                              variant="secondary"
                              size="sm"
                              data-action="save-and-add"
                              disabled={isSavingMaster}
                              className="cursor-pointer"
                            >
                              <Plus aria-hidden="true" /> Save & Add Another
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              disabled={isSavingMaster}
                              className="cursor-pointer"
                            >
                              <Check aria-hidden="true" />{" "}
                              {masterDetailPage === "Items"
                                ? "Create Item"
                                : masterDetailPage === "Party"
                                  ? newPartyType === "Both"
                                    ? "Create Party"
                                    : `Create ${newPartyType}`
                                  : masterDetailPage === "UoM"
                                    ? uomCreateMode === "base-unit"
                                      ? "Create Base Unit"
                                      : "Create Converter"
                                    : "Create Category"}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            ) : (
              <>
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-3 px-3 py-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-4 border-b border-border sm:flex-row sm:items-end">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setMasterDetailPage(null);
                          setMasterCategoryTab("All");
                          setMasterStatusFilter("All");
                        }}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        ← Back to Dashboard
                      </Button>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
                      {masterDetailPage} Management
                    </h1>
                  </div>
                  {canCreate("masters") &&
                    (masterDetailPage === "UoM" ? (
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <Button
                          type="button"
                          variant={masterStatusFilter === "Base Units" ? "default" : "outline"}
                          onClick={() => {
                            setUomCreateMode("base-unit");
                            resetCreateMasterForm("UoM");
                            setCreateFeedback(null);
                            setMasterCreatePageOpen(true);
                          }}
                          className="h-10 flex-1 sm:flex-initial cursor-pointer"
                        >
                          <Plus aria-hidden="true" />
                          Add Base Unit
                        </Button>
                        <Button
                          type="button"
                          variant={masterStatusFilter === "Base Units" ? "outline" : "default"}
                          onClick={() => {
                            setUomCreateMode("converter");
                            resetCreateMasterForm("UoM");
                            setCreateFeedback(null);
                            setMasterCreatePageOpen(true);
                          }}
                          className="h-10 flex-1 sm:flex-initial cursor-pointer"
                        >
                          <Plus aria-hidden="true" />
                          Add Unit Converter
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        onClick={() => {
                          resetCreateMasterForm(masterDetailPage);
                          setCreateFeedback(null);
                          setMasterCreatePageOpen(true);
                        }}
                        className="h-10 w-full sm:w-auto cursor-pointer"
                      >
                        <Plus aria-hidden="true" />
                        {masterDetailPage === "Party"
                          ? "Create Party"
                          : masterDetailPage === "Category"
                            ? "Add Category"
                            : "Add Item"}
                      </Button>
                    ))}
                </header>

                <section className="pt-5">
                  {(() => {
                    const categoryRecords = masterRecords.filter(
                      (r) => r.category === masterDetailPage,
                    );
                    const isUomPage = masterDetailPage === "UoM";
                    const isPartyPage = masterDetailPage === "Party";
                    const isBaseUnitsTab = isUomPage && masterStatusFilter === "Base Units";
                    const converterRecords = isUomPage
                      ? categoryRecords.filter((r) => isUomConverter(r))
                      : categoryRecords;
                    const baseUnitRecords = isUomPage
                      ? categoryRecords.filter((r) => !isUomConverter(r))
                      : [];
                    const customerCount = isPartyPage
                      ? categoryRecords.filter((r) => r.partyType === "Customer").length
                      : 0;
                    const vendorCount = isPartyPage
                      ? categoryRecords.filter((r) => r.partyType === "Vendor").length
                      : 0;
                    const bothCount = isPartyPage
                      ? categoryRecords.filter((r) => r.partyType === "Both").length
                      : 0;
                    const activeCount = converterRecords.filter(
                      (r) => r.status === "Active",
                    ).length;
                    const inactiveCount = converterRecords.length - activeCount;
                    const directoryTabs = isUomPage
                      ? ([
                          { label: `All (${converterRecords.length})`, value: "All" },
                          { label: `Active (${activeCount})`, value: "Active" },
                          { label: `Inactive (${inactiveCount})`, value: "Inactive" },
                          { label: `Base Units (${baseUnitRecords.length})`, value: "Base Units" },
                        ] as const)
                      : isPartyPage
                        ? ([
                            { label: `All (${categoryRecords.length})`, value: "All" },
                            { label: `Customer (${customerCount})`, value: "Customer" },
                            { label: `Vendor (${vendorCount})`, value: "Vendor" },
                            { label: `Both (${bothCount})`, value: "Both" },
                            { label: `Active (${activeCount})`, value: "Active" },
                            { label: `Inactive (${inactiveCount})`, value: "Inactive" },
                          ] as const)
                        : ([
                            { label: `All (${categoryRecords.length})`, value: "All" },
                            { label: `Active (${activeCount})`, value: "Active" },
                            { label: `Inactive (${inactiveCount})`, value: "Inactive" },
                          ] as const);
                    const colSpanCount =
                      masterDetailPage === "Items"
                        ? 7
                        : isPartyPage
                          ? 6
                          : isUomPage
                            ? isBaseUnitsTab
                              ? 4
                              : 8
                            : 5;
                    return (
                      <>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold mr-2">
                              {masterDetailPage} Directory
                            </h2>
                            {directoryTabs.map((tab) => (
                              <Button
                                key={tab.value}
                                type="button"
                                size="sm"
                                variant={masterStatusFilter === tab.value ? "secondary" : "ghost"}
                                onClick={() => setMasterStatusFilter(tab.value)}
                                className="h-8 px-2.5 text-xs cursor-pointer"
                              >
                                {tab.label}
                              </Button>
                            ))}
                          </div>
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center w-full lg:w-auto">
                            <div className="relative w-full lg:w-72">
                              <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                              />
                              <Input
                                aria-label={`Search ${isBaseUnitsTab ? "Base Units" : masterDetailPage}`}
                                placeholder={
                                  masterDetailPage === "Items"
                                    ? "Search by code, name, size, category or UoM"
                                    : isPartyPage
                                      ? "Search party by code, name, Customer, Vendor, or Both"
                                      : isBaseUnitsTab
                                        ? "Search base units by code or name"
                                        : isUomPage
                                          ? "Search converters by code, name or unit"
                                          : `Search ${masterDetailPage.toLowerCase()} by code or name`
                                }
                                value={masterSearch}
                                onChange={(event) => setMasterSearch(event.target.value)}
                                className="h-9 pl-9"
                              />
                            </div>
                            {isBaseUnitsTab && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setUomCreateMode("base-unit");
                                  resetCreateMasterForm("UoM");
                                  setCreateFeedback(null);
                                  setMasterCreatePageOpen(true);
                                }}
                                className="h-9 shrink-0 cursor-pointer"
                              >
                                <Plus aria-hidden="true" />
                                Add Base Unit
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 overflow-hidden rounded-md border border-border bg-card">
                          <div className="hidden md:block max-h-[calc(100vh-250px)] overflow-auto">
                            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs text-xs font-medium text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="px-4 py-3 sm:px-5">Code</th>
                                  <th className="px-4 py-3 sm:px-5">
                                    {masterDetailPage === "Items" ? "Name / Size" : "Name"}
                                  </th>
                                  {masterDetailPage === "Items" ? (
                                    <>
                                      <th className="px-4 py-3 sm:px-5">Category</th>
                                      <th className="px-4 py-3 sm:px-5">UoM</th>
                                    </>
                                  ) : isPartyPage ? (
                                    <th className="px-4 py-3 sm:px-5">Party Type</th>
                                  ) : isUomPage && !isBaseUnitsTab ? (
                                    <>
                                      <th className="px-4 py-3 sm:px-5">Base Unit</th>
                                      <th className="px-4 py-3 sm:px-5">Converter Unit</th>
                                      <th className="px-4 py-3 sm:px-5">Conversion Ratio</th>
                                    </>
                                  ) : null}
                                  {!isBaseUnitsTab && (
                                    <th className="px-4 py-3 sm:px-5">Last updated</th>
                                  )}
                                  <th className="px-4 py-3 sm:px-5">Status (Click to Toggle)</th>
                                  <th className="px-4 py-3 sm:px-5 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {filteredMasters.map((record) => (
                                  <tr
                                    key={record.id}
                                    className="transition-colors hover:bg-muted/40"
                                  >
                                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-medium text-muted-foreground sm:px-5">
                                      {record.code}
                                    </td>
                                    <td className="px-4 py-2.5 font-medium sm:px-5">
                                      {masterDetailPage === "Items" ? (
                                        <div className="space-y-0.5">
                                          <p className="font-medium text-foreground">
                                            {record.name}
                                          </p>
                                          <p className="text-xs font-normal text-muted-foreground">
                                            Size: {record.size || "—"}
                                          </p>
                                        </div>
                                      ) : isPartyPage && record.phone ? (
                                        <div className="space-y-0.5">
                                          <p className="font-medium text-foreground">
                                            {record.name}
                                          </p>
                                          <p className="text-xs font-mono font-normal text-muted-foreground">
                                            WhatsApp / Ph: {record.phone}
                                          </p>
                                        </div>
                                      ) : (
                                        record.name
                                      )}
                                    </td>
                                    {masterDetailPage === "Items" ? (
                                      <>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.itemCategory || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.uom || "—"}
                                        </td>
                                      </>
                                    ) : isPartyPage ? (
                                      <td className="px-4 py-2.5 sm:px-5">
                                        <span className="inline-flex items-center rounded border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium text-foreground">
                                          {record.partyType === "Both"
                                            ? "Both (Customer & Vendor)"
                                            : (record.partyType ?? "Customer")}
                                        </span>
                                      </td>
                                    ) : isUomPage && !isBaseUnitsTab ? (
                                      <>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.size || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.itemCategory || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5 font-mono text-xs">
                                          {record.uom || "—"}
                                        </td>
                                      </>
                                    ) : null}
                                    {!isBaseUnitsTab && (
                                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:px-5">
                                        {record.updatedAt}
                                      </td>
                                    )}
                                    <td className="px-4 py-2.5 sm:px-5">
                                      <button
                                        type="button"
                                        disabled={
                                          isPartyPage
                                            ? !canApprove("vendorApproval")
                                            : !canEdit("masters")
                                        }
                                        onClick={() => toggleStatus(record.id, record.status)}
                                        title={
                                          isPartyPage && !canApprove("vendorApproval")
                                            ? "Vendor Approval permission required"
                                            : "Click to toggle status"
                                        }
                                        className="cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 inline-flex items-center"
                                      >
                                        <StatusPill status={record.status} />
                                      </button>
                                    </td>
                                    <td className="px-4 py-2.5 sm:px-5 text-right">
                                      <div className="flex items-center justify-end gap-2">
                                        {canEdit("masters") && (
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openEditMasterPage(record)}
                                            className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
                                          >
                                            <Pencil className="size-3.5" /> Edit
                                          </Button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {filteredMasters.length === 0 && (
                                  <tr>
                                    <td
                                      colSpan={colSpanCount}
                                      className="px-5 py-12 text-center text-sm text-muted-foreground"
                                    >
                                      {isBaseUnitsTab
                                        ? "No base units found."
                                        : isUomPage
                                          ? "No unit converters found."
                                          : `No records found in ${masterDetailPage}.`}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>

                          {/* Mobile Stacked Card View for Touch Screens */}
                          <div className="divide-y divide-border md:hidden max-h-[calc(100vh-250px)] overflow-y-auto">
                            {filteredMasters.map((record) => (
                              <div key={record.id} className="p-3.5 space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-sm text-foreground break-words">
                                      {record.name}
                                    </p>
                                    <p className="font-mono text-xs text-muted-foreground">
                                      {record.code}
                                    </p>
                                    {masterDetailPage === "Items" && record.size && (
                                      <p className="text-xs text-muted-foreground mt-0.5">
                                        Size: {record.size}
                                      </p>
                                    )}
                                    {isPartyPage && record.phone && (
                                      <p className="font-mono text-xs text-muted-foreground mt-0.5">
                                        Ph: {record.phone}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleStatus(record.id, record.status)}
                                    title="Click to toggle status"
                                    className="cursor-pointer shrink-0"
                                  >
                                    <StatusPill status={record.status} />
                                  </button>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground border-t border-border/50">
                                  <div>
                                    {masterDetailPage === "Items" ? (
                                      <span>
                                        {record.itemCategory || "—"}{" "}
                                        {record.uom ? `· ${record.uom}` : ""}
                                      </span>
                                    ) : isPartyPage ? (
                                      <span className="font-medium text-foreground">
                                        {record.partyType === "Both"
                                          ? "Both (Customer & Vendor)"
                                          : (record.partyType ?? "Customer")}
                                      </span>
                                    ) : isUomPage && !isBaseUnitsTab ? (
                                      <span>
                                        Base: {record.size || "—"} → Conv:{" "}
                                        {record.itemCategory || "—"} ({record.uom || "—"})
                                      </span>
                                    ) : (
                                      <span>{record.updatedAt}</span>
                                    )}
                                  </div>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openEditMasterPage(record)}
                                    className="h-7 px-2.5 text-xs gap-1 cursor-pointer shrink-0"
                                  >
                                    <Pencil className="size-3.5" /> Edit
                                  </Button>
                                </div>
                              </div>
                            ))}
                            {filteredMasters.length === 0 && (
                              <div className="p-8 text-center text-sm text-muted-foreground">
                                {isBaseUnitsTab
                                  ? "No base units found."
                                  : isUomPage
                                    ? "No unit converters found."
                                    : `No records found in ${masterDetailPage}.`}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                            <span>
                              Showing {filteredMasters.length} of{" "}
                              {isBaseUnitsTab
                                ? baseUnitRecords.length
                                : isUomPage
                                  ? converterRecords.length
                                  : categoryRecords.length}{" "}
                              {isBaseUnitsTab ? "base units" : isUomPage ? "converters" : "records"}
                            </span>
                            <span>
                              {isBaseUnitsTab
                                ? `${baseUnitRecords.filter((r) => r.status === "Active").length} active · ${baseUnitRecords.filter((r) => r.status === "Inactive").length} inactive`
                                : `${activeCount} active · ${inactiveCount} inactive`}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </section>
              </>
            )
          ) : activeModule === "inventory" ? (
            itemLedgerFullScreen ? (
              <ItemLedgerView
                inventoryItems={inventoryRecords}
                masterItems={itemMasterRecords.map((m) => ({
                  id: m.id,
                  code: m.code,
                  name: m.name,
                  size: m.size,
                  rate: m.rate,
                  uom: m.uom,
                  itemCategory: m.itemCategory,
                }))}
                purchaseOrders={purchaseOrders}
                goodsReceipts={goodsReceipts}
                stockMovements={stockMovements}
                saleOrders={saleOrders}
                selectedItemCode={selectedKundliItemCode}
                onSelectItemCode={(code) => setSelectedKundliItemCode(code)}
                onClose={() => {
                  setItemLedgerFullScreen(false);
                  setSelectedKundliItemCode(null);
                }}
              />
            ) : finishedGoodsLedgerOpen ? (
              <div className="space-y-6">
                <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFinishedGoodsLedgerOpen(false)}
                      className="h-9 px-3 gap-1.5 cursor-pointer"
                    >
                      ← Back to Inventory Summary
                    </Button>
                    <div>
                      <h1 className="text-2xl font-semibold leading-tight">
                        Finished Goods Ledger
                      </h1>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setFinishedGoodsLedgerOpen(false)}
                    className="h-9 px-3 cursor-pointer"
                  >
                    Close Ledger
                  </Button>
                </header>

                <div className="rounded-lg border border-border bg-card p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold">Finished Goods Inventory Catalog</h2>
                    <span className="text-xs text-muted-foreground">
                      {
                        inventoryRecords.filter(
                          (i) =>
                            i.location.toLowerCase().includes("finish") ||
                            i.category?.toLowerCase().includes("finish") ||
                            true,
                        ).length
                      }{" "}
                      items
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-md border border-border">
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/70 text-xs font-medium text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3.5">Item Code</th>
                            <th className="px-4 py-3.5">Finished Good Name</th>
                            <th className="px-4 py-3.5">Location</th>
                            <th className="px-4 py-3.5 text-right">Stock On Hand</th>
                            <th className="px-4 py-3.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {inventoryRecords.map((item) => (
                            <tr key={item.id} className="hover:bg-muted/40">
                              <td className="px-4 py-3 font-mono text-xs font-medium text-muted-foreground">
                                {item.code}
                              </td>
                              <td className="px-4 py-3 font-medium">{item.name}</td>
                              <td className="px-4 py-3 text-muted-foreground">{item.location}</td>
                              <td className="px-4 py-3 text-right font-semibold text-success tabular-nums">
                                {item.onHand} units
                              </td>
                              <td className="px-4 py-3">
                                <StockStatus inStock={item.onHand > item.reorderAt} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-border sm:hidden">
                      {inventoryRecords.map((item) => (
                        <div key={item.id} className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-foreground break-words">
                                {item.name}
                              </p>
                              <p className="font-mono text-xs text-muted-foreground">{item.code}</p>
                            </div>
                            <StockStatus inStock={item.onHand > item.reorderAt} />
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50">
                            <span>Loc: {item.location}</span>
                            <span className="font-bold text-success tabular-nums">
                              {item.onHand} units
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : stockLedgerOpen ? (
              <div className="space-y-6">
                <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStockLedgerOpen(false)}
                      className="h-9 px-3 gap-1.5 cursor-pointer"
                    >
                      ← Back to Inventory Summary
                    </Button>
                    <div>
                      <h1 className="text-2xl font-semibold leading-tight">
                        Stock Ledger (Master Register)
                      </h1>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStockLedgerOpen(false)}
                    className="h-9 px-3 cursor-pointer"
                  >
                    Close Stock Ledger
                  </Button>
                </header>

                <div className="rounded-lg border border-border bg-card p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold">All Stock Ledger Accounts</h2>
                    <span className="text-xs text-muted-foreground">
                      {inventoryRecords.length} accounts
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-md border border-border">
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/70 text-xs font-medium text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3.5">Code</th>
                            <th className="px-4 py-3.5">Item Name</th>
                            <th className="px-4 py-3.5">Location</th>
                            <th className="px-4 py-3.5 text-right">Reorder Level</th>
                            <th className="px-4 py-3.5 text-right">Current Balance</th>
                            <th className="px-4 py-3.5">Ledger Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {inventoryRecords.map((item) => (
                            <tr key={item.id} className="hover:bg-muted/40">
                              <td className="px-4 py-3 font-mono text-xs font-medium text-muted-foreground">
                                {item.code}
                              </td>
                              <td className="px-4 py-3 font-medium">{item.name}</td>
                              <td className="px-4 py-3 text-muted-foreground">{item.location}</td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {item.reorderAt}
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-success tabular-nums">
                                {item.onHand} units
                              </td>
                              <td className="px-4 py-3">
                                <StockStatus inStock={item.onHand > item.reorderAt} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-border sm:hidden">
                      {inventoryRecords.map((item) => (
                        <div key={item.id} className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-foreground break-words">
                                {item.name}
                              </p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {item.code} · {item.location}
                              </p>
                            </div>
                            <StockStatus inStock={item.onHand > item.reorderAt} />
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50">
                            <span>Reorder: {item.reorderAt}</span>
                            <span className="font-bold text-success tabular-nums">
                              {item.onHand} units
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                  <div>
                    <h1 className="text-3xl font-semibold leading-tight">Inventory</h1>
                  </div>
                  {canCreate("inventory") && (
                    <Button
                      type="button"
                      onClick={() => {
                        setMovementItemId(inventoryRecords[0]?.id ?? "");
                        setMovementDirection("Receive");
                        setMovementDialogOpen(true);
                      }}
                      className="h-11 w-full sm:w-auto"
                      disabled={inventoryRecords.length === 0}
                    >
                      <Plus aria-hidden="true" />
                      Record movement
                    </Button>
                  )}
                </header>

                <section
                  aria-label="Inventory summary cards"
                  className="grid gap-4 border-b border-border py-6 sm:grid-cols-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setStockLedgerOpen(true);
                      setItemLedgerFullScreen(false);
                      setFinishedGoodsLedgerOpen(false);
                    }}
                    className="group rounded-xl border border-border bg-card p-5 text-left shadow-2xs transition-all hover:border-primary/50 hover:shadow-md cursor-pointer flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-primary transition-colors">
                        Stock Ledger
                      </span>
                      <div className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <Boxes className="size-4" />
                      </div>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between w-full">
                      <div>
                        <p className="text-2xl font-bold tabular-nums text-foreground">
                          {totalUnits}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {inventoryRecords.length} items tracked
                        </p>
                      </div>
                      <span className="text-xs font-medium text-primary group-hover:underline">
                        View ledger →
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setItemLedgerFullScreen(true);
                      setStockLedgerOpen(false);
                      setFinishedGoodsLedgerOpen(false);
                      if (!selectedKundliItemCode && inventoryRecords.length > 0) {
                        setSelectedKundliItemCode(inventoryRecords[0]?.code ?? null);
                      }
                    }}
                    className="group rounded-xl border border-border bg-card p-5 text-left shadow-2xs transition-all hover:border-primary/50 hover:shadow-md cursor-pointer flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-primary transition-colors">
                        Item Ledger
                      </span>
                      <div className="grid size-8 place-items-center rounded-lg bg-success/15 text-success group-hover:bg-success group-hover:text-success-foreground transition-colors">
                        <ClipboardCheck className="size-4" />
                      </div>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between w-full">
                      <div>
                        <p className="text-2xl font-bold tabular-nums text-foreground">
                          {inventoryRecords.length}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-success group-hover:underline">
                        Open Ledger →
                      </span>
                    </div>
                  </button>
                </section>

                <section className="pt-8">
                  <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                    <h2 className="text-lg font-semibold">Recent movements</h2>
                    <span className="text-xs text-muted-foreground">
                      {stockMovements.length} total
                    </span>
                  </div>
                  <div className="divide-y divide-border">
                    {stockMovements.slice(0, 5).map((movement) => (
                      <div
                        key={movement.id}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                            {movement.direction === "Receive" ? (
                              <ArrowDownToLine aria-hidden="true" className="size-4" />
                            ) : (
                              <ArrowUpFromLine aria-hidden="true" className="size-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{movement.itemName}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {movement.reference} · {movement.date}
                            </p>
                          </div>
                        </div>
                        <p
                          className={`shrink-0 text-sm font-semibold tabular-nums ${movement.direction === "Receive" ? "text-success" : "text-foreground"}`}
                        >
                          {movement.direction === "Receive" ? "+" : "−"}
                          {movement.quantity} units
                        </p>
                      </div>
                    ))}
                    {stockMovements.length === 0 && (
                      <p className="py-8 text-sm text-muted-foreground">No stock movements yet.</p>
                    )}
                  </div>
                </section>
              </>
            )
          ) : activeModule === "procurement" ? (
            <ProcurementWorkflow
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              saleOrders={saleOrders}
              supplierOptions={vendorProcurementOptions.map((v) => ({
                id: v.id,
                code: v.code,
                name: v.name,
                phone: v.phone,
              }))}
              itemOptions={itemProcurementOptions.map((i) => ({
                id: i.id,
                code: i.code,
                name: i.name,
                size: i.size,
                rate: i.rate,
                uom: i.uom,
              }))}
              uomOptions={uomMasterOptions.map((u) => ({
                id: u.id,
                code: u.code,
                name: u.name,
              }))}
              isSaving={isSavingProcurement}
              onCreateIndent={handleCreateIndent}
              onUpdateIndent={handleUpdateIndent}
              onQuickCreateItemMaster={handleQuickCreateItemMaster}
              onSaveVendorPhone={handleSaveVendorPhone}
              onApproveOrder={handleApprovePurchaseRequest}
              onReopenOrder={handleReopenPurchaseRequest}
              onSendToVendor={handleSendToVendor}
              onSwitchToReceiving={() => setActiveModule("receiving")}
            />
          ) : activeModule === "receiving" ? (
            <PurchaseReceivingModule
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              partyOptions={partySaleOptions}
              itemOptions={itemProcurementOptions.map((i) => ({
                id: i.id,
                code: i.code,
                name: i.name,
                size: i.size,
                rate: i.rate,
                uom: i.uom,
              }))}
              uomOptions={uomMasterOptions.map((u) => ({
                id: u.id,
                code: u.code,
                name: u.name,
              }))}
              supplierOptions={vendorProcurementOptions.map((v) => ({
                id: v.id,
                code: v.code,
                name: v.name,
              }))}
              isSaving={isSavingReceiving}
              isRefreshing={isLoadingData}
              onRefresh={async () => {
                const ok = await fetchAllSupabaseData(true);
                if (ok) {
                  toast.success("Purchase Receiving data refreshed.");
                }
              }}
              onSaveReceiving={handleSaveReceiving}
              onUpdateReceivingQuantities={handleUpdateReceivingQuantities}
              onApproveReceipt={handleApproveReceipt}
              onAddShortageCreditNote={handleAddShortageCreditNote}
              onSendBill={handleSendBillFromReceipt}
              onOpenSentBill={() => {
                setActiveModule("payment");
              }}
              onSwitchToPI={() => setActiveModule("procurement")}
              onOpenSaleOrder={(soId) => {
                setFocusedSaleOrderId(soId);
                setActiveModule("sales");
              }}
              onSwitchToSaleOrders={() => setActiveModule("sales")}
            />
          ) : activeModule === "payment" ? (
            <PaymentModule
              goodsReceipts={goodsReceipts}
              purchaseOrders={purchaseOrders}
              saleOrders={saleOrders}
              itemOptions={itemProcurementOptions.map((i) => ({
                id: i.id,
                code: i.code,
                name: i.name,
                size: i.size,
                rate: i.rate,
                uom: i.uom,
              }))}
              partyOptions={partySaleOptions}
              directPayments={directPayments}
              isSaving={isSavingReceiving}
              isRefreshing={isLoadingData}
              onRefresh={async () => {
                const ok = await fetchAllSupabaseData(true);
                if (ok) {
                  toast.success("Payment data refreshed.");
                }
              }}
              onSaveVendorBill={handleSaveVendorBill}
              onSaveSalesInvoicePayment={handleSaveSalesInvoicePayment}
              onAddDirectPayment={handleAddDirectPayment}
            />
          ) : activeModule === "billing-tally" ? (
            <BillingTallyPunchModule
              goodsReceipts={goodsReceipts}
              saleOrders={saleOrders}
              masterRecords={masterRecords}
              tallyState={tallyState}
              onTallyStateChange={(nextState) => {
                setTallyState(nextState);
                persistTallyState(nextState);
              }}
            />
          ) : activeModule === "debit-credit-notes" ? (
            <DebitCreditNoteModule
              notes={debitCreditNotes}
              onNotesChange={(nextNotes) => {
                setDebitCreditNotes(nextNotes);
                persistDebitCreditNotes(nextNotes);
              }}
              masterRecords={masterRecords}
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              saleOrders={saleOrders}
              directPayments={directPayments}
              onOpenReportLedger={() => setActiveModule("report")}
            />
          ) : activeModule === "report" ? (
            <ReportsModule
              masterRecords={masterRecords}
              inventoryRecords={inventoryRecords}
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              saleOrders={saleOrders}
              stockMovements={stockMovements}
              directPayments={directPayments}
              debitCreditNotes={debitCreditNotes}
              isRefreshing={isLoadingData}
              onRefresh={async () => {
                const ok = await fetchAllSupabaseData(true);
                if (ok) {
                  toast.success("Report data refreshed.");
                }
              }}
            />
          ) : activeModule === "reminder-tasks" ? (
            <ReminderTasksModule
              tasks={reminderTasks}
              onTasksChange={(nextTasks) => {
                setReminderTasks(nextTasks);
                persistReminderTasks(nextTasks);
              }}
              masterRecords={masterRecords}
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              saleOrders={saleOrders}
              directPayments={directPayments}
              onNavigateToModule={(targetModule) => {
                setActiveModule(targetModule);
              }}
            />
          ) : activeModule === "private-cash-inventory" ? (
            <PrivateCashInventoryModule />
          ) : activeModule === "user-management" ? (
            <UserManagementModule />
          ) : activeModule === "marketing-sales" ? (
            <MarketingSalesModule />
          ) : activeModule === "marketing-sales-admin" ? (
            <MarketingSalesAdminModule
              inventoryRecords={inventoryRecords}
              onUpdateInventory={(updated) => {
                setInventoryRecords(updated);
                void syncMissingInventoryToSupabase(updated);
              }}
            />
          ) : !canView(activeModule) ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center space-y-2">
              <p className="text-base font-semibold text-foreground">
                No module access enabled for your account
              </p>
              <p className="text-xs text-muted-foreground">
                Contact your Administrator to grant View permissions.
              </p>
            </div>
          ) : (
            <SalesOrderModule
              saleOrders={saleOrders}
              partyOptions={partySaleOptions}
              itemOptions={itemProcurementOptions.map((i) => ({
                id: i.id,
                code: i.code,
                name: i.name,
                size: i.size,
                uom: i.uom,
                rate: i.rate,
              }))}
              purchaseOrders={purchaseOrders}
              goodsReceipts={goodsReceipts}
              inventoryItems={inventoryRecords}
              focusedSaleOrderId={focusedSaleOrderId}
              onClearFocusedSaleOrder={() => setFocusedSaleOrderId(null)}
              onCreateSaleOrder={handleCreateSaleOrder}
              onUpdateSaleOrderStatus={handleUpdateSaleOrderStatus}
              onDeleteSaleOrder={(id) => {
                const next = saleOrders.filter((o) => o.id !== id);
                setSaleOrders(next);
                persistSaleOrders(next);
                void deleteSaleOrderFromSupabase(id);
                toast.success("Sale order and dispatch data removed successfully.");
              }}
              onSwitchToReceiving={() => setActiveModule("receiving")}
              onSwitchToPI={() => setActiveModule("procurement")}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar - Thumb accessible on mobile (<1024px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-border px-1 py-1 flex items-center justify-around shadow-lg"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        {canView("masters") && (
          <button
            type="button"
            onClick={() => {
              setActiveModule("masters");
              setMasterCreatePageOpen(false);
              closeEditMasterPage();
            }}
            className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-2 rounded-md transition-colors cursor-pointer ${
              activeModule === "masters"
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label="Master Creation"
          >
            <Layers className="size-5 shrink-0" />
            <span className="text-[10px] mt-0.5 truncate">Masters</span>
          </button>
        )}

        {canView("inventory") && (
          <button
            type="button"
            onClick={() => {
              setActiveModule("inventory");
              setStockLedgerOpen(false);
              setItemLedgerFullScreen(false);
              setFinishedGoodsLedgerOpen(false);
            }}
            className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-2 rounded-md transition-colors cursor-pointer ${
              activeModule === "inventory"
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label="Inventory"
          >
            <Boxes className="size-5 shrink-0" />
            <span className="text-[10px] mt-0.5 truncate">Inventory</span>
          </button>
        )}

        {canView("receiving") && (
          <button
            type="button"
            onClick={() => {
              setActiveModule("receiving");
            }}
            className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-2 rounded-md transition-colors cursor-pointer ${
              activeModule === "receiving" || activeModule === "procurement"
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label="Purchase Receiving"
          >
            <Truck className="size-5 shrink-0" />
            <span className="text-[10px] mt-0.5 truncate">Receiving</span>
          </button>
        )}

        {canView("marketing-sales") && (
          <button
            type="button"
            onClick={() => {
              setActiveModule("marketing-sales");
            }}
            className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-2 rounded-md transition-colors cursor-pointer ${
              activeModule === "marketing-sales"
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label="Marketing & Sales"
          >
            <UserCheck className="size-5 shrink-0" />
            <span className="text-[10px] mt-0.5 truncate">Marketing</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          className="flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-2 rounded-md transition-colors text-muted-foreground hover:text-foreground cursor-pointer"
          aria-label="More Navigation Modules"
        >
          <Menu className="size-5 shrink-0" />
          <span className="text-[10px] mt-0.5 truncate">More</span>
        </button>
      </nav>

      <Dialog open={masterDialogOpen} onOpenChange={setMasterDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {newMasterCategory === "Items"
                ? "Fill Detail: Item Creation"
                : `Fill Detail: ${newMasterCategory} Creation`}
            </DialogTitle>
            <DialogDescription>
              Enter complete details and configuration for the new {newMasterCategory.toLowerCase()}{" "}
              record.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addMasterRecord} className="space-y-4">
            <FormField label="Type / Category" htmlFor="master-category">
              <Select
                value={newMasterCategory}
                onValueChange={(value) => {
                  const cat = value as MasterCategory;
                  setNewMasterCategory(cat);
                  if (cat === "Party" && !newPartyType) {
                    setNewPartyType("Customer");
                  }
                }}
              >
                <SelectTrigger id="master-category" aria-label="Record type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {masterCategories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            {newMasterCategory === "Party" && (
              <FormField label="Party Type (Customer / Vendor / Both)" htmlFor="master-party-type">
                <Select
                  value={newPartyType || "Customer"}
                  onValueChange={(value) => setNewPartyType(value as PartyType)}
                >
                  <SelectTrigger id="master-party-type" aria-label="Party type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Customer">Customer</SelectItem>
                    <SelectItem value="Vendor">Vendor</SelectItem>
                    <SelectItem value="Both">Both (Customer & Vendor)</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Code / SKU" htmlFor="master-code">
                <Input id="master-code" name="code" placeholder="ITM-1043" required />
              </FormField>
              <FormField label="Initial Status" htmlFor="master-status">
                <Select
                  value={newMasterStatus}
                  onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                >
                  <SelectTrigger id="master-status" aria-label="Record status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <FormField label="Item / Record Name" htmlFor="master-name">
              <Input
                id="master-name"
                name="name"
                placeholder="Enter item or entity name"
                required
              />
            </FormField>
            {newMasterCategory === "Party" && (
              <FormField label="Phone / WhatsApp Number" htmlFor="master-phone">
                <Input
                  id="master-phone"
                  name="phone"
                  type="tel"
                  placeholder="e.g. 9876543210"
                  className="font-mono"
                />
              </FormField>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMasterDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Plus aria-hidden="true" />
                Save & Create Record
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={movementDialogOpen} onOpenChange={setMovementDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Record stock movement</DialogTitle>
            <DialogDescription>Update the quantity for an inventory item.</DialogDescription>
          </DialogHeader>
          <form onSubmit={recordMovement} className="space-y-4">
            <FormField label="Item" htmlFor="movement-item">
              <Select value={movementItemId} onValueChange={setMovementItemId}>
                <SelectTrigger id="movement-item" aria-label="Inventory item">
                  <SelectValue placeholder="Choose an item" />
                </SelectTrigger>
                <SelectContent>
                  {inventoryRecords.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} · {item.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Movement" htmlFor="movement-direction">
                <Select
                  value={movementDirection}
                  onValueChange={(value) => setMovementDirection(value as MovementDirection)}
                >
                  <SelectTrigger id="movement-direction" aria-label="Movement type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Receive">Receive stock</SelectItem>
                    <SelectItem value="Issue">Issue stock</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Quantity" htmlFor="movement-quantity">
                <Input
                  id="movement-quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="0"
                  required
                />
              </FormField>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Date" htmlFor="movement-date">
                <Input
                  id="movement-date"
                  name="date"
                  type="date"
                  defaultValue="2026-11-28"
                  required
                />
              </FormField>
              <FormField label="Reference" htmlFor="movement-reference">
                <Input id="movement-reference" name="reference" placeholder="Optional" />
              </FormField>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMovementDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingMovement}>
                <Check aria-hidden="true" />
                {isSavingMovement ? "Saving..." : "Save movement"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({
  label,
  value,
  warning = false,
}: {
  label: string;
  value: number;
  warning?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 sm:block">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={`text-xl font-semibold tabular-nums sm:mt-1 ${warning ? "text-warning" : "text-foreground"}`}
      >
        {value}
      </p>
    </div>
  );
}

function StatusPill({ status }: { status: RecordStatus }) {
  return (
    <span
      className={
        status === "Active"
          ? "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-success bg-success/10"
          : "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground bg-muted"
      }
    >
      <span
        className={`size-1.5 rounded-full ${status === "Active" ? "bg-success" : "bg-muted-foreground"}`}
      />
      {status}
    </span>
  );
}

function StockStatus({ inStock }: { inStock: boolean }) {
  return inStock ? (
    <span className="inline-flex items-center gap-1.5 rounded bg-success/10 px-2 py-1 text-xs font-medium text-success">
      <Check aria-hidden="true" className="size-3.5" />
      In stock
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded bg-warning/10 px-2 py-1 text-xs font-medium text-warning">
      <CircleAlert aria-hidden="true" className="size-3.5" />
      Low stock
    </span>
  );
}

function FormField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
