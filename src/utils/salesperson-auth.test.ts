import test from "node:test";
import assert from "node:assert/strict";
import {
  claimInitialAdminPasswordServer,
  createSalespersonAdminServer,
  getAuthBootstrapStatusServer,
  getSalespersonPortalDataServer,
  hashPasswordScrypt,
  listSalespersonsAdminServer,
  loginAdminServer,
  loginSalespersonServer,
  signSessionToken,
  toggleSalespersonStatusAdminServer,
  updateSalespersonAdminServer,
  verifyPasswordScrypt,
  verifySignedToken,
} from "./salesperson-auth.server";

test("scrypt password hashing verifies correct passwords and rejects wrong passwords", () => {
  const hash = hashPasswordScrypt("MyStrongPass@99");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(verifyPasswordScrypt("MyStrongPass@99", hash), true);
  assert.equal(verifyPasswordScrypt("wrong-pass", hash), false);
});

test("signed Bearer tokens verify valid claims and reject tampered signatures", () => {
  const token = signSessionToken({ role: "admin", displayName: "Admin" }, 60_000);
  const claims = verifySignedToken(`Bearer ${token}`);
  assert.ok(claims);
  assert.equal(claims?.role, "admin");

  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(verifySignedToken(tampered), null);
});

test("Phase 1 end-to-end auth, salesperson CRUD, RBAC isolation, and deactivation lock", async () => {
  const prevPass = process.env["SALES_ADMIN_PASSCODE"];
  delete process.env["SALES_ADMIN_PASSCODE"];

  try {
    const initial = await getAuthBootstrapStatusServer();
    assert.equal(initial.needsAdminSetup, true);

    // Claim initial admin password
    const claimed = await claimInitialAdminPasswordServer({
      password: "AdminUser@2026",
      confirmPassword: "AdminUser@2026",
    });
    assert.equal(claimed.ok, true);
    if (!claimed.ok) return;
    const adminToken = claimed.session.token;

    // Second claim must be blocked
    const secondClaim = await claimInitialAdminPasswordServer({
      password: "AnotherPass@123",
      confirmPassword: "AnotherPass@123",
    });
    assert.equal(secondClaim.ok, false);

    // Admin login succeeds with claimed password, fails with wrong one
    const badAdminLogin = await loginAdminServer({ password: "WrongPassword" });
    assert.equal(badAdminLogin.ok, false);
    const goodAdminLogin = await loginAdminServer({ password: "AdminUser@2026" });
    assert.equal(goodAdminLogin.ok, true);

    // Create salesperson
    const created = await createSalespersonAdminServer(adminToken, {
      name: "Rahul Sharma",
      mobile: "9876543210",
      loginId: "rahul.sp",
      password: "SalesPass@1",
      address: "Main Market",
      status: "Active",
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.record.code, "SP-001");
    assert.equal("passwordHash" in created.record, false);

    // Salesperson login succeeds
    const spLogin = await loginSalespersonServer({
      loginId: "RAHUL.SP",
      password: "SalesPass@1",
    });
    assert.equal(spLogin.ok, true);
    if (!spLogin.ok) return;
    const spToken = spLogin.session.token;

    // Salesperson cannot call Admin-only endpoint
    await assert.rejects(() => listSalespersonsAdminServer(spToken), /Unauthorized/);

    // Salesperson can read only own portal profile
    const portalRes = await getSalespersonPortalDataServer(spToken);
    assert.equal(portalRes.ok, true);
    if (portalRes.ok) {
      assert.equal(portalRes.profile.loginId, "rahul.sp");
    }

    // Update salesperson without changing password
    const updated = await updateSalespersonAdminServer(adminToken, created.record.id, {
      name: "Rahul Sharma Updated",
      mobile: "9876543211",
      loginId: "rahul.sp",
      password: "",
      address: "New Market",
      status: "Active",
    });
    assert.equal(updated.ok, true);

    // Deactivate salesperson -> login and active session immediately blocked
    const deactivated = await toggleSalespersonStatusAdminServer(
      adminToken,
      created.record.id,
      "Inactive",
    );
    assert.equal(deactivated.ok, true);

    const blockedLogin = await loginSalespersonServer({
      loginId: "rahul.sp",
      password: "SalesPass@1",
    });
    assert.equal(blockedLogin.ok, false);

    const blockedPortal = await getSalespersonPortalDataServer(spToken);
    assert.equal(blockedPortal.ok, false);

    // Audit log recorded events
    const listed = await listSalespersonsAdminServer(adminToken);
    assert.equal(listed.salespersons.length, 1);
    assert.ok(listed.auditLogs.length >= 4);
  } finally {
    if (prevPass !== undefined) process.env["SALES_ADMIN_PASSCODE"] = prevPass;
  }
});

import {
  createStockIssueAdminServer,
  createStockReturnServer,
  getAdminStockDashboardServer,
  getSalespersonOwnStockServer,
  resetStockMemoryStoreForTests,
} from "./salesperson-stock.server";
import type { InventorySnapshotItem } from "./salesperson-types";

test("Phase 2 server stock issue, return, inactive-lock, and RBAC isolation", async () => {
  const prevPass = process.env["SALES_ADMIN_PASSCODE"];
  process.env["SALES_ADMIN_PASSCODE"] = "AdminSecret#2026";
  resetStockMemoryStoreForTests();

  try {
    const adminLogin = await loginAdminServer({ password: "AdminSecret#2026" });
    assert.equal(adminLogin.ok, true);
    if (!adminLogin.ok) return;
    const adminToken = adminLogin.session.token;

    // Ensure two active salespersons exist
    const spARes = await createSalespersonAdminServer(adminToken, {
      name: "Amit Kumar",
      mobile: "9811111111",
      loginId: "amit.phase2",
      password: "SalesUser@1",
      address: "Zone A",
      status: "Active",
    });
    const spBRes = await createSalespersonAdminServer(adminToken, {
      name: "Deepak Joshi",
      mobile: "9822222222",
      loginId: "deepak.phase2",
      password: "SalesUser@2",
      address: "Zone B",
      status: "Inactive",
    });
    assert.equal(spARes.ok, true);
    assert.equal(spBRes.ok, true);
    if (!spARes.ok || !spBRes.ok) return;

    const sampleInventory: InventorySnapshotItem[] = [
      {
        id: "inv-p2-1",
        code: "ITM-01",
        name: "ADHESIVE TAPE",
        onHand: 40,
        reorderAt: 5,
        location: "Godown 1",
        uom: "ROLL",
        rate: 100,
      },
    ];

    // Cannot issue to Inactive salesperson
    const inactiveIssue = await createStockIssueAdminServer(
      adminToken,
      {
        salespersonId: spBRes.record.id,
        issueDate: "2026-12-04",
        items: [
          {
            itemId: "inv-p2-1",
            itemCode: "ITM-01",
            itemName: "ADHESIVE TAPE",
            uom: "ROLL",
            qty: 5,
            rate: 100,
          },
        ],
      },
      sampleInventory,
    );
    assert.equal(inactiveIssue.ok, false);

    // Issue 15 units to Amit
    const issueOk = await createStockIssueAdminServer(
      adminToken,
      {
        salespersonId: spARes.record.id,
        issueDate: "2026-12-04",
        notes: "Morning route",
        items: [
          {
            itemId: "inv-p2-1",
            itemCode: "ITM-01",
            itemName: "ADHESIVE TAPE",
            uom: "ROLL",
            qty: 15,
            rate: 100,
          },
        ],
      },
      sampleInventory,
    );
    assert.equal(issueOk.ok, true);
    if (!issueOk.ok) return;
    assert.equal(issueOk.issue.issueNumber, "ISS-0001");
    assert.equal(issueOk.issue.totalQty, 15);

    // Salesperson A signs in
    const spALogin = await loginSalespersonServer({
      loginId: "amit.phase2",
      password: "SalesUser@1",
    });
    assert.equal(spALogin.ok, true);
    if (!spALogin.ok) return;

    // RBAC: Salesperson cannot call Admin stock endpoints or return someone else's stock
    await assert.rejects(
      () => getAdminStockDashboardServer(spALogin.session.token),
      /Unauthorized/,
    );
    await assert.rejects(
      () =>
        createStockIssueAdminServer(
          spALogin.session.token,
          {
            salespersonId: spARes.record.id,
            issueDate: "2026-12-04",
            items: [
              {
                itemId: "inv-p2-1",
                itemCode: "ITM-01",
                itemName: "ADHESIVE TAPE",
                uom: "ROLL",
                qty: 1,
                rate: 100,
              },
            ],
          },
          sampleInventory,
        ),
      /Unauthorized/,
    );

    const crossReturnBlocked = await createStockReturnServer(
      spALogin.session.token,
      {
        salespersonId: spBRes.record.id,
        issueDate: "2026-12-04",
        items: [
          {
            itemId: "inv-p2-1",
            itemCode: "ITM-01",
            itemName: "ADHESIVE TAPE",
            uom: "ROLL",
            qty: 1,
            rate: 100,
          },
        ],
      },
      sampleInventory,
    );
    assert.equal(crossReturnBlocked.ok, false);

    // Salesperson A returns 4 units cleanly
    const ownReturnOk = await createStockReturnServer(
      spALogin.session.token,
      {
        salespersonId: spARes.record.id,
        issueDate: "2026-12-04",
        notes: "Unsold stock",
        items: [
          {
            itemId: "inv-p2-1",
            itemCode: "ITM-01",
            itemName: "ADHESIVE TAPE",
            uom: "ROLL",
            qty: 4,
            rate: 100,
          },
        ],
      },
      sampleInventory,
    );
    assert.equal(ownReturnOk.ok, true);
    if (!ownReturnOk.ok) return;
    assert.equal(ownReturnOk.issue.issueNumber, "RET-0001");

    const ownStock = await getSalespersonOwnStockServer(spARes.record.id);
    assert.equal(ownStock.balances.length, 1);
    assert.equal(ownStock.balances[0]?.issuedQty, 15);
    assert.equal(ownStock.balances[0]?.returnedQty, 4);
    assert.equal(ownStock.balances[0]?.availableQty, 11);
    assert.equal(ownStock.ledger.length, 2);
  } finally {
    if (prevPass !== undefined) process.env["SALES_ADMIN_PASSCODE"] = prevPass;
    else delete process.env["SALES_ADMIN_PASSCODE"];
  }
});
