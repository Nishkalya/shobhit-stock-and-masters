import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessSalespersonAdminLogin,
  canApproveWorkflow,
  canPerformModuleAction,
  canViewModule,
  createEmptyPermissions,
  createFullPermissions,
  createRoleDefaultPermissions,
  ERP_APPROVAL_DEFINITIONS,
  ERP_MODULE_DEFINITIONS,
  getFirstAllowedModule,
  normalizeApprovals,
  validateUserFormInput,
  type ErpUserPublic,
} from "./user-management";
import {
  hashPasswordScrypt,
  signSessionToken,
  verifyPasswordScrypt,
  verifySessionToken,
} from "../server/user-management-api";

function makeTestUser(overrides?: Partial<ErpUserPublic>): ErpUserPublic {
  const full = createFullPermissions();
  return {
    id: "usr-test-1",
    fullName: "Test Admin",
    userId: "admin",
    role: "Admin",
    status: "Active",
    permissions: full.permissions,
    approvals: full.approvals,
    createdAt: "2026-12-07T10:00:00Z",
    updatedAt: "2026-12-07T10:00:00Z",
    ...overrides,
  };
}

test("createFullPermissions and createEmptyPermissions cover every ERP module and approval workflow", () => {
  const full = createFullPermissions();
  const empty = createEmptyPermissions();

  for (const mod of ERP_MODULE_DEFINITIONS) {
    assert.deepEqual(full.permissions[mod.key], {
      view: true,
      create: true,
      edit: true,
      delete: true,
    });
    assert.deepEqual(empty.permissions[mod.key], {
      view: false,
      create: false,
      edit: false,
      delete: false,
    });
  }

  for (const app of ERP_APPROVAL_DEFINITIONS) {
    assert.equal(full.approvals[app.key], true);
    assert.equal(empty.approvals[app.key], false);
  }
});

test("Locked user is denied all module views, actions, and approvals", () => {
  const lockedAdmin = makeTestUser({ status: "Locked" });
  assert.equal(canViewModule(lockedAdmin, "masters"), false);
  assert.equal(canPerformModuleAction(lockedAdmin, "debit-credit-notes", "create"), false);
  assert.equal(canApproveWorkflow(lockedAdmin, "debitCreditNoteApproval"), false);
  assert.equal(getFirstAllowedModule(lockedAdmin, ["masters", "inventory"]), null);
});

test("Role defaults and granular permission checks enforce View, Create, Edit, Delete, and Approvals", () => {
  const accountsDefaults = createRoleDefaultPermissions("Accounts");
  const staff = makeTestUser({
    id: "usr-acc",
    fullName: "Ravi Sharma",
    userId: "ravi",
    role: "Accounts",
    permissions: accountsDefaults.permissions,
    approvals: accountsDefaults.approvals,
  });

  assert.equal(canViewModule(staff, "debit-credit-notes"), true);
  assert.equal(canPerformModuleAction(staff, "debit-credit-notes", "create"), true);
  assert.equal(canPerformModuleAction(staff, "debit-credit-notes", "delete"), false);
  assert.equal(canViewModule(staff, "user-management"), false);
  assert.equal(canApproveWorkflow(staff, "debitCreditNoteApproval"), true);
  assert.equal(canApproveWorkflow(staff, "grnStockIntakeApproval"), false);

  // If View is OFF, Create/Edit/Delete also evaluate false
  const custom = createEmptyPermissions();
  custom.permissions["reminder-tasks"] = {
    view: false,
    create: true,
    edit: true,
    delete: true,
  };
  custom.permissions["report"] = {
    view: true,
    create: false,
    edit: false,
    delete: false,
  };
  const restricted = makeTestUser({
    permissions: custom.permissions,
    approvals: custom.approvals,
  });
  assert.equal(canPerformModuleAction(restricted, "reminder-tasks", "create"), false);
  assert.equal(
    getFirstAllowedModule(restricted, ["masters", "reminder-tasks", "report"]),
    "report",
  );
});

test("validateUserFormInput accepts simple passwords like 1234 and rejects missing required fields", () => {
  assert.equal(
    validateUserFormInput({
      fullName: "Ravi Sharma",
      userId: "ravi01",
      password: "1234",
      requirePassword: true,
      role: "Accounts",
    }).valid,
    true,
  );
  assert.equal(
    validateUserFormInput({
      fullName: "",
      userId: "ravi01",
      password: "1234",
      requirePassword: true,
      role: "Accounts",
    }).valid,
    false,
  );
  assert.equal(
    validateUserFormInput({
      fullName: "Ravi",
      userId: "r",
      password: "1234",
      requirePassword: true,
      role: "Accounts",
    }).valid,
    false,
  );
});

test("Server scrypt hashing and HMAC session tokens verify validly and reject tampering", () => {
  const { salt, hash } = hashPasswordScrypt("1234");
  assert.notEqual(hash, "1234");
  assert.equal(verifyPasswordScrypt("1234", salt, hash), true);
  assert.equal(verifyPasswordScrypt("9999", salt, hash), false);

  const token = signSessionToken("usr-abc-123");
  const verified = verifySessionToken(token);
  assert.equal(verified?.sub, "usr-abc-123");
  assert.equal(verifySessionToken(`${token}tampered`), null);
});

test("Salesperson role defaults expose only Salesperson Selling and hide Admin Login unless explicitly granted", () => {
  const spDefaults = createRoleDefaultPermissions("Salesperson");
  const spUser = makeTestUser({
    id: "usr-sp-1",
    fullName: "Rahul Field",
    userId: "rahul01",
    role: "Salesperson",
    permissions: spDefaults.permissions,
    approvals: spDefaults.approvals,
  });

  // Only salesperson-selling should be viewable in ERP workspace
  const allowedModules = ERP_MODULE_DEFINITIONS.filter((m) => canViewModule(spUser, m.key)).map(
    (m) => m.key,
  );
  assert.deepEqual(allowedModules, ["salesperson-selling"]);
  assert.equal(canAccessSalespersonAdminLogin(spUser), false);

  // Admin has Admin Login access by default
  const adminUser = makeTestUser();
  assert.equal(canAccessSalespersonAdminLogin(adminUser), true);

  // Legacy admin approval object without salespersonAdminAccess defaults true on upgrade
  const migratedAdminApprovals = normalizeApprovals({ purchaseIndentApproval: true }, "Admin");
  assert.equal(migratedAdminApprovals.salespersonAdminAccess, true);

  // Explicit false is always respected even for Admin
  const revokedAdmin = makeTestUser({
    approvals: { ...adminUser.approvals, salespersonAdminAccess: false },
  });
  assert.equal(canAccessSalespersonAdminLogin(revokedAdmin), false);

  // Locked user is always denied Admin Login
  assert.equal(canAccessSalespersonAdminLogin(makeTestUser({ status: "Locked" })), false);
});
