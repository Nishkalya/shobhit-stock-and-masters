export type SalespersonStatus = "Active" | "Inactive";

export type SalesRole = "admin" | "salesperson";

export type SalespersonRecord = {
  id: string;
  code: string;
  name: string;
  mobile: string;
  loginId: string;
  address: string;
  status: SalespersonStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

export type SalespersonAuditLogEntry = {
  id: string;
  actorRole: SalesRole | "system";
  actorName: string;
  action: string;
  targetType: "salesperson" | "auth";
  targetId: string;
  summary: string;
  createdAt: string;
};

export type SalespersonAuthSession = {
  token: string;
  role: SalesRole;
  displayName: string;
  salespersonId?: string | undefined;
  salespersonCode?: string | undefined;
  loginId?: string | undefined;
  expiresAt: string;
};

export type SalespersonBootstrapStatus = {
  needsAdminSetup: boolean;
  envPasscodeActive: boolean;
  cloudTablesReady: boolean;
  cloudStockTablesReady?: boolean | undefined;
  projectRef: string;
};

export type SalespersonFormInput = {
  name: string;
  mobile: string;
  loginId: string;
  password?: string | undefined;
  address?: string | undefined;
  status: SalespersonStatus;
};

export type StockTransferType = "Issue" | "Return";

export type StockLedgerMovementType = "Issued" | "Sold" | "Returned";

export type SalespersonStockIssueItem = {
  id: string;
  issueId: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  uom: string;
  qty: number;
  rate: number;
  amount: number;
};

export type SalespersonStockIssue = {
  id: string;
  issueNumber: string;
  transferType: StockTransferType;
  issueDate: string;
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  notes: string;
  totalQty: number;
  totalValue: number;
  status: "Confirmed";
  createdBy: string;
  createdAt: string;
  items: SalespersonStockIssueItem[];
};

export type SalespersonStockBalance = {
  id: string;
  salespersonId: string;
  itemCode: string;
  itemName: string;
  uom: string;
  issuedQty: number;
  soldQty: number;
  returnedQty: number;
  availableQty: number;
  defaultRate: number;
  updatedAt: string;
};

export type SalespersonStockLedgerEntry = {
  id: string;
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  itemCode: string;
  itemName: string;
  movementType: StockLedgerMovementType;
  referenceNumber: string;
  movementDate: string;
  qtyChange: number;
  balanceAfter: number;
  rate: number;
  notes: string;
  createdAt: string;
};

export type SalespersonInvoiceItem = {
  id: string;
  invoiceId: string;
  itemCode: string;
  itemName: string;
  uom: string;
  qty: number;
  rate: number;
  amount: number;
};

export type SalespersonInvoiceStatus = "Paid" | "Partial" | "Unpaid";
export type PaymentMode = "Cash" | "UPI" | "Bank Transfer" | "Credit";

export type SalespersonInvoice = {
  id: string;
  invoiceNumber: string;
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  invoiceDate: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  receivedAmount: number;
  balanceDue: number;
  paymentMode: PaymentMode;
  status: SalespersonInvoiceStatus;
  notes: string;
  createdAt: string;
  items: SalespersonInvoiceItem[];
};

export type SalespersonPayment = {
  id: string;
  paymentNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  salespersonId: string;
  salespersonCode: string;
  salespersonName: string;
  customerName: string;
  amount: number;
  paymentMode: PaymentMode;
  referenceNumber: string;
  paymentDate: string;
  notes: string;
  createdAt: string;
};

export type InventorySnapshotItem = {
  id: string;
  code: string;
  name: string;
  onHand: number;
  reorderAt: number;
  location: string;
  uom?: string | undefined;
  rate?: number | undefined;
};

export type StockIssueFormLine = {
  itemId: string;
  itemCode: string;
  itemName: string;
  uom: string;
  qty: number;
  rate: number;
};

export type StockIssueFormInput = {
  salespersonId: string;
  issueDate: string;
  notes?: string | undefined;
  items: StockIssueFormLine[];
};

export type InvoiceFormLine = {
  itemCode: string;
  itemName: string;
  uom: string;
  qty: number;
  rate: number;
};

export type InvoiceFormInput = {
  customerName: string;
  customerPhone?: string | undefined;
  customerAddress?: string | undefined;
  invoiceDate: string;
  paymentMode: PaymentMode;
  initialPayment: number;
  notes?: string | undefined;
  items: InvoiceFormLine[];
};

export type PaymentFormInput = {
  invoiceId: string;
  amount: number;
  paymentMode: PaymentMode;
  referenceNumber?: string | undefined;
  paymentDate: string;
  notes?: string | undefined;
};

// Helper functions and validation
export function getNextSalespersonCode(existing: ReadonlyArray<{ code: string }>): string {
  let maxNum = 0;
  for (const row of existing) {
    const match = row.code.match(/SP-(\d+)/i);
    if (match?.[1]) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }
  return `SP-${String(maxNum + 1).padStart(3, "0")}`;
}

export function normalizeLoginId(id: string): string {
  return id.trim().toLowerCase();
}

export function validateAdminPasswordInput(
  password: string,
  confirmPassword?: string,
): { ok: true; password: string } | { ok: false; error: string } {
  if (!password || password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters long." };
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true, password };
}

export function validateSalespersonInput(
  input: SalespersonFormInput,
  options: {
    isEdit: boolean;
    existing: ReadonlyArray<{ id?: string; loginId: string }>;
    editingId?: string;
  },
): { ok: true; normalized: SalespersonFormInput } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Salesperson Name is required." };
  }

  const mobile = input.mobile.trim();
  if (!mobile || mobile.length < 10) {
    return { ok: false, error: "A valid mobile number (at least 10 digits) is required." };
  }

  const loginId = normalizeLoginId(input.loginId);
  if (!loginId) {
    return { ok: false, error: "Login ID is required." };
  }

  // Check unique loginId
  for (const r of options.existing) {
    if (options.isEdit && options.editingId && r.id === options.editingId) {
      continue;
    }
    if (r.loginId.trim().toLowerCase() === loginId) {
      return {
        ok: false,
        error: `Login ID "${input.loginId}" is already taken by another salesperson.`,
      };
    }
  }

  if (!options.isEdit && (!input.password || input.password.length < 6)) {
    return {
      ok: false,
      error: "Password of at least 6 characters is required for new salesperson.",
    };
  }

  if (
    options.isEdit &&
    input.password &&
    input.password.trim().length > 0 &&
    input.password.length < 6
  ) {
    return { ok: false, error: "Password must be at least 6 characters long if changed." };
  }

  return {
    ok: true,
    normalized: {
      ...input,
      name,
      mobile,
      loginId,
      address: (input.address ?? "").trim(),
      password: input.password ? input.password.trim() : undefined,
    },
  };
}

export function filterSalespersons(
  list: ReadonlyArray<SalespersonRecord>,
  filters: { searchQuery?: string; statusFilter?: SalespersonStatus | "All" },
): SalespersonRecord[] {
  return list.filter((s) => {
    if (
      filters.statusFilter &&
      filters.statusFilter !== "All" &&
      s.status !== filters.statusFilter
    ) {
      return false;
    }
    if (filters.searchQuery) {
      const q = filters.searchQuery.trim().toLowerCase();
      if (!q) return true;
      const match =
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.mobile.includes(q) ||
        s.loginId.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

export function summarizeSalespersonMasterStats(list: ReadonlyArray<SalespersonRecord>) {
  let active = 0;
  let inactive = 0;
  for (const s of list) {
    if (s.status === "Active") active++;
    else if (s.status === "Inactive") inactive++;
  }
  return { total: list.length, active, inactive };
}

export const SALESPERSON_MODULE_SQL = `-- Supabase SQL Blueprint for Salesperson Selling Module
create table if not exists salespersons (
  id uuid primary key,
  code text unique not null,
  name text not null,
  mobile text not null,
  login_id text unique not null,
  password_hash text not null,
  address text,
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text
);

create table if not exists salesperson_auth_config (
  id text primary key,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists salesperson_audit_logs (
  id uuid primary key,
  actor_role text not null,
  actor_name text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

create table if not exists salesperson_stock_issues (
  id uuid primary key,
  issue_number text unique not null,
  transfer_type text not null,
  issue_date text not null,
  salesperson_id uuid not null references salespersons(id),
  salesperson_code text not null,
  salesperson_name text not null,
  notes text,
  total_qty numeric not null default 0,
  total_value numeric not null default 0,
  status text not null default 'Confirmed',
  created_by text,
  created_at timestamptz not null default now()
);

create table if not exists salesperson_stock_issue_items (
  id uuid primary key,
  issue_id uuid not null references salesperson_stock_issues(id) on delete cascade,
  item_id uuid,
  item_code text not null,
  item_name text not null,
  uom text not null default 'PCS',
  qty numeric not null default 0,
  rate numeric not null default 0,
  amount numeric not null default 0
);

create table if not exists salesperson_stock_balances (
  id uuid primary key,
  salesperson_id uuid not null references salespersons(id) on delete cascade,
  item_code text not null,
  item_name text not null,
  uom text not null default 'PCS',
  issued_qty numeric not null default 0,
  sold_qty numeric not null default 0,
  returned_qty numeric not null default 0,
  available_qty numeric not null default 0,
  default_rate numeric not null default 0,
  updated_at timestamptz not null default now(),
  unique(salesperson_id, item_code)
);

create table if not exists salesperson_stock_ledger (
  id uuid primary key,
  salesperson_id uuid not null references salespersons(id),
  salesperson_code text not null,
  salesperson_name text not null,
  item_code text not null,
  item_name text not null,
  movement_type text not null,
  reference_number text not null,
  movement_date text not null,
  qty_change numeric not null,
  balance_after numeric not null,
  rate numeric not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists salesperson_invoices (
  id uuid primary key,
  invoice_number text unique not null,
  salesperson_id uuid not null references salespersons(id),
  salesperson_code text not null,
  salesperson_name text not null,
  customer_name text not null,
  customer_phone text,
  customer_address text,
  invoice_date text not null,
  subtotal numeric not null default 0,
  tax_amount numeric not null default 0,
  grand_total numeric not null default 0,
  received_amount numeric not null default 0,
  balance_due numeric not null default 0,
  payment_mode text not null default 'Cash',
  status text not null default 'Unpaid',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists salesperson_invoice_items (
  id uuid primary key,
  invoice_id uuid not null references salesperson_invoices(id) on delete cascade,
  item_code text not null,
  item_name text not null,
  uom text not null default 'PCS',
  qty numeric not null default 0,
  rate numeric not null default 0,
  amount numeric not null default 0
);

create table if not exists salesperson_payments (
  id uuid primary key,
  payment_number text unique not null,
  invoice_id uuid not null references salesperson_invoices(id) on delete cascade,
  invoice_number text not null,
  salesperson_id uuid not null references salespersons(id),
  salesperson_code text not null,
  salesperson_name text not null,
  customer_name text not null,
  amount numeric not null default 0,
  payment_mode text not null default 'Cash',
  reference_number text,
  payment_date text not null,
  notes text,
  created_at timestamptz not null default now()
);
`;
