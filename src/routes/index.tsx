import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Check,
  ChevronDown,
  CircleAlert,
  Database,
  PackageOpen,
  Plus,
  Search,
} from "lucide-react";
import { useState, type FormEvent } from "react";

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

type MasterCategory = "Items" | "Customers" | "Suppliers";
type RecordStatus = "Active" | "Inactive";
type MasterFilter = MasterCategory | "All";
type Module = "masters" | "inventory";
type MovementDirection = "Receive" | "Issue";

type MasterRecord = {
  id: string;
  code: string;
  name: string;
  category: MasterCategory;
  updatedAt: string;
  status: RecordStatus;
};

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
] as const;

const masterCategories: MasterCategory[] = ["Items", "Customers", "Suppliers"];

const initialMasterRecords: MasterRecord[] = [
  { id: "m-1", code: "ITM-1042", name: "LED Desk Lamp", category: "Items", updatedAt: "Nov 27, 2026", status: "Active" },
  { id: "m-2", code: "ITM-1038", name: "Wireless Keyboard", category: "Items", updatedAt: "Nov 25, 2026", status: "Active" },
  { id: "m-3", code: "ITM-1021", name: "USB-C Hub", category: "Items", updatedAt: "Nov 23, 2026", status: "Active" },
  { id: "m-4", code: "ITM-1016", name: "Notebook Stand", category: "Items", updatedAt: "Nov 20, 2026", status: "Active" },
  { id: "m-5", code: "CUS-0204", name: "Northline Office Co.", category: "Customers", updatedAt: "Nov 26, 2026", status: "Active" },
  { id: "m-6", code: "CUS-0201", name: "Harbor Paper Goods", category: "Customers", updatedAt: "Nov 19, 2026", status: "Active" },
  { id: "m-7", code: "CUS-0187", name: "Greenway Studio", category: "Customers", updatedAt: "Nov 14, 2026", status: "Inactive" },
  { id: "m-8", code: "SUP-0086", name: "Brighton Electric", category: "Suppliers", updatedAt: "Nov 22, 2026", status: "Active" },
  { id: "m-9", code: "SUP-0079", name: "Metro Supply House", category: "Suppliers", updatedAt: "Nov 12, 2026", status: "Active" },
];

const initialInventory: InventoryItem[] = [
  { id: "i-1", code: "ITM-1042", name: "LED Desk Lamp", onHand: 24, reorderAt: 12, location: "Aisle 2 · Rack 04" },
  { id: "i-2", code: "ITM-1038", name: "Wireless Keyboard", onHand: 8, reorderAt: 10, location: "Aisle 1 · Rack 02" },
  { id: "i-3", code: "ITM-1021", name: "USB-C Hub", onHand: 41, reorderAt: 15, location: "Aisle 3 · Rack 01" },
  { id: "i-4", code: "ITM-1016", name: "Notebook Stand", onHand: 5, reorderAt: 8, location: "Aisle 2 · Rack 06" },
];

const initialMovements: StockMovement[] = [
  { id: "s-1", itemName: "LED Desk Lamp", code: "ITM-1042", direction: "Receive", quantity: 12, reference: "PO-4108", date: "Nov 28, 2026" },
  { id: "s-2", itemName: "USB-C Hub", code: "ITM-1021", direction: "Issue", quantity: 6, reference: "SO-2086", date: "Nov 27, 2026" },
  { id: "s-3", itemName: "Wireless Keyboard", code: "ITM-1038", direction: "Issue", quantity: 4, reference: "SO-2081", date: "Nov 26, 2026" },
];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Master Creation and Inventory | SHOBHIT SALES AGENCIES" },
      { name: "description", content: "A clear, straightforward workspace for ERP master records and inventory." },
      { property: "og:title", content: "Master Creation and Inventory | SHOBHIT SALES AGENCIES" },
      { property: "og:description", content: "Manage master records and stock in a simple ERP workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ErpApplication,
});

function ErpApplication() {
  const [activeModule, setActiveModule] = useState<Module>("masters");
  const [masterRecords, setMasterRecords] = useState(initialMasterRecords);
  const [inventoryRecords, setInventoryRecords] = useState(initialInventory);
  const [stockMovements, setStockMovements] = useState(initialMovements);
  const [masterFilter, setMasterFilter] = useState<MasterFilter>("All");
  const [masterSearch, setMasterSearch] = useState("");
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryFilter, setInventoryFilter] = useState<"All" | "Low stock">("All");
  const [masterDialogOpen, setMasterDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [newMasterCategory, setNewMasterCategory] = useState<MasterCategory>("Items");
  const [newMasterStatus, setNewMasterStatus] = useState<RecordStatus>("Active");
  const [movementDirection, setMovementDirection] = useState<MovementDirection>("Receive");
  const [movementItemId, setMovementItemId] = useState(initialInventory[0]?.id ?? "");

  const filteredMasters = masterRecords.filter((record) => {
    const matchesCategory = masterFilter === "All" || record.category === masterFilter;
    const search = masterSearch.trim().toLowerCase();
    const matchesSearch =
      search.length === 0 ||
      record.code.toLowerCase().includes(search) ||
      record.name.toLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });

  const filteredInventory = inventoryRecords.filter((item) => {
    const search = inventorySearch.trim().toLowerCase();
    const matchesSearch =
      search.length === 0 ||
      item.code.toLowerCase().includes(search) ||
      item.name.toLowerCase().includes(search) ||
      item.location.toLowerCase().includes(search);
    const matchesFilter = inventoryFilter === "All" || item.onHand <= item.reorderAt;
    return matchesSearch && matchesFilter;
  });

  function addMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const code = String(formData.get("code") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    if (!code || !name) return;

    const newRecord: MasterRecord = {
      id: globalThis.crypto.randomUUID(),
      code,
      name,
      category: newMasterCategory,
      updatedAt: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      status: newMasterStatus,
    };

    setMasterRecords((records) => [newRecord, ...records]);
    if (newRecord.category === "Items") {
      setInventoryRecords((records) => [
        { id: newRecord.id, code, name, onHand: 0, reorderAt: 5, location: "Unassigned" },
        ...records,
      ]);
    }
    setMasterFilter(newRecord.category);
    setMasterSearch("");
    setMasterDialogOpen(false);
  }

  function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const quantity = Number(formData.get("quantity"));
    const reference = String(formData.get("reference") ?? "").trim();
    const dateValue = String(formData.get("date") ?? "");
    const item = inventoryRecords.find((record) => record.id === movementItemId);
    if (!item || !Number.isFinite(quantity) || quantity <= 0 || !dateValue) return;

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
    setInventoryRecords((records) =>
      records.map((record) =>
        record.id === item.id ? { ...record, onHand: record.onHand + change } : record,
      ),
    );
    setStockMovements((movements) => [movement, ...movements]);
    setMovementDialogOpen(false);
  }

  const totalUnits = inventoryRecords.reduce((total, item) => total + item.onHand, 0);
  const lowStockCount = inventoryRecords.filter((item) => item.onHand <= item.reorderAt).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="flex w-full flex-col border-b border-sidebar-border bg-sidebar px-4 py-4 lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:border-b-0 lg:border-r lg:px-5 lg:py-6">
        <div className="flex items-center gap-3 px-1">
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
            <Boxes aria-hidden="true" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-5">SHOBHIT SALES AGENCIES</p>
            <p className="mt-1 text-xs text-muted-foreground">Business workspace</p>
          </div>
        </div>

        <p className="mb-2 mt-7 hidden px-2 text-xs font-medium text-muted-foreground lg:block">
          WORKSPACE
        </p>
        <nav aria-label="Main modules" className="mt-5 grid grid-cols-2 gap-2 lg:mt-0 lg:grid-cols-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                variant={isActive ? "default" : "ghost"}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveModule(item.id)}
                className="h-12 justify-start gap-3 px-3 text-sm sm:text-base"
              >
                <Icon aria-hidden="true" className="size-5" />
                {item.label}
              </Button>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-sidebar-border px-2 pt-4 text-xs text-muted-foreground lg:block">
          Sample workspace
        </div>
      </aside>

      <main className="min-w-0 lg:ml-64">
        <div className="mx-auto w-full max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11">
          {activeModule === "masters" ? (
            <>
              <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Workspace / Master Creation</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight">Master Creation</h1>
                  <p className="mt-2 text-sm text-muted-foreground">Items, customers and suppliers</p>
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    setNewMasterCategory(masterFilter === "All" ? "Items" : masterFilter);
                    setNewMasterStatus("Active");
                    setMasterDialogOpen(true);
                  }}
                  className="h-11 w-full sm:w-auto"
                >
                  <Plus aria-hidden="true" />
                  Add master
                </Button>
              </header>

              <section aria-label="Master record totals" className="grid gap-3 border-b border-border py-5 sm:grid-cols-3 sm:gap-8">
                <Metric label="All records" value={masterRecords.length} />
                <Metric label="Items" value={masterRecords.filter((record) => record.category === "Items").length} />
                <Metric label="Customers and suppliers" value={masterRecords.filter((record) => record.category !== "Items").length} />
              </section>

              <section className="pt-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div aria-label="Filter master records by type" className="flex flex-wrap gap-2">
                    {(["All", ...masterCategories] as MasterFilter[]).map((filter) => (
                      <Button
                        key={filter}
                        type="button"
                        variant={masterFilter === filter ? "secondary" : "ghost"}
                        aria-pressed={masterFilter === filter}
                        onClick={() => setMasterFilter(filter)}
                        className="h-9 px-3"
                      >
                        {filter === "All" ? "All records" : filter}
                      </Button>
                    ))}
                  </div>
                  <div className="relative w-full lg:max-w-sm">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      aria-label="Search master records"
                      placeholder="Search by code or name"
                      value={masterSearch}
                      onChange={(event) => setMasterSearch(event.target.value)}
                      className="h-10 pl-9"
                    />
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
                            <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-medium text-muted-foreground sm:px-5">{record.code}</td>
                            <td className="px-4 py-4 font-medium sm:px-5">{record.name}</td>
                            <td className="px-4 py-4 text-muted-foreground sm:px-5">{record.category}</td>
                            <td className="whitespace-nowrap px-4 py-4 text-muted-foreground sm:px-5">{record.updatedAt}</td>
                            <td className="px-4 py-4 sm:px-5"><StatusPill status={record.status} /></td>
                          </tr>
                        ))}
                        {filteredMasters.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-5 py-12 text-center text-sm text-muted-foreground">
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
                            <p className="mt-1 font-mono text-xs text-muted-foreground">{record.code}</p>
                          </div>
                          <StatusPill status={record.status} />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
                          <span>{record.category}</span>
                          <span>Updated {record.updatedAt}</span>
                        </div>
                      </div>
                    ))}
                    {filteredMasters.length === 0 && (
                      <p className="px-5 py-12 text-center text-sm text-muted-foreground">No records found.</p>
                    )}
                  </div>
                  <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
                    Showing {filteredMasters.length} of {masterRecords.length} records
                  </div>
                </div>
              </section>
            </>
          ) : (
            <>
              <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Workspace / Inventory</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight">Inventory</h1>
                  <p className="mt-2 text-sm text-muted-foreground">Current stock and recent movements</p>
                </div>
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
              </header>

              <section aria-label="Inventory totals" className="grid gap-3 border-b border-border py-5 sm:grid-cols-3 sm:gap-8">
                <Metric label="Tracked items" value={inventoryRecords.length} />
                <Metric label="Units on hand" value={totalUnits} />
                <Metric label="Low stock" value={lowStockCount} warning={lowStockCount > 0} />
              </section>

              <section className="pt-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div aria-label="Filter inventory items" className="flex flex-wrap gap-2">
                    {(["All", "Low stock"] as const).map((filter) => (
                      <Button
                        key={filter}
                        type="button"
                        variant={inventoryFilter === filter ? "secondary" : "ghost"}
                        aria-pressed={inventoryFilter === filter}
                        onClick={() => setInventoryFilter(filter)}
                        className="h-9 px-3"
                      >
                        {filter === "All" ? "All items" : filter}
                      </Button>
                    ))}
                  </div>
                  <div className="relative w-full lg:max-w-sm">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      aria-label="Search inventory"
                      placeholder="Search by item, code or location"
                      value={inventorySearch}
                      onChange={(event) => setInventorySearch(event.target.value)}
                      className="h-10 pl-9"
                    />
                  </div>
                </div>

                <div className="mt-5 overflow-hidden rounded-md border border-border bg-card">
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                      <thead className="bg-muted/70 text-xs font-medium text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3.5 sm:px-5">Item</th>
                          <th className="px-4 py-3.5 sm:px-5">In stock</th>
                          <th className="px-4 py-3.5 sm:px-5">Reorder at</th>
                          <th className="px-4 py-3.5 sm:px-5">Location</th>
                          <th className="px-4 py-3.5 sm:px-5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredInventory.map((item) => (
                          <tr key={item.id} className="transition-colors hover:bg-muted/40">
                            <td className="px-4 py-4 sm:px-5">
                              <p className="font-medium">{item.name}</p>
                              <p className="mt-1 font-mono text-xs text-muted-foreground">{item.code}</p>
                            </td>
                            <td className="px-4 py-4 font-semibold tabular-nums sm:px-5">{item.onHand}</td>
                            <td className="px-4 py-4 text-muted-foreground tabular-nums sm:px-5">{item.reorderAt} units</td>
                            <td className="px-4 py-4 text-muted-foreground sm:px-5">{item.location}</td>
                            <td className="px-4 py-4 sm:px-5">
                              <StockStatus inStock={item.onHand > item.reorderAt} />
                            </td>
                          </tr>
                        ))}
                        {filteredInventory.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-5 py-12 text-center text-sm text-muted-foreground">
                              No inventory items found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="divide-y divide-border md:hidden">
                    {filteredInventory.map((item) => (
                      <div key={item.id} className="px-4 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words font-medium">{item.name}</p>
                            <p className="mt-1 font-mono text-xs text-muted-foreground">{item.code}</p>
                          </div>
                          <StockStatus inStock={item.onHand > item.reorderAt} />
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3 text-sm">
                          <div>
                            <p className="text-xs text-muted-foreground">In stock</p>
                            <p className="mt-1 font-semibold tabular-nums">{item.onHand}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Reorder at</p>
                            <p className="mt-1 text-muted-foreground tabular-nums">{item.reorderAt} units</p>
                          </div>
                          <div className="col-span-2">
                            <p className="text-xs text-muted-foreground">Location</p>
                            <p className="mt-1 break-words text-muted-foreground">{item.location}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                    {filteredInventory.length === 0 && (
                      <p className="px-5 py-12 text-center text-sm text-muted-foreground">No inventory items found.</p>
                    )}
                  </div>
                  <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
                    Showing {filteredInventory.length} of {inventoryRecords.length} items
                  </div>
                </div>
              </section>

              <section className="pt-8">
                <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                  <h2 className="text-lg font-semibold">Recent movements</h2>
                  <span className="text-xs text-muted-foreground">{stockMovements.length} total</span>
                </div>
                <div className="divide-y divide-border">
                  {stockMovements.slice(0, 5).map((movement) => (
                    <div key={movement.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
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
                          <p className="mt-1 text-xs text-muted-foreground">{movement.reference} · {movement.date}</p>
                        </div>
                      </div>
                      <p className={`shrink-0 text-sm font-semibold tabular-nums ${movement.direction === "Receive" ? "text-success" : "text-foreground"}`}>
                        {movement.direction === "Receive" ? "+" : "−"}{movement.quantity} units
                      </p>
                    </div>
                  ))}
                  {stockMovements.length === 0 && (
                    <p className="py-8 text-sm text-muted-foreground">No stock movements yet.</p>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      <Dialog open={masterDialogOpen} onOpenChange={setMasterDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Add master record</DialogTitle>
            <DialogDescription>Enter the basic details for a new record.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addMasterRecord} className="space-y-4">
            <FormField label="Type" htmlFor="master-category">
              <Select value={newMasterCategory} onValueChange={(value) => setNewMasterCategory(value as MasterCategory)}>
                <SelectTrigger id="master-category" aria-label="Record type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {masterCategories.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Code" htmlFor="master-code">
                <Input id="master-code" name="code" placeholder="ITM-1043" required />
              </FormField>
              <FormField label="Status" htmlFor="master-status">
                <Select value={newMasterStatus} onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}>
                  <SelectTrigger id="master-status" aria-label="Record status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <FormField label="Name" htmlFor="master-name">
              <Input id="master-name" name="name" placeholder="Enter a name" required />
            </FormField>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMasterDialogOpen(false)}>Cancel</Button>
              <Button type="submit"><Plus aria-hidden="true" />Save record</Button>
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
                <SelectTrigger id="movement-item" aria-label="Inventory item"><SelectValue placeholder="Choose an item" /></SelectTrigger>
                <SelectContent>
                  {inventoryRecords.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name} · {item.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Movement" htmlFor="movement-direction">
                <Select value={movementDirection} onValueChange={(value) => setMovementDirection(value as MovementDirection)}>
                  <SelectTrigger id="movement-direction" aria-label="Movement type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Receive">Receive stock</SelectItem>
                    <SelectItem value="Issue">Issue stock</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Quantity" htmlFor="movement-quantity">
                <Input id="movement-quantity" name="quantity" type="number" min="1" step="1" placeholder="0" required />
              </FormField>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Date" htmlFor="movement-date">
                <Input id="movement-date" name="date" type="date" defaultValue="2026-11-28" required />
              </FormField>
              <FormField label="Reference" htmlFor="movement-reference">
                <Input id="movement-reference" name="reference" placeholder="Optional" />
              </FormField>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMovementDialogOpen(false)}>Cancel</Button>
              <Button type="submit"><Check aria-hidden="true" />Save movement</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ label, value, warning = false }: { label: string; value: number; warning?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 sm:block">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums sm:mt-1 ${warning ? "text-warning" : "text-foreground"}`}>{value}</p>
    </div>
  );
}

function StatusPill({ status }: { status: RecordStatus }) {
  return (
    <span className={status === "Active" ? "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-success bg-success/10" : "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground bg-muted"}>
      <span className={`size-1.5 rounded-full ${status === "Active" ? "bg-success" : "bg-muted-foreground"}`} />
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

function FormField({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  );
}