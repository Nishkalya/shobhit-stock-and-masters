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
  | "salesperson-selling"
  | "user-management";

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
  | "billingTallyPunchApproval"
  | "debitCreditNoteApproval"
  | "salespersonAdminAccess";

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
    label: "Dashboard, Items & Party Management",
    scope: "Master Creation & Vendor Onboarding",
  },
  {
    key: "procurement",
    label: "Purchase Indent (PI) & Purchase Orders",
    scope: "Procurement & Purchase List",
  },
  {
    key: "receiving",
    label: "Goods Receipt Note (GRN) / Receiving",
    scope: "Stock Intake & Vendor Bills",
  },
  {
    key: "inventory",
    label: "Inventory / Stock Ledger",
    scope: "Stock Balances & Movements",
  },
  {
    key: "sales",
    label: "Sale Orders (SO)",
    scope: "Customer Orders & Invoices",
  },
  {
    key: "payment",
    label: "Payment Management",
    scope: "Vendor & Customer Vouchers",
  },
  {
    key: "billing-tally",
    label: "Billing & Punch to Tally",
    scope: "Tally Voucher Sync Queue",
  },
  {
    key: "debit-credit-notes",
    label: "Debit & Credit Notes",
    scope: "Note Adjustments & Ledger Sync",
  },
  {
    key: "reminder-tasks",
    label: "Reminder Tasks",
    scope: "Follow-ups & Deadlines",
  },
  {
    key: "report",
    label: "Reports & Vendor Ledger",
    scope: "Statements & CSV Exports",
  },
  {
    key: "private-cash-inventory",
    label: "Private Cash & Inventory",
    scope: "Internal Cash & Stock Register",
  },
  {
    key: "salesperson-selling",
    label: "Salesperson Selling",
    scope: "Field Stock & Sales Invoices",
  },
  {
    key: "user-management",
    label: "User Management",
    scope: "Accounts, Locks & Access Rules",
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
    key: "billingTallyPunchApproval",
    label: "Billing / Tally Punch Approval",
    scope: "Push finalized bills to Tally and authorize re-punch overrides",
  },
  {
    key: "debitCreditNoteApproval",
    label: "Debit & Credit Note Approval",
    scope: "Approve, post, reject, or reverse Debit & Credit Notes",
  },
  {
    key: "salespersonAdminAccess",
    label: "Salesperson Admin Login & Portal Access",
    scope: "Show the Admin Login tab in Salesperson Selling to manage accounts & stock issues",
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
    base.permissions["report"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.purchaseIndentApproval = true;
    return base;
  }

  if (normalized === "warehouse") {
    base.permissions["inventory"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["receiving"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["procurement"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    base.approvals.grnStockIntakeApproval = true;
    return base;
  }

  if (normalized === "salesperson") {
    base.permissions["salesperson-selling"] = {
      view: true,
      create: true,
      edit: true,
      delete: false,
    };
    return base;
  }

  if (normalized === "sales") {
    base.permissions["masters"] = { view: true, create: true, edit: false, delete: false };
    base.permissions["sales"] = { view: true, create: true, edit: true, delete: false };
    base.permissions["salesperson-selling"] = {
      view: true,
      create: true,
      edit: true,
      delete: false,
    };
    base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
    base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
    return base;
  }

  // Default Staff: read-only dashboard + reminder tasks
  base.permissions["masters"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["inventory"] = { view: true, create: false, edit: false, delete: false };
  base.permissions["reminder-tasks"] = { view: true, create: true, edit: true, delete: false };
  return base;
}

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
  fallbackRole?: string,
): UserApprovalsMap {
  const result = createEmptyPermissions().approvals;
  const isAdminRole = fallbackRole?.trim().toLowerCase() === "admin";
  if (!rawApprovals) {
    if (isAdminRole) {
      result.salespersonAdminAccess = true;
    }
    return result;
  }
  for (const app of ERP_APPROVAL_DEFINITIONS) {
    if (
      app.key === "salespersonAdminAccess" &&
      rawApprovals.salespersonAdminAccess === undefined &&
      isAdminRole
    ) {
      result[app.key] = true;
    } else {
      result[app.key] = Boolean(rawApprovals[app.key]);
    }
  }
  return result;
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

export function canAccessSalespersonAdminLogin(user: ErpUserPublic | null | undefined): boolean {
  if (!user || user.status === "Locked") return false;
  return (
    canViewModule(user, "salesperson-selling") && canApproveWorkflow(user, "salespersonAdminAccess")
  );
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
    if (password.length < 8) {
      return { valid: false, error: "Password must be at least 8 characters long." };
    }
    if (password.length > 128) {
      return { valid: false, error: "Password is too long." };
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return {
        valid: false,
        error:
          "Password must contain at least one uppercase letter, one lowercase letter, and one number.",
      };
    }
  }
  return { valid: true };
}
