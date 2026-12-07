export type TaskPriority = "Low" | "Medium" | "High" | "Urgent";
export type TaskLinkCategory = "None" | "Master Record" | "Vendor" | "Transaction";
export type TaskStatus = "Pending" | "Completed";
export type TaskFilterView = "all" | "pending" | "upcoming" | "completed";
export type ErpModuleTarget =
  "masters" | "inventory" | "procurement" | "receiving" | "sales" | "payment";

export interface LinkableErpEntity {
  id: string;
  category: Exclude<TaskLinkCategory, "None">;
  code: string;
  label: string;
  sublabel: string;
  moduleTarget: ErpModuleTarget;
}

export interface ReminderTask {
  id: string;
  title: string;
  notes: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  linkCategory: TaskLinkCategory;
  linkedRecordId: string;
  linkedRecordCode: string;
  linkedRecordLabel: string;
  linkedModuleTarget?: ErpModuleTarget | undefined;
  createdAt: string;
  completedAt?: string | undefined;
}

export interface ReminderTaskDraft {
  title: string;
  notes: string;
  dueDate: string;
  priority: TaskPriority;
  linkCategory: TaskLinkCategory;
  linkedRecordId: string;
}

export interface MasterLikeForTask {
  id: string;
  code: string;
  name: string;
  category: string;
  partyType?: string | undefined;
  status?: string | undefined;
}

export interface PurchaseOrderLikeForTask {
  id: string;
  poNumber: string;
  supplierName: string;
  createdAt: string;
  status: string;
}

export interface GoodsReceiptLikeForTask {
  id: string;
  grnNumber: string;
  piNumber: string;
  supplierName: string;
  receivedDate: string;
}

export interface SaleOrderLikeForTask {
  id: string;
  soNumber: string;
  invoiceNumber?: string | undefined;
  customerName: string;
  orderDate: string;
  status: string;
}

export interface DirectPaymentLikeForTask {
  id: string;
  paymentType: string;
  partyName: string;
  amount: number;
  date: string;
  referenceNumber?: string | undefined;
}

export const REMINDER_TASKS_STORAGE_KEY = "ssa_erp_reminder_tasks_v1";

export const PRIORITY_ORDER: Record<TaskPriority, number> = {
  Urgent: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function todayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysIso(baseIso: string, offsetDays: number): string {
  const parts = baseIso.split("-").map(Number);
  const year = parts[0] || 2026;
  const month = (parts[1] || 1) - 1;
  const day = parts[2] || 1;
  const dt = new Date(Date.UTC(year, month, day + offsetDays));
  return dt.toISOString().slice(0, 10);
}

export function buildLinkableEntities(params: {
  masterRecords: MasterLikeForTask[];
  purchaseOrders: PurchaseOrderLikeForTask[];
  goodsReceipts: GoodsReceiptLikeForTask[];
  saleOrders: SaleOrderLikeForTask[];
  directPayments?: DirectPaymentLikeForTask[] | undefined;
}): LinkableErpEntity[] {
  const entities: LinkableErpEntity[] = [];

  for (const master of params.masterRecords) {
    const isVendorParty =
      master.category === "Party" && (master.partyType === "Vendor" || master.partyType === "Both");

    if (isVendorParty) {
      entities.push({
        id: `vendor:${master.id}`,
        category: "Vendor",
        code: master.code,
        label: master.name,
        sublabel: `Vendor · ${master.code}`,
        moduleTarget: "masters",
      });
    }

    entities.push({
      id: `master:${master.id}`,
      category: "Master Record",
      code: master.code,
      label: master.name,
      sublabel: `${master.category}${master.partyType ? ` (${master.partyType})` : ""} · ${master.code}`,
      moduleTarget: "masters",
    });
  }

  for (const po of params.purchaseOrders) {
    entities.push({
      id: `tx:po:${po.id}`,
      category: "Transaction",
      code: po.poNumber,
      label: `${po.poNumber} · ${po.supplierName}`,
      sublabel: `Purchase Order · ${po.createdAt}`,
      moduleTarget: "procurement",
    });
  }

  for (const grn of params.goodsReceipts) {
    entities.push({
      id: `tx:grn:${grn.id}`,
      category: "Transaction",
      code: grn.grnNumber,
      label: `${grn.grnNumber} · ${grn.supplierName}`,
      sublabel: `Purchase Receiving (${grn.piNumber || "Direct"}) · ${grn.receivedDate}`,
      moduleTarget: "receiving",
    });
  }

  for (const so of params.saleOrders) {
    const code = so.invoiceNumber ? `${so.soNumber} / ${so.invoiceNumber}` : so.soNumber;
    entities.push({
      id: `tx:so:${so.id}`,
      category: "Transaction",
      code,
      label: `${code} · ${so.customerName}`,
      sublabel: `Sale Order (${so.status}) · ${so.orderDate}`,
      moduleTarget: "sales",
    });
  }

  for (const pay of params.directPayments ?? []) {
    const code = pay.referenceNumber?.trim() || `PAY-${pay.id.slice(0, 6).toUpperCase()}`;
    entities.push({
      id: `tx:pay:${pay.id}`,
      category: "Transaction",
      code,
      label: `${code} · ${pay.partyName}`,
      sublabel: `Payment (${pay.paymentType}) · ${pay.date}`,
      moduleTarget: "payment",
    });
  }

  return entities;
}

export function validateReminderTaskDraft(
  draft: ReminderTaskDraft,
): { ok: true } | { ok: false; error: string } {
  const cleanTitle = draft.title.trim();
  if (!cleanTitle) {
    return { ok: false, error: "Task title is required." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate.trim())) {
    return { ok: false, error: "Please select a valid due date (YYYY-MM-DD)." };
  }
  if (!["Low", "Medium", "High", "Urgent"].includes(draft.priority)) {
    return { ok: false, error: "Please choose a valid task priority." };
  }
  if (draft.linkCategory !== "None" && !draft.linkedRecordId.trim()) {
    return {
      ok: false,
      error: `Please select a ${draft.linkCategory.toLowerCase()} to link to this task.`,
    };
  }
  return { ok: true };
}

export function createReminderTask(
  draft: ReminderTaskDraft,
  linkedEntity: LinkableErpEntity | null,
  nowIso = todayIsoDate(),
): ReminderTask {
  const isLinked = draft.linkCategory !== "None" && linkedEntity !== null;
  return {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: draft.title.trim(),
    notes: draft.notes.trim(),
    dueDate: draft.dueDate.trim(),
    priority: draft.priority,
    status: "Pending",
    linkCategory: isLinked ? draft.linkCategory : "None",
    linkedRecordId: isLinked ? linkedEntity.id : "",
    linkedRecordCode: isLinked ? linkedEntity.code : "",
    linkedRecordLabel: isLinked ? linkedEntity.label : "",
    linkedModuleTarget: isLinked ? linkedEntity.moduleTarget : undefined,
    createdAt: nowIso,
  };
}

export function toggleReminderTaskCompletion(
  task: ReminderTask,
  nowIso = todayIsoDate(),
): ReminderTask {
  if (task.status === "Pending") {
    return {
      ...task,
      status: "Completed",
      completedAt: nowIso,
    };
  }
  return {
    ...task,
    status: "Pending",
    completedAt: undefined,
  };
}

export function isUpcomingTask(task: ReminderTask, todayIso = todayIsoDate()): boolean {
  return task.status === "Pending" && task.dueDate >= todayIso;
}

export function isOverdueTask(task: ReminderTask, todayIso = todayIsoDate()): boolean {
  return task.status === "Pending" && task.dueDate < todayIso;
}

export function getTaskDueState(
  task: ReminderTask,
  todayIso = todayIsoDate(),
): "completed" | "overdue" | "today" | "upcoming" {
  if (task.status === "Completed") return "completed";
  if (task.dueDate < todayIso) return "overdue";
  if (task.dueDate === todayIso) return "today";
  return "upcoming";
}

export type TaskDueStateFilter = "ALL" | "overdue" | "today" | "upcoming" | "completed";

export function filterAndSortReminderTasks(
  tasks: ReminderTask[],
  options: {
    view: TaskFilterView;
    priorityFilter?: TaskPriority | "ALL";
    linkCategoryFilter?: TaskLinkCategory | "ALL";
    statusColumnFilter?: TaskStatus | "ALL";
    titleColumnFilter?: string;
    dueStateFilter?: TaskDueStateFilter;
    dueDateExactFilter?: string;
    linkedEntityColumnFilter?: string;
    searchQuery?: string;
    todayIso?: string;
  },
): ReminderTask[] {
  const today = options.todayIso ?? todayIsoDate();
  const priorityFilter = options.priorityFilter ?? "ALL";
  const linkCategoryFilter = options.linkCategoryFilter ?? "ALL";
  const statusColumnFilter = options.statusColumnFilter ?? "ALL";
  const titleFilter = (options.titleColumnFilter ?? "").trim().toLowerCase();
  const dueStateFilter = options.dueStateFilter ?? "ALL";
  const dueDateExact = (options.dueDateExactFilter ?? "").trim();
  const linkedEntityFilter = (options.linkedEntityColumnFilter ?? "").trim().toLowerCase();
  const q = (options.searchQuery ?? "").trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (options.view === "pending" && task.status !== "Pending") {
      return false;
    }
    if (options.view === "completed" && task.status !== "Completed") {
      return false;
    }
    if (options.view === "upcoming" && !isUpcomingTask(task, today)) {
      return false;
    }

    if (statusColumnFilter !== "ALL" && task.status !== statusColumnFilter) {
      return false;
    }

    if (priorityFilter !== "ALL" && task.priority !== priorityFilter) {
      return false;
    }

    if (linkCategoryFilter !== "ALL" && task.linkCategory !== linkCategoryFilter) {
      return false;
    }

    if (dueStateFilter !== "ALL") {
      const dueState = getTaskDueState(task, today);
      if (dueState !== dueStateFilter) {
        return false;
      }
    }

    if (dueDateExact && task.dueDate !== dueDateExact) {
      return false;
    }

    if (titleFilter) {
      const titleHaystack = `${task.title} ${task.notes}`.toLowerCase();
      if (!titleHaystack.includes(titleFilter)) {
        return false;
      }
    }

    if (linkedEntityFilter) {
      const linkHaystack =
        `${task.linkCategory} ${task.linkedRecordCode} ${task.linkedRecordLabel}`.toLowerCase();
      if (!linkHaystack.includes(linkedEntityFilter)) {
        return false;
      }
    }

    if (q) {
      const haystack = [
        task.title,
        task.notes,
        task.dueDate,
        task.status,
        task.linkedRecordCode,
        task.linkedRecordLabel,
        task.linkCategory,
        task.priority,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "Pending" ? -1 : 1;
    }
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    const priDiff = PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority];
    if (priDiff !== 0) return priDiff;
    return a.title.localeCompare(b.title);
  });
}

export interface ReminderTaskSummary {
  totalCount: number;
  pendingCount: number;
  upcomingCount: number;
  overdueCount: number;
  completedCount: number;
  highPriorityPendingCount: number;
}

export function computeReminderTaskSummary(
  tasks: ReminderTask[],
  todayIso = todayIsoDate(),
): ReminderTaskSummary {
  let pendingCount = 0;
  let upcomingCount = 0;
  let overdueCount = 0;
  let completedCount = 0;
  let highPriorityPendingCount = 0;

  for (const task of tasks) {
    if (task.status === "Completed") {
      completedCount += 1;
    } else {
      pendingCount += 1;
      if (task.dueDate >= todayIso) {
        upcomingCount += 1;
      } else {
        overdueCount += 1;
      }
      if (task.priority === "High" || task.priority === "Urgent") {
        highPriorityPendingCount += 1;
      }
    }
  }

  return {
    totalCount: tasks.length,
    pendingCount,
    upcomingCount,
    overdueCount,
    completedCount,
    highPriorityPendingCount,
  };
}

export function buildDefaultSeedReminderTasks(todayIso = todayIsoDate()): ReminderTask[] {
  return [
    {
      id: "seed-task-1",
      title: "Confirm bulk dispatch schedule with Apex Packaging & Boards",
      notes: "Verify delivery of 2.9 MM Muda Board sheets before warehouse slot closes.",
      dueDate: todayIso,
      priority: "Urgent",
      status: "Pending",
      linkCategory: "Vendor",
      linkedRecordId: "vendor:seed-party-1",
      linkedRecordCode: "VND-001",
      linkedRecordLabel: "Apex Packaging & Boards",
      linkedModuleTarget: "masters",
      createdAt: todayIso,
    },
    {
      id: "seed-task-2",
      title: "Audit safety stock & reorder level for ABRO Masking Tape",
      notes: "Check roll batch quality and update rack location in Inventory.",
      dueDate: addDaysIso(todayIso, 2),
      priority: "High",
      status: "Pending",
      linkCategory: "Master Record",
      linkedRecordId: "master:seed-item-1",
      linkedRecordCode: "ITM-01",
      linkedRecordLabel: "ADHESIVE TAPE - ABRO MASKING",
      linkedModuleTarget: "masters",
      createdAt: todayIso,
    },
    {
      id: "seed-task-3",
      title: "Reconcile vendor rate contract with National Adhesives & Tapes",
      notes: "Review updated rate card for Jelly Glue FA-601 before issuing next PO.",
      dueDate: addDaysIso(todayIso, 5),
      priority: "Medium",
      status: "Pending",
      linkCategory: "Vendor",
      linkedRecordId: "vendor:seed-party-2",
      linkedRecordCode: "VND-002",
      linkedRecordLabel: "National Adhesives & Tapes",
      linkedModuleTarget: "masters",
      createdAt: todayIso,
    },
    {
      id: "seed-task-4",
      title: "Verify UoM conversion mapping for sheet & roll items",
      notes: "Completed verification across all 25 active item masters.",
      dueDate: addDaysIso(todayIso, -1),
      priority: "Low",
      status: "Completed",
      linkCategory: "Master Record",
      linkedRecordId: "master:seed-uom-1",
      linkedRecordCode: "UOM-ROLL",
      linkedRecordLabel: "ROLL",
      linkedModuleTarget: "masters",
      createdAt: addDaysIso(todayIso, -2),
      completedAt: addDaysIso(todayIso, -1),
    },
  ];
}

export function loadStoredReminderTasks(todayIso = todayIsoDate()): ReminderTask[] {
  if (typeof window === "undefined") {
    return buildDefaultSeedReminderTasks(todayIso);
  }
  try {
    const raw = window.localStorage.getItem(REMINDER_TASKS_STORAGE_KEY);
    if (!raw) {
      const seeds = buildDefaultSeedReminderTasks(todayIso);
      window.localStorage.setItem(REMINDER_TASKS_STORAGE_KEY, JSON.stringify(seeds));
      return seeds;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return buildDefaultSeedReminderTasks(todayIso);
    }
    return parsed as ReminderTask[];
  } catch {
    return buildDefaultSeedReminderTasks(todayIso);
  }
}

export function persistReminderTasks(tasks: ReminderTask[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REMINDER_TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage quota errors
  }
}
