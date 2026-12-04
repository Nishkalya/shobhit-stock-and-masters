import test from "node:test";
import assert from "node:assert/strict";
import {
  filterSalespersons,
  getNextSalespersonCode,
  normalizeLoginId,
  summarizeSalespersonMasterStats,
  validateAdminPasswordInput,
  validateSalespersonInput,
  type SalespersonRecord,
} from "./salesperson-types";

test("getNextSalespersonCode increments cleanly past 10 and 20 salespersons", () => {
  assert.equal(getNextSalespersonCode([]), "SP-001");
  const twenty = Array.from({ length: 20 }, (_, idx) => ({
    code: `SP-${String(idx + 1).padStart(3, "0")}`,
  }));
  assert.equal(getNextSalespersonCode(twenty), "SP-021");
});

test("normalizeLoginId trims whitespace and lowercases cleanly", () => {
  assert.equal(normalizeLoginId("  Rahul.SP01 "), "rahul.sp01");
});

test("validateAdminPasswordInput enforces minimum length and matching confirmation", () => {
  const shortRes = validateAdminPasswordInput("12345");
  assert.equal(shortRes.ok, false);

  const mismatchRes = validateAdminPasswordInput("Secret123", "Secret999");
  assert.equal(mismatchRes.ok, false);

  const okRes = validateAdminPasswordInput("Secret123", "Secret123");
  assert.equal(okRes.ok, true);
});

test("validateSalespersonInput enforces required fields, unique loginId, and password rules", () => {
  const existing = [{ id: "sp-1", loginId: "rahul01" }];

  // Missing password on create
  const noPass = validateSalespersonInput(
    {
      name: "Amit Verma",
      mobile: "9811122233",
      loginId: "amit02",
      password: "",
      status: "Active",
    },
    { isEdit: false, existing },
  );
  assert.equal(noPass.ok, false);

  // Duplicate login ID blocked
  const dupLogin = validateSalespersonInput(
    {
      name: "Amit Verma",
      mobile: "9811122233",
      loginId: "Rahul01",
      password: "Password1",
      status: "Active",
    },
    { isEdit: false, existing },
  );
  assert.equal(dupLogin.ok, false);

  // Valid create
  const validCreate = validateSalespersonInput(
    {
      name: "Amit Verma",
      mobile: "9811122233",
      loginId: "Amit.02",
      password: "Password1",
      address: "Sector 18 Market",
      status: "Active",
    },
    { isEdit: false, existing },
  );
  assert.equal(validCreate.ok, true);
  if (validCreate.ok) {
    assert.equal(validCreate.normalized.loginId, "amit.02");
    assert.equal(validCreate.normalized.address, "Sector 18 Market");
  }

  // Edit keeping same loginId with blank password succeeds
  const validEdit = validateSalespersonInput(
    {
      name: "Rahul Sharma",
      mobile: "9876543210",
      loginId: "rahul01",
      password: "",
      status: "Inactive",
    },
    { isEdit: true, existing, editingId: "sp-1" },
  );
  assert.equal(validEdit.ok, true);
  if (validEdit.ok) {
    assert.equal(validEdit.normalized.password, undefined);
    assert.equal(validEdit.normalized.status, "Inactive");
  }
});

test("filterSalespersons and summarizeSalespersonMasterStats compute accurate results", () => {
  const sample: SalespersonRecord[] = [
    {
      id: "1",
      code: "SP-001",
      name: "Rahul Sharma",
      mobile: "9810000001",
      loginId: "rahul01",
      address: "Delhi",
      status: "Active",
      createdAt: "2026-12-04T00:00:00Z",
      updatedAt: "2026-12-04T00:00:00Z",
      createdBy: "Admin",
    },
    {
      id: "2",
      code: "SP-002",
      name: "Neha Singh",
      mobile: "9810000002",
      loginId: "neha02",
      address: "Noida",
      status: "Inactive",
      createdAt: "2026-12-04T00:00:00Z",
      updatedAt: "2026-12-04T00:00:00Z",
      createdBy: "Admin",
    },
  ];

  const stats = summarizeSalespersonMasterStats(sample);
  assert.deepEqual(stats, { total: 2, active: 1, inactive: 1 });

  assert.equal(filterSalespersons(sample, { statusFilter: "Active" }).length, 1);
  assert.equal(filterSalespersons(sample, { searchQuery: "noida" }).length, 1);
  assert.equal(filterSalespersons(sample, { searchQuery: "sp-001" }).length, 1);
});
