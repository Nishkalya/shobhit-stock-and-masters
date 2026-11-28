import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Check,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Database,
  PackageOpen,
  Plus,
  Search,
  Users,
  Truck,
  Scale,
  Layers,
  ChevronRight,
  Pencil,
  Trash2,
  Menu,
} from "lucide-react";
import { useState, useEffect, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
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

type MasterCategory = "Items" | "Customers" | "Suppliers" | "UoM" | "Category";
type RecordStatus = "Active" | "Inactive";
type MasterFilter = MasterCategory | "All";
type Module = "masters" | "inventory" | "receiving";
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

type POItem = {
  id: string;
  itemName: string;
  code: string;
  expectedQty: number;
};

type PurchaseOrder = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: "Pending" | "Received" | "Partial";
  items: POItem[];
};

type ReceivedItemDetail = {
  itemName: string;
  code: string;
  expectedQty: number;
  receivedQty: number;
  isExtra: boolean;
};

type GoodsReceipt = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  items: ReceivedItemDetail[];
  notes: string;
};

const navigation = [
  { id: "masters", label: "Master Creation", icon: Database },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "receiving", label: "Purchase Receiving", icon: ClipboardCheck },
] as const;

const masterCategories: MasterCategory[] = ["Items", "Customers", "Suppliers", "UoM", "Category"];

const initialMasterRecords: MasterRecord[] = [
  {
    id: "m-1",
    code: "ITM-1042",
    name: "LED Desk Lamp",
    category: "Items",
    updatedAt: "Nov 27, 2026",
    status: "Active",
  },
  {
    id: "m-2",
    code: "ITM-1038",
    name: "Wireless Keyboard",
    category: "Items",
    updatedAt: "Nov 25, 2026",
    status: "Active",
  },
  {
    id: "m-3",
    code: "ITM-1021",
    name: "USB-C Hub",
    category: "Items",
    updatedAt: "Nov 23, 2026",
    status: "Active",
  },
  {
    id: "m-4",
    code: "ITM-1016",
    name: "Notebook Stand",
    category: "Items",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-5",
    code: "CUS-0204",
    name: "Northline Office Co.",
    category: "Customers",
    updatedAt: "Nov 26, 2026",
    status: "Active",
  },
  {
    id: "m-6",
    code: "CUS-0201",
    name: "Harbor Paper Goods",
    category: "Customers",
    updatedAt: "Nov 19, 2026",
    status: "Active",
  },
  {
    id: "m-7",
    code: "CUS-0187",
    name: "Greenway Studio",
    category: "Customers",
    updatedAt: "Nov 14, 2026",
    status: "Inactive",
  },
  {
    id: "m-8",
    code: "SUP-0086",
    name: "Brighton Electric",
    category: "Suppliers",
    updatedAt: "Nov 22, 2026",
    status: "Active",
  },
  {
    id: "m-9",
    code: "SUP-0079",
    name: "Metro Supply House",
    category: "Suppliers",
    updatedAt: "Nov 12, 2026",
    status: "Active",
  },
  {
    id: "m-10",
    code: "PCS",
    name: "Pieces",
    category: "UoM",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-11",
    code: "KG",
    name: "Kilograms",
    category: "UoM",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-12",
    code: "MTR",
    name: "Meters",
    category: "UoM",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-13",
    code: "BOX",
    name: "Boxes",
    category: "UoM",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-14",
    code: "CAT-EL",
    name: "Electronics",
    category: "Category",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-15",
    code: "CAT-OFF",
    name: "Office Supplies",
    category: "Category",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
  {
    id: "m-16",
    code: "CAT-FUR",
    name: "Furniture",
    category: "Category",
    updatedAt: "Nov 20, 2026",
    status: "Active",
  },
];

const initialInventory: InventoryItem[] = [
  {
    id: "i-1",
    code: "ITM-1042",
    name: "LED Desk Lamp",
    onHand: 24,
    reorderAt: 12,
    location: "Aisle 2 · Rack 04",
  },
  {
    id: "i-2",
    code: "ITM-1038",
    name: "Wireless Keyboard",
    onHand: 8,
    reorderAt: 10,
    location: "Aisle 1 · Rack 02",
  },
  {
    id: "i-3",
    code: "ITM-1021",
    name: "USB-C Hub",
    onHand: 41,
    reorderAt: 15,
    location: "Aisle 3 · Rack 01",
  },
  {
    id: "i-4",
    code: "ITM-1016",
    name: "Notebook Stand",
    onHand: 5,
    reorderAt: 8,
    location: "Aisle 2 · Rack 06",
  },
];

const initialMovements: StockMovement[] = [
  {
    id: "s-1",
    itemName: "LED Desk Lamp",
    code: "ITM-1042",
    direction: "Receive",
    quantity: 12,
    reference: "PO-4108",
    date: "Nov 28, 2026",
  },
  {
    id: "s-2",
    itemName: "USB-C Hub",
    code: "ITM-1021",
    direction: "Issue",
    quantity: 6,
    reference: "SO-2086",
    date: "Nov 27, 2026",
  },
  {
    id: "s-3",
    itemName: "Wireless Keyboard",
    code: "ITM-1038",
    direction: "Issue",
    quantity: 4,
    reference: "SO-2081",
    date: "Nov 26, 2026",
  },
];

const initialPurchaseOrders: PurchaseOrder[] = [
  {
    id: "po-1",
    poNumber: "PO-4108",
    supplierName: "Brighton Electric",
    date: "Nov 28, 2026",
    status: "Pending",
    items: [
      { id: "poi-1", itemName: "LED Desk Lamp", code: "ITM-1042", expectedQty: 12 },
      { id: "poi-2", itemName: "USB-C Hub", code: "ITM-1021", expectedQty: 5 },
    ],
  },
  {
    id: "po-2",
    poNumber: "PO-4109",
    supplierName: "Metro Supply House",
    date: "Nov 29, 2026",
    status: "Pending",
    items: [
      { id: "poi-3", itemName: "Wireless Keyboard", code: "ITM-1038", expectedQty: 10 },
      { id: "poi-4", itemName: "Notebook Stand", code: "ITM-1016", expectedQty: 8 },
    ],
  },
];

const initialGoodsReceipts: GoodsReceipt[] = [
  {
    id: "gr-1",
    poNumber: "PO-4107",
    supplierName: "Brighton Electric",
    date: "Nov 26, 2026",
    notes: "Delivery inspected at dock B",
    items: [
      {
        itemName: "LED Desk Lamp",
        code: "ITM-1042",
        expectedQty: 10,
        receivedQty: 8,
        isExtra: false,
      },
      { itemName: "USB-C Hub", code: "ITM-1021", expectedQty: 15, receivedQty: 15, isExtra: false },
      {
        itemName: "HDMI Cable 2M",
        code: "ITM-9901",
        expectedQty: 0,
        receivedQty: 3,
        isExtra: true,
      },
    ],
  },
];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Master Creation and Inventory | SHOBHIT SALES AGENCIES" },
      {
        name: "description",
        content: "A clear, straightforward workspace for ERP master records and inventory.",
      },
      { property: "og:title", content: "Master Creation and Inventory | SHOBHIT SALES AGENCIES" },
      {
        property: "og:description",
        content: "Manage master records and stock in a simple ERP workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ErpApplication,
});

function ErpApplication() {
  const [activeModule, setActiveModule] = useState<Module>("masters");
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>(initialMasterRecords);
  const [inventoryRecords, setInventoryRecords] = useState<InventoryItem[]>(initialInventory);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(initialMovements);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(initialPurchaseOrders);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>(initialGoodsReceipts);
  const [masterCategoryTab, setMasterCategoryTab] = useState<MasterCategory>("Items");
  const [masterSearch, setMasterSearch] = useState("");
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryFilter, setInventoryFilter] = useState<"All" | "Low stock">("All");
  const [masterDialogOpen, setMasterDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [receivingDialogOpen, setReceivingDialogOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string>(initialPurchaseOrders[0]?.id ?? "");
  const [receivingQuantities, setReceivingQuantities] = useState<Record<string, number>>({});
  const [extraItems, setExtraItems] = useState<Array<{ name: string; code: string; qty: number }>>(
    [],
  );
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraCode, setNewExtraCode] = useState("");
  const [newExtraQty, setNewExtraQty] = useState(1);
  const [newMasterCategory, setNewMasterCategory] = useState<MasterCategory>("Items");
  const [newMasterStatus, setNewMasterStatus] = useState<RecordStatus>("Active");
  const [movementDirection, setMovementDirection] = useState<MovementDirection>("Receive");
  const [movementItemId, setMovementItemId] = useState(initialInventory[0]?.id ?? "");
  const [masterDetailPage, setMasterDetailPage] = useState<MasterCategory | null>(null);
  const [editingRecord, setEditingRecord] = useState<MasterRecord | null>(null);
  const [editMasterDialogOpen, setEditMasterDialogOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  async function toggleStatus(id: string, currentStatus: RecordStatus) {
    const newStatus: RecordStatus = currentStatus === "Active" ? "Inactive" : "Active";
    setMasterRecords((records) =>
      records.map((r) => (r.id === id ? { ...r, status: newStatus } : r)),
    );
    try {
      await supabase.from("masters").update({ status: newStatus }).eq("id", id);
    } catch (e) {
      console.warn("Supabase status update error:", e);
    }
  }

  async function deleteMasterRecord(id: string) {
    setMasterRecords((records) => records.filter((r) => r.id !== id));
    try {
      await supabase.from("masters").delete().eq("id", id);
    } catch (e) {
      console.warn("Supabase master delete error:", e);
    }
  }

  async function updateMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingRecord) return;
    const formData = new FormData(event.currentTarget);
    const code = String(formData.get("code") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    const status = String(formData.get("status") ?? "Active") as RecordStatus;
    if (!code || !name) return;

    const updated: MasterRecord = {
      ...editingRecord,
      code,
      name,
      status,
      updatedAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    };

    setMasterRecords((records) => records.map((r) => (r.id === updated.id ? updated : r)));
    try {
      await supabase
        .from("masters")
        .update({
          code: updated.code,
          name: updated.name,
          status: updated.status,
          updated_at: updated.updatedAt,
        })
        .eq("id", updated.id);
    } catch (e) {
      console.warn("Supabase master update error:", e);
    }

    setEditMasterDialogOpen(false);
    setEditingRecord(null);
  }

  useEffect(() => {
    async function loadSupabaseData() {
      try {
        const { data: mastersData, error: mastersError } = await supabase
          .from("masters")
          .select("*");
        if (!mastersError && mastersData && mastersData.length > 0) {
          setMasterRecords(
            mastersData.map((m) => {
              const rec = m as Record<string, unknown>;
              return {
                id: String(rec.id ?? ""),
                code: String(rec.code ?? ""),
                name: String(rec.name ?? ""),
                category: (rec.category as MasterCategory) || "Items",
                updatedAt: String(rec.updated_at || rec.updatedAt || "Today"),
                status: (rec.status as RecordStatus) || "Active",
              };
            }),
          );
        }

        const { data: invData, error: invError } = await supabase.from("inventory").select("*");
        if (!invError && invData && invData.length > 0) {
          setInventoryRecords(
            invData.map((i) => {
              const item = i as Record<string, unknown>;
              return {
                id: String(item.id ?? ""),
                code: String(item.code ?? ""),
                name: String(item.name ?? ""),
                onHand: Number(item.on_hand ?? item.onHand ?? 0),
                reorderAt: Number(item.reorder_at ?? item.reorderAt ?? 5),
                location: String(item.location || "Unassigned"),
              };
            }),
          );
        }

        const { data: movData, error: movError } = await supabase
          .from("stock_movements")
          .select("*");
        if (!movError && movData && movData.length > 0) {
          setStockMovements(
            movData.map((s) => {
              const mov = s as Record<string, unknown>;
              return {
                id: String(mov.id ?? ""),
                itemName: String(mov.item_name || mov.itemName || ""),
                code: String(mov.code ?? ""),
                direction: (mov.direction as MovementDirection) || "Receive",
                quantity: Number(mov.quantity ?? 0),
                reference: String(mov.reference || "—"),
                date: String(mov.date || "Today"),
              };
            }),
          );
        }

        const { data: poData, error: poError } = await supabase.from("purchase_orders").select("*");
        if (!poError && poData && poData.length > 0) {
          setPurchaseOrders(
            poData.map((p) => {
              const po = p as Record<string, unknown>;
              return {
                id: String(po.id ?? ""),
                poNumber: String(po.po_number || po.poNumber || ""),
                supplierName: String(po.supplier_name || po.supplierName || ""),
                date: String(po.date || "Today"),
                status: (po.status as "Pending" | "Received" | "Partial") || "Pending",
                items: (po.items as POItem[]) || [],
              };
            }),
          );
        }

        const { data: grData, error: grError } = await supabase.from("goods_receipts").select("*");
        if (!grError && grData && grData.length > 0) {
          setGoodsReceipts(
            grData.map((g) => {
              const gr = g as Record<string, unknown>;
              return {
                id: String(gr.id ?? ""),
                poNumber: String(gr.po_number || gr.poNumber || ""),
                supplierName: String(gr.supplier_name || gr.supplierName || ""),
                date: String(gr.date || "Today"),
                items: (gr.items as ReceivedItemDetail[]) || [],
                notes: String(gr.notes || ""),
              };
            }),
          );
        }
      } catch (err) {
        console.warn("Supabase load fallback:", err);
      }
    }
    loadSupabaseData();
  }, []);

  const filteredMasters = masterRecords.filter((record) => {
    const matchesCategory = record.category === masterCategoryTab;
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

  async function addMasterRecord(event: FormEvent<HTMLFormElement>) {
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
      updatedAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      status: newMasterStatus,
    };

    setMasterRecords((records) => [newRecord, ...records]);
    if (newRecord.category === "Items") {
      const newInvItem: InventoryItem = {
        id: newRecord.id,
        code,
        name,
        onHand: 0,
        reorderAt: 5,
        location: "Unassigned",
      };
      setInventoryRecords((records) => [newInvItem, ...records]);
      try {
        await supabase.from("inventory").insert({
          id: newInvItem.id,
          code: newInvItem.code,
          name: newInvItem.name,
          on_hand: newInvItem.onHand,
          reorder_at: newInvItem.reorderAt,
          location: newInvItem.location,
        });
      } catch (e) {
        console.warn("Supabase inventory insert error:", e);
      }
    }

    try {
      await supabase.from("masters").insert({
        id: newRecord.id,
        code: newRecord.code,
        name: newRecord.name,
        category: newRecord.category,
        updated_at: newRecord.updatedAt,
        status: newRecord.status,
      });
    } catch (e) {
      console.warn("Supabase masters insert error:", e);
    }

    setMasterCategoryTab(newRecord.category);
    setMasterSearch("");
    setMasterDialogOpen(false);
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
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
    const newOnHand = item.onHand + change;
    setInventoryRecords((records) =>
      records.map((record) => (record.id === item.id ? { ...record, onHand: newOnHand } : record)),
    );
    setStockMovements((movements) => [movement, ...movements]);

    try {
      await supabase.from("stock_movements").insert({
        id: movement.id,
        item_name: movement.itemName,
        code: movement.code,
        direction: movement.direction,
        quantity: movement.quantity,
        reference: movement.reference,
        date: movement.date,
      });
      await supabase.from("inventory").update({ on_hand: newOnHand }).eq("id", item.id);
    } catch (e) {
      console.warn("Supabase movement error:", e);
    }

    setMovementDialogOpen(false);
  }

  async function handleReceivePO(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const po = purchaseOrders.find((p) => p.id === selectedPoId);
    if (!po) return;

    const receiptItems: ReceivedItemDetail[] = po.items.map((item) => ({
      itemName: item.itemName,
      code: item.code,
      expectedQty: item.expectedQty,
      receivedQty: receivingQuantities[item.id] ?? item.expectedQty,
      isExtra: false,
    }));

    extraItems.forEach((extra) => {
      if (extra.name.trim() && extra.qty > 0) {
        receiptItems.push({
          itemName: extra.name.trim(),
          code: extra.code.trim() || "EXT-001",
          expectedQty: 0,
          receivedQty: extra.qty,
          isExtra: true,
        });
      }
    });

    const newReceipt: GoodsReceipt = {
      id: globalThis.crypto.randomUUID(),
      poNumber: po.poNumber,
      supplierName: po.supplierName,
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      items: receiptItems,
      notes: "Received via ERP Purchase Receiving module",
    };

    setGoodsReceipts((prev) => [newReceipt, ...prev]);
    setPurchaseOrders((prev) =>
      prev.map((p) => (p.id === po.id ? { ...p, status: "Received" } : p)),
    );

    receiptItems.forEach((ri) => {
      setInventoryRecords((inv) => {
        const existing = inv.find(
          (i) => i.code === ri.code || i.name.toLowerCase() === ri.itemName.toLowerCase(),
        );
        if (existing) {
          return inv.map((i) =>
            i.id === existing.id ? { ...i, onHand: i.onHand + ri.receivedQty } : i,
          );
        } else {
          return [
            {
              id: globalThis.crypto.randomUUID(),
              code: ri.code,
              name: ri.itemName,
              onHand: ri.receivedQty,
              reorderAt: 5,
              location: "Receiving Bay",
            },
            ...inv,
          ];
        }
      });
    });

    try {
      await supabase.from("goods_receipts").insert({
        id: newReceipt.id,
        po_number: newReceipt.poNumber,
        supplier_name: newReceipt.supplierName,
        date: newReceipt.date,
        items: newReceipt.items,
        notes: newReceipt.notes,
      });
      await supabase.from("purchase_orders").update({ status: "Received" }).eq("id", po.id);
    } catch (e) {
      console.warn("Supabase receiving persist warning:", e);
    }

    setReceivingDialogOpen(false);
    setExtraItems([]);
  }

  const totalUnits = inventoryRecords.reduce((total, item) => total + item.onHand, 0);
  const lowStockCount = inventoryRecords.filter((item) => item.onHand <= item.reorderAt).length;

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-background text-foreground">
      {/* Mobile Top Header with Responsive Slide Menu */}
      <div className="flex lg:hidden items-center justify-between border-b border-border bg-card px-4 py-3 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
            <Boxes aria-hidden="true" className="size-4" />
          </div>
          <div>
            <p className="text-xs font-semibold leading-tight">SHOBHIT SALES AGENCIES</p>
            <p className="text-[10px] text-muted-foreground">ERP Workspace</p>
          </div>
        </div>
        <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9"
              aria-label="Open navigation menu"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 bg-sidebar p-6 flex flex-col">
            <div className="flex items-center gap-3 px-1 mb-6">
              <div className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
                <Boxes aria-hidden="true" className="size-5" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-5">SHOBHIT SALES AGENCIES</p>
                <p className="mt-1 text-xs text-muted-foreground">Business workspace</p>
              </div>
            </div>
            <p className="mb-2 px-2 text-xs font-medium text-muted-foreground">WORKSPACE</p>
            <nav aria-label="Mobile navigation modules" className="grid grid-cols-1 gap-2">
              {navigation.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant={isActive ? "default" : "ghost"}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className="h-12 justify-start gap-3 px-3 text-sm"
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {item.label}
                  </Button>
                );
              })}
            </nav>
            <div className="mt-auto border-t border-sidebar-border px-2 pt-4 text-xs text-muted-foreground">
              Sample workspace
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-sidebar-border bg-sidebar px-5 py-6 sticky top-0 h-screen overflow-y-auto flex-col">
        <div className="flex items-center gap-3 px-1">
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
            <Boxes aria-hidden="true" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-5">SHOBHIT SALES AGENCIES</p>
            <p className="mt-1 text-xs text-muted-foreground">Business workspace</p>
          </div>
        </div>

        <p className="mb-2 mt-7 px-2 text-xs font-medium text-muted-foreground">WORKSPACE</p>
        <nav aria-label="Main modules" className="mt-2 grid grid-cols-1 gap-2">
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
                className="h-12 justify-start gap-3 px-3 text-sm sm:text-base cursor-pointer"
              >
                <Icon aria-hidden="true" className="size-5" />
                {item.label}
              </Button>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-sidebar-border px-2 pt-4 text-xs text-muted-foreground">
          Sample workspace
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-8 sm:px-10 sm:py-10">
          {activeModule === "masters" ? (
            masterDetailPage === null ? (
              <>
                <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      Workspace / Master Creation
                    </p>
                    <h1 className="mt-2 text-3xl font-semibold leading-tight">
                      Master Creation Dashboard
                    </h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Manage and inspect all ERP master records and lookup catalogs
                    </p>
                  </div>
                </header>

                <section className="py-6">
                  <h2 className="text-sm font-semibold text-muted-foreground mb-3">
                    MODULE DIRECTORIES
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {(
                      ["Items", "Customers", "Suppliers", "UoM", "Category"] as MasterCategory[]
                    ).map((category) => {
                      const count = masterRecords.filter((r) => r.category === category).length;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => {
                            setMasterCategoryTab(category);
                            setMasterDetailPage(category);
                            setMasterSearch("");
                          }}
                          className="flex items-center justify-between rounded-lg border border-border bg-card p-3.5 text-left transition-all hover:border-primary/50 hover:bg-muted/40 shadow-2xs group cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                              {category === "Items" ? (
                                <Boxes className="size-4" />
                              ) : category === "Customers" ? (
                                <Users className="size-4" />
                              ) : category === "Suppliers" ? (
                                <Truck className="size-4" />
                              ) : category === "UoM" ? (
                                <Scale className="size-4" />
                              ) : (
                                <Layers className="size-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
                                {category === "UoM" ? "Unit of Meas." : category}
                              </p>
                              <p className="text-base font-bold leading-tight mt-0.5">
                                {count}{" "}
                                <span className="text-xs font-normal text-muted-foreground">
                                  recs
                                </span>
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="size-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="pt-2">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h2 className="text-xl font-semibold">{masterCategoryTab} Directory</h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Showing all registered {masterCategoryTab.toLowerCase()} records
                      </p>
                    </div>
                    <div className="relative w-full lg:max-w-sm">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        aria-label="Search master records"
                        placeholder={`Search ${masterCategoryTab.toLowerCase()} by code or name`}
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
                              <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-medium text-muted-foreground sm:px-5">
                                {record.code}
                              </td>
                              <td className="px-4 py-4 font-medium sm:px-5">{record.name}</td>
                              <td className="px-4 py-4 text-muted-foreground sm:px-5">
                                {record.category}
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-muted-foreground sm:px-5">
                                {record.updatedAt}
                              </td>
                              <td className="px-4 py-4 sm:px-5">
                                <StatusPill status={record.status} />
                              </td>
                            </tr>
                          ))}
                          {filteredMasters.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className="px-5 py-12 text-center text-sm text-muted-foreground"
                              >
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
                              <p className="mt-1 font-mono text-xs text-muted-foreground">
                                {record.code}
                              </p>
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
                        <p className="px-5 py-12 text-center text-sm text-muted-foreground">
                          No records found.
                        </p>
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
                    <div className="flex items-center gap-2 mb-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setMasterDetailPage(null)}
                        className="h-8 px-2 text-muted-foreground hover:text-foreground"
                      >
                        ← Back to Dashboard
                      </Button>
                    </div>
                    <h1 className="text-3xl font-semibold leading-tight">
                      {masterDetailPage} Management
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Full directory, status management, edit, and delete options for{" "}
                      {masterDetailPage.toLowerCase()}
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      setNewMasterCategory(masterDetailPage);
                      setNewMasterStatus("Active");
                      setMasterDialogOpen(true);
                    }}
                    className="h-11 w-full sm:w-auto"
                  >
                    <Plus aria-hidden="true" />
                    Add{" "}
                    {masterDetailPage === "UoM"
                      ? "Unit of Meas."
                      : masterDetailPage === "Category"
                        ? "Category"
                        : masterDetailPage.slice(0, -1)}
                  </Button>
                </header>

                <section className="pt-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h2 className="text-xl font-semibold">{masterDetailPage} Directory</h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Manage all {masterDetailPage.toLowerCase()} records with interactive status
                        toggles
                      </p>
                    </div>
                    <div className="relative w-full lg:max-w-sm">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        aria-label={`Search ${masterDetailPage}`}
                        placeholder={`Search ${masterDetailPage.toLowerCase()} by code or name`}
                        value={masterSearch}
                        onChange={(event) => setMasterSearch(event.target.value)}
                        className="h-10 pl-9"
                      />
                    </div>
                  </div>

                  <div className="mt-5 overflow-hidden rounded-md border border-border bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                        <thead className="bg-muted/70 text-xs font-medium text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3.5 sm:px-5">Code</th>
                            <th className="px-4 py-3.5 sm:px-5">Name</th>
                            <th className="px-4 py-3.5 sm:px-5">Last updated</th>
                            <th className="px-4 py-3.5 sm:px-5">Status (Click to Toggle)</th>
                            <th className="px-4 py-3.5 sm:px-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {filteredMasters.map((record) => (
                            <tr key={record.id} className="transition-colors hover:bg-muted/40">
                              <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-medium text-muted-foreground sm:px-5">
                                {record.code}
                              </td>
                              <td className="px-4 py-4 font-medium sm:px-5">{record.name}</td>
                              <td className="whitespace-nowrap px-4 py-4 text-muted-foreground sm:px-5">
                                {record.updatedAt}
                              </td>
                              <td className="px-4 py-4 sm:px-5">
                                <button
                                  type="button"
                                  onClick={() => toggleStatus(record.id, record.status)}
                                  title="Click to toggle status"
                                  className="cursor-pointer inline-flex items-center"
                                >
                                  <StatusPill status={record.status} />
                                </button>
                              </td>
                              <td className="px-4 py-4 sm:px-5 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setEditingRecord(record);
                                      setEditMasterDialogOpen(true);
                                    }}
                                    className="h-8 px-2.5 text-xs gap-1"
                                  >
                                    <Pencil className="size-3.5" /> Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => deleteMasterRecord(record.id)}
                                    className="h-8 px-2.5 text-xs gap-1 text-destructive hover:text-destructive"
                                  >
                                    <Trash2 className="size-3.5" /> Delete
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {filteredMasters.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className="px-5 py-12 text-center text-sm text-muted-foreground"
                              >
                                No records found in {masterDetailPage}.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
                      Showing {filteredMasters.length} of{" "}
                      {masterRecords.filter((r) => r.category === masterDetailPage).length} records
                    </div>
                  </div>
                </section>
              </>
            )
          ) : activeModule === "inventory" ? (
            <>
              <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Workspace / Inventory</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight">Inventory</h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Current stock and recent movements
                  </p>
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

              <section
                aria-label="Inventory totals"
                className="grid gap-3 border-b border-border py-5 sm:grid-cols-3 sm:gap-8"
              >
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
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    />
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
                              <p className="mt-1 font-mono text-xs text-muted-foreground">
                                {item.code}
                              </p>
                            </td>
                            <td className="px-4 py-4 font-semibold tabular-nums sm:px-5">
                              {item.onHand}
                            </td>
                            <td className="px-4 py-4 text-muted-foreground tabular-nums sm:px-5">
                              {item.reorderAt} units
                            </td>
                            <td className="px-4 py-4 text-muted-foreground sm:px-5">
                              {item.location}
                            </td>
                            <td className="px-4 py-4 sm:px-5">
                              <StockStatus inStock={item.onHand > item.reorderAt} />
                            </td>
                          </tr>
                        ))}
                        {filteredInventory.length === 0 && (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-5 py-12 text-center text-sm text-muted-foreground"
                            >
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
                            <p className="mt-1 font-mono text-xs text-muted-foreground">
                              {item.code}
                            </p>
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
                            <p className="mt-1 text-muted-foreground tabular-nums">
                              {item.reorderAt} units
                            </p>
                          </div>
                          <div className="col-span-2">
                            <p className="text-xs text-muted-foreground">Location</p>
                            <p className="mt-1 break-words text-muted-foreground">
                              {item.location}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                    {filteredInventory.length === 0 && (
                      <p className="px-5 py-12 text-center text-sm text-muted-foreground">
                        No inventory items found.
                      </p>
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
                  <span className="text-xs text-muted-foreground">
                    {stockMovements.length} total
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {stockMovements.slice(0, 5).map((movement) => (
                    <div
                      key={movement.id}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
                    >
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
                          <p className="mt-1 text-xs text-muted-foreground">
                            {movement.reference} · {movement.date}
                          </p>
                        </div>
                      </div>
                      <p
                        className={`shrink-0 text-sm font-semibold tabular-nums ${movement.direction === "Receive" ? "text-success" : "text-foreground"}`}
                      >
                        {movement.direction === "Receive" ? "+" : "−"}
                        {movement.quantity} units
                      </p>
                    </div>
                  ))}
                  {stockMovements.length === 0 && (
                    <p className="py-8 text-sm text-muted-foreground">No stock movements yet.</p>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              <header className="flex flex-col justify-between gap-5 border-b border-border pb-6 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    Workspace / Purchase Receiving
                  </p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight">
                    Purchase Receiving & Inspection
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Inspect incoming goods against POs, record actuals, and log discrepancies
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    setSelectedPoId(purchaseOrders[0]?.id ?? "");
                    setReceivingQuantities({});
                    setExtraItems([]);
                    setReceivingDialogOpen(true);
                  }}
                  className="h-11 w-full sm:w-auto"
                >
                  <ClipboardCheck aria-hidden="true" />
                  Receive shipment
                </Button>
              </header>

              <section
                aria-label="Receiving metrics"
                className="grid gap-3 border-b border-border py-5 sm:grid-cols-3 sm:gap-8"
              >
                <Metric
                  label="Pending POs"
                  value={purchaseOrders.filter((p) => p.status === "Pending").length}
                />
                <Metric label="Received shipments" value={goodsReceipts.length} />
                <Metric
                  label="Discrepancies flagged"
                  value={goodsReceipts.reduce(
                    (acc, g) =>
                      acc +
                      g.items.filter((i) => i.receivedQty !== i.expectedQty || i.isExtra).length,
                    0,
                  )}
                  warning
                />
              </section>

              <div className="mt-8 space-y-10">
                <section>
                  <h2 className="text-lg font-semibold">Active Purchase Orders</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    Review expected items and suppliers prior to dock receiving
                  </p>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {purchaseOrders.map((po) => (
                      <div key={po.id} className="rounded-lg border border-border bg-card p-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-mono text-xs font-semibold text-primary">
                              {po.poNumber}
                            </span>
                            <h3 className="text-base font-semibold mt-1">{po.supplierName}</h3>
                          </div>
                          <span
                            className={`inline-flex items-center rounded px-2.5 py-1 text-xs font-medium ${po.status === "Received" ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}`}
                          >
                            {po.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">Ordered on {po.date}</p>
                        <div className="mt-4 border-t border-border pt-3">
                          <p className="text-xs font-medium text-muted-foreground mb-2">
                            Expected Items:
                          </p>
                          <ul className="space-y-1.5 text-xs">
                            {po.items.map((item) => (
                              <li
                                key={item.id}
                                className="flex justify-between items-center text-xs"
                              >
                                <span className="font-medium">
                                  {item.itemName} ({item.code})
                                </span>
                                <span className="font-mono bg-muted px-2 py-0.5 rounded">
                                  {item.expectedQty} units
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">
                        Received Shipments & Discrepancy Report
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Itemized comparison of expected vs actual quantities, plus unexpected items
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 space-y-6">
                    {goodsReceipts.map((gr) => {
                      const discrepancies = gr.items.filter(
                        (i) => i.receivedQty !== i.expectedQty || i.isExtra,
                      );
                      return (
                        <div
                          key={gr.id}
                          className="rounded-lg border border-border bg-card p-6 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                            <div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono text-sm font-semibold">
                                  {gr.poNumber}
                                </span>
                                <span className="text-sm font-medium">· {gr.supplierName}</span>
                              </div>
                              <p className="text-xs text-muted-foreground mt-1">
                                Received on {gr.date} — {gr.notes}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded text-xs font-medium ${discrepancies.length > 0 ? "bg-warning/10 text-warning" : "bg-success/10 text-success"}`}
                            >
                              {discrepancies.length > 0
                                ? `${discrepancies.length} Discrepancy/ies logged`
                                : "Fully Matched"}
                            </span>
                          </div>

                          <div className="mt-4 overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-muted/60 text-muted-foreground">
                                <tr>
                                  <th className="px-3 py-2.5">Item Name / Code</th>
                                  <th className="px-3 py-2.5">Expected Qty</th>
                                  <th className="px-3 py-2.5">Received Qty</th>
                                  <th className="px-3 py-2.5">Inspection Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {gr.items.map((item, idx) => {
                                  const diff = item.receivedQty - item.expectedQty;
                                  let statusBadge = (
                                    <span className="text-success font-medium">Matched</span>
                                  );
                                  if (item.isExtra) {
                                    statusBadge = (
                                      <span className="text-warning font-medium">
                                        Unexpected Item (Not on PO)
                                      </span>
                                    );
                                  } else if (diff < 0) {
                                    statusBadge = (
                                      <span className="text-destructive font-medium">
                                        Shortage ({diff})
                                      </span>
                                    );
                                  } else if (diff > 0) {
                                    statusBadge = (
                                      <span className="text-warning font-medium">
                                        Excess (+{diff})
                                      </span>
                                    );
                                  }
                                  return (
                                    <tr key={idx} className="hover:bg-muted/30">
                                      <td className="px-3 py-3 font-medium">
                                        {item.itemName}{" "}
                                        <span className="font-mono text-muted-foreground">
                                          ({item.code})
                                        </span>
                                      </td>
                                      <td className="px-3 py-3 font-mono">{item.expectedQty}</td>
                                      <td className="px-3 py-3 font-mono font-semibold">
                                        {item.receivedQty}
                                      </td>
                                      <td className="px-3 py-3">{statusBadge}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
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
              <Select
                value={newMasterCategory}
                onValueChange={(value) => setNewMasterCategory(value as MasterCategory)}
              >
                <SelectTrigger id="master-category" aria-label="Record type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {masterCategories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Code" htmlFor="master-code">
                <Input id="master-code" name="code" placeholder="ITM-1043" required />
              </FormField>
              <FormField label="Status" htmlFor="master-status">
                <Select
                  value={newMasterStatus}
                  onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                >
                  <SelectTrigger id="master-status" aria-label="Record status">
                    <SelectValue />
                  </SelectTrigger>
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
              <Button type="button" variant="outline" onClick={() => setMasterDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Plus aria-hidden="true" />
                Save record
              </Button>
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
                <SelectTrigger id="movement-item" aria-label="Inventory item">
                  <SelectValue placeholder="Choose an item" />
                </SelectTrigger>
                <SelectContent>
                  {inventoryRecords.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} · {item.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Movement" htmlFor="movement-direction">
                <Select
                  value={movementDirection}
                  onValueChange={(value) => setMovementDirection(value as MovementDirection)}
                >
                  <SelectTrigger id="movement-direction" aria-label="Movement type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Receive">Receive stock</SelectItem>
                    <SelectItem value="Issue">Issue stock</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Quantity" htmlFor="movement-quantity">
                <Input
                  id="movement-quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="0"
                  required
                />
              </FormField>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Date" htmlFor="movement-date">
                <Input
                  id="movement-date"
                  name="date"
                  type="date"
                  defaultValue="2026-11-28"
                  required
                />
              </FormField>
              <FormField label="Reference" htmlFor="movement-reference">
                <Input id="movement-reference" name="reference" placeholder="Optional" />
              </FormField>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMovementDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Check aria-hidden="true" />
                Save movement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={receivingDialogOpen} onOpenChange={setReceivingDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Receive Purchase Order Shipment</DialogTitle>
            <DialogDescription>
              Select a PO, enter actual received quantities, and record any unexpected items.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReceivePO} className="space-y-5">
            <FormField label="Select Purchase Order" htmlFor="po-select">
              <Select value={selectedPoId} onValueChange={setSelectedPoId}>
                <SelectTrigger id="po-select">
                  <SelectValue placeholder="Select PO" />
                </SelectTrigger>
                <SelectContent>
                  {purchaseOrders.map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.poNumber} — {po.supplierName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            {selectedPoId && (
              <div className="space-y-3 border-t border-border pt-4">
                <h4 className="text-sm font-semibold">PO Line Items</h4>
                <div className="space-y-3">
                  {purchaseOrders
                    .find((p) => p.id === selectedPoId)
                    ?.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-4 rounded bg-muted/50 p-3"
                      >
                        <div>
                          <p className="text-sm font-medium">{item.itemName}</p>
                          <p className="text-xs font-mono text-muted-foreground">
                            Expected: {item.expectedQty} units · {item.code}
                          </p>
                        </div>
                        <div className="w-32">
                          <Input
                            type="number"
                            min="0"
                            defaultValue={item.expectedQty}
                            onChange={(e) =>
                              setReceivingQuantities((q) => ({
                                ...q,
                                [item.id]: Number(e.target.value),
                              }))
                            }
                            aria-label={`Received quantity for ${item.itemName}`}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Extra / Unexpected Items (Not on PO)</h4>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (newExtraName.trim()) {
                      setExtraItems((prev) => [
                        ...prev,
                        {
                          name: newExtraName,
                          code: newExtraCode || "EXT-001",
                          qty: newExtraQty,
                        },
                      ]);
                      setNewExtraName("");
                      setNewExtraCode("");
                      setNewExtraQty(1);
                    }
                  }}
                >
                  <Plus aria-hidden="true" /> Add unlisted item
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input
                  placeholder="Item name"
                  value={newExtraName}
                  onChange={(e) => setNewExtraName(e.target.value)}
                />
                <Input
                  placeholder="Code (e.g. ITM-99)"
                  value={newExtraCode}
                  onChange={(e) => setNewExtraCode(e.target.value)}
                />
                <Input
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={newExtraQty}
                  onChange={(e) => setNewExtraQty(Number(e.target.value))}
                />
              </div>
              {extraItems.length > 0 && (
                <ul className="space-y-1 pt-2">
                  {extraItems.map((ex, idx) => (
                    <li
                      key={idx}
                      className="flex justify-between items-center text-xs bg-warning/10 p-2 rounded"
                    >
                      <span>
                        {ex.name} ({ex.code}) — {ex.qty} units
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExtraItems(extraItems.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setReceivingDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Check aria-hidden="true" /> Save Goods Receipt
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editMasterDialogOpen} onOpenChange={setEditMasterDialogOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Edit master record</DialogTitle>
            <DialogDescription>Update code, name or status.</DialogDescription>
          </DialogHeader>
          {editingRecord && (
            <form onSubmit={updateMasterRecord} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Code" htmlFor="edit-master-code">
                  <Input
                    id="edit-master-code"
                    name="code"
                    defaultValue={editingRecord.code}
                    required
                  />
                </FormField>
                <FormField label="Status" htmlFor="edit-master-status">
                  <Select name="status" defaultValue={editingRecord.status}>
                    <SelectTrigger id="edit-master-status" aria-label="Record status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="Inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              </div>
              <FormField label="Name" htmlFor="edit-master-name">
                <Input
                  id="edit-master-name"
                  name="name"
                  defaultValue={editingRecord.name}
                  required
                />
              </FormField>
              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditMasterDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit">
                  <Check aria-hidden="true" /> Save Changes
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({
  label,
  value,
  warning = false,
}: {
  label: string;
  value: number;
  warning?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 sm:block">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={`text-xl font-semibold tabular-nums sm:mt-1 ${warning ? "text-warning" : "text-foreground"}`}
      >
        {value}
      </p>
    </div>
  );
}

function StatusPill({ status }: { status: RecordStatus }) {
  return (
    <span
      className={
        status === "Active"
          ? "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-success bg-success/10"
          : "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-muted-foreground bg-muted"
      }
    >
      <span
        className={`size-1.5 rounded-full ${status === "Active" ? "bg-success" : "bg-muted-foreground"}`}
      />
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

function FormField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
