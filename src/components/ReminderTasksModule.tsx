import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Database,
  FileText,
  Filter,
  ListTodo,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import {
  buildLinkableEntities,
  computeReminderTaskSummary,
  createReminderTask,
  filterAndSortReminderTasks,
  getTaskDueState,
  todayIsoDate,
  toggleReminderTaskCompletion,
  validateReminderTaskDraft,
  type DirectPaymentLikeForTask,
  type ErpModuleTarget,
  type GoodsReceiptLikeForTask,
  type MasterLikeForTask,
  type PurchaseOrderLikeForTask,
  type ReminderTask,
  type ReminderTaskDraft,
  type SaleOrderLikeForTask,
  type TaskDueStateFilter,
  type TaskFilterView,
  type TaskLinkCategory,
  type TaskPriority,
  type TaskStatus,
} from "@/utils/reminder-tasks";
import { useUserAuth } from "./LoginAuthGate";

const PRIORITY_OPTIONS: ReadonlyArray<TaskPriority> = ["Low", "Medium", "High", "Urgent"];
const LINK_CATEGORY_OPTIONS: ReadonlyArray<TaskLinkCategory> = [
  "None",
  "Master Record",
  "Vendor",
  "Transaction",
];

const MODULE_LABELS: Record<ErpModuleTarget, string> = {
  masters: "Master Creation",
  inventory: "Inventory",
  procurement: "Purchase Orders (PO)",
  receiving: "Purchase Receiving",
  sales: "Sale Orders (SO)",
  payment: "Payment",
};

function getPriorityBadgeStyle(priority: TaskPriority): string {
  switch (priority) {
    case "Urgent":
      return "border-rose-300 bg-rose-50 text-rose-800";
    case "High":
      return "border-amber-300 bg-amber-50 text-amber-800";
    case "Medium":
      return "border-blue-200 bg-blue-50 text-blue-800";
    case "Low":
      return "border-border bg-muted/60 text-muted-foreground";
  }
}

function getDueBadgeInfo(task: ReminderTask, todayIso: string): { label: string; style: string } {
  const dueState = getTaskDueState(task, todayIso);
  if (dueState === "completed") {
    return {
      label: `Completed · ${task.dueDate}`,
      style: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  if (dueState === "overdue") {
    return {
      label: `Overdue · ${task.dueDate}`,
      style: "border-rose-300 bg-rose-50 text-rose-800",
    };
  }
  if (dueState === "today") {
    return {
      label: `Due Today · ${task.dueDate}`,
      style: "border-amber-300 bg-amber-50 text-amber-800",
    };
  }
  return {
    label: `Upcoming · ${task.dueDate}`,
    style: "border-blue-200 bg-blue-50 text-blue-800",
  };
}

function getLinkCategoryIcon(category: TaskLinkCategory) {
  switch (category) {
    case "Vendor":
      return Users;
    case "Master Record":
      return Database;
    case "Transaction":
      return FileText;
    default:
      return ListTodo;
  }
}

export function ReminderTasksModule({
  tasks,
  onTasksChange,
  masterRecords,
  purchaseOrders,
  goodsReceipts,
  saleOrders,
  directPayments,
  onNavigateToModule,
}: {
  tasks: ReminderTask[];
  onTasksChange: (nextTasks: ReminderTask[]) => void;
  masterRecords: MasterLikeForTask[];
  purchaseOrders: PurchaseOrderLikeForTask[];
  goodsReceipts: GoodsReceiptLikeForTask[];
  saleOrders: SaleOrderLikeForTask[];
  directPayments?: DirectPaymentLikeForTask[];
  onNavigateToModule?: (module: ErpModuleTarget) => void;
}) {
  const { canCreate, canEdit, canDelete } = useUserAuth();
  const canCreateTasks = canCreate("reminder-tasks");
  const canEditTasks = canEdit("reminder-tasks");
  const canDeleteTasks = canDelete("reminder-tasks");
  const todayIso = useMemo(() => todayIsoDate(), []);

  // Sliding Tab View & Global Search
  const [activeView, setActiveView] = useState<TaskFilterView>("pending");
  const [searchQuery, setSearchQuery] = useState("");

  // Per-Column Header Filters
  const [statusColumnFilter, setStatusColumnFilter] = useState<TaskStatus | "ALL">("ALL");
  const [titleColumnFilter, setTitleColumnFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "ALL">("ALL");
  const [dueStateFilter, setDueStateFilter] = useState<TaskDueStateFilter>("ALL");
  const [dueDateExactFilter, setDueDateExactFilter] = useState("");
  const [linkCategoryFilter, setLinkCategoryFilter] = useState<TaskLinkCategory | "ALL">("ALL");
  const [linkedEntityColumnFilter, setLinkedEntityColumnFilter] = useState("");

  // Full-Screen Workspace & Expanded Task Detail View States
  const [isFullScreenGrid, setIsFullScreenGrid] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Add / Edit Task Modal State
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState(todayIso);
  const [priority, setPriority] = useState<TaskPriority>("Medium");
  const [linkCategory, setLinkCategory] = useState<TaskLinkCategory>("None");
  const [linkedRecordId, setLinkedRecordId] = useState("");
  const [entitySearch, setEntitySearch] = useState("");

  useEffect(() => {
    if (!isFullScreenGrid && !expandedTaskId) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !taskModalOpen) {
        if (expandedTaskId) {
          setExpandedTaskId(null);
        } else if (isFullScreenGrid) {
          setIsFullScreenGrid(false);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullScreenGrid, expandedTaskId, taskModalOpen]);

  const allLinkableEntities = useMemo(
    () =>
      buildLinkableEntities({
        masterRecords,
        purchaseOrders,
        goodsReceipts,
        saleOrders,
        directPayments,
      }),
    [masterRecords, purchaseOrders, goodsReceipts, saleOrders, directPayments],
  );

  const availableEntitiesForCategory = useMemo(() => {
    if (linkCategory === "None") return [];
    const q = entitySearch.trim().toLowerCase();
    return allLinkableEntities.filter((e) => {
      if (e.category !== linkCategory) return false;
      if (!q) return true;
      return `${e.code} ${e.label} ${e.sublabel}`.toLowerCase().includes(q);
    });
  }, [allLinkableEntities, linkCategory, entitySearch]);

  const summary = useMemo(() => computeReminderTaskSummary(tasks, todayIso), [tasks, todayIso]);

  const visibleTasks = useMemo(
    () =>
      filterAndSortReminderTasks(tasks, {
        view: activeView,
        priorityFilter,
        linkCategoryFilter,
        statusColumnFilter,
        titleColumnFilter,
        dueStateFilter,
        dueDateExactFilter,
        linkedEntityColumnFilter,
        searchQuery,
        todayIso,
      }),
    [
      tasks,
      activeView,
      priorityFilter,
      linkCategoryFilter,
      statusColumnFilter,
      titleColumnFilter,
      dueStateFilter,
      dueDateExactFilter,
      linkedEntityColumnFilter,
      searchQuery,
      todayIso,
    ],
  );

  const expandedTask = useMemo(
    () => (expandedTaskId ? (tasks.find((t) => t.id === expandedTaskId) ?? null) : null),
    [tasks, expandedTaskId],
  );

  function resetForm() {
    setEditingTaskId(null);
    setTitle("");
    setNotes("");
    setDueDate(todayIso);
    setPriority("Medium");
    setLinkCategory("None");
    setLinkedRecordId("");
    setEntitySearch("");
  }

  function openNewTaskModal() {
    resetForm();
    setTaskModalOpen(true);
  }

  function openEditTaskModal(task: ReminderTask) {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setNotes(task.notes);
    setDueDate(task.dueDate);
    setPriority(task.priority);
    setLinkCategory(task.linkCategory);
    setLinkedRecordId(task.linkedRecordId);
    setEntitySearch("");
    setTaskModalOpen(true);
  }

  function resetAllFilters() {
    setSearchQuery("");
    setStatusColumnFilter("ALL");
    setTitleColumnFilter("");
    setPriorityFilter("ALL");
    setDueStateFilter("ALL");
    setDueDateExactFilter("");
    setLinkCategoryFilter("ALL");
    setLinkedEntityColumnFilter("");
  }

  function handleLinkCategoryChange(nextCategory: TaskLinkCategory) {
    setLinkCategory(nextCategory);
    setEntitySearch("");
    if (nextCategory === "None") {
      setLinkedRecordId("");
      return;
    }
    const firstMatch = allLinkableEntities.find((e) => e.category === nextCategory);
    setLinkedRecordId(firstMatch ? firstMatch.id : "");
  }

  function handleSubmitTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const draft: ReminderTaskDraft = {
      title,
      notes,
      dueDate,
      priority,
      linkCategory,
      linkedRecordId,
    };

    const validation = validateReminderTaskDraft(draft);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }

    const linkedEntity =
      linkCategory !== "None"
        ? (allLinkableEntities.find((item) => item.id === linkedRecordId) ?? null)
        : null;

    if (linkCategory !== "None" && !linkedEntity) {
      toast.error(`Selected ${linkCategory.toLowerCase()} record could not be found.`);
      return;
    }

    if (editingTaskId) {
      const nextTasks = tasks.map((t) => {
        if (t.id !== editingTaskId) return t;
        return {
          ...t,
          title: draft.title.trim(),
          notes: draft.notes.trim(),
          dueDate: draft.dueDate.trim(),
          priority: draft.priority,
          linkCategory: linkedEntity ? draft.linkCategory : ("None" as TaskLinkCategory),
          linkedRecordId: linkedEntity ? linkedEntity.id : "",
          linkedRecordCode: linkedEntity ? linkedEntity.code : "",
          linkedRecordLabel: linkedEntity ? linkedEntity.label : "",
          linkedModuleTarget: linkedEntity ? linkedEntity.moduleTarget : undefined,
        };
      });
      onTasksChange(nextTasks);
      toast.success("Reminder task updated.");
      setTaskModalOpen(false);
      resetForm();
      return;
    }

    const created = createReminderTask(draft, linkedEntity, todayIso);
    onTasksChange([created, ...tasks]);
    toast.success("Reminder task created.");
    setTaskModalOpen(false);
    resetForm();
  }

  function handleToggleComplete(taskId: string) {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const updated = toggleReminderTaskCompletion(target, todayIso);
    onTasksChange(tasks.map((t) => (t.id === taskId ? updated : t)));
    toast.success(
      updated.status === "Completed"
        ? `Marked "${updated.title}" as completed.`
        : `Reopened "${updated.title}".`,
    );
  }

  function handleDeleteTask(taskId: string) {
    const target = tasks.find((t) => t.id === taskId);
    onTasksChange(tasks.filter((t) => t.id !== taskId));
    if (editingTaskId === taskId) {
      resetForm();
    }
    if (expandedTaskId === taskId) {
      setExpandedTaskId(null);
    }
    if (target) {
      toast.success(`Deleted task "${target.title}".`);
    }
  }

  function handleClearCompleted() {
    const remaining = tasks.filter((t) => t.status !== "Completed");
    if (remaining.length === tasks.length) return;
    onTasksChange(remaining);
    toast.success("Cleared completed reminder tasks.");
  }

  const hasAnyColumnOrSearchFilter =
    searchQuery.trim() !== "" ||
    statusColumnFilter !== "ALL" ||
    titleColumnFilter.trim() !== "" ||
    priorityFilter !== "ALL" ||
    dueStateFilter !== "ALL" ||
    dueDateExactFilter !== "" ||
    linkCategoryFilter !== "ALL" ||
    linkedEntityColumnFilter.trim() !== "";

  const filterViewTabs: ReadonlyArray<{
    id: TaskFilterView;
    label: string;
    count: number;
  }> = [
    { id: "pending", label: "Pending", count: summary.pendingCount },
    { id: "upcoming", label: "Upcoming", count: summary.upcomingCount },
    { id: "completed", label: "Completed", count: summary.completedCount },
    { id: "all", label: "All Tasks", count: summary.totalCount },
  ];

  const renderGridWorkspace = (inFullScreenMode: boolean) => (
    <section
      aria-label="Reminder tasks unified grid and filters"
      className="rounded-xl border border-border bg-card overflow-hidden flex flex-col min-w-0 max-w-full"
    >
      {/* Top Toolbar: Single-Line Sliding Tabs + Global Search + Actions */}
      <div className="border-b border-border bg-muted/20 px-3.5 py-3 sm:px-5 space-y-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Single-Line Sliding Tabs with Horizontal Scroll Support on Narrow Screens */}
          <div
            role="tablist"
            aria-label="Task status sliding tabs"
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0 max-w-full"
          >
            {filterViewTabs.map((tab) => {
              const isSelected = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveView(tab.id)}
                  className={`relative inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-background text-foreground hover:bg-muted/60"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none ${
                      isSelected
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Box + Filter Reset + Full-Screen Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] xl:w-60 xl:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search reminder tasks"
                placeholder="Search tasks, notes, vendor, doc..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 bg-background text-xs sm:text-sm"
              />
            </div>

            {hasAnyColumnOrSearchFilter && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetAllFilters}
                className="h-9 gap-1.5 px-2.5 text-xs cursor-pointer"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset Filters
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsFullScreenGrid(!inFullScreenMode)}
              className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
            >
              {inFullScreenMode ? (
                <>
                  <Minimize2 className="size-3.5" aria-hidden="true" />
                  Exit Full Screen
                </>
              ) : (
                <>
                  <Maximize2 className="size-3.5" aria-hidden="true" />
                  Full-Screen Grid
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={openNewTaskModal}
              className="h-9 gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add New Task
            </Button>
          </div>
        </div>
      </div>

      {/* Unified Excel-Like Data Table / Grid with Fixed Non-Overlapping Column Proportions */}
      <div className="w-full overflow-x-auto lg:overflow-x-visible">
        <table className="w-full min-w-[680px] lg:min-w-0 table-fixed border-collapse text-left text-xs">
          <colgroup>
            <col className="w-[13%]" />
            <col />
            <col className="w-[12%]" />
            <col className="w-[19%]" />
            <col className="w-[21%]" />
            <col className="w-[90px]" />
          </colgroup>
          <thead>
            {/* Row 1: Column Titles */}
            <tr className="border-b border-border bg-muted/50 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground divide-x divide-border/60">
              <th className="px-2 py-2.5">Status</th>
              <th className="px-2.5 py-2.5">Task Title &amp; Notes</th>
              <th className="px-2 py-2.5">Priority</th>
              <th className="px-2 py-2.5">Due Date</th>
              <th className="px-2 py-2.5">Linked Entity</th>
              <th className="px-2 py-2.5 text-right">Actions</th>
            </tr>

            {/* Row 2: Excel-Style Column Header Filters on Every Column */}
            <tr className="border-b border-border bg-muted/25 divide-x divide-border/60 text-xs">
              {/* Column 1 Filter: Status */}
              <th className="p-1.5 align-top">
                <select
                  aria-label="Column filter status"
                  value={statusColumnFilter}
                  onChange={(e) => setStatusColumnFilter(e.target.value as TaskStatus | "ALL")}
                  className="h-8 w-full rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="ALL">All</option>
                  <option value="Pending">Pending</option>
                  <option value="Completed">Done</option>
                </select>
              </th>

              {/* Column 2 Filter: Task Title & Notes */}
              <th className="p-1.5 align-top">
                <Input
                  type="search"
                  aria-label="Column filter title and notes"
                  placeholder="Filter title or notes..."
                  value={titleColumnFilter}
                  onChange={(e) => setTitleColumnFilter(e.target.value)}
                  className="h-8 bg-background text-xs font-normal"
                />
              </th>

              {/* Column 3 Filter: Priority */}
              <th className="p-1.5 align-top">
                <select
                  aria-label="Column filter priority"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | "ALL")}
                  className="h-8 w-full rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="ALL">All</option>
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </th>

              {/* Column 4 Filter: Due Date & Schedule */}
              <th className="p-1.5 align-top">
                <div className="flex flex-col gap-1">
                  <select
                    aria-label="Column filter due schedule"
                    value={dueStateFilter}
                    onChange={(e) => setDueStateFilter(e.target.value as TaskDueStateFilter)}
                    className="h-8 w-full rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="ALL">All Schedules</option>
                    <option value="overdue">Overdue</option>
                    <option value="today">Due Today</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="completed">Completed</option>
                  </select>
                  <input
                    type="date"
                    aria-label="Column filter exact due date"
                    value={dueDateExactFilter}
                    onChange={(e) => setDueDateExactFilter(e.target.value)}
                    className="h-7 w-full rounded-md border border-border bg-background px-1 font-mono text-[10px] font-normal text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </th>

              {/* Column 5 Filter: Linked ERP Entity */}
              <th className="p-1.5 align-top">
                <div className="flex flex-col gap-1">
                  <select
                    aria-label="Column filter link category"
                    value={linkCategoryFilter}
                    onChange={(e) =>
                      setLinkCategoryFilter(e.target.value as TaskLinkCategory | "ALL")
                    }
                    className="h-8 w-full rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="ALL">All Links</option>
                    <option value="Master Record">Master</option>
                    <option value="Vendor">Vendor</option>
                    <option value="Transaction">Transaction</option>
                    <option value="None">Unlinked</option>
                  </select>
                  <Input
                    type="search"
                    aria-label="Column filter linked entity code or name"
                    placeholder="Code / party..."
                    value={linkedEntityColumnFilter}
                    onChange={(e) => setLinkedEntityColumnFilter(e.target.value)}
                    className="h-7 bg-background text-[11px] font-normal"
                  />
                </div>
              </th>

              {/* Column 6 Filter Header Action */}
              <th className="p-1.5 align-top text-right">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetAllFilters}
                  disabled={!hasAnyColumnOrSearchFilter}
                  className="h-8 w-full justify-center gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Filter className="size-3 shrink-0" aria-hidden="true" />
                  Clear
                </Button>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {visibleTasks.length > 0 ? (
              visibleTasks.map((task) => {
                const isDone = task.status === "Completed";
                const dueBadge = getDueBadgeInfo(task, todayIso);
                const LinkIcon = getLinkCategoryIcon(task.linkCategory);

                return (
                  <tr
                    key={task.id}
                    className={`divide-x divide-border/50 transition-colors ${
                      isDone ? "bg-muted/20 text-muted-foreground" : "bg-card hover:bg-primary/5"
                    }`}
                  >
                    {/* Column 1: Status & Completion Checkbox */}
                    <td className="px-2 py-2.5 align-middle overflow-hidden">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(task.id)}
                        aria-label={
                          isDone
                            ? `Mark task "${task.title}" as pending`
                            : `Mark task "${task.title}" as complete`
                        }
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md px-1 py-1 text-[11px] font-semibold hover:bg-muted/60 focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                      >
                        {isDone ? (
                          <CheckCircle2
                            className="size-3.5 text-emerald-600 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="size-3.5 text-muted-foreground shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`truncate ${isDone ? "text-emerald-700" : "text-foreground"}`}
                        >
                          {task.status}
                        </span>
                      </button>
                    </td>

                    {/* Column 2: Task Title & Notes (Click to Open Full-Screen Task Detail) */}
                    <td className="px-2.5 py-2.5 align-middle overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setExpandedTaskId(task.id)}
                        className="group text-left w-full space-y-0.5 cursor-pointer"
                      >
                        <p
                          className={`font-semibold leading-snug break-words group-hover:text-primary transition-colors ${
                            isDone ? "line-through text-muted-foreground" : "text-foreground"
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.notes && (
                          <p className="text-[11px] text-muted-foreground line-clamp-2 break-words">
                            {task.notes}
                          </p>
                        )}
                      </button>
                    </td>

                    {/* Column 3: Priority */}
                    <td className="px-2 py-2.5 align-middle overflow-hidden">
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPriorityBadgeStyle(
                          task.priority,
                        )}`}
                      >
                        {task.priority}
                      </span>
                    </td>

                    {/* Column 4: Due Date & Schedule */}
                    <td className="px-2 py-2.5 align-middle overflow-hidden">
                      <span
                        className={`inline-flex max-w-full items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium break-words leading-tight ${dueBadge.style}`}
                      >
                        {dueBadge.label}
                      </span>
                    </td>

                    {/* Column 5: Linked ERP Entity */}
                    <td className="px-2 py-2.5 align-middle overflow-hidden">
                      {task.linkCategory !== "None" && task.linkedRecordLabel ? (
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-start gap-1 text-[11px] min-w-0">
                            <LinkIcon
                              className="mt-0.5 size-3 text-primary shrink-0"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 leading-snug">
                              <span className="font-semibold text-foreground break-words">
                                {task.linkedRecordLabel}
                              </span>
                              <span className="block font-mono text-[10px] text-muted-foreground truncate">
                                {task.linkCategory} · {task.linkedRecordCode}
                              </span>
                            </div>
                          </div>
                          {task.linkedModuleTarget && onNavigateToModule && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsFullScreenGrid(false);
                                onNavigateToModule(task.linkedModuleTarget as ErpModuleTarget);
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-primary/20 bg-primary/5 px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10 shrink-0 cursor-pointer"
                            >
                              Open
                              <ArrowUpRight className="size-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Unlinked</span>
                      )}
                    </td>

                    {/* Column 6: Actions */}
                    <td className="px-1.5 py-2.5 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Expand task"
                          aria-label={`Expand task "${task.title}"`}
                          onClick={() => setExpandedTaskId(task.id)}
                          className="h-7 w-7 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Maximize2 className="size-3.5" aria-hidden="true" />
                        </Button>
                        {canEditTasks && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Edit task"
                            aria-label={`Edit task "${task.title}"`}
                            onClick={() => openEditTaskModal(task)}
                            className="h-7 w-7 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        {canDeleteTasks && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Delete task"
                            aria-label={`Delete task "${task.title}"`}
                            onClick={() => handleDeleteTask(task.id)}
                            className="h-7 w-7 p-0 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="px-6 py-12 text-center">
                  <div className="space-y-2">
                    <ListTodo
                      aria-hidden="true"
                      className="mx-auto size-9 text-muted-foreground/60"
                    />
                    <p className="text-sm font-semibold text-foreground">
                      {activeView === "completed"
                        ? "No Completed Tasks Match"
                        : activeView === "upcoming"
                          ? "No Upcoming Tasks Match"
                          : activeView === "pending"
                            ? "No Pending Tasks Match"
                            : "No Reminder Tasks Found"}
                    </p>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      Click the &ldquo;+ Add New Task&rdquo; button in the header to create a task
                      or reset column filters.
                    </p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>

          <tfoot className="border-t border-border bg-muted/30 text-xs text-muted-foreground">
            <tr>
              <td colSpan={6} className="px-4 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Showing <strong className="text-foreground">{visibleTasks.length}</strong> of{" "}
                    <strong className="text-foreground">{summary.totalCount}</strong> total reminder
                    task(s)
                  </span>
                  <span className="font-mono text-[11px]">
                    Pending: {summary.pendingCount} · Upcoming: {summary.upcomingCount} · Completed:{" "}
                    {summary.completedCount}
                  </span>
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Main Header with Prominent "+" (Add New Task) Corner Button */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold leading-tight text-foreground">Reminder Tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Unified Excel-style operational task grid linked to Master records, Vendors, and ERP
            transactions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canDeleteTasks && summary.completedCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearCompleted}
              className="h-10 px-3.5 text-xs font-medium cursor-pointer"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Clear Completed ({summary.completedCount})
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setIsFullScreenGrid(true)}
            className="h-10 gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            Full-Screen View
          </Button>

          {canCreateTasks && (
            <Button
              type="button"
              onClick={openNewTaskModal}
              aria-label="Add New Task"
              className="h-10 gap-2 px-4 text-sm font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>+ Add New Task</span>
            </Button>
          )}
        </div>
      </header>

      {/* Summary KPI Strip */}
      <section
        aria-label="Reminder task summary metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setActiveView("pending")}
          className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
            activeView === "pending"
              ? "border-primary bg-primary/5 ring-2 ring-primary/20"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Pending Tasks</span>
            <Clock className="size-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.pendingCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.overdueCount > 0 ? `${summary.overdueCount} overdue` : "All on schedule"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveView("upcoming")}
          className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
            activeView === "upcoming"
              ? "border-primary bg-primary/5 ring-2 ring-primary/20"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Upcoming Tasks</span>
            <Calendar className="size-4 text-blue-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.upcomingCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Due today or scheduled ahead</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveView("completed")}
          className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
            activeView === "completed"
              ? "border-primary bg-primary/5 ring-2 ring-primary/20"
              : "border-border bg-card hover:bg-muted/30"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Completed Tasks</span>
            <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {summary.completedCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">of {summary.totalCount} total tasks</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("pending");
            setPriorityFilter((prev) => (prev === "Urgent" ? "ALL" : "Urgent"));
          }}
          className="rounded-xl border border-border bg-card p-4 text-left transition-all hover:bg-muted/30 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">High / Urgent Pending</span>
            <AlertTriangle className="size-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-rose-700">
            {summary.highPriorityPendingCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Requires priority follow-up</p>
        </button>
      </section>

      {/* Main Unified Excel-Like Data Grid */}
      {renderGridWorkspace(false)}

      {/* Full-Screen Grid View Overlay */}
      {isFullScreenGrid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reminder Tasks Full-Screen Grid View"
          className="fixed inset-0 z-50 flex flex-col bg-background overflow-hidden"
        >
          <header className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsFullScreenGrid(false)}
                className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back to Standard View
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-foreground truncate">
                    Reminder Tasks Grid
                  </h2>
                  <span className="inline-flex items-center rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    Full-Screen Mode
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canCreateTasks && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openNewTaskModal}
                  className="h-9 gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="size-4" aria-hidden="true" />+ Add New Task
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsFullScreenGrid(false)}
                className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
                Close
              </Button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">{renderGridWorkspace(true)}</div>
        </div>
      )}

      {/* Full-Screen / Expanded Single Task Inspection View */}
      {expandedTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded task view: ${expandedTask.title}`}
          className="fixed inset-0 z-50 flex flex-col bg-background overflow-hidden"
        >
          <header className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setExpandedTaskId(null)}
                className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back to Tasks Grid
              </Button>
              <span className="inline-flex items-center rounded-md border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                Full-Screen Task Detail
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleToggleComplete(expandedTask.id)}
                className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                {expandedTask.status === "Completed" ? "Reopen Task" : "Mark as Complete"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openEditTaskModal(expandedTask)}
                className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                Edit Task
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExpandedTaskId(null)}
                className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
                Close
              </Button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-4 sm:p-8">
            <div className="mx-auto max-w-3xl space-y-6 rounded-xl border border-border bg-card p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${getPriorityBadgeStyle(
                        expandedTask.priority,
                      )}`}
                    >
                      {expandedTask.priority} Priority
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-xs font-medium ${
                        getDueBadgeInfo(expandedTask, todayIso).style
                      }`}
                    >
                      {getDueBadgeInfo(expandedTask, todayIso).label}
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-semibold text-foreground">
                    {expandedTask.title}
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/20 p-3.5">
                  <p className="text-xs font-medium text-muted-foreground">Current Status</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {expandedTask.status}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3.5">
                  <p className="text-xs font-medium text-muted-foreground">Scheduled Due Date</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                    {expandedTask.dueDate}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3.5">
                  <p className="text-xs font-medium text-muted-foreground">Created On</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                    {expandedTask.createdAt}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Action Notes &amp; Instructions
                </h3>
                <div className="rounded-lg border border-border bg-muted/15 p-4 text-sm text-foreground">
                  {expandedTask.notes || "No additional action notes recorded for this task."}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Linked ERP Entity
                </h3>
                {expandedTask.linkCategory !== "None" && expandedTask.linkedRecordLabel ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-primary">
                        {expandedTask.linkCategory}
                      </p>
                      <p className="text-sm font-semibold text-foreground">
                        <span className="font-mono">{expandedTask.linkedRecordCode}</span> ·{" "}
                        {expandedTask.linkedRecordLabel}
                      </p>
                    </div>
                    {expandedTask.linkedModuleTarget && onNavigateToModule && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setExpandedTaskId(null);
                          setIsFullScreenGrid(false);
                          onNavigateToModule(expandedTask.linkedModuleTarget as ErpModuleTarget);
                        }}
                        className="h-9 gap-1.5 text-xs font-semibold cursor-pointer"
                      >
                        Open in {MODULE_LABELS[expandedTask.linkedModuleTarget]}
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    General ERP task (not linked to a specific Master, Vendor, or Transaction).
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog for Creating or Editing a Reminder Task */}
      <Dialog open={taskModalOpen} onOpenChange={setTaskModalOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>
              {editingTaskId ? "Edit Reminder Task" : "Create New Reminder Task"}
            </DialogTitle>
            <DialogDescription>
              Set the task title, due date, priority, and optionally link to a Master record,
              Vendor, or ERP transaction.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitTask} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reminder-task-title"
                className="text-xs font-semibold text-foreground"
              >
                Task Title *
              </label>
              <Input
                id="reminder-task-title"
                placeholder="e.g. Follow up on Muda Board shipment or verify invoice"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="reminder-task-due-date"
                  className="text-xs font-semibold text-foreground"
                >
                  Due Date *
                </label>
                <Input
                  id="reminder-task-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="font-mono text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reminder-task-priority"
                  className="text-xs font-semibold text-foreground"
                >
                  Priority *
                </label>
                <Select
                  value={priority}
                  onValueChange={(value) => setPriority(value as TaskPriority)}
                >
                  <SelectTrigger id="reminder-task-priority" aria-label="Task priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_OPTIONS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reminder-task-link-type"
                className="text-xs font-semibold text-foreground"
              >
                Link To ERP Entity
              </label>
              <Select
                value={linkCategory}
                onValueChange={(value) => handleLinkCategoryChange(value as TaskLinkCategory)}
              >
                <SelectTrigger id="reminder-task-link-type" aria-label="Link category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LINK_CATEGORY_OPTIONS.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat === "None"
                        ? "No Linked Record (General Task)"
                        : cat === "Master Record"
                          ? "Master Record (Items, Parties, UoM)"
                          : cat === "Vendor"
                            ? "Vendor (Supplier Party)"
                            : "Transaction (PO, GRN, Sale Order, Payment)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {linkCategory !== "None" && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="reminder-task-linked-record"
                    className="text-xs font-semibold text-foreground"
                  >
                    Select {linkCategory} *
                  </label>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {availableEntitiesForCategory.length} available
                  </span>
                </div>

                {allLinkableEntities.filter((e) => e.category === linkCategory).length > 5 && (
                  <Input
                    type="search"
                    aria-label={`Filter ${linkCategory} options`}
                    placeholder={`Filter ${linkCategory.toLowerCase()}s by code or name...`}
                    value={entitySearch}
                    onChange={(e) => setEntitySearch(e.target.value)}
                    className="h-8 bg-background text-xs"
                  />
                )}

                {availableEntitiesForCategory.length > 0 ? (
                  <select
                    id="reminder-task-linked-record"
                    aria-label={`Select linked ${linkCategory}`}
                    value={linkedRecordId}
                    onChange={(e) => setLinkedRecordId(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {availableEntitiesForCategory.map((entity) => (
                      <option key={entity.id} value={entity.id}>
                        {entity.code} · {entity.label} ({entity.sublabel})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-muted-foreground py-1">
                    No matching {linkCategory.toLowerCase()} records found.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="reminder-task-notes"
                className="text-xs font-semibold text-foreground"
              >
                Action Notes / Details (Optional)
              </label>
              <Input
                id="reminder-task-notes"
                placeholder="Add context, phone instructions, or reference numbers..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTaskModalOpen(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button type="submit" className="cursor-pointer">
                <Plus className="size-4" aria-hidden="true" />
                {editingTaskId ? "Save Task Changes" : "Create Reminder Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
