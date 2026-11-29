import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Check,
  CircleAlert,
  ClipboardCheck,
  Copy,
  Database,
  Plus,
  RefreshCw,
  Search,
  Users,
  Truck,
  Scale,
  Layers,
  ChevronRight,
  Pencil,
  Menu,
} from "lucide-react";
import { useState, useEffect, useCallback, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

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
type Module = "masters" | "inventory" | "receiving";
type MovementDirection = "Receive" | "Issue";

type MasterRecord = {
  id: string;
  code: string;
  name: string;
  size?: string | undefined;
  category: MasterCategory;
  itemCategory?: string | undefined;
  uom?: string | undefined;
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

const connectedSupabaseUrl = String(import.meta.env["VITE_SUPABASE_URL"] ?? "")
  .trim()
  .replace(/\/+$/, "");
const connectedSupabaseKey = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "").trim();
const isSupabaseConfigured =
  /^https?:\/\/.+/.test(connectedSupabaseUrl) &&
  connectedSupabaseKey.length > 0 &&
  !connectedSupabaseKey.includes("MOCK_");
const connectedProjectRef = (() => {
  const match = connectedSupabaseUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co$/i);
  return match?.[1] ?? String(import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "").trim();
})();
const supabaseSqlEditorUrl = connectedProjectRef
  ? `https://supabase.com/dashboard/project/${connectedProjectRef}/sql/new`
  : null;

const SUPABASE_SETUP_SQL = `create extension if not exists pgcrypto;

create table if not exists public.masters (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  size text,
  category text not null,
  item_category text,
  uom text,
  updated_at text not null,
  status text not null default 'Active'
);

alter table public.masters add column if not exists size text;
alter table public.masters add column if not exists item_category text;
alter table public.masters add column if not exists uom text;

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  on_hand integer not null default 0,
  reorder_at integer not null default 5,
  location text not null default 'Unassigned'
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_name text not null,
  code text not null,
  direction text not null,
  quantity integer not null,
  reference text not null default '—',
  date text not null
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null,
  supplier_name text not null,
  date text not null,
  status text not null default 'Pending',
  items jsonb not null default '[]'::jsonb
);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  po_number text not null,
  supplier_name text not null,
  date text not null,
  items jsonb not null default '[]'::jsonb,
  notes text not null default ''
);

create index if not exists idx_masters_category_status on public.masters (category, status);
create index if not exists idx_masters_code on public.masters (code);
create index if not exists idx_inventory_code on public.inventory (code);
create index if not exists idx_stock_movements_code on public.stock_movements (code);
create index if not exists idx_purchase_orders_po_number on public.purchase_orders (po_number);
create index if not exists idx_goods_receipts_po_number on public.goods_receipts (po_number);

alter table public.masters enable row level security;
alter table public.inventory enable row level security;
alter table public.stock_movements enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.goods_receipts enable row level security;

grant usage on schema public to anon, authenticated;
grant all on table public.masters to anon, authenticated;
grant all on table public.inventory to anon, authenticated;
grant all on table public.stock_movements to anon, authenticated;
grant all on table public.purchase_orders to anon, authenticated;
grant all on table public.goods_receipts to anon, authenticated;

drop policy if exists "Allow public read/write on masters" on public.masters;
create policy "Allow public read/write on masters" on public.masters
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on inventory" on public.inventory;
create policy "Allow public read/write on inventory" on public.inventory
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on stock_movements" on public.stock_movements;
create policy "Allow public read/write on stock_movements" on public.stock_movements
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on purchase_orders" on public.purchase_orders;
create policy "Allow public read/write on purchase_orders" on public.purchase_orders
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow public read/write on goods_receipts" on public.goods_receipts;
create policy "Allow public read/write on goods_receipts" on public.goods_receipts
  for all to anon, authenticated using (true) with check (true);

notify pgrst, 'reload schema';`;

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
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>([]);
  const [inventoryRecords, setInventoryRecords] = useState<InventoryItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [masterCategoryTab, setMasterCategoryTab] = useState<MasterCategory>("Items");
  const [masterStatusFilter, setMasterStatusFilter] = useState<"All" | RecordStatus | "Base Units">(
    "All",
  );
  const [uomCreateMode, setUomCreateMode] = useState<"converter" | "base-unit">("converter");
  const [masterSearch, setMasterSearch] = useState("");
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryFilter, setInventoryFilter] = useState<"All" | "Low stock">("All");
  const [masterDialogOpen, setMasterDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [receivingDialogOpen, setReceivingDialogOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string>("");
  const [receivingQuantities, setReceivingQuantities] = useState<Record<string, number>>({});
  const [extraItems, setExtraItems] = useState<Array<{ name: string; code: string; qty: number }>>(
    [],
  );
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraCode, setNewExtraCode] = useState("");
  const [newExtraQty, setNewExtraQty] = useState(1);
  const [newMasterCategory, setNewMasterCategory] = useState<MasterCategory>("Items");
  const [newMasterStatus, setNewMasterStatus] = useState<RecordStatus>("Active");
  const [newMasterCode, setNewMasterCode] = useState("");
  const [newMasterName, setNewMasterName] = useState("");
  const [newMasterSize, setNewMasterSize] = useState("");
  const [newMasterItemCategory, setNewMasterItemCategory] = useState("");
  const [newMasterUom, setNewMasterUom] = useState("");
  const [newMasterUomBaseQty, setNewMasterUomBaseQty] = useState("1");
  const [newMasterUomConvQty, setNewMasterUomConvQty] = useState("10");
  const [editMasterUomBaseQty, setEditMasterUomBaseQty] = useState("1");
  const [editMasterUomConvQty, setEditMasterUomConvQty] = useState("10");
  const [createFeedback, setCreateFeedback] = useState<string | null>(null);
  const [isSavingMaster, setIsSavingMaster] = useState(false);
  const [movementDirection, setMovementDirection] = useState<MovementDirection>("Receive");
  const [movementItemId, setMovementItemId] = useState("");
  const [masterDetailPage, setMasterDetailPage] = useState<MasterCategory | null>(null);
  const [editingRecord, setEditingRecord] = useState<MasterRecord | null>(null);
  const [editMasterCode, setEditMasterCode] = useState("");
  const [editMasterName, setEditMasterName] = useState("");
  const [editMasterStatus, setEditMasterStatus] = useState<RecordStatus>("Active");
  const [editMasterSize, setEditMasterSize] = useState("");
  const [editMasterItemCategory, setEditMasterItemCategory] = useState("");
  const [editMasterUom, setEditMasterUom] = useState("");
  const [isUpdatingMaster, setIsUpdatingMaster] = useState(false);
  const [isSavingMovement, setIsSavingMovement] = useState(false);
  const [isSavingReceipt, setIsSavingReceipt] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [copiedSetupSql, setCopiedSetupSql] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [masterCreatePageOpen, setMasterCreatePageOpen] = useState(false);
  const [masterEditPageOpen, setMasterEditPageOpen] = useState(false);

  const activeCategoryRecords = masterRecords.filter(
    (r) => r.category === "Category" && r.status === "Active",
  );
  const categoryMasterOptions =
    activeCategoryRecords.length > 0
      ? activeCategoryRecords
      : masterRecords.filter((r) => r.category === "Category");

  function isUomConverter(record: MasterRecord): boolean {
    if (record.category !== "UoM") return false;
    return Boolean(
      (record.uom && record.uom.includes("=")) || (record.size && record.itemCategory),
    );
  }

  const activeUomRecords = masterRecords.filter(
    (r) => r.category === "UoM" && r.status === "Active",
  );
  const uomMasterOptions =
    activeUomRecords.length > 0
      ? activeUomRecords
      : masterRecords.filter((r) => r.category === "UoM");
  const uomBaseUnitRecords = masterRecords.filter(
    (r) => r.category === "UoM" && !isUomConverter(r),
  );
  const activeUomBaseUnits = uomBaseUnitRecords.filter((r) => r.status === "Active");
  const uomBaseUnitOptions =
    activeUomBaseUnits.length > 0 ? activeUomBaseUnits : uomBaseUnitRecords;

  function resetCreateMasterForm(targetCategory?: MasterCategory) {
    if (targetCategory) {
      setNewMasterCategory(targetCategory);
    }
    setNewMasterCode("");
    setNewMasterName("");
    setNewMasterSize("");
    setNewMasterItemCategory("");
    setNewMasterUom("");
    setNewMasterUomBaseQty("1");
    setNewMasterUomConvQty("10");
    setNewMasterStatus("Active");
  }

  function openEditMasterPage(record: MasterRecord) {
    setEditingRecord(record);
    setEditMasterCode(record.code);
    setEditMasterName(record.name);
    setEditMasterStatus(record.status);
    setEditMasterSize(record.size ?? "");
    setEditMasterItemCategory(record.itemCategory ?? "");
    setEditMasterUom(record.uom ?? "");
    if (record.category === "UoM" && record.uom) {
      const match = record.uom.match(/^(\d+(?:\.\d+)?)\s*.*?\s*=\s*(\d+(?:\.\d+)?)\s*.*$/);
      if (match) {
        setEditMasterUomBaseQty(match[1] ?? "1");
        setEditMasterUomConvQty(match[2] ?? "10");
      } else {
        setEditMasterUomBaseQty("1");
        setEditMasterUomConvQty("10");
      }
    } else {
      setEditMasterUomBaseQty("1");
      setEditMasterUomConvQty("10");
    }
    setMasterCreatePageOpen(false);
    setMasterEditPageOpen(true);
  }

  function closeEditMasterPage() {
    setMasterEditPageOpen(false);
    setEditingRecord(null);
  }

  function mapMasterRow(rec: Record<string, unknown>): MasterRecord {
    const itemCategoryRaw = rec["item_category"] ?? rec["itemCategory"];
    const uomRaw = rec["uom"];
    const sizeRaw = rec["size"];
    return {
      id: String(rec["id"] ?? ""),
      code: String(rec["code"] ?? ""),
      name: String(rec["name"] ?? ""),
      size: sizeRaw ? String(sizeRaw) : undefined,
      category: (rec["category"] as MasterCategory) || "Items",
      itemCategory: itemCategoryRaw ? String(itemCategoryRaw) : undefined,
      uom: uomRaw ? String(uomRaw) : undefined,
      updatedAt: String(rec["updated_at"] || rec["updatedAt"] || "Today"),
      status: (rec["status"] as RecordStatus) || "Active",
    };
  }

  function isMissingOptionalColumnError(
    error: { code?: string; message?: string } | null,
  ): boolean {
    if (!error) return false;
    const msg = (error.message ?? "").toLowerCase();
    return (
      error.code === "PGRST204" ||
      msg.includes("could not find the") ||
      (msg.includes("column") &&
        (msg.includes("size") || msg.includes("item_category") || msg.includes("uom")))
    );
  }

  function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    const msg = (error.message ?? "").toLowerCase();
    return (
      error.code === "PGRST205" || msg.includes("schema cache") || msg.includes("does not exist")
    );
  }

  function formatWriteError(tableName: string, error: { code?: string; message?: string }): string {
    if (isMissingTableError(error)) {
      setMissingTables((prev) => (prev.includes(tableName) ? prev : [...prev, tableName]));
      return `Table "public.${tableName}" is not created in Supabase yet. Run the Setup SQL in Supabase SQL Editor and click Re-check.`;
    }
    const msg = (error.message ?? "").toLowerCase();
    if (msg.includes("invalid api key") || msg.includes("jwt") || error.code === "401") {
      return "Database authentication failed (401 Invalid API key). Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.";
    }
    return error.message || `Database error on ${tableName}.`;
  }

  function ensureDatabaseConfigured(): boolean {
    if (isSupabaseConfigured) return true;
    toast.error(
      "Database credentials are not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to connect.",
    );
    return false;
  }

  async function copySetupSql() {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSetupSql(true);
      toast.success("SQL script copied. Paste and run it in Supabase SQL Editor.");
      setTimeout(() => setCopiedSetupSql(false), 2500);
    } catch {
      toast.error("Could not copy automatically. Expand the SQL preview below to copy manually.");
    }
  }

  const fetchAllSupabaseData = useCallback(async (showErrorToast = true) => {
    setIsLoadingData(true);
    setDbError(null);
    setMissingTables([]);

    if (!isSupabaseConfigured) {
      setMasterRecords([]);
      setInventoryRecords([]);
      setStockMovements([]);
      setPurchaseOrders([]);
      setGoodsReceipts([]);
      setIsLoadingData(false);
      return;
    }

    try {
      const [mastersRes, invRes, movRes, poRes, grRes] = await Promise.all([
        supabase.from("masters").select("*"),
        supabase.from("inventory").select("*"),
        supabase.from("stock_movements").select("*"),
        supabase.from("purchase_orders").select("*"),
        supabase.from("goods_receipts").select("*"),
      ]);

      const loadErrors: string[] = [];
      const missing: string[] = [];

      if (mastersRes.error) {
        if (isMissingTableError(mastersRes.error)) {
          missing.push("masters");
        } else {
          console.error("[Supabase] Failed to load masters:", mastersRes.error);
          loadErrors.push(`masters (${mastersRes.error.message})`);
        }
      } else {
        setMasterRecords(
          (mastersRes.data ?? []).map((m) => mapMasterRow(m as Record<string, unknown>)),
        );
      }

      if (invRes.error) {
        if (isMissingTableError(invRes.error)) {
          missing.push("inventory");
        } else {
          console.error("[Supabase] Failed to load inventory:", invRes.error);
          loadErrors.push(`inventory (${invRes.error.message})`);
        }
      } else {
        const mappedInventory: InventoryItem[] = (invRes.data ?? []).map((i) => ({
          id: i.id,
          code: i.code,
          name: i.name,
          onHand: Number(i.on_hand ?? 0),
          reorderAt: Number(i.reorder_at ?? 5),
          location: i.location || "Unassigned",
        }));
        setInventoryRecords(mappedInventory);
        setMovementItemId((prev) =>
          mappedInventory.some((item) => item.id === prev) ? prev : (mappedInventory[0]?.id ?? ""),
        );
      }

      if (movRes.error) {
        if (isMissingTableError(movRes.error)) {
          missing.push("stock_movements");
        } else {
          console.error("[Supabase] Failed to load stock_movements:", movRes.error);
          loadErrors.push(`stock_movements (${movRes.error.message})`);
        }
      } else {
        setStockMovements(
          (movRes.data ?? []).map((s) => ({
            id: s.id,
            itemName: s.item_name,
            code: s.code,
            direction: (s.direction as MovementDirection) || "Receive",
            quantity: Number(s.quantity ?? 0),
            reference: s.reference || "—",
            date: s.date || "Today",
          })),
        );
      }

      if (poRes.error) {
        if (isMissingTableError(poRes.error)) {
          missing.push("purchase_orders");
        } else {
          console.error("[Supabase] Failed to load purchase_orders:", poRes.error);
          loadErrors.push(`purchase_orders (${poRes.error.message})`);
        }
      } else {
        const mappedOrders: PurchaseOrder[] = (poRes.data ?? []).map((p) => ({
          id: p.id,
          poNumber: p.po_number,
          supplierName: p.supplier_name,
          date: p.date || "Today",
          status: (p.status as "Pending" | "Received" | "Partial") || "Pending",
          items: Array.isArray(p.items) ? (p.items as unknown as POItem[]) : [],
        }));
        setPurchaseOrders(mappedOrders);
        setSelectedPoId((prev) =>
          mappedOrders.some((po) => po.id === prev) ? prev : (mappedOrders[0]?.id ?? ""),
        );
      }

      if (grRes.error) {
        if (isMissingTableError(grRes.error)) {
          missing.push("goods_receipts");
        } else {
          console.error("[Supabase] Failed to load goods_receipts:", grRes.error);
          loadErrors.push(`goods_receipts (${grRes.error.message})`);
        }
      } else {
        setGoodsReceipts(
          (grRes.data ?? []).map((g) => ({
            id: g.id,
            poNumber: g.po_number,
            supplierName: g.supplier_name,
            date: g.date || "Today",
            items: Array.isArray(g.items) ? (g.items as unknown as ReceivedItemDetail[]) : [],
            notes: g.notes || "",
          })),
        );
      }

      if (missing.length > 0) {
        console.warn(
          `[Supabase] Setup required — missing table(s) in schema cache: ${missing.join(", ")}`,
        );
        setMissingTables(missing);
      }

      if (loadErrors.length > 0) {
        const summary = `Database load error: ${loadErrors[0]}`;
        setDbError(summary);
        if (showErrorToast) {
          toast.error(summary);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to connect to Supabase.";
      console.error("[Supabase] Unexpected load failure:", err);
      setDbError(message);
      if (showErrorToast) {
        toast.error(`Database connection failed: ${message}`);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllSupabaseData(false);
  }, [fetchAllSupabaseData]);

  async function toggleStatus(id: string, currentStatus: RecordStatus) {
    if (!ensureDatabaseConfigured()) return;
    const newStatus: RecordStatus = currentStatus === "Active" ? "Inactive" : "Active";
    const updatedAt = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    try {
      const { error } = await supabase
        .from("masters")
        .update({ status: newStatus, updated_at: updatedAt })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.warn("[Supabase] Failed to toggle status:", error);
        toast.error(formatWriteError("masters", error));
        return;
      }

      setMasterRecords((records) =>
        records.map((r) => (r.id === id ? { ...r, status: newStatus, updatedAt } : r)),
      );
      toast.success(`Status updated to ${newStatus}.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Status update exception:", e);
      toast.error(`Failed to update status: ${message}`);
    }
  }

  async function updateMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingRecord) return;
    if (!ensureDatabaseConfigured()) return;
    const code = editMasterCode.trim();
    const name = editMasterName.trim();
    const status = editMasterStatus;
    if (!code || !name) return;

    setIsUpdatingMaster(true);

    const updatedAt = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    const editingUomConverter = editingRecord.category === "UoM" && isUomConverter(editingRecord);
    const finalUom = editingUomConverter
      ? `${editMasterUomBaseQty || "1"} ${editMasterSize || "unit"} = ${editMasterUomConvQty || "1"} ${editMasterItemCategory || "unit"}`
      : editingRecord.category === "Items"
        ? editMasterUom
        : undefined;

    const updated: MasterRecord = {
      ...editingRecord,
      code,
      name,
      status,
      ...(editingRecord.category === "Items" || editingUomConverter
        ? {
            size: editMasterSize.trim() || undefined,
            itemCategory: editMasterItemCategory.trim() || undefined,
            uom: finalUom || undefined,
          }
        : editingRecord.category === "UoM"
          ? {
              size: undefined,
              itemCategory: undefined,
              uom: undefined,
            }
          : {}),
      updatedAt,
    };

    try {
      const baseUpdate = {
        code: updated.code,
        name: updated.name,
        status: updated.status,
        updated_at: updated.updatedAt,
      };
      const extendedUpdate =
        updated.category === "Items" || updated.category === "UoM"
          ? {
              ...baseUpdate,
              size: updated.size ?? null,
              item_category: updated.itemCategory ?? null,
              uom: updated.uom ?? null,
            }
          : baseUpdate;

      let { data: savedRow, error } = await supabase
        .from("masters")
        .update(extendedUpdate)
        .eq("id", updated.id)
        .select()
        .single();

      if (
        error &&
        (updated.category === "Items" || updated.category === "UoM") &&
        isMissingOptionalColumnError(error)
      ) {
        const fallback = await supabase
          .from("masters")
          .update(baseUpdate)
          .eq("id", updated.id)
          .select()
          .single();
        savedRow = fallback.data;
        error = fallback.error;
      }

      if (error) {
        console.warn("[Supabase] Failed to update master record:", error);
        toast.error(formatWriteError("masters", error));
        return;
      }

      if (updated.category === "Items") {
        const { error: invSyncError } = await supabase
          .from("inventory")
          .update({ code: updated.code, name: updated.name })
          .eq("id", updated.id);
        if (invSyncError) {
          console.error("[Supabase] Failed to sync inventory item:", invSyncError);
          toast.error(`Record saved, but inventory sync failed: ${invSyncError.message}`);
        } else {
          setInventoryRecords((items) =>
            items.map((item) =>
              item.id === updated.id ? { ...item, code: updated.code, name: updated.name } : item,
            ),
          );
        }
      }

      const confirmedRecord = savedRow
        ? mapMasterRow(savedRow as Record<string, unknown>)
        : updated;

      setMasterRecords((records) =>
        records.map((r) => (r.id === confirmedRecord.id ? confirmedRecord : r)),
      );
      toast.success(`${confirmedRecord.name} updated.`);
      closeEditMasterPage();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Update exception:", e);
      toast.error(`Failed to save changes: ${message}`);
    } finally {
      setIsUpdatingMaster(false);
    }
  }

  const filteredMasters = masterRecords.filter((record) => {
    const matchesCategory = record.category === masterCategoryTab;
    let matchesStatus = true;
    if (masterDetailPage === "UoM") {
      if (masterStatusFilter === "Base Units") {
        matchesStatus = !isUomConverter(record);
      } else {
        matchesStatus =
          isUomConverter(record) &&
          (masterStatusFilter === "All" || record.status === masterStatusFilter);
      }
    } else if (masterDetailPage !== null && masterStatusFilter !== "All") {
      matchesStatus = record.status === masterStatusFilter;
    }
    const search = masterSearch.trim().toLowerCase();
    const matchesSearch =
      search.length === 0 ||
      record.code.toLowerCase().includes(search) ||
      record.name.toLowerCase().includes(search) ||
      (record.size?.toLowerCase().includes(search) ?? false) ||
      (record.itemCategory?.toLowerCase().includes(search) ?? false) ||
      (record.uom?.toLowerCase().includes(search) ?? false);
    return matchesCategory && matchesStatus && matchesSearch;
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

  async function saveMasterRecord(options: {
    code: string;
    name: string;
    size?: string | undefined;
    category: MasterCategory;
    status: RecordStatus;
    itemCategory?: string | undefined;
    uom?: string | undefined;
    stayOnPage?: boolean | undefined;
  }): Promise<boolean> {
    if (!ensureDatabaseConfigured()) return false;
    const code = options.code.trim();
    const name = options.name.trim();
    if (!code || !name) return false;

    setIsSavingMaster(true);
    setCreateFeedback(null);

    const newRecord: MasterRecord = {
      id: globalThis.crypto.randomUUID(),
      code,
      name,
      category: options.category,
      ...(options.category === "Items" || options.category === "UoM"
        ? {
            size: options.size?.trim() || undefined,
            itemCategory: options.itemCategory?.trim() || undefined,
            uom: options.uom || undefined,
          }
        : {}),
      updatedAt: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      status: options.status,
    };

    try {
      const basePayload = {
        id: newRecord.id,
        code: newRecord.code,
        name: newRecord.name,
        category: newRecord.category,
        updated_at: newRecord.updatedAt,
        status: newRecord.status,
      };
      const extendedPayload =
        newRecord.category === "Items" || newRecord.category === "UoM"
          ? {
              ...basePayload,
              size: newRecord.size ?? null,
              item_category: newRecord.itemCategory ?? null,
              uom: newRecord.uom ?? null,
            }
          : basePayload;

      let { data: savedMaster, error: masterErr } = await supabase
        .from("masters")
        .upsert(extendedPayload, { onConflict: "id" })
        .select()
        .single();

      if (
        masterErr &&
        (newRecord.category === "Items" || newRecord.category === "UoM") &&
        isMissingOptionalColumnError(masterErr)
      ) {
        const fallback = await supabase
          .from("masters")
          .upsert(basePayload, { onConflict: "id" })
          .select()
          .single();
        savedMaster = fallback.data;
        masterErr = fallback.error;
      }

      if (masterErr) {
        console.warn("[Supabase] Masters save failed:", masterErr);
        toast.error(formatWriteError("masters", masterErr));
        return false;
      }

      let confirmedInventoryItem: InventoryItem | null = null;
      if (newRecord.category === "Items") {
        const newInvItem: InventoryItem = {
          id: newRecord.id,
          code,
          name,
          onHand: 0,
          reorderAt: 5,
          location: "Unassigned",
        };
        const { data: savedInv, error: invErr } = await supabase
          .from("inventory")
          .upsert(
            {
              id: newInvItem.id,
              code: newInvItem.code,
              name: newInvItem.name,
              on_hand: newInvItem.onHand,
              reorder_at: newInvItem.reorderAt,
              location: newInvItem.location,
            },
            { onConflict: "id" },
          )
          .select()
          .single();

        if (invErr) {
          console.error("[Supabase] Inventory insert failed:", invErr);
          await supabase.from("masters").delete().eq("id", newRecord.id);
          toast.error(`Failed to initialize inventory for item: ${invErr.message}`);
          return false;
        }

        confirmedInventoryItem = savedInv
          ? {
              id: savedInv.id,
              code: savedInv.code,
              name: savedInv.name,
              onHand: Number(savedInv.on_hand ?? 0),
              reorderAt: Number(savedInv.reorder_at ?? 5),
              location: savedInv.location || "Unassigned",
            }
          : newInvItem;
      }

      const confirmedMaster = savedMaster
        ? mapMasterRow(savedMaster as Record<string, unknown>)
        : newRecord;

      setMasterRecords((records) => [confirmedMaster, ...records]);
      if (confirmedInventoryItem) {
        setInventoryRecords((records) => [confirmedInventoryItem, ...records]);
      }

      setMasterCategoryTab(confirmedMaster.category);
      setMasterSearch("");
      resetCreateMasterForm(confirmedMaster.category);
      setMasterDialogOpen(false);
      toast.success(`${confirmedMaster.name} (${confirmedMaster.code}) saved to database.`);
      if (options.stayOnPage) {
        setCreateFeedback(`${confirmedMaster.name} (${confirmedMaster.code}) saved.`);
      } else {
        setMasterCreatePageOpen(false);
      }
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Masters save exception:", e);
      toast.error(`Failed to save record: ${message}`);
      return false;
    } finally {
      setIsSavingMaster(false);
    }
  }

  async function addMasterRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const stayOnPage = submitter?.dataset?.["action"] === "save-and-add";

    const code = masterCreatePageOpen
      ? newMasterCode
      : String(formData.get("code") ?? newMasterCode);
    const name = masterCreatePageOpen
      ? newMasterName
      : String(formData.get("name") ?? newMasterName);

    const isCreatingUomConverter = newMasterCategory === "UoM" && uomCreateMode === "converter";
    if (isCreatingUomConverter && (!newMasterSize.trim() || !newMasterItemCategory.trim())) {
      toast.error("Please select both Base Unit and Converter Unit.");
      return;
    }
    const finalUom = isCreatingUomConverter
      ? `${newMasterUomBaseQty || "1"} ${newMasterSize || "unit"} = ${newMasterUomConvQty || "1"} ${newMasterItemCategory || "unit"}`
      : newMasterCategory === "Items"
        ? newMasterUom
        : undefined;

    const saved = await saveMasterRecord({
      code,
      name,
      size: newMasterCategory === "Items" || isCreatingUomConverter ? newMasterSize : undefined,
      category: newMasterCategory,
      status: newMasterStatus,
      itemCategory:
        newMasterCategory === "Items" || isCreatingUomConverter ? newMasterItemCategory : undefined,
      uom: finalUom,
      stayOnPage,
    });
    if (saved) {
      if (newMasterCategory === "UoM" && !stayOnPage) {
        setMasterStatusFilter(uomCreateMode === "base-unit" ? "Base Units" : "All");
      }
      formElement.reset();
    }
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ensureDatabaseConfigured()) return;
    const formData = new FormData(event.currentTarget);
    const quantity = Number(formData.get("quantity"));
    const reference = String(formData.get("reference") ?? "").trim();
    const dateValue = String(formData.get("date") ?? "");
    const item = inventoryRecords.find((record) => record.id === movementItemId);
    if (!item || !Number.isFinite(quantity) || quantity <= 0 || !dateValue) return;

    setIsSavingMovement(true);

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

    try {
      const { data: savedMov, error: movErr } = await supabase
        .from("stock_movements")
        .insert({
          id: movement.id,
          item_name: movement.itemName,
          code: movement.code,
          direction: movement.direction,
          quantity: movement.quantity,
          reference: movement.reference,
          date: movement.date,
        })
        .select()
        .single();

      if (movErr) {
        console.warn("[Supabase] Stock movement insert failed:", movErr);
        toast.error(formatWriteError("stock_movements", movErr));
        return;
      }

      const { error: invErr } = await supabase
        .from("inventory")
        .update({ on_hand: newOnHand })
        .eq("id", item.id)
        .select()
        .single();

      if (invErr) {
        console.warn("[Supabase] Inventory balance update failed:", invErr);
        await supabase.from("stock_movements").delete().eq("id", movement.id);
        toast.error(formatWriteError("inventory", invErr));
        return;
      }

      const confirmedMovement: StockMovement = savedMov
        ? {
            id: savedMov.id,
            itemName: savedMov.item_name,
            code: savedMov.code,
            direction: (savedMov.direction as MovementDirection) || movement.direction,
            quantity: Number(savedMov.quantity ?? movement.quantity),
            reference: savedMov.reference || "—",
            date: savedMov.date || movement.date,
          }
        : movement;

      setInventoryRecords((records) =>
        records.map((record) =>
          record.id === item.id ? { ...record, onHand: newOnHand } : record,
        ),
      );
      setStockMovements((movements) => [confirmedMovement, ...movements]);
      toast.success("Stock movement saved.");
      setMovementDialogOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Stock movement exception:", e);
      toast.error(`Failed to save stock movement: ${message}`);
    } finally {
      setIsSavingMovement(false);
    }
  }

  async function handleReceivePO(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ensureDatabaseConfigured()) return;
    const po = purchaseOrders.find((p) => p.id === selectedPoId);
    if (!po) return;

    setIsSavingReceipt(true);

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

    try {
      const { data: savedReceipt, error: grErr } = await supabase
        .from("goods_receipts")
        .insert({
          id: newReceipt.id,
          po_number: newReceipt.poNumber,
          supplier_name: newReceipt.supplierName,
          date: newReceipt.date,
          items: newReceipt.items as unknown as Json,
          notes: newReceipt.notes,
        })
        .select()
        .single();

      if (grErr) {
        console.warn("[Supabase] Goods receipt insert failed:", grErr);
        toast.error(formatWriteError("goods_receipts", grErr));
        return;
      }

      const { error: poErr } = await supabase
        .from("purchase_orders")
        .update({ status: "Received" })
        .eq("id", po.id)
        .select()
        .single();

      if (poErr) {
        console.warn("[Supabase] Purchase order update failed:", poErr);
        await supabase.from("goods_receipts").delete().eq("id", newReceipt.id);
        toast.error(formatWriteError("purchase_orders", poErr));
        return;
      }

      let updatedInventory = [...inventoryRecords];
      for (const ri of receiptItems) {
        const existingIdx = updatedInventory.findIndex(
          (i) => i.code === ri.code || i.name.toLowerCase() === ri.itemName.toLowerCase(),
        );
        if (existingIdx >= 0) {
          const existing = updatedInventory[existingIdx]!;
          const nextOnHand = existing.onHand + ri.receivedQty;
          const { error: invUpdateErr } = await supabase
            .from("inventory")
            .update({ on_hand: nextOnHand })
            .eq("id", existing.id);
          if (invUpdateErr) {
            console.error("[Supabase] Inventory update failed during receiving:", invUpdateErr);
            toast.error(`Inventory sync warning for ${ri.itemName}: ${invUpdateErr.message}`);
          } else {
            updatedInventory = updatedInventory.map((item) =>
              item.id === existing.id ? { ...item, onHand: nextOnHand } : item,
            );
          }
        } else {
          const newInv: InventoryItem = {
            id: globalThis.crypto.randomUUID(),
            code: ri.code,
            name: ri.itemName,
            onHand: ri.receivedQty,
            reorderAt: 5,
            location: "Receiving Bay",
          };
          const { error: invInsertErr } = await supabase.from("inventory").insert({
            id: newInv.id,
            code: newInv.code,
            name: newInv.name,
            on_hand: newInv.onHand,
            reorder_at: newInv.reorderAt,
            location: newInv.location,
          });
          if (invInsertErr) {
            console.error("[Supabase] Inventory insert failed during receiving:", invInsertErr);
            toast.error(`Inventory sync warning for ${ri.itemName}: ${invInsertErr.message}`);
          } else {
            updatedInventory = [newInv, ...updatedInventory];
          }
        }
      }

      const confirmedReceipt: GoodsReceipt = savedReceipt
        ? {
            id: savedReceipt.id,
            poNumber: savedReceipt.po_number,
            supplierName: savedReceipt.supplier_name,
            date: savedReceipt.date || newReceipt.date,
            items: Array.isArray(savedReceipt.items)
              ? (savedReceipt.items as unknown as ReceivedItemDetail[])
              : newReceipt.items,
            notes: savedReceipt.notes || newReceipt.notes,
          }
        : newReceipt;

      setInventoryRecords(updatedInventory);
      setGoodsReceipts((prev) => [confirmedReceipt, ...prev]);
      setPurchaseOrders((prev) =>
        prev.map((p) => (p.id === po.id ? { ...p, status: "Received" } : p)),
      );
      setExtraItems([]);
      toast.success(`Shipment for ${po.poNumber} saved.`);
      setReceivingDialogOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected database error";
      console.error("[Supabase] Goods receipt exception:", e);
      toast.error(`Failed to save goods receipt: ${message}`);
    } finally {
      setIsSavingReceipt(false);
    }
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
                      setMasterCreatePageOpen(false);
                      closeEditMasterPage();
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
              ERP workspace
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
                onClick={() => {
                  setActiveModule(item.id);
                  setMasterCreatePageOpen(false);
                  closeEditMasterPage();
                }}
                className="h-12 justify-start gap-3 px-3 text-sm sm:text-base cursor-pointer"
              >
                <Icon aria-hidden="true" className="size-5" />
                {item.label}
              </Button>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-sidebar-border px-2 pt-4 text-xs text-muted-foreground">
          ERP workspace
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-clip">
        <div
          className={
            activeModule === "masters" &&
            (masterCreatePageOpen || (masterEditPageOpen && editingRecord !== null))
              ? "w-full px-6 pb-8 sm:px-8 sm:pb-10"
              : activeModule === "masters"
                ? "mx-auto w-full max-w-[1440px] px-6 pb-8 sm:px-10 sm:pb-10"
                : "mx-auto w-full max-w-[1440px] px-6 py-8 sm:px-10 sm:py-10"
          }
        >
          {(!isSupabaseConfigured || missingTables.length > 0) && (
            <div
              role="region"
              aria-label="Database setup required"
              className="mt-4 mb-2 rounded-md border border-warning/40 bg-warning/10 p-4 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <Database className="size-4 text-warning shrink-0" aria-hidden="true" />
                    {!isSupabaseConfigured
                      ? "Database Connection Required"
                      : "Database Tables Setup Required"}
                    {connectedProjectRef && (
                      <span className="font-mono text-[11px] font-normal text-muted-foreground">
                        ({connectedProjectRef})
                      </span>
                    )}
                  </p>
                  {!isSupabaseConfigured ? (
                    <p className="text-muted-foreground">
                      Set <span className="font-mono text-foreground">VITE_SUPABASE_URL</span>,{" "}
                      <span className="font-mono text-foreground">VITE_SUPABASE_PROJECT_ID</span>,
                      and{" "}
                      <span className="font-mono text-foreground">
                        VITE_SUPABASE_PUBLISHABLE_KEY
                      </span>{" "}
                      in your environment, then run the Setup SQL below in your database SQL Editor.
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      Missing table(s) in{" "}
                      <span className="font-mono text-foreground">{connectedSupabaseUrl}</span> (
                      <span className="font-mono text-foreground">{missingTables.join(", ")}</span>
                      ). Run the SQL script in that project&apos;s SQL Editor, then click Re-check.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void copySetupSql()}
                    className="h-7 px-2.5 text-xs gap-1.5 bg-background cursor-pointer"
                  >
                    {copiedSetupSql ? (
                      <>
                        <Check className="size-3.5 text-success" aria-hidden="true" />
                        Copied SQL
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy Setup SQL
                      </>
                    )}
                  </Button>
                  {supabaseSqlEditorUrl && (
                    <Button
                      asChild
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs bg-background"
                    >
                      <a href={supabaseSqlEditorUrl} target="_blank" rel="noreferrer">
                        Open SQL Editor
                      </a>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={isLoadingData}
                    onClick={() => void fetchAllSupabaseData(true)}
                    className="h-7 px-2.5 text-xs gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`size-3.5 ${isLoadingData ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Re-check
                  </Button>
                </div>
              </div>
              <details className="mt-2.5">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                  View SQL script
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded border border-border bg-background p-3 font-mono text-[11px] leading-relaxed text-foreground">
                  {SUPABASE_SETUP_SQL}
                </pre>
              </details>
            </div>
          )}
          {dbError && (
            <div
              role="alert"
              className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{dbError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoadingData}
                onClick={() => void fetchAllSupabaseData(true)}
                className="h-7 px-2.5 text-xs gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <RefreshCw
                  className={`size-3.5 ${isLoadingData ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Retry
              </Button>
            </div>
          )}
          {activeModule === "masters" ? (
            masterEditPageOpen && editingRecord ? (
              <div className="w-full space-y-5">
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-6 px-6 py-4 sm:-mx-8 sm:px-8 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-3 border-b border-border sm:flex-row sm:items-center">
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={closeEditMasterPage}
                      className="mb-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      ← Back to {editingRecord.category} Directory
                    </Button>
                    <h1 className="text-2xl font-semibold leading-tight">
                      Edit{" "}
                      {editingRecord.category === "UoM"
                        ? isUomConverter(editingRecord)
                          ? "Unit Converter"
                          : "Base Unit"
                        : editingRecord.category === "Category"
                          ? "Category"
                          : editingRecord.category.slice(0, -1)}
                    </h1>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Record Code:{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {editingRecord.code}
                    </span>
                  </div>
                </header>

                <div className="w-full rounded-lg border border-border bg-card p-6 sm:p-8 shadow-xs">
                  <form onSubmit={updateMasterRecord} className="space-y-6">
                    {editingRecord.category === "Items" ? (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField label="Code / SKU" htmlFor="edit-master-code">
                          <Input
                            id="edit-master-code"
                            name="code"
                            placeholder="e.g. ITM-2050"
                            value={editMasterCode}
                            onChange={(e) => setEditMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Item Name" htmlFor="edit-master-name">
                          <Input
                            id="edit-master-name"
                            name="name"
                            placeholder="Enter item name"
                            value={editMasterName}
                            onChange={(e) => setEditMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Size" htmlFor="edit-master-size">
                          <Input
                            id="edit-master-size"
                            name="size"
                            placeholder="e.g. Standard, 15-inch, 500ml"
                            value={editMasterSize}
                            onChange={(e) => setEditMasterSize(e.target.value)}
                            className="h-10 w-full"
                          />
                        </FormField>
                        <FormField label="Category" htmlFor="edit-item-category">
                          <Select
                            value={editMasterItemCategory}
                            onValueChange={setEditMasterItemCategory}
                          >
                            <SelectTrigger id="edit-item-category" className="h-10 w-full">
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                              {editMasterItemCategory &&
                                !categoryMasterOptions.some(
                                  (cat) => cat.name === editMasterItemCategory,
                                ) && (
                                  <SelectItem value={editMasterItemCategory}>
                                    {editMasterItemCategory}
                                  </SelectItem>
                                )}
                              {categoryMasterOptions.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Unit of Measurement" htmlFor="edit-item-uom">
                          <Select value={editMasterUom} onValueChange={setEditMasterUom}>
                            <SelectTrigger id="edit-item-uom" className="h-10 w-full">
                              <SelectValue placeholder="Select UoM" />
                            </SelectTrigger>
                            <SelectContent>
                              {editMasterUom &&
                                !uomMasterOptions.some((uom) => uom.name === editMasterUom) && (
                                  <SelectItem value={editMasterUom}>{editMasterUom}</SelectItem>
                                )}
                              {uomMasterOptions.map((uom) => (
                                <SelectItem key={uom.id} value={uom.name}>
                                  {uom.name} ({uom.code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Status" htmlFor="edit-master-status">
                          <Select
                            value={editMasterStatus}
                            onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger
                              id="edit-master-status"
                              aria-label="Record status"
                              className="h-10 w-full"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    ) : editingRecord.category === "UoM" && isUomConverter(editingRecord) ? (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField
                            label="What is your converter name (Converter Name)"
                            htmlFor="edit-uom-name"
                          >
                            <Input
                              id="edit-uom-name"
                              name="name"
                              placeholder="e.g. Box to Meter Converter"
                              value={editMasterName}
                              onChange={(e) => setEditMasterName(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="UoM Code / Symbol" htmlFor="edit-uom-code">
                            <Input
                              id="edit-uom-code"
                              name="code"
                              placeholder="e.g. BOX-MTR"
                              value={editMasterCode}
                              onChange={(e) => setEditMasterCode(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField label="First base unit (Base Unit)" htmlFor="edit-uom-base">
                            <Select value={editMasterSize} onValueChange={setEditMasterSize}>
                              <SelectTrigger id="edit-uom-base" className="h-10 w-full">
                                <SelectValue placeholder="Select base unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {editMasterSize &&
                                  !uomBaseUnitOptions.some((u) => u.name === editMasterSize) && (
                                    <SelectItem value={editMasterSize}>{editMasterSize}</SelectItem>
                                  )}
                                {uomBaseUnitOptions.length === 0 && !editMasterSize ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                          <FormField
                            label="Second converter unit (Converter Unit)"
                            htmlFor="edit-uom-conv"
                          >
                            <Select
                              value={editMasterItemCategory}
                              onValueChange={setEditMasterItemCategory}
                            >
                              <SelectTrigger id="edit-uom-conv" className="h-10 w-full">
                                <SelectValue placeholder="Select converter unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {editMasterItemCategory &&
                                  !uomBaseUnitOptions.some(
                                    (u) => u.name === editMasterItemCategory,
                                  ) && (
                                    <SelectItem value={editMasterItemCategory}>
                                      {editMasterItemCategory}
                                    </SelectItem>
                                  )}
                                {uomBaseUnitOptions.length === 0 && !editMasterItemCategory ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                          <FormField
                            label="Define number first: Base Qty"
                            htmlFor="edit-uom-base-qty"
                          >
                            <Input
                              id="edit-uom-base-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="1"
                              value={editMasterUomBaseQty}
                              onChange={(e) => setEditMasterUomBaseQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Converter Qty" htmlFor="edit-uom-conv-qty">
                            <Input
                              id="edit-uom-conv-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="10"
                              value={editMasterUomConvQty}
                              onChange={(e) => setEditMasterUomConvQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Status" htmlFor="edit-master-status">
                            <Select
                              value={editMasterStatus}
                              onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                            >
                              <SelectTrigger id="edit-master-status" className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="Inactive">Inactive</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                        <FormField label="Code" htmlFor="edit-master-code">
                          <Input
                            id="edit-master-code"
                            name="code"
                            placeholder="Enter code"
                            value={editMasterCode}
                            onChange={(e) => setEditMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Name" htmlFor="edit-master-name">
                          <Input
                            id="edit-master-name"
                            name="name"
                            placeholder="Enter name"
                            value={editMasterName}
                            onChange={(e) => setEditMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Status" htmlFor="edit-master-status">
                          <Select
                            value={editMasterStatus}
                            onValueChange={(value) => setEditMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger
                              id="edit-master-status"
                              aria-label="Record status"
                              className="h-10 w-full"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={closeEditMasterPage}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isUpdatingMaster}
                        className="cursor-pointer"
                      >
                        <Check aria-hidden="true" /> Save Changes
                      </Button>
                    </div>
                  </form>
                </div>
              </div>
            ) : masterDetailPage === null ? (
              <>
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-6 px-6 py-4 sm:-mx-10 sm:px-10 bg-background/95 backdrop-blur-sm flex flex-col gap-3 border-b border-border">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Workspace / Master Creation
                      </p>
                      <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight">
                        Master Creation Dashboard
                      </h1>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Manage and inspect all ERP master records and lookup catalogs
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>
                        Total: <strong className="text-foreground">{masterRecords.length}</strong>
                      </span>
                      <span>
                        Active:{" "}
                        <strong className="text-success">
                          {masterRecords.filter((r) => r.status === "Active").length}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto scroll-smooth snap-x snap-mandatory touch-pan-x pt-1 pb-1 [scrollbar-width:thin]">
                    {(
                      ["Items", "Customers", "Suppliers", "UoM", "Category"] as MasterCategory[]
                    ).map((category) => {
                      const catRecords = masterRecords.filter((r) => r.category === category);
                      const count = catRecords.length;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => {
                            setMasterCategoryTab(category);
                            setMasterDetailPage(category);
                            setMasterStatusFilter("All");
                            setMasterSearch("");
                          }}
                          className="inline-flex shrink-0 whitespace-nowrap snap-start items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-left transition-all hover:border-primary/50 hover:bg-muted/40 shadow-2xs group cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="grid size-6 shrink-0 place-items-center rounded bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                              {category === "Items" ? (
                                <Boxes className="size-3.5" />
                              ) : category === "Customers" ? (
                                <Users className="size-3.5" />
                              ) : category === "Suppliers" ? (
                                <Truck className="size-3.5" />
                              ) : category === "UoM" ? (
                                <Scale className="size-3.5" />
                              ) : (
                                <Layers className="size-3.5" />
                              )}
                            </div>
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {category === "UoM" ? "UoM" : category}
                              </span>
                              <span className="text-xs font-bold text-muted-foreground tabular-nums">
                                ({count})
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="size-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </header>

                <section className="pt-6">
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
            ) : masterCreatePageOpen ? (
              <div className="w-full space-y-5">
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-6 px-6 py-4 sm:-mx-8 sm:px-8 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-3 border-b border-border sm:flex-row sm:items-center">
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        resetCreateMasterForm();
                        setCreateFeedback(null);
                        setMasterCreatePageOpen(false);
                      }}
                      className="mb-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      ← Back to {masterDetailPage} Directory
                    </Button>
                    <h1 className="text-2xl font-semibold leading-tight">
                      Create New{" "}
                      {masterDetailPage === "UoM"
                        ? uomCreateMode === "base-unit"
                          ? "Base Unit"
                          : "Unit Converter"
                        : masterDetailPage === "Category"
                          ? "Category"
                          : masterDetailPage?.slice(0, -1)}
                    </h1>
                  </div>
                </header>

                <div className="w-full rounded-lg border border-border bg-card p-6 sm:p-8 shadow-xs">
                  <form onSubmit={addMasterRecord} className="space-y-6">
                    {masterDetailPage === "Items" ? (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField label="Code / SKU" htmlFor="create-master-code">
                          <Input
                            id="create-master-code"
                            name="code"
                            placeholder="e.g. ITM-2050"
                            value={newMasterCode}
                            onChange={(e) => setNewMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Item Name" htmlFor="create-master-name">
                          <Input
                            id="create-master-name"
                            name="name"
                            placeholder="Enter item name"
                            value={newMasterName}
                            onChange={(e) => setNewMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Size" htmlFor="create-master-size">
                          <Input
                            id="create-master-size"
                            name="size"
                            placeholder="e.g. Standard, 15-inch, 500ml"
                            value={newMasterSize}
                            onChange={(e) => setNewMasterSize(e.target.value)}
                            className="h-10 w-full"
                          />
                        </FormField>
                        <FormField label="Category" htmlFor="create-item-category">
                          <Select
                            value={newMasterItemCategory}
                            onValueChange={setNewMasterItemCategory}
                            required={categoryMasterOptions.length > 0}
                          >
                            <SelectTrigger id="create-item-category" className="h-10 w-full">
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                              {categoryMasterOptions.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Unit of Measurement" htmlFor="create-item-uom">
                          <Select
                            value={newMasterUom}
                            onValueChange={setNewMasterUom}
                            required={uomMasterOptions.length > 0}
                          >
                            <SelectTrigger id="create-item-uom" className="h-10 w-full">
                              <SelectValue placeholder="Select UoM" />
                            </SelectTrigger>
                            <SelectContent>
                              {uomMasterOptions.map((uom) => (
                                <SelectItem key={uom.id} value={uom.name}>
                                  {uom.name} ({uom.code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Status" htmlFor="create-master-status">
                          <Select
                            value={newMasterStatus}
                            onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger id="create-master-status" className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    ) : masterDetailPage === "UoM" && uomCreateMode === "converter" ? (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField
                            label="What is your converter name (Converter Name)"
                            htmlFor="create-uom-name"
                          >
                            <Input
                              id="create-uom-name"
                              name="name"
                              placeholder="e.g. Box to Meter Converter"
                              value={newMasterName}
                              onChange={(e) => setNewMasterName(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="UoM Code / Symbol" htmlFor="create-uom-code">
                            <Input
                              id="create-uom-code"
                              name="code"
                              placeholder="e.g. BOX-MTR"
                              value={newMasterCode}
                              onChange={(e) => setNewMasterCode(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <FormField label="First base unit (Base Unit)" htmlFor="create-uom-base">
                            <Select
                              value={newMasterSize}
                              onValueChange={setNewMasterSize}
                              required={uomBaseUnitOptions.length > 0}
                            >
                              <SelectTrigger id="create-uom-base" className="h-10 w-full">
                                <SelectValue placeholder="Select base unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {uomBaseUnitOptions.length === 0 ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                          <FormField
                            label="Second converter unit (Converter Unit)"
                            htmlFor="create-uom-conv"
                          >
                            <Select
                              value={newMasterItemCategory}
                              onValueChange={setNewMasterItemCategory}
                              required={uomBaseUnitOptions.length > 0}
                            >
                              <SelectTrigger id="create-uom-conv" className="h-10 w-full">
                                <SelectValue placeholder="Select converter unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {uomBaseUnitOptions.length === 0 ? (
                                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No base units found. Add one in the Base Units tab.
                                  </div>
                                ) : (
                                  uomBaseUnitOptions.map((unit) => (
                                    <SelectItem key={unit.id} value={unit.name}>
                                      {unit.name} ({unit.code})
                                    </SelectItem>
                                  ))
                                )}
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                          <FormField
                            label="Define number first: Base Qty"
                            htmlFor="create-uom-base-qty"
                          >
                            <Input
                              id="create-uom-base-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="1"
                              value={newMasterUomBaseQty}
                              onChange={(e) => setNewMasterUomBaseQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Converter Qty" htmlFor="create-uom-conv-qty">
                            <Input
                              id="create-uom-conv-qty"
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="10"
                              value={newMasterUomConvQty}
                              onChange={(e) => setNewMasterUomConvQty(e.target.value)}
                              className="h-10 w-full"
                              required
                            />
                          </FormField>
                          <FormField label="Status" htmlFor="create-master-status">
                            <Select
                              value={newMasterStatus}
                              onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                            >
                              <SelectTrigger id="create-master-status" className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="Inactive">Inactive</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormField>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                        <FormField label="Code" htmlFor="create-master-code">
                          <Input
                            id="create-master-code"
                            name="code"
                            placeholder={
                              masterDetailPage === "UoM" ? "e.g. KG, PCS, MTR" : "Enter code"
                            }
                            value={newMasterCode}
                            onChange={(e) => setNewMasterCode(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Name" htmlFor="create-master-name">
                          <Input
                            id="create-master-name"
                            name="name"
                            placeholder={
                              masterDetailPage === "UoM"
                                ? "e.g. Kilogram, Piece, Meter"
                                : "Enter name"
                            }
                            value={newMasterName}
                            onChange={(e) => setNewMasterName(e.target.value)}
                            className="h-10 w-full"
                            required
                          />
                        </FormField>
                        <FormField label="Status" htmlFor="create-master-status">
                          <Select
                            value={newMasterStatus}
                            onValueChange={(value) => setNewMasterStatus(value as RecordStatus)}
                          >
                            <SelectTrigger id="create-master-status" className="h-10 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <div className="text-xs font-medium text-success">
                        {createFeedback && (
                          <span className="inline-flex items-center gap-1.5">
                            <Check className="size-3.5" aria-hidden="true" />
                            {createFeedback}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            resetCreateMasterForm();
                            setCreateFeedback(null);
                            setMasterCreatePageOpen(false);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          data-action="save-and-add"
                          disabled={isSavingMaster}
                          className="cursor-pointer"
                        >
                          <Plus aria-hidden="true" /> Save & Add Another
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isSavingMaster}
                          className="cursor-pointer"
                        >
                          <Check aria-hidden="true" />{" "}
                          {masterDetailPage === "Items"
                            ? "Create Item"
                            : masterDetailPage === "UoM"
                              ? uomCreateMode === "base-unit"
                                ? "Create Base Unit"
                                : "Create Converter"
                              : masterDetailPage === "Category"
                                ? "Create Category"
                                : `Create ${masterDetailPage?.slice(0, -1)}`}
                        </Button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            ) : (
              <>
                <header className="sticky top-[61px] lg:top-0 z-20 -mx-6 px-6 py-4 sm:-mx-10 sm:px-10 bg-background/95 backdrop-blur-sm flex flex-col justify-between gap-4 border-b border-border sm:flex-row sm:items-end">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setMasterDetailPage(null);
                          setMasterStatusFilter("All");
                        }}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        ← Back to Dashboard
                      </Button>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
                      {masterDetailPage} Management
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Full directory, status management, and edit options for{" "}
                      {masterDetailPage.toLowerCase()}
                    </p>
                  </div>
                  {masterDetailPage === "UoM" ? (
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Button
                        type="button"
                        variant={masterStatusFilter === "Base Units" ? "default" : "outline"}
                        onClick={() => {
                          setUomCreateMode("base-unit");
                          resetCreateMasterForm("UoM");
                          setCreateFeedback(null);
                          setMasterCreatePageOpen(true);
                        }}
                        className="h-10 flex-1 sm:flex-initial cursor-pointer"
                      >
                        <Plus aria-hidden="true" />
                        Add Base Unit
                      </Button>
                      <Button
                        type="button"
                        variant={masterStatusFilter === "Base Units" ? "outline" : "default"}
                        onClick={() => {
                          setUomCreateMode("converter");
                          resetCreateMasterForm("UoM");
                          setCreateFeedback(null);
                          setMasterCreatePageOpen(true);
                        }}
                        className="h-10 flex-1 sm:flex-initial cursor-pointer"
                      >
                        <Plus aria-hidden="true" />
                        Add Unit Converter
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => {
                        resetCreateMasterForm(masterDetailPage);
                        setCreateFeedback(null);
                        setMasterCreatePageOpen(true);
                      }}
                      className="h-10 w-full sm:w-auto cursor-pointer"
                    >
                      <Plus aria-hidden="true" />
                      Add{" "}
                      {masterDetailPage === "Category" ? "Category" : masterDetailPage.slice(0, -1)}
                    </Button>
                  )}
                </header>

                <section className="pt-5">
                  {(() => {
                    const categoryRecords = masterRecords.filter(
                      (r) => r.category === masterDetailPage,
                    );
                    const isUomPage = masterDetailPage === "UoM";
                    const isBaseUnitsTab = isUomPage && masterStatusFilter === "Base Units";
                    const converterRecords = isUomPage
                      ? categoryRecords.filter((r) => isUomConverter(r))
                      : categoryRecords;
                    const baseUnitRecords = isUomPage
                      ? categoryRecords.filter((r) => !isUomConverter(r))
                      : [];
                    const activeCount = converterRecords.filter(
                      (r) => r.status === "Active",
                    ).length;
                    const inactiveCount = converterRecords.length - activeCount;
                    const directoryTabs = isUomPage
                      ? ([
                          { label: `All (${converterRecords.length})`, value: "All" },
                          { label: `Active (${activeCount})`, value: "Active" },
                          { label: `Inactive (${inactiveCount})`, value: "Inactive" },
                          { label: `Base Units (${baseUnitRecords.length})`, value: "Base Units" },
                        ] as const)
                      : ([
                          { label: `All (${categoryRecords.length})`, value: "All" },
                          { label: `Active (${activeCount})`, value: "Active" },
                          { label: `Inactive (${inactiveCount})`, value: "Inactive" },
                        ] as const);
                    const colSpanCount =
                      masterDetailPage === "Items" ? 8 : isUomPage ? (isBaseUnitsTab ? 4 : 8) : 5;
                    return (
                      <>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold mr-2">
                              {masterDetailPage} Directory
                            </h2>
                            {directoryTabs.map((tab) => (
                              <Button
                                key={tab.value}
                                type="button"
                                size="sm"
                                variant={masterStatusFilter === tab.value ? "secondary" : "ghost"}
                                onClick={() => setMasterStatusFilter(tab.value)}
                                className="h-8 px-2.5 text-xs cursor-pointer"
                              >
                                {tab.label}
                              </Button>
                            ))}
                          </div>
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center w-full lg:w-auto">
                            <div className="relative w-full lg:w-72">
                              <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                              />
                              <Input
                                aria-label={`Search ${isBaseUnitsTab ? "Base Units" : masterDetailPage}`}
                                placeholder={
                                  masterDetailPage === "Items"
                                    ? "Search by code, name, size, category or UoM"
                                    : isBaseUnitsTab
                                      ? "Search base units by code or name"
                                      : isUomPage
                                        ? "Search converters by code, name or unit"
                                        : `Search ${masterDetailPage.toLowerCase()} by code or name`
                                }
                                value={masterSearch}
                                onChange={(event) => setMasterSearch(event.target.value)}
                                className="h-9 pl-9"
                              />
                            </div>
                            {isBaseUnitsTab && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setUomCreateMode("base-unit");
                                  resetCreateMasterForm("UoM");
                                  setCreateFeedback(null);
                                  setMasterCreatePageOpen(true);
                                }}
                                className="h-9 shrink-0 cursor-pointer"
                              >
                                <Plus aria-hidden="true" />
                                Add Base Unit
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 overflow-hidden rounded-md border border-border bg-card">
                          <div className="max-h-[calc(100vh-250px)] overflow-auto">
                            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs text-xs font-medium text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="px-4 py-3 sm:px-5">Code</th>
                                  <th className="px-4 py-3 sm:px-5">Name</th>
                                  {masterDetailPage === "Items" ? (
                                    <>
                                      <th className="px-4 py-3 sm:px-5">Size</th>
                                      <th className="px-4 py-3 sm:px-5">Category</th>
                                      <th className="px-4 py-3 sm:px-5">UoM</th>
                                    </>
                                  ) : isUomPage && !isBaseUnitsTab ? (
                                    <>
                                      <th className="px-4 py-3 sm:px-5">Base Unit</th>
                                      <th className="px-4 py-3 sm:px-5">Converter Unit</th>
                                      <th className="px-4 py-3 sm:px-5">Conversion Ratio</th>
                                    </>
                                  ) : null}
                                  {!isBaseUnitsTab && (
                                    <th className="px-4 py-3 sm:px-5">Last updated</th>
                                  )}
                                  <th className="px-4 py-3 sm:px-5">Status (Click to Toggle)</th>
                                  <th className="px-4 py-3 sm:px-5 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {filteredMasters.map((record) => (
                                  <tr
                                    key={record.id}
                                    className="transition-colors hover:bg-muted/40"
                                  >
                                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-medium text-muted-foreground sm:px-5">
                                      {record.code}
                                    </td>
                                    <td className="px-4 py-2.5 font-medium sm:px-5">
                                      {record.name}
                                    </td>
                                    {masterDetailPage === "Items" ? (
                                      <>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.size || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.itemCategory || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.uom || "—"}
                                        </td>
                                      </>
                                    ) : isUomPage && !isBaseUnitsTab ? (
                                      <>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.size || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5">
                                          {record.itemCategory || "—"}
                                        </td>
                                        <td className="px-4 py-2.5 text-muted-foreground sm:px-5 font-mono text-xs">
                                          {record.uom || "—"}
                                        </td>
                                      </>
                                    ) : null}
                                    {!isBaseUnitsTab && (
                                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:px-5">
                                        {record.updatedAt}
                                      </td>
                                    )}
                                    <td className="px-4 py-2.5 sm:px-5">
                                      <button
                                        type="button"
                                        onClick={() => toggleStatus(record.id, record.status)}
                                        title="Click to toggle status"
                                        className="cursor-pointer inline-flex items-center"
                                      >
                                        <StatusPill status={record.status} />
                                      </button>
                                    </td>
                                    <td className="px-4 py-2.5 sm:px-5 text-right">
                                      <div className="flex items-center justify-end gap-2">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          onClick={() => openEditMasterPage(record)}
                                          className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
                                        >
                                          <Pencil className="size-3.5" /> Edit
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {filteredMasters.length === 0 && (
                                  <tr>
                                    <td
                                      colSpan={colSpanCount}
                                      className="px-5 py-12 text-center text-sm text-muted-foreground"
                                    >
                                      {isBaseUnitsTab
                                        ? "No base units found."
                                        : isUomPage
                                          ? "No unit converters found."
                                          : `No records found in ${masterDetailPage}.`}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                            <span>
                              Showing {filteredMasters.length} of{" "}
                              {isBaseUnitsTab
                                ? baseUnitRecords.length
                                : isUomPage
                                  ? converterRecords.length
                                  : categoryRecords.length}{" "}
                              {isBaseUnitsTab ? "base units" : isUomPage ? "converters" : "records"}
                            </span>
                            <span>
                              {isBaseUnitsTab
                                ? `${baseUnitRecords.filter((r) => r.status === "Active").length} active · ${baseUnitRecords.filter((r) => r.status === "Inactive").length} inactive`
                                : `${activeCount} active · ${inactiveCount} inactive`}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()}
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
                  disabled={purchaseOrders.length === 0}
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
                    {purchaseOrders.length === 0 && (
                      <div className="md:col-span-2 rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
                        No active purchase orders found.
                      </div>
                    )}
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
                    {goodsReceipts.length === 0 && (
                      <div className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
                        No received shipments recorded yet.
                      </div>
                    )}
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
            <DialogTitle>
              {newMasterCategory === "Items"
                ? "Fill Detail: Item Creation"
                : `Fill Detail: ${newMasterCategory} Creation`}
            </DialogTitle>
            <DialogDescription>
              Enter complete details and configuration for the new {newMasterCategory.toLowerCase()}{" "}
              record.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addMasterRecord} className="space-y-4">
            <FormField label="Type / Category" htmlFor="master-category">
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
              <FormField label="Code / SKU" htmlFor="master-code">
                <Input id="master-code" name="code" placeholder="ITM-1043" required />
              </FormField>
              <FormField label="Initial Status" htmlFor="master-status">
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
            <FormField label="Item / Record Name" htmlFor="master-name">
              <Input
                id="master-name"
                name="name"
                placeholder="Enter item or entity name"
                required
              />
            </FormField>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setMasterDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Plus aria-hidden="true" />
                Save & Create Record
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
              <Button type="submit" disabled={isSavingMovement}>
                <Check aria-hidden="true" />
                {isSavingMovement ? "Saving..." : "Save movement"}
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
              <Button type="submit" disabled={isSavingReceipt}>
                <Check aria-hidden="true" />
                {isSavingReceipt ? "Saving..." : "Save Goods Receipt"}
              </Button>
            </DialogFooter>
          </form>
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
