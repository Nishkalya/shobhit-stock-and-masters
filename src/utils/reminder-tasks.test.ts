import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultSeedReminderTasks,
  buildLinkableEntities,
  computeReminderTaskSummary,
  createReminderTask,
  filterAndSortReminderTasks,
  toggleReminderTaskCompletion,
  validateReminderTaskDraft,
} from "./reminder-tasks";

test("validateReminderTaskDraft enforces title, dueDate, and linked record when category is chosen", () => {
  assert.deepEqual(
    validateReminderTaskDraft({
      title: "   ",
      notes: "",
      dueDate: "2026-12-10",
      priority: "High",
      linkCategory: "None",
      linkedRecordId: "",
    }),
    { ok: false, error: "Task title is required." },
  );

  assert.deepEqual(
    validateReminderTaskDraft({
      title: "Follow up on PO",
      notes: "",
      dueDate: "invalid-date",
      priority: "High",
      linkCategory: "None",
      linkedRecordId: "",
    }),
    { ok: false, error: "Please select a valid due date (YYYY-MM-DD)." },
  );

  assert.deepEqual(
    validateReminderTaskDraft({
      title: "Call Vendor",
      notes: "",
      dueDate: "2026-12-10",
      priority: "Urgent",
      linkCategory: "Vendor",
      linkedRecordId: "",
    }),
    { ok: false, error: "Please select a vendor to link to this task." },
  );

  assert.deepEqual(
    validateReminderTaskDraft({
      title: "Call Vendor",
      notes: "",
      dueDate: "2026-12-10",
      priority: "Urgent",
      linkCategory: "Vendor",
      linkedRecordId: "vendor:v1",
    }),
    { ok: true },
  );
});

test("buildLinkableEntities categorizes Master Records, Vendors, and Transactions", () => {
  const entities = buildLinkableEntities({
    masterRecords: [
      { id: "m1", code: "ITM-01", name: "Masking Tape", category: "Items" },
      { id: "v1", code: "VND-001", name: "Apex Packaging", category: "Party", partyType: "Vendor" },
    ],
    purchaseOrders: [
      {
        id: "po1",
        poNumber: "PO-2026-001",
        supplierName: "Apex Packaging",
        createdAt: "2026-12-01",
        status: "sent",
      },
    ],
    goodsReceipts: [
      {
        id: "grn1",
        grnNumber: "GRN-001",
        piNumber: "PO-2026-001",
        supplierName: "Apex Packaging",
        receivedDate: "2026-12-02",
      },
    ],
    saleOrders: [
      {
        id: "so1",
        soNumber: "SO-001",
        invoiceNumber: "INV-001",
        customerName: "Metro Printers",
        orderDate: "2026-12-03",
        status: "Dispatched",
      },
    ],
  });

  const vendorEntities = entities.filter((e) => e.category === "Vendor");
  const masterEntities = entities.filter((e) => e.category === "Master Record");
  const txEntities = entities.filter((e) => e.category === "Transaction");

  assert.equal(vendorEntities.length, 1);
  assert.equal(vendorEntities[0]?.code, "VND-001");
  assert.equal(masterEntities.length, 2);
  assert.equal(txEntities.length, 3);
});

test("createReminderTask, toggleReminderTaskCompletion, and filter views work for pending, upcoming, and completed", () => {
  const today = "2026-12-07";
  const seeds = buildDefaultSeedReminderTasks(today);

  const pendingView = filterAndSortReminderTasks(seeds, {
    view: "pending",
    todayIso: today,
  });
  const upcomingView = filterAndSortReminderTasks(seeds, {
    view: "upcoming",
    todayIso: today,
  });
  const completedView = filterAndSortReminderTasks(seeds, {
    view: "completed",
    todayIso: today,
  });

  assert.equal(pendingView.length, 3);
  assert.equal(upcomingView.length, 3);
  assert.equal(completedView.length, 1);

  const created = createReminderTask(
    {
      title: "Verify GRN-102 receiving rate",
      notes: "Match against supplier invoice",
      dueDate: "2026-12-05", // past date -> pending & overdue, not upcoming
      priority: "High",
      linkCategory: "Transaction",
      linkedRecordId: "tx:grn:102",
    },
    {
      id: "tx:grn:102",
      category: "Transaction",
      code: "GRN-102",
      label: "GRN-102 · Apex Packaging",
      sublabel: "Purchase Receiving · 2026-12-05",
      moduleTarget: "receiving",
    },
    today,
  );

  const allTasks = [created, ...seeds];
  const summaryBefore = computeReminderTaskSummary(allTasks, today);
  assert.equal(summaryBefore.totalCount, 5);
  assert.equal(summaryBefore.pendingCount, 4);
  assert.equal(summaryBefore.upcomingCount, 3);
  assert.equal(summaryBefore.overdueCount, 1);
  assert.equal(summaryBefore.completedCount, 1);

  const toggled = toggleReminderTaskCompletion(created, today);
  assert.equal(toggled.status, "Completed");
  assert.equal(toggled.completedAt, today);

  const reopened = toggleReminderTaskCompletion(toggled, today);
  assert.equal(reopened.status, "Pending");
  assert.equal(reopened.completedAt, undefined);

  // Column header filters
  const overdueOnly = filterAndSortReminderTasks(allTasks, {
    view: "all",
    dueStateFilter: "overdue",
    todayIso: today,
  });
  assert.equal(overdueOnly.length, 1);
  assert.equal(overdueOnly[0]?.id, created.id);

  const byLinkedEntityCode = filterAndSortReminderTasks(allTasks, {
    view: "all",
    linkedEntityColumnFilter: "VND-001",
    todayIso: today,
  });
  assert.equal(byLinkedEntityCode.length, 1);
  assert.equal(byLinkedEntityCode[0]?.linkedRecordCode, "VND-001");

  const byTitleColumn = filterAndSortReminderTasks(allTasks, {
    view: "all",
    titleColumnFilter: "ABRO Masking",
    todayIso: today,
  });
  assert.equal(byTitleColumn.length, 1);
  assert.equal(byTitleColumn[0]?.linkedRecordCode, "ITM-01");
});
