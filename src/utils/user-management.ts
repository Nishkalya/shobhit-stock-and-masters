export type ErpModuleKey =
  | "masters"
  | "inventory"
  | "procurement"
  | "receiving"
  | "sales"
  | "payment"
  | "billing-tally"
  | "debit-credit-notes"
  | "report"
  | "reminder-tasks"
  | "private-cash-inventory"
  | "user-management"
  | "marketing-sales"
  | "marketing-sales-admin";

export type ModuleActionKey = "view" | "create" | "edit" | "delete";

export type ModulePermissionSet = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
};

export type ApprovalWorkflowKey =
  | "purchaseIndentApproval"
  | "vendorApproval"
  | "grnStockIntakeApproval"
  | "saleOrderDispatchApproval"
  | "billingTallyPunchApproval"
  | "debitCreditNoteApproval";

export type UserPermissionsMap = Record<ErpModuleKey, ModulePermissionSet>;
export type UserApprovalsMap = Record<ApprovalWorkflowKey, boolean>;

export type UserAccountStatus = "Active" | "Locked";

export type ErpUserRole =
  "Admin" | "Accounts" | "Purchase" | "Warehouse" | "Sales" | "Salesperson" | "Staff";

export const ERP_USER_ROLES: ReadonlyArray<ErpUserRole> = [
  "Admin",
  "Accounts",
  "Purchase",
  "Warehouse",
  "Sales",
  "Salesperson",
  "Staff",
];

export type ErpUserPublic = {
  id: string;
  fullName: string;
  userId: string;
  role: string;
  status: UserAccountStatus;
  permissions: UserPermissionsMap;
  approvals: UserApprovalsMap;
  createdAt: string;
  updatedAt: string;
};

export type ErpModuleDefinition = {
  key: ErpModuleKey;
  label: string;
  scope: string;
};

export type ErpApprovalDefinition = {
  key: ApprovalWorkflowKey;
  label: string;
  scope: string;
};

export const ERP_MODULE_DEFINITIONS: ReadonlyArray<ErpModuleDefinition> = [
  {
    key: "masters",
    label: "Master Creation (Items, Party, UoM & Category)",
    scope: "Master Creation Dashboard, Item Catalog & Vendor/Customer Directory",
  },
  {
    key: "inventory",
    label: "Inventory (Stock Ledger, Item Ledger & Finished Goods)",
    scope: "Warehouse Stock Balances, Item Kundli & Stock Movements",
  },
  {
    key: "procurement",
    label: "Purchase Orders (PO) & Purchase Indent (PI)",
    scope: "Purchase Indent Creation, Rate History & Vendor PO Dispatch",
  },
  {
    key: "receiving",
    label: "Purchase Receiving (GRN) & Direct Shipment",
    scope: "Goods Receipt Note Intake, Shortage Notes & Vendor Bill Forwarding",
  },
  {
    key: "sales",
    label: "Sale Orders (SO) & Dispatch Management",
    scope: "PO-Backed, Stock-Backed & Direct Shipment Customer Sale Orders",
  },
  {
    key: "payment",
    label: "Payment (Vendor Bills, Sales Invoices & Direct Vouchers)",
    scope: "Vendor Payments, Customer Collections & Mixed Payment Ledger",
  },
  {
    key: "billing-tally",
    label: "Billing & Punch to Tally",
    scope: "Purchase & Sales Tally Voucher Queue, XML Export & Audit Log",
  },
  {
    key: "debit-credit-notes",
    label: "Debit & Credit Notes",
    scope: "Vendor & Customer Note Adjustments, GST Calculation & Ledger Posting",
  },
  {
    key: "report",
    label: "Report (Executive Summary, Valuation & Vendor Ledger)",
    scope: "Procurement, Inventory Valuation, Sales Summary & Party Statements",
  },
  {
    key: "reminder-tasks",
    label: "Reminder Tasks",
    scope: "Follow-ups, Linked Transaction Reminders & Deadlines",
  },
  {
    key: "private-cash-inventory",
    label: "Private Cash & Inventory",
    scope: "Internal Cash Book, Private Purchase/Sale, Masters & Invoices",
  },
  {
    key: "user-management",
    label: "User Management",
    scope: "User Accounts, Role Assignment, Locks & Module Permissions",
  },
  {
    key: "marketing-sales",
    label: "Marketing Sales (Salesperson Portal)",
    scope: "Assigned Employee Stock, Field Sales Billing & Payment Collection",
  },
  {
    key: "marketing-sales-admin",
    label: "Marketing Sales Admin",
    scope: "Centralized Salesperson Oversight, Stock Issuance & Settlement",
  },
];

export const ERP_APPROVAL_DEFINITIONS: ReadonlyArray<ErpApprovalDefinition> = [
  {
    key: "purchaseIndentApproval",
    label: "Purchase Indent (PI) / PO Approval",
    scope: "Approve purchase indents and finalize purchase orders",
  },
  {
    key: "vendorApproval",
    label: "Vendor / Party Approval",
    scope: "Approve and activate vendors or customer master records",
  },
  {
    key: "grnStockIntakeApproval",
    label: "GRN / Stock Intake Approval",
    scope: "Verify and approve received goods into inventory stock",
  },
  {
    key: "saleOrderDispatchApproval",
    label: "Sale Order (SO) & Dispatch Approval",
    scope: "Confirm and authorize customer sale order dispatch from stock or PO",
  },
  {
    key: "billingTallyPunchApproval",
    label: "Billing / Tally Punch Approval",
    scope: "Push finalized bills to Tally and authorize re-punch overrides",
  },
  {
    key: "debitCreditNoteApproval",
    label: "Debit & Credit Note Approval",
    scope: "Approve, post, reject, or reverse Debit & Credit Notes",
  },
];

export function createFullPermissions(): {
  permissions: UserPermissionsMap;
  approvals: UserApprovalsMap;
} {
  const permissions = {} as UserPermissionsMap;
  for (const mod of ERP_MODULE_DEFINITIONS) {
    permissions[mod.key] = { view: true, create: true, edit: true, delete: true };
  }
  const approvals = {} as UserApprovalsMap;
  for (const app of ERP_APPROVAL_DEFINITIONS) {
    approvals[app.key] = true;
  }
  return { permissions, approvals };
}

export function createEmptyPermissions(): {
  permissions: UserPermissionsMap;
  approvals: UserApprovalsMap;
} {
  const permissions = {} as UserPermissionsMap;
  for (const mod of ERP_MODULE_DEFINITIONS) {
    permissions[mod.key] = { view: false, create: false, edit: false, delete: false };
  }
  const approvals = {} as UserApprovalsMap;
  for (const app of ERP_APPROVAL_DEFINITIONS) {
    approvals[app.key] = false;
  }
  return { permissions, approvals };
}

export function createRoleDefaultPermissions(role: string): {
  permissions: UserPermissionsMap;
  approvals: UserApprovalsMap;
} {
  const normalized = role.trim().toLowerCase();
  if (normalized === "admin") {
    return createFullPermissions();
  }

  const base = createEmptyPermissions();

  if (normalized === "accounts") {
    base.permissions["masters"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["procurement"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["receiving"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["sales"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["payment"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["billing-tally"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["debit-credit-notes"] = {
      view: true,
      create: true,
      edit: true,
      delete: false,
    };
    base.permissions["report"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.billingTallyPunchApproval = true;
    base.approvals.debitCreditNoteApproval = true;
    return base;
  }

  if (normalized === "purchase") {
    base.permissions["masters"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["procurement"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["receiving"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["sales"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["report"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.purchaseIndentApproval = true;
    return base;
  }

  if (normalized === "warehouse") {
    base.permissions["masters"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["inventory"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["receiving"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["procurement"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["sales"] = { view: true, create: false, edit: true, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.grnStockIntakeApproval = true;
    base.approvals.saleOrderDispatchApproval = true;
    return base;
  }

  if (normalized === "sales" || normalized === "salesperson") {
    base.permissions["masters"] = { view: true, create: true, edit: false, delete: false };
    base.permissions["sales"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["marketing-sales"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["payment"] = { view: true, create: true, edit: false, delete: false };
    base.permissions["report"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.saleOrderDispatchApproval = true;
    return base;
  }

  // Default Staff: read-only operational visibility + reminder tasks
  base.permissions["masters"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["procurement"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["receiving"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["sales"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["report"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
  return base;
}

export const DEFAULT_VISHAL_ADMIN: ErpUserPublic = {
  id: "usr-admin-vishal",
  fullName: "Vishal",
  userId: "Vishal",
  role: "Admin",
  status: "Active",
  permissions: createFullPermissions().permissions,
  approvals: createFullPermissions().approvals,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export const DEFAULT_MAHESH_USER: ErpUserPublic = {
  id: "usr-user-mahesh",
  fullName: "Mahesh",
  userId: "Mahesh",
  role: "Admin",
  status: "Active",
  permissions: createFullPermissions().permissions,
  approvals: createFullPermissions().approvals,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export function normalizePermissions(
  rawPermissions: Partial<Record<ErpModuleKey, Partial<ModulePermissionSet>>> | undefined,
): UserPermissionsMap {
  const result = createEmptyPermissions().permissions;
  if (!rawPermissions) return result;
  for (const mod of ERP_MODULE_DEFINITIONS) {
    const entry = rawPermissions[mod.key];
    if (entry && typeof entry === "object") {
      result[mod.key] = {
        view: Boolean(entry.view),
        create: Boolean(entry.create),
        edit: Boolean(entry.edit),
        delete: Boolean(entry.delete),
      };
    }
  }
  return result;
}

export function normalizeApprovals(
  rawApprovals: Partial<Record<ApprovalWorkflowKey, boolean>> | undefined,
  _fallbackRole?: string,
): UserApprovalsMap {
  const result = createEmptyPermissions().approvals;
  if (!rawApprovals) {
    return result;
  }
  for (const app of ERP_APPROVAL_DEFINITIONS) {
    result[app.key] = Boolean(rawApprovals[app.key]);
  }
  return result;
}

export function normalizeErpUser(raw: Partial<ErpUserPublic>): ErpUserPublic {
  const role = typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : "Staff";
  const isFullAdmin =
    role.toLowerCase() === "admin" ||
    (raw.userId && ["vishal", "admin"].includes(raw.userId.toLowerCase()));
  const roleDefaults = createRoleDefaultPermissions(role);

  const normalizedPerms = raw.permissions
    ? normalizePermissions(raw.permissions)
    : roleDefaults.permissions;
  const normalizedApps = raw.approvals ? normalizeApprovals(raw.approvals) : roleDefaults.approvals;

  // If user is Admin or missing newly added module keys in stored JSON, fill missing keys from roleDefaults
  if (raw.permissions && typeof raw.permissions === "object") {
    for (const mod of ERP_MODULE_DEFINITIONS) {
      if (!(mod.key in raw.permissions)) {
        normalizedPerms[mod.key] = isFullAdmin
          ? { view: true, create: true, edit: true, delete: true }
          : roleDefaults.permissions[mod.key];
      }
    }
  }

  if (raw.approvals && typeof raw.approvals === "object") {
    for (const app of ERP_APPROVAL_DEFINITIONS) {
      if (!(app.key in raw.approvals)) {
        normalizedApps[app.key] = isFullAdmin ? true : roleDefaults.approvals[app.key];
      }
    }
  }

  return {
    id: raw.id || `usr-${Date.now()}`,
    fullName: raw.fullName || raw.userId || "ERP User",
    userId: raw.userId || "user",
    role,
    status: raw.status === "Locked" ? "Locked" : "Active",
    permissions: normalizedPerms,
    approvals: normalizedApps,
    createdAt: raw.createdAt || "2026-01-01T00:00:00.000Z",
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function canViewModule(
  user: ErpUserPublic | null | undefined,
  moduleKey: ErpModuleKey,
): boolean {
  if (!user || user.status === "Locked") return false;
  return Boolean(user.permissions?.[moduleKey]?.view);
}

export function canPerformModuleAction(
  user: ErpUserPublic | null | undefined,
  moduleKey: ErpModuleKey,
  action: ModuleActionKey,
): boolean {
  if (!user || user.status === "Locked") return false;
  const mod = user.permissions?.[moduleKey];
  if (!mod) return false;
  if (action === "view") return Boolean(mod.view);
  return Boolean(mod.view && mod[action]);
}

export function canApproveWorkflow(
  user: ErpUserPublic | null | undefined,
  approvalKey: ApprovalWorkflowKey,
): boolean {
  if (!user || user.status === "Locked") return false;
  return Boolean(user.approvals?.[approvalKey]);
}

export function getFirstAllowedModule(
  user: ErpUserPublic | null | undefined,
  orderedModules: ReadonlyArray<ErpModuleKey>,
): ErpModuleKey | null {
  if (!user || user.status === "Locked") return null;
  for (const mod of orderedModules) {
    if (canViewModule(user, mod)) return mod;
  }
  return null;
}

export function validateUserFormInput(input: {
  fullName: string;
  userId: string;
  password?: string;
  requirePassword: boolean;
  role: string;
}): { valid: boolean; error?: string } {
  const fullName = input.fullName.trim();
  const userId = input.userId.trim();
  const role = input.role.trim();

  if (!fullName) {
    return { valid: false, error: "Enter the user's full name." };
  }
  if (fullName.length > 100) {
    return { valid: false, error: "Full name must be 100 characters or fewer." };
  }
  if (!userId) {
    return { valid: false, error: "Enter a User ID / Login ID." };
  }
  if (!/^[a-zA-Z0-9._@-]{2,50}$/.test(userId)) {
    return {
      valid: false,
      error: "User ID must be 2–50 characters (letters, numbers, ., _, -, @).",
    };
  }
  if (!role) {
    return { valid: false, error: "Select or enter a Role / Department." };
  }
  if (input.requirePassword) {
    const password = input.password ?? "";
    if (!password.trim()) {
      return { valid: false, error: "Enter a password." };
    }
    if (password.length < 4) {
      return { valid: false, error: "Password must be at least 4 characters long." };
    }
    if (password.length > 128) {
      return { valid: false, error: "Password is too long." };
    }
  }
  return { valid: true };
}
