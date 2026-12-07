import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Boxes,
  Check,
  Copy,
  Database,
  Eye,
  FileDown,
  IndianRupee,
  LayoutDashboard,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Users,
  Wallet,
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
  computePrivateDashboardSummary,
  computePrivateStockSummary,
  createEmptyPrivateState,
  createPrivateId,
  formatMoneyInr,
  getAvailableStockMap,
  recordManualCashTransaction,
  recordPrivatePurchase,
  recordPrivateSale,
  roundMoney,
  roundQty,
  settlePurchaseBalance,
  settleSaleBalance,
  type PrivateCashDirection,
  type PrivateCashMode,
  type PrivateCustomer,
  type PrivateInvoice,
  type PrivateItem,
  type PrivateModuleState,
  type PrivatePaymentMode,
  type PrivateStockMovement,
  type PrivateSupplier,
} from "@/utils/private-cash-inventory";
import {
  PRIVATE_CASH_INVENTORY_SQL,
  cloudDeleteCustomer,
  cloudDeleteItem,
  cloudDeleteSupplier,
  cloudSaveCashTransaction,
  cloudSaveOpeningBalance,
  cloudSavePurchaseBundle,
  cloudSavePurchaseSettlement,
  cloudSaveSaleBundle,
  cloudSaveSaleSettlement,
  cloudUpsertCustomer,
  cloudUpsertItem,
  cloudUpsertSupplier,
  getPrivateSupabaseProjectInfo,
  loadPrivateStateFromCloud,
  saveLocalPrivateState,
} from "@/utils/private-cloud-store";
import { downloadPrivateInvoicePdf, printPrivateInvoice } from "@/utils/private-invoice-pdf";
import { PrivateInvoiceModal, PrivateInvoiceStatusBadge } from "./private-cash/PrivateInvoiceModal";
import { PrivateReportsSection } from "./private-cash/PrivateReportsSection";

type PrivateSection =
  "dashboard" | "purchase" | "sale" | "cashbook" | "inventory" | "masters" | "invoices" | "reports";

type MasterTab = "customers" | "suppliers" | "items";

type DraftItemRow = {
  rowId: string;
  itemId: string;
  quantity: string;
  rate: string;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const SECTION_TABS: ReadonlyArray<{
  id: PrivateSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "purchase", label: "Purchase", icon: ShoppingBag },
  { id: "sale", label: "Sale", icon: ShoppingCart },
  { id: "cashbook", label: "Cash Book", icon: BookOpen },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "masters", label: "Masters", icon: Users },
  { id: "invoices", label: "Invoices", icon: Receipt },
  { id: "reports", label: "Reports", icon: BarChart3 },
];

export function PrivateCashInventoryModule() {
  const [state, setState] = useState<PrivateModuleState>(createEmptyPrivateState);
  const [activeSection, setActiveSection] = useState<PrivateSection>("dashboard");
  const [isLoading, setIsLoading] = useState(true);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [copiedSql, setCopiedSql] = useState(false);

  // Quick Cash In / Cash Out Modal
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashModalDirection, setCashModalDirection] = useState<PrivateCashDirection>("Cash In");
  const [cashDate, setCashDate] = useState(todayIso);
  const [cashDescription, setCashDescription] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashMode, setCashMode] = useState<PrivateCashMode>("Cash");

  // Opening Balance Edit
  const [openingBalanceDialogOpen, setOpeningBalanceDialogOpen] = useState(false);
  const [openingBalanceInput, setOpeningBalanceInput] = useState("0");

  // Masters State
  const [masterTab, setMasterTab] = useState<MasterTab>("customers");
  const [masterSearch, setMasterSearch] = useState("");
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custAddress, setCustAddress] = useState("");

  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supAddress, setSupAddress] = useState("");

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [itemUnit, setItemUnit] = useState("PCS");
  const [itemPurchaseRate, setItemPurchaseRate] = useState("");
  const [itemSaleRate, setItemSaleRate] = useState("");
  const [itemOpeningStock, setItemOpeningStock] = useState("0");

  // Purchase Draft State
  const [purSupplierId, setPurSupplierId] = useState("");
  const [purDate, setPurDate] = useState(todayIso);
  const [purRows, setPurRows] = useState<DraftItemRow[]>([
    { rowId: "pur-row-1", itemId: "", quantity: "1", rate: "" },
  ]);
  const [purPaymentMode, setPurPaymentMode] = useState<PrivatePaymentMode>("Cash");
  const [purPaidAmount, setPurPaidAmount] = useState("");
  const [purNotes, setPurNotes] = useState("");
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);

  // Sale Draft State
  const [saleCustomerId, setSaleCustomerId] = useState("");
  const [saleDate, setSaleDate] = useState(todayIso);
  const [saleRows, setSaleRows] = useState<DraftItemRow[]>([
    { rowId: "sale-row-1", itemId: "", quantity: "1", rate: "" },
  ]);
  const [salePaymentMode, setSalePaymentMode] = useState<PrivatePaymentMode>("Cash");
  const [saleReceivedAmount, setSaleReceivedAmount] = useState("");
  const [saleNotes, setSaleNotes] = useState("");
  const [isSavingSale, setIsSavingSale] = useState(false);
  const [lastSavedInvoice, setLastSavedInvoice] = useState<PrivateInvoice | null>(null);

  // Invoice Modal
  const [viewingInvoice, setViewingInvoice] = useState<PrivateInvoice | null>(null);

  // Settlement Modal (Collect Due / Pay Due)
  const [settleTarget, setSettleTarget] = useState<{
    kind: "sale" | "purchase";
    id: string;
    docNumber: string;
    partyName: string;
    balanceDue: number;
  } | null>(null);
  const [settleDate, setSettleDate] = useState(todayIso);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleMode, setSettleMode] = useState<PrivateCashMode>("Cash");
  const [settleNote, setSettleNote] = useState("");

  // Cash Book search/filter
  const [cashSearch, setCashSearch] = useState("");

  const projectInfo = useMemo(() => getPrivateSupabaseProjectInfo(), []);

  const switchSection = useCallback((section: PrivateSection) => {
    setActiveSection(section);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const refreshCloudState = useCallback(async (showToast = false) => {
    setIsLoading(true);
    const result = await loadPrivateStateFromCloud();
    setState(result.state);
    setCloudConnected(result.cloudConnected);
    setMissingTables(result.missingTables);
    setIsLoading(false);
    if (showToast) {
      if (result.cloudConnected) {
        toast.success("Private Cash & Inventory synced with cloud.");
      } else if (result.missingTables.length > 0) {
        toast.info("Private cloud tables not created yet. Running with local persistence.");
      } else if (result.errorMessage) {
        toast.error(result.errorMessage);
      }
    }
  }, []);

  useEffect(() => {
    void refreshCloudState(false);
  }, [refreshCloudState]);

  const commitState = useCallback((updater: (prev: PrivateModuleState) => PrivateModuleState) => {
    setState((prev) => {
      const next = updater(prev);
      saveLocalPrivateState(next);
      return next;
    });
  }, []);

  const summary = useMemo(() => computePrivateDashboardSummary(state), [state]);
  const stockSummary = useMemo(() => computePrivateStockSummary(state), [state]);
  const availableStockMap = useMemo(() => getAvailableStockMap(state), [state]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(PRIVATE_CASH_INVENTORY_SQL);
      setCopiedSql(true);
      toast.success("Private module SQL copied to clipboard.");
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      toast.error("Failed to copy SQL.");
    }
  };

  // --- Cash In / Cash Out Quick Action ---
  const openQuickCashModal = (direction: PrivateCashDirection) => {
    setCashModalDirection(direction);
    setCashDate(todayIso());
    setCashDescription("");
    setCashAmount("");
    setCashMode("Cash");
    setCashModalOpen(true);
  };

  const handleSaveManualCash = async (e: FormEvent) => {
    e.preventDefault();
    const res = recordManualCashTransaction(state, {
      direction: cashModalDirection,
      date: cashDate,
      description: cashDescription,
      amount: Number(cashAmount),
      paymentMode: cashMode,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    commitState(() => res.nextState);
    setCashModalOpen(false);
    try {
      await cloudSaveCashTransaction(res.transaction);
      toast.success(`${cashModalDirection} of ${formatMoneyInr(res.transaction.amount)} saved.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saved locally, cloud sync failed.");
    }
  };

  const handleSaveOpeningBalance = async (e: FormEvent) => {
    e.preventDefault();
    const val = roundMoney(Number(openingBalanceInput));
    if (!Number.isFinite(val) || val < 0) {
      toast.error("Opening balance must be 0 or greater.");
      return;
    }
    const now = new Date().toISOString();
    commitState((prev) => ({
      ...prev,
      settings: { openingCashBalance: val, updatedAt: now },
    }));
    setOpeningBalanceDialogOpen(false);
    try {
      await cloudSaveOpeningBalance(val);
      toast.success(`Opening Cash Balance updated to ${formatMoneyInr(val)}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Updated locally, cloud sync failed.");
    }
  };

  // --- Customer CRUD ---
  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCustName("");
    setCustPhone("");
    setCustAddress("");
  };

  const handleSaveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    const name = custName.trim();
    const phone = custPhone.trim();
    const address = custAddress.trim();
    if (!name) {
      toast.error("Please enter Customer Name.");
      return;
    }
    const existing = state.customers.find((c) => c.id === editingCustomerId);
    const customer: PrivateCustomer = {
      id: existing ? existing.id : createPrivateId("pcust"),
      customerName: name,
      phoneNumber: phone,
      address,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };
    commitState((prev) => ({
      ...prev,
      customers: existing
        ? prev.customers.map((c) => (c.id === customer.id ? customer : c))
        : [customer, ...prev.customers],
    }));
    resetCustomerForm();
    try {
      await cloudUpsertCustomer(customer);
      toast.success(existing ? "Customer updated." : "Customer added.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saved locally, cloud sync failed.");
    }
  };

  const handleDeleteCustomer = async (customer: PrivateCustomer) => {
    if (state.sales.some((s) => s.customerId === customer.id)) {
      toast.error("Cannot delete customer with existing sales records.");
      return;
    }
    commitState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== customer.id),
    }));
    try {
      await cloudDeleteCustomer(customer.id);
      toast.success(`Deleted ${customer.customerName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deleted locally, cloud sync failed.");
    }
  };

  // --- Supplier CRUD ---
  const resetSupplierForm = () => {
    setEditingSupplierId(null);
    setSupName("");
    setSupPhone("");
    setSupAddress("");
  };

  const handleSaveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    const name = supName.trim();
    const phone = supPhone.trim();
    const address = supAddress.trim();
    if (!name) {
      toast.error("Please enter Supplier Name.");
      return;
    }
    const existing = state.suppliers.find((s) => s.id === editingSupplierId);
    const supplier: PrivateSupplier = {
      id: existing ? existing.id : createPrivateId("psup"),
      supplierName: name,
      phoneNumber: phone,
      address,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };
    commitState((prev) => ({
      ...prev,
      suppliers: existing
        ? prev.suppliers.map((s) => (s.id === supplier.id ? supplier : s))
        : [supplier, ...prev.suppliers],
    }));
    resetSupplierForm();
    try {
      await cloudUpsertSupplier(supplier);
      toast.success(existing ? "Supplier updated." : "Supplier added.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saved locally, cloud sync failed.");
    }
  };

  const handleDeleteSupplier = async (supplier: PrivateSupplier) => {
    if (state.purchases.some((p) => p.supplierId === supplier.id)) {
      toast.error("Cannot delete supplier with existing purchase records.");
      return;
    }
    commitState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((s) => s.id !== supplier.id),
    }));
    try {
      await cloudDeleteSupplier(supplier.id);
      toast.success(`Deleted ${supplier.supplierName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deleted locally, cloud sync failed.");
    }
  };

  // --- Item CRUD ---
  const resetItemForm = () => {
    setEditingItemId(null);
    setItemName("");
    setItemCode("");
    setItemUnit("PCS");
    setItemPurchaseRate("");
    setItemSaleRate("");
    setItemOpeningStock("0");
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    const name = itemName.trim();
    const code = itemCode.trim().toUpperCase();
    const unit = itemUnit.trim() || "PCS";
    const pRate = roundMoney(Number(itemPurchaseRate || 0));
    const sRate = roundMoney(Number(itemSaleRate || 0));
    const openQty = roundQty(Number(itemOpeningStock || 0));

    if (!name || !code) {
      toast.error("Please enter Item Name and Item Code.");
      return;
    }
    if (!Number.isFinite(pRate) || pRate < 0 || !Number.isFinite(sRate) || sRate < 0) {
      toast.error("Purchase Rate and Sale Rate must be 0 or greater.");
      return;
    }
    if (!Number.isFinite(openQty) || openQty < 0) {
      toast.error("Opening Stock cannot be negative.");
      return;
    }
    const duplicate = state.items.find(
      (i) => i.itemCode.toLowerCase() === code.toLowerCase() && i.id !== editingItemId,
    );
    if (duplicate) {
      toast.error(`Item Code "${code}" already exists.`);
      return;
    }

    const existing = state.items.find((i) => i.id === editingItemId);
    const now = new Date().toISOString();
    const item: PrivateItem = {
      id: existing ? existing.id : createPrivateId("pitm"),
      itemName: name,
      itemCode: code,
      unit,
      purchaseRate: pRate,
      saleRate: sRate,
      openingStock: openQty,
      createdAt: existing ? existing.createdAt : now,
    };

    let openingMovement: PrivateStockMovement | undefined;
    if (!existing && openQty > 0) {
      openingMovement = {
        id: createPrivateId("psm"),
        itemId: item.id,
        itemCode: item.itemCode,
        itemName: item.itemName,
        unit: item.unit,
        direction: "Opening",
        quantity: openQty,
        date: todayIso(),
        reference: "Opening Stock",
        createdAt: now,
      };
    }

    commitState((prev) => ({
      ...prev,
      items: existing
        ? prev.items.map((i) => (i.id === item.id ? item : i))
        : [item, ...prev.items],
      stockMovements: openingMovement
        ? [openingMovement, ...prev.stockMovements]
        : prev.stockMovements,
    }));
    resetItemForm();
    try {
      await cloudUpsertItem(item, openingMovement);
      toast.success(existing ? "Item updated." : "Item added.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saved locally, cloud sync failed.");
    }
  };

  const handleDeleteItem = async (item: PrivateItem) => {
    const isUsed =
      state.purchases.some((p) => p.items.some((li) => li.itemId === item.id)) ||
      state.sales.some((s) => s.items.some((li) => li.itemId === item.id));
    if (isUsed) {
      toast.error("Cannot delete an item that has purchase or sale history.");
      return;
    }
    commitState((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== item.id),
      stockMovements: prev.stockMovements.filter((m) => m.itemId !== item.id),
    }));
    try {
      await cloudDeleteItem(item.id);
      toast.success(`Deleted ${item.itemName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deleted locally, cloud sync failed.");
    }
  };

  // --- Purchase Draft Helpers ---
  const purCalculatedTotal = useMemo(() => {
    return roundMoney(
      purRows.reduce((sum, r) => {
        const qty = Number(r.quantity || 0);
        const rate = Number(r.rate || 0);
        return sum + (Number.isFinite(qty) && Number.isFinite(rate) ? qty * rate : 0);
      }, 0),
    );
  }, [purRows]);

  const handlePurchaseItemSelect = (rowId: string, itemId: string) => {
    const found = state.items.find((i) => i.id === itemId);
    setPurRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              itemId,
              rate: found ? String(found.purchaseRate) : row.rate,
            }
          : row,
      ),
    );
  };

  const handleSavePurchase = async (e: FormEvent) => {
    e.preventDefault();
    if (isSavingPurchase) return;
    setIsSavingPurchase(true);

    const paidNum =
      purPaymentMode === "Credit"
        ? 0
        : purPaidAmount.trim() === ""
          ? purCalculatedTotal
          : Number(purPaidAmount);

    const result = recordPrivatePurchase(state, {
      supplierId: purSupplierId,
      date: purDate,
      items: purRows.map((r) => ({
        itemId: r.itemId,
        quantity: Number(r.quantity),
        rate: Number(r.rate),
      })),
      paymentMode: purPaymentMode,
      paidAmount: paidNum,
      notes: purNotes,
    });

    if (!result.ok) {
      setIsSavingPurchase(false);
      toast.error(result.error);
      return;
    }

    commitState(() => result.nextState);
    setPurRows([{ rowId: `pur-row-${Date.now()}`, itemId: "", quantity: "1", rate: "" }]);
    setPurPaidAmount("");
    setPurNotes("");

    try {
      await cloudSavePurchaseBundle({
        purchase: result.purchase,
        stockMovements: result.stockMovements,
        cashTransaction: result.cashTransaction,
      });
      toast.success(
        `Purchase ${result.purchase.purchaseNumber} saved (${formatMoneyInr(result.purchase.totalAmount)}). Stock updated.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Purchase saved locally, cloud sync failed.",
      );
    } finally {
      setIsSavingPurchase(false);
    }
  };

  // --- Sale Draft Helpers ---
  const saleGrandTotal = useMemo(() => {
    return roundMoney(
      saleRows.reduce((sum, r) => {
        const qty = Number(r.quantity || 0);
        const rate = Number(r.rate || 0);
        return sum + (Number.isFinite(qty) && Number.isFinite(rate) ? qty * rate : 0);
      }, 0),
    );
  }, [saleRows]);

  const saleStockIssues = useMemo(() => {
    const requestedByItem = new Map<string, number>();
    for (const row of saleRows) {
      if (!row.itemId) continue;
      const qty = Number(row.quantity || 0);
      if (Number.isFinite(qty) && qty > 0) {
        requestedByItem.set(row.itemId, (requestedByItem.get(row.itemId) ?? 0) + qty);
      }
    }
    const issues: string[] = [];
    for (const [itemId, reqQty] of requestedByItem.entries()) {
      const avail = availableStockMap.get(itemId) ?? 0;
      if (reqQty > avail) {
        const item = state.items.find((i) => i.id === itemId);
        issues.push(
          `${item?.itemName ?? "Item"}: available ${avail} ${item?.unit ?? ""}, requested ${reqQty}`,
        );
      }
    }
    return issues;
  }, [saleRows, availableStockMap, state.items]);

  const handleSaleItemSelect = (rowId: string, itemId: string) => {
    const found = state.items.find((i) => i.id === itemId);
    setSaleRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              itemId,
              rate: found ? String(found.saleRate) : row.rate,
            }
          : row,
      ),
    );
  };

  const handleSaveSale = async (e: FormEvent) => {
    e.preventDefault();
    if (isSavingSale) return;
    setIsSavingSale(true);

    const recNum =
      salePaymentMode === "Credit"
        ? 0
        : saleReceivedAmount.trim() === ""
          ? saleGrandTotal
          : Number(saleReceivedAmount);

    const result = recordPrivateSale(state, {
      customerId: saleCustomerId,
      date: saleDate,
      items: saleRows.map((r) => ({
        itemId: r.itemId,
        quantity: Number(r.quantity),
        rate: Number(r.rate),
      })),
      paymentMode: salePaymentMode,
      receivedAmount: recNum,
      notes: saleNotes,
    });

    if (!result.ok) {
      setIsSavingSale(false);
      toast.error(result.error);
      return;
    }

    commitState(() => result.nextState);
    setLastSavedInvoice(result.invoice);
    setSaleRows([{ rowId: `sale-row-${Date.now()}`, itemId: "", quantity: "1", rate: "" }]);
    setSaleReceivedAmount("");
    setSaleNotes("");

    try {
      await cloudSaveSaleBundle({
        sale: result.sale,
        invoice: result.invoice,
        stockMovements: result.stockMovements,
        cashTransaction: result.cashTransaction,
      });
      toast.success(
        `Sale saved! Invoice ${result.invoice.invoiceNumber} (${result.invoice.status}) ready.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sale saved locally, cloud sync failed.");
    } finally {
      setIsSavingSale(false);
    }
  };

  // --- Settlement (Collect Due / Pay Due) ---
  const handleConfirmSettlement = async (e: FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;

    if (settleTarget.kind === "sale") {
      const res = settleSaleBalance(state, {
        saleId: settleTarget.id,
        date: settleDate,
        amount: Number(settleAmount),
        paymentMode: settleMode,
        note: settleNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      commitState(() => res.nextState);
      setSettleTarget(null);
      try {
        await cloudSaveSaleSettlement({
          sale: res.sale,
          invoice: res.invoice,
          cashTransaction: res.cashTransaction,
        });
        toast.success(`Collected ${formatMoneyInr(res.cashTransaction.amount)} into Cash Book.`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Updated locally, cloud sync failed.");
      }
    } else {
      const res = settlePurchaseBalance(state, {
        purchaseId: settleTarget.id,
        date: settleDate,
        amount: Number(settleAmount),
        paymentMode: settleMode,
        note: settleNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      commitState(() => res.nextState);
      setSettleTarget(null);
      try {
        await cloudSavePurchaseSettlement({
          purchase: res.purchase,
          cashTransaction: res.cashTransaction,
        });
        toast.success(`Paid ${formatMoneyInr(res.cashTransaction.amount)} from Cash Book.`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Updated locally, cloud sync failed.");
      }
    }
  };

  const cashInTransactions = useMemo(() => {
    const q = cashSearch.trim().toLowerCase();
    return state.cashTransactions.filter((t) => {
      if (t.direction !== "Cash In") return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.paymentMode.toLowerCase().includes(q) ||
        t.date.includes(q)
      );
    });
  }, [state.cashTransactions, cashSearch]);

  const cashOutTransactions = useMemo(() => {
    const q = cashSearch.trim().toLowerCase();
    return state.cashTransactions.filter((t) => {
      if (t.direction !== "Cash Out") return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.paymentMode.toLowerCase().includes(q) ||
        t.date.includes(q)
      );
    });
  }, [state.cashTransactions, cashSearch]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Private Cash &amp; Inventory
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={() => void refreshCloudState(true)}
            className="h-9 gap-2 cursor-pointer"
          >
            <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} aria-hidden="true" />
            Sync Cloud Data
          </Button>
        </div>
      </header>

      {/* Setup SQL Notice when dedicated private tables aren't yet created in Supabase */}
      {missingTables.length > 0 && (
        <div
          role="region"
          aria-label="Private module cloud tables setup"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <Database className="size-4 text-amber-700" aria-hidden="true" />
                Private Cloud Tables Ready to Initialize ({missingTables.length} tables)
              </p>
              <p className="text-amber-900">
                Your entries currently save safely on this browser until you run the Private Module
                SQL in Supabase ({projectInfo.projectRef || "Cloud Project"}).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopySql()}
                className="h-8 gap-1.5 bg-white cursor-pointer"
              >
                {copiedSql ? (
                  <Check className="size-3.5 text-emerald-700" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedSql ? "Copied SQL" : "Copy Private Setup SQL"}
              </Button>
              {projectInfo.sqlEditorUrl && (
                <Button asChild type="button" size="sm" variant="outline" className="h-8 bg-white">
                  <a href={projectInfo.sqlEditorUrl} target="_blank" rel="noreferrer">
                    Open SQL Editor
                  </a>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => void refreshCloudState(true)}
                className="h-8 cursor-pointer"
              >
                Re-check
              </Button>
            </div>
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer font-medium">View Private Tables SQL Script</summary>
            <pre className="mt-2 max-h-44 overflow-auto rounded border border-amber-200 bg-white p-3 font-mono text-[11px]">
              {PRIVATE_CASH_INVENTORY_SQL}
            </pre>
          </details>
        </div>
      )}

      {/* Sub-Navigation Bar */}
      <nav
        aria-label="Private Cash & Inventory sections"
        className="flex flex-nowrap gap-2 overflow-x-auto no-scrollbar rounded-lg border border-border bg-card p-2 sm:flex-wrap"
      >
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <Button
              key={tab.id}
              type="button"
              variant={active ? "default" : "ghost"}
              aria-current={active ? "page" : undefined}
              onClick={() => switchSection(tab.id)}
              className="h-10 shrink-0 gap-2 px-3.5 text-sm font-medium cursor-pointer"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </Button>
          );
        })}
      </nav>

      {/* ==================== 1. MAIN DASHBOARD ==================== */}
      {activeSection === "dashboard" && (
        <div className="space-y-6">
          {/* 4 Large Easy-to-Understand Buttons */}
          <section
            aria-label="Quick actions"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => openQuickCashModal("Cash In")}
              className="flex items-center justify-between rounded-xl border-2 border-emerald-200 bg-emerald-50/80 p-5 text-left transition-all hover:border-emerald-400 hover:bg-emerald-100/80 active:scale-[0.99] cursor-pointer"
            >
              <div>
                <p className="text-xl font-bold tracking-tight text-emerald-900">CASH IN</p>
                <p className="mt-1 text-xs font-medium text-emerald-800">Add Cash / UPI Receipt</p>
              </div>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                <ArrowDownLeft className="size-6" aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openQuickCashModal("Cash Out")}
              className="flex items-center justify-between rounded-xl border-2 border-rose-200 bg-rose-50/80 p-5 text-left transition-all hover:border-rose-400 hover:bg-rose-100/80 active:scale-[0.99] cursor-pointer"
            >
              <div>
                <p className="text-xl font-bold tracking-tight text-rose-900">CASH OUT</p>
                <p className="mt-1 text-xs font-medium text-rose-800">Add Expense / Payout</p>
              </div>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-rose-600 text-white">
                <ArrowUpRight className="size-6" aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("purchase")}
              className="flex items-center justify-between rounded-xl border-2 border-amber-200 bg-amber-50/80 p-5 text-left transition-all hover:border-amber-400 hover:bg-amber-100/80 active:scale-[0.99] cursor-pointer"
            >
              <div>
                <p className="text-xl font-bold tracking-tight text-amber-950">PURCHASE</p>
                <p className="mt-1 text-xs font-medium text-amber-900">Buy Stock from Supplier</p>
              </div>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-amber-600 text-white">
                <ShoppingBag className="size-6" aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setLastSavedInvoice(null);
                setActiveSection("sale");
              }}
              className="flex items-center justify-between rounded-xl border-2 border-blue-200 bg-blue-50/80 p-5 text-left transition-all hover:border-blue-400 hover:bg-blue-100/80 active:scale-[0.99] cursor-pointer"
            >
              <div>
                <p className="text-xl font-bold tracking-tight text-blue-950">SALE</p>
                <p className="mt-1 text-xs font-medium text-blue-900">
                  New Sale &amp; Non-GST Bill
                </p>
              </div>
              <div className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-600 text-white">
                <ShoppingCart className="size-6" aria-hidden="true" />
              </div>
            </button>
          </section>

          {/* 6 Summary Cards */}
          <section
            aria-label="Summary cards"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total Cash In
              </p>
              <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                {formatMoneyInr(summary.totalCashIn)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Actual Cash &amp; UPI received</p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total Cash Out
              </p>
              <p className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">
                {formatMoneyInr(summary.totalCashOut)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Actual Cash &amp; UPI paid</p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Current Cash Balance
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOpeningBalanceInput(String(summary.openingCashBalance));
                    setOpeningBalanceDialogOpen(true);
                  }}
                  className="h-7 px-2 text-xs cursor-pointer"
                >
                  Opening: {formatMoneyInr(summary.openingCashBalance)}
                </Button>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                {formatMoneyInr(summary.currentCashBalance)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Opening + Cash In − Cash Out</p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total Purchase
              </p>
              <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                {formatMoneyInr(summary.totalPurchase)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Supplier Payable: {formatMoneyInr(summary.supplierPayable)}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total Sale
              </p>
              <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                {formatMoneyInr(summary.totalSale)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Customer Receivable: {formatMoneyInr(summary.customerReceivable)}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Available Stock
              </p>
              <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                {summary.availableStock} Units
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Across {state.items.length} Private Item(s)
              </p>
            </div>
          </section>

          {/* Setup Prompt if Masters are Empty + Quick Recent Activity */}
          {(state.items.length === 0 ||
            state.customers.length === 0 ||
            state.suppliers.length === 0) && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-primary/30 bg-primary/5 p-5">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Quick Start: Add Your Private Masters
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Create separate Customers ({state.customers.length}), Suppliers (
                  {state.suppliers.length}), and Items ({state.items.length}) before recording
                  purchases or sales.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setActiveSection("masters")}
                className="h-10 gap-2 cursor-pointer"
              >
                <Users className="size-4" aria-hidden="true" />
                Open Private Masters
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h2 className="text-base font-semibold">Recent Cash Book Entries</h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveSection("cashbook")}
                  className="h-8 text-xs cursor-pointer"
                >
                  View Cash Book →
                </Button>
              </div>
              <div className="divide-y divide-border">
                {state.cashTransactions.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {tx.date} · {tx.paymentMode} ({tx.sourceType})
                      </p>
                    </div>
                    <p
                      className={`shrink-0 text-sm font-bold tabular-nums ${
                        tx.direction === "Cash In" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {tx.direction === "Cash In" ? "+" : "−"}
                      {formatMoneyInr(tx.amount)}
                    </p>
                  </div>
                ))}
                {state.cashTransactions.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No cash transactions recorded yet.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h2 className="text-base font-semibold">Recent Non-GST Invoices</h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveSection("invoices")}
                  className="h-8 text-xs cursor-pointer"
                >
                  View All Invoices →
                </Button>
              </div>
              <div className="divide-y divide-border">
                {state.invoices.slice(0, 5).map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {inv.invoiceNumber} · {inv.customerName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {inv.date} · {inv.paymentMode} · {inv.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold tabular-nums">
                        {formatMoneyInr(inv.grandTotal)}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`View invoice ${inv.invoiceNumber}`}
                        onClick={() => setViewingInvoice(inv)}
                        className="h-8 px-2.5 text-xs cursor-pointer"
                      >
                        View
                      </Button>
                    </div>
                  </div>
                ))}
                {state.invoices.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No sales invoices generated yet.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== 2. SEPARATE MASTERS ==================== */}
      {activeSection === "masters" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={masterTab === "customers" ? "default" : "outline"}
                onClick={() => setMasterTab("customers")}
                className="h-10 cursor-pointer"
              >
                Customer Master ({state.customers.length})
              </Button>
              <Button
                type="button"
                variant={masterTab === "suppliers" ? "default" : "outline"}
                onClick={() => setMasterTab("suppliers")}
                className="h-10 cursor-pointer"
              >
                Supplier Master ({state.suppliers.length})
              </Button>
              <Button
                type="button"
                variant={masterTab === "items" ? "default" : "outline"}
                onClick={() => setMasterTab("items")}
                className="h-10 cursor-pointer"
              >
                Item Master ({state.items.length})
              </Button>
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search private masters"
                placeholder={`Search ${masterTab}...`}
                value={masterSearch}
                onChange={(e) => setMasterSearch(e.target.value)}
                className="h-10 pl-9"
              />
            </div>
          </div>

          {/* Customer Master */}
          {masterTab === "customers" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={(e) => void handleSaveCustomer(e)}
                className="space-y-4 rounded-lg border border-border bg-card p-5 lg:col-span-1"
              >
                <h2 className="text-lg font-semibold">
                  {editingCustomerId ? "Edit Private Customer" : "Add Private Customer"}
                </h2>
                <div>
                  <label htmlFor="pvt-cust-name" className="mb-1.5 block text-sm font-medium">
                    Customer Name *
                  </label>
                  <Input
                    id="pvt-cust-name"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="e.g. Suresh Garments"
                    className="h-10"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="pvt-cust-phone" className="mb-1.5 block text-sm font-medium">
                    Phone Number
                  </label>
                  <Input
                    id="pvt-cust-phone"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="h-10"
                  />
                </div>
                <div>
                  <label htmlFor="pvt-cust-address" className="mb-1.5 block text-sm font-medium">
                    Address
                  </label>
                  <Input
                    id="pvt-cust-address"
                    value={custAddress}
                    onChange={(e) => setCustAddress(e.target.value)}
                    placeholder="e.g. Market Road, Jaipur"
                    className="h-10"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <Button type="submit" className="h-10 flex-1 gap-2 cursor-pointer">
                    <Plus className="size-4" aria-hidden="true" />
                    {editingCustomerId ? "Update Customer" : "Save Customer"}
                  </Button>
                  {editingCustomerId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetCustomerForm}
                      className="h-10 cursor-pointer"
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </form>

              <div className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-2 min-w-0">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Customer Name</th>
                        <th className="px-4 py-3">Phone Number</th>
                        <th className="px-4 py-3">Address</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {state.customers
                        .filter((c) => {
                          const q = masterSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            c.customerName.toLowerCase().includes(q) ||
                            c.phoneNumber.toLowerCase().includes(q) ||
                            c.address.toLowerCase().includes(q)
                          );
                        })
                        .map((cust) => (
                          <tr key={cust.id}>
                            <td className="px-4 py-3 font-medium">{cust.customerName}</td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {cust.phoneNumber || "—"}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {cust.address || "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Edit customer ${cust.customerName}`}
                                  onClick={() => {
                                    setEditingCustomerId(cust.id);
                                    setCustName(cust.customerName);
                                    setCustPhone(cust.phoneNumber);
                                    setCustAddress(cust.address);
                                  }}
                                  className="h-8 px-2 cursor-pointer"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Delete customer ${cust.customerName}`}
                                  onClick={() => void handleDeleteCustomer(cust)}
                                  className="h-8 px-2 text-rose-700 hover:text-rose-800 cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      {state.customers.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                            No private customers yet. Add your first customer on the left.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-border">
                  {state.customers
                    .filter((c) => {
                      const q = masterSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.customerName.toLowerCase().includes(q) ||
                        c.phoneNumber.toLowerCase().includes(q) ||
                        c.address.toLowerCase().includes(q)
                      );
                    })
                    .map((cust) => (
                      <div key={cust.id} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold break-words">{cust.customerName}</p>
                            <p className="text-xs text-muted-foreground">
                              {cust.phoneNumber || "No phone"}
                            </p>
                            {cust.address && (
                              <p className="mt-0.5 text-xs text-muted-foreground break-words">
                                {cust.address}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Edit customer ${cust.customerName}`}
                              onClick={() => {
                                setEditingCustomerId(cust.id);
                                setCustName(cust.customerName);
                                setCustPhone(cust.phoneNumber);
                                setCustAddress(cust.address);
                              }}
                              className="h-9 px-2.5 cursor-pointer"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Delete customer ${cust.customerName}`}
                              onClick={() => void handleDeleteCustomer(cust)}
                              className="h-9 px-2.5 text-rose-700 hover:text-rose-800 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  {state.customers.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No private customers yet. Add your first customer above.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Supplier Master */}
          {masterTab === "suppliers" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={(e) => void handleSaveSupplier(e)}
                className="space-y-4 rounded-lg border border-border bg-card p-5 lg:col-span-1"
              >
                <h2 className="text-lg font-semibold">
                  {editingSupplierId ? "Edit Private Supplier" : "Add Private Supplier"}
                </h2>
                <div>
                  <label htmlFor="pvt-sup-name" className="mb-1.5 block text-sm font-medium">
                    Supplier Name *
                  </label>
                  <Input
                    id="pvt-sup-name"
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="e.g. Mahesh Textile Supply"
                    className="h-10"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="pvt-sup-phone" className="mb-1.5 block text-sm font-medium">
                    Phone Number
                  </label>
                  <Input
                    id="pvt-sup-phone"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    placeholder="e.g. 9988776655"
                    className="h-10"
                  />
                </div>
                <div>
                  <label htmlFor="pvt-sup-address" className="mb-1.5 block text-sm font-medium">
                    Address
                  </label>
                  <Input
                    id="pvt-sup-address"
                    value={supAddress}
                    onChange={(e) => setSupAddress(e.target.value)}
                    placeholder="e.g. Industrial Estate"
                    className="h-10"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <Button type="submit" className="h-10 flex-1 gap-2 cursor-pointer">
                    <Plus className="size-4" aria-hidden="true" />
                    {editingSupplierId ? "Update Supplier" : "Save Supplier"}
                  </Button>
                  {editingSupplierId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetSupplierForm}
                      className="h-10 cursor-pointer"
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </form>

              <div className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-2 min-w-0">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Supplier Name</th>
                        <th className="px-4 py-3">Phone Number</th>
                        <th className="px-4 py-3">Address</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {state.suppliers
                        .filter((s) => {
                          const q = masterSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            s.supplierName.toLowerCase().includes(q) ||
                            s.phoneNumber.toLowerCase().includes(q) ||
                            s.address.toLowerCase().includes(q)
                          );
                        })
                        .map((sup) => (
                          <tr key={sup.id}>
                            <td className="px-4 py-3 font-medium">{sup.supplierName}</td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {sup.phoneNumber || "—"}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {sup.address || "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Edit supplier ${sup.supplierName}`}
                                  onClick={() => {
                                    setEditingSupplierId(sup.id);
                                    setSupName(sup.supplierName);
                                    setSupPhone(sup.phoneNumber);
                                    setSupAddress(sup.address);
                                  }}
                                  className="h-8 px-2 cursor-pointer"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Delete supplier ${sup.supplierName}`}
                                  onClick={() => void handleDeleteSupplier(sup)}
                                  className="h-8 px-2 text-rose-700 hover:text-rose-800 cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      {state.suppliers.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                            No private suppliers yet. Add your first supplier on the left.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-border">
                  {state.suppliers
                    .filter((s) => {
                      const q = masterSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.supplierName.toLowerCase().includes(q) ||
                        s.phoneNumber.toLowerCase().includes(q) ||
                        s.address.toLowerCase().includes(q)
                      );
                    })
                    .map((sup) => (
                      <div key={sup.id} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold break-words">{sup.supplierName}</p>
                            <p className="text-xs text-muted-foreground">
                              {sup.phoneNumber || "No phone"}
                            </p>
                            {sup.address && (
                              <p className="mt-0.5 text-xs text-muted-foreground break-words">
                                {sup.address}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Edit supplier ${sup.supplierName}`}
                              onClick={() => {
                                setEditingSupplierId(sup.id);
                                setSupName(sup.supplierName);
                                setSupPhone(sup.phoneNumber);
                                setSupAddress(sup.address);
                              }}
                              className="h-9 px-2.5 cursor-pointer"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Delete supplier ${sup.supplierName}`}
                              onClick={() => void handleDeleteSupplier(sup)}
                              className="h-9 px-2.5 text-rose-700 hover:text-rose-800 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  {state.suppliers.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No private suppliers yet. Add your first supplier above.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Item Master */}
          {masterTab === "items" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={(e) => void handleSaveItem(e)}
                className="space-y-4 rounded-lg border border-border bg-card p-5 lg:col-span-1"
              >
                <h2 className="text-lg font-semibold">
                  {editingItemId ? "Edit Private Item" : "Add Private Item"}
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pvt-item-name" className="mb-1.5 block text-sm font-medium">
                      Item Name *
                    </label>
                    <Input
                      id="pvt-item-name"
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="e.g. Cotton Fabric"
                      className="h-10"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="pvt-item-code" className="mb-1.5 block text-sm font-medium">
                      Item Code *
                    </label>
                    <Input
                      id="pvt-item-code"
                      value={itemCode}
                      onChange={(e) => setItemCode(e.target.value)}
                      placeholder="e.g. PVT-01"
                      className="h-10"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pvt-item-unit" className="mb-1.5 block text-sm font-medium">
                      Unit *
                    </label>
                    <Input
                      id="pvt-item-unit"
                      value={itemUnit}
                      onChange={(e) => setItemUnit(e.target.value)}
                      placeholder="PCS / KG / MTR / BOX"
                      className="h-10"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="pvt-item-opening" className="mb-1.5 block text-sm font-medium">
                      Opening Stock
                    </label>
                    <Input
                      id="pvt-item-opening"
                      type="number"
                      min="0"
                      step="any"
                      value={itemOpeningStock}
                      onChange={(e) => setItemOpeningStock(e.target.value)}
                      className="h-10"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pvt-item-prate" className="mb-1.5 block text-sm font-medium">
                      Purchase Rate (₹)
                    </label>
                    <Input
                      id="pvt-item-prate"
                      type="number"
                      min="0"
                      step="any"
                      value={itemPurchaseRate}
                      onChange={(e) => setItemPurchaseRate(e.target.value)}
                      placeholder="0.00"
                      className="h-10"
                    />
                  </div>
                  <div>
                    <label htmlFor="pvt-item-srate" className="mb-1.5 block text-sm font-medium">
                      Sale Rate (₹)
                    </label>
                    <Input
                      id="pvt-item-srate"
                      type="number"
                      min="0"
                      step="any"
                      value={itemSaleRate}
                      onChange={(e) => setItemSaleRate(e.target.value)}
                      placeholder="0.00"
                      className="h-10"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <Button type="submit" className="h-10 flex-1 gap-2 cursor-pointer">
                    <Plus className="size-4" aria-hidden="true" />
                    {editingItemId ? "Update Item" : "Save Item"}
                  </Button>
                  {editingItemId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetItemForm}
                      className="h-10 cursor-pointer"
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </form>

              <div className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-2 min-w-0">
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Code</th>
                        <th className="px-4 py-3">Item Name</th>
                        <th className="px-4 py-3">Unit</th>
                        <th className="px-4 py-3 text-right">Purchase Rate</th>
                        <th className="px-4 py-3 text-right">Sale Rate</th>
                        <th className="px-4 py-3 text-right">Opening</th>
                        <th className="px-4 py-3 text-right">Available</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {state.items
                        .filter((i) => {
                          const q = masterSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            i.itemName.toLowerCase().includes(q) ||
                            i.itemCode.toLowerCase().includes(q) ||
                            i.unit.toLowerCase().includes(q)
                          );
                        })
                        .map((item) => {
                          const avail = availableStockMap.get(item.id) ?? item.openingStock;
                          return (
                            <tr key={item.id}>
                              <td className="px-4 py-3 font-mono text-xs">{item.itemCode}</td>
                              <td className="px-4 py-3 font-medium">{item.itemName}</td>
                              <td className="px-4 py-3">{item.unit}</td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {formatMoneyInr(item.purchaseRate)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {formatMoneyInr(item.saleRate)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {item.openingStock}
                              </td>
                              <td className="px-4 py-3 text-right font-bold tabular-nums">
                                {avail}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Edit item ${item.itemName}`}
                                    onClick={() => {
                                      setEditingItemId(item.id);
                                      setItemName(item.itemName);
                                      setItemCode(item.itemCode);
                                      setItemUnit(item.unit);
                                      setItemPurchaseRate(String(item.purchaseRate));
                                      setItemSaleRate(String(item.saleRate));
                                      setItemOpeningStock(String(item.openingStock));
                                    }}
                                    className="h-8 px-2 cursor-pointer"
                                  >
                                    <Pencil className="size-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Delete item ${item.itemName}`}
                                    onClick={() => void handleDeleteItem(item)}
                                    className="h-8 px-2 text-rose-700 hover:text-rose-800 cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      {state.items.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                            No private items yet. Add your first item on the left.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-border">
                  {state.items
                    .filter((i) => {
                      const q = masterSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        i.itemName.toLowerCase().includes(q) ||
                        i.itemCode.toLowerCase().includes(q) ||
                        i.unit.toLowerCase().includes(q)
                      );
                    })
                    .map((item) => {
                      const avail = availableStockMap.get(item.id) ?? item.openingStock;
                      return (
                        <div key={item.id} className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold break-words">{item.itemName}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {item.itemCode} · {item.unit}
                              </p>
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Edit item ${item.itemName}`}
                                onClick={() => {
                                  setEditingItemId(item.id);
                                  setItemName(item.itemName);
                                  setItemCode(item.itemCode);
                                  setItemUnit(item.unit);
                                  setItemPurchaseRate(String(item.purchaseRate));
                                  setItemSaleRate(String(item.saleRate));
                                  setItemOpeningStock(String(item.openingStock));
                                }}
                                className="h-9 px-2.5 cursor-pointer"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Delete item ${item.itemName}`}
                                onClick={() => void handleDeleteItem(item)}
                                className="h-9 px-2.5 text-rose-700 hover:text-rose-800 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 rounded bg-muted/40 p-2 text-xs">
                            <div>
                              <span className="text-muted-foreground">Purchase:</span>{" "}
                              <span className="font-medium tabular-nums">
                                {formatMoneyInr(item.purchaseRate)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground">Sale:</span>{" "}
                              <span className="font-medium tabular-nums">
                                {formatMoneyInr(item.saleRate)}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Opening:</span>{" "}
                              <span className="tabular-nums">{item.openingStock}</span>
                            </div>
                            <div className="text-right font-bold tabular-nums">
                              Available: {avail} {item.unit}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  {state.items.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No private items yet. Add your first item above.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. PURCHASE MODULE ==================== */}
      {activeSection === "purchase" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSavePurchase(e)}
            className="space-y-5 rounded-lg border border-border bg-card p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-semibold">New Purchase Entry</h2>
                <p className="text-xs text-muted-foreground">
                  Increases Private Inventory automatically. Cash/UPI updates Cash Out; Credit keeps
                  Cash Book untouched until paid.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMasterTab("suppliers");
                  switchSection("masters");
                }}
                className="h-8 text-xs cursor-pointer"
              >
                + Manage Suppliers / Items
              </Button>
            </div>

            {(state.suppliers.length === 0 || state.items.length === 0) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <span>
                  {state.suppliers.length === 0
                    ? "Add at least one Private Supplier before saving a Purchase."
                    : "Add at least one Private Item before saving a Purchase."}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setMasterTab(state.suppliers.length === 0 ? "suppliers" : "items");
                    switchSection("masters");
                  }}
                  className="h-7 bg-white text-xs cursor-pointer"
                >
                  {state.suppliers.length === 0 ? "Add Supplier Now" : "Add Item Now"}
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="pvt-pur-supplier" className="mb-1.5 block text-sm font-medium">
                  Select Supplier *
                </label>
                <Select value={purSupplierId} onValueChange={setPurSupplierId}>
                  <SelectTrigger id="pvt-pur-supplier" className="h-10 w-full">
                    <SelectValue placeholder="Choose Supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.suppliers.map((sup) => (
                      <SelectItem key={sup.id} value={sup.id}>
                        {sup.supplierName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label htmlFor="pvt-pur-date" className="mb-1.5 block text-sm font-medium">
                  Date *
                </label>
                <Input
                  id="pvt-pur-date"
                  type="date"
                  value={purDate}
                  onChange={(e) => setPurDate(e.target.value)}
                  className="h-10"
                  required
                />
              </div>

              <div>
                <label htmlFor="pvt-pur-mode" className="mb-1.5 block text-sm font-medium">
                  Payment Mode *
                </label>
                <Select
                  value={purPaymentMode}
                  onValueChange={(v) => setPurPaymentMode(v as PrivatePaymentMode)}
                >
                  <SelectTrigger id="pvt-pur-mode" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Credit">Credit (Unpaid)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Purchase Item Rows */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Purchase Items</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPurRows((prev) => [
                      ...prev,
                      {
                        rowId: `pur-row-${Date.now()}-${prev.length}`,
                        itemId: "",
                        quantity: "1",
                        rate: "",
                      },
                    ])
                  }
                  className="h-8 gap-1.5 text-xs cursor-pointer"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add More Item
                </Button>
              </div>

              <div className="space-y-2.5">
                {purRows.map((row, index) => {
                  const lineAmount = roundMoney(Number(row.quantity || 0) * Number(row.rate || 0));
                  return (
                    <div
                      key={row.rowId}
                      className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`pur-item-${row.rowId}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Select Item #{index + 1}
                        </label>
                        <Select
                          value={row.itemId}
                          onValueChange={(val) => handlePurchaseItemSelect(row.rowId, val)}
                        >
                          <SelectTrigger
                            id={`pur-item-${row.rowId}`}
                            className="h-10 w-full bg-background"
                          >
                            <SelectValue placeholder="Choose Item" />
                          </SelectTrigger>
                          <SelectContent>
                            {state.items.map((itm) => (
                              <SelectItem key={itm.id} value={itm.id}>
                                {itm.itemName} ({itm.itemCode}) · {itm.unit}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`pur-qty-${row.rowId}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Quantity
                        </label>
                        <Input
                          id={`pur-qty-${row.rowId}`}
                          type="number"
                          min="0.001"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            setPurRows((prev) =>
                              prev.map((r) =>
                                r.rowId === row.rowId ? { ...r, quantity: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-10 bg-background"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`pur-rate-${row.rowId}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Rate (₹)
                        </label>
                        <Input
                          id={`pur-rate-${row.rowId}`}
                          type="number"
                          min="0"
                          step="any"
                          value={row.rate}
                          onChange={(e) =>
                            setPurRows((prev) =>
                              prev.map((r) =>
                                r.rowId === row.rowId ? { ...r, rate: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-10 bg-background"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <span className="mb-1 block text-xs font-medium text-muted-foreground">
                          Amount
                        </span>
                        <div className="flex h-10 items-center rounded-md border border-border bg-muted/40 px-3 text-sm font-semibold tabular-nums">
                          {formatMoneyInr(lineAmount)}
                        </div>
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        {purRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove purchase item row ${index + 1}`}
                            onClick={() =>
                              setPurRows((prev) => prev.filter((r) => r.rowId !== row.rowId))
                            }
                            className="h-10 px-2 text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3 sm:items-end">
              <div>
                <label htmlFor="pvt-pur-notes" className="mb-1.5 block text-sm font-medium">
                  Notes (Optional)
                </label>
                <Input
                  id="pvt-pur-notes"
                  value={purNotes}
                  onChange={(e) => setPurNotes(e.target.value)}
                  placeholder="Optional reference or bill memo"
                  className="h-10"
                />
              </div>

              <div>
                {purPaymentMode !== "Credit" ? (
                  <>
                    <label htmlFor="pvt-pur-paid" className="mb-1.5 block text-sm font-medium">
                      Paid Amount (Leave blank for Full Paid)
                    </label>
                    <Input
                      id="pvt-pur-paid"
                      type="number"
                      min="0"
                      step="any"
                      value={purPaidAmount}
                      onChange={(e) => setPurPaidAmount(e.target.value)}
                      placeholder={String(purCalculatedTotal)}
                      className="h-10"
                    />
                  </>
                ) : (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Credit Purchase: ₹0.00 deducted from Cash Book now. Full balance tracked under
                    Payables.
                  </div>
                )}
              </div>

              <div className="flex flex-col items-stretch justify-end gap-2 sm:items-end">
                <p className="text-sm text-muted-foreground">
                  Total Purchase:{" "}
                  <strong className="text-xl text-foreground tabular-nums">
                    {formatMoneyInr(purCalculatedTotal)}
                  </strong>
                </p>
                <Button
                  type="submit"
                  disabled={isSavingPurchase}
                  className="h-11 px-6 text-base font-semibold cursor-pointer"
                >
                  Save Purchase
                </Button>
              </div>
            </div>
          </form>

          {/* Purchase History */}
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-base font-semibold">Purchase Records</h3>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Purchase No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {state.purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">
                        {p.purchaseNumber}
                      </td>
                      <td className="px-4 py-3">{p.date}</td>
                      <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {p.items.map((i) => `${i.itemName} (${i.quantity} ${i.unit})`).join(", ")}
                      </td>
                      <td className="px-4 py-3">{p.paymentMode}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoneyInr(p.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatMoneyInr(p.paidAmount)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                        {formatMoneyInr(p.balanceDue)}
                      </td>
                      <td className="px-4 py-3">
                        <PrivateInvoiceStatusBadge status={p.paymentStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.balanceDue > 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettleTarget({
                                kind: "purchase",
                                id: p.id,
                                docNumber: p.purchaseNumber,
                                partyName: p.supplierName,
                                balanceDue: p.balanceDue,
                              });
                              setSettleDate(todayIso());
                              setSettleAmount(String(p.balanceDue));
                              setSettleMode("Cash");
                              setSettleNote("");
                            }}
                            className="h-8 text-xs cursor-pointer"
                          >
                            Pay Due
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {state.purchases.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                        No purchases saved yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-border">
              {state.purchases.map((p) => (
                <div key={p.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-muted-foreground">
                        {p.purchaseNumber} · {p.date}
                      </p>
                      <p className="text-sm font-semibold break-words">{p.supplierName}</p>
                    </div>
                    <PrivateInvoiceStatusBadge status={p.paymentStatus} />
                  </div>
                  <p className="text-xs text-muted-foreground break-words">
                    {p.items.map((i) => `${i.itemName} (${i.quantity} ${i.unit})`).join(", ")}
                  </p>
                  <div className="grid grid-cols-3 gap-2 rounded bg-muted/40 p-2 text-xs">
                    <div>
                      <p className="text-[10px] text-muted-foreground">Total ({p.paymentMode})</p>
                      <p className="font-semibold tabular-nums">{formatMoneyInr(p.totalAmount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">Paid</p>
                      <p className="tabular-nums">{formatMoneyInr(p.paidAmount)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-muted-foreground">Due</p>
                      <p className="font-semibold text-rose-700 tabular-nums">
                        {formatMoneyInr(p.balanceDue)}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    {p.balanceDue > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettleTarget({
                            kind: "purchase",
                            id: p.id,
                            docNumber: p.purchaseNumber,
                            partyName: p.supplierName,
                            balanceDue: p.balanceDue,
                          });
                          setSettleDate(todayIso());
                          setSettleAmount(String(p.balanceDue));
                          setSettleMode("Cash");
                          setSettleNote("");
                        }}
                        className="h-9 text-xs cursor-pointer"
                      >
                        Pay Due
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">Settled</span>
                    )}
                  </div>
                </div>
              ))}
              {state.purchases.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No purchases saved yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. SALE MODULE ==================== */}
      {activeSection === "sale" && (
        <div className="space-y-6">
          {/* Post-Save Invoice Actions — shown ONLY after a successful sale save */}
          {lastSavedInvoice && (
            <div
              role="region"
              aria-label="Generated invoice actions"
              className="flex flex-col justify-between gap-4 rounded-lg border-2 border-emerald-300 bg-emerald-50 p-5 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-base font-bold text-emerald-900">
                  Sale Saved! Invoice {lastSavedInvoice.invoiceNumber} Generated (No GST)
                </p>
                <p className="mt-1 text-sm text-emerald-800">
                  Customer: <strong>{lastSavedInvoice.customerName}</strong> · Grand Total:{" "}
                  <strong>{formatMoneyInr(lastSavedInvoice.grandTotal)}</strong> · Status:{" "}
                  <strong>{lastSavedInvoice.status}</strong> · Balance Due:{" "}
                  <strong>{formatMoneyInr(lastSavedInvoice.balanceDue)}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setViewingInvoice(lastSavedInvoice)}
                  className="h-10 gap-2 bg-white cursor-pointer"
                >
                  <Eye className="size-4" aria-hidden="true" />
                  View Invoice
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void downloadPrivateInvoicePdf(lastSavedInvoice)}
                  className="h-10 gap-2 bg-white cursor-pointer"
                >
                  <FileDown className="size-4" aria-hidden="true" />
                  Download PDF
                </Button>
                <Button
                  type="button"
                  onClick={() => printPrivateInvoice(lastSavedInvoice)}
                  className="h-10 gap-2 cursor-pointer"
                >
                  <Printer className="size-4" aria-hidden="true" />
                  Print Invoice
                </Button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSaveSale(e)}
            className="space-y-5 rounded-lg border border-border bg-card p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-semibold">New Sale Entry (Without GST)</h2>
                <p className="text-xs text-muted-foreground">
                  Supports multiple items, checks Private Inventory availability automatically, and
                  generates a non-GST Invoice on save.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMasterTab("customers");
                  switchSection("masters");
                }}
                className="h-8 text-xs cursor-pointer"
              >
                + Manage Customers / Items
              </Button>
            </div>

            {(state.customers.length === 0 || state.items.length === 0) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <span>
                  {state.customers.length === 0
                    ? "Add at least one Private Customer before saving a Sale."
                    : "Add at least one Private Item with stock before saving a Sale."}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setMasterTab(state.customers.length === 0 ? "customers" : "items");
                    switchSection("masters");
                  }}
                  className="h-7 bg-white text-xs cursor-pointer"
                >
                  {state.customers.length === 0 ? "Add Customer Now" : "Add Item Now"}
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="pvt-sale-customer" className="mb-1.5 block text-sm font-medium">
                  Select Customer *
                </label>
                <Select value={saleCustomerId} onValueChange={setSaleCustomerId}>
                  <SelectTrigger id="pvt-sale-customer" className="h-10 w-full">
                    <SelectValue placeholder="Choose Customer" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.customers.map((cust) => (
                      <SelectItem key={cust.id} value={cust.id}>
                        {cust.customerName}
                        {cust.phoneNumber ? ` (${cust.phoneNumber})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label htmlFor="pvt-sale-date" className="mb-1.5 block text-sm font-medium">
                  Date *
                </label>
                <Input
                  id="pvt-sale-date"
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="h-10"
                  required
                />
              </div>

              <div>
                <label htmlFor="pvt-sale-mode" className="mb-1.5 block text-sm font-medium">
                  Payment Mode *
                </label>
                <Select
                  value={salePaymentMode}
                  onValueChange={(v) => setSalePaymentMode(v as PrivatePaymentMode)}
                >
                  <SelectTrigger id="pvt-sale-mode" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Credit">Credit (Unpaid)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Sale Multi-Item Rows */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Sale Items</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSaleRows((prev) => [
                      ...prev,
                      {
                        rowId: `sale-row-${Date.now()}-${prev.length}`,
                        itemId: "",
                        quantity: "1",
                        rate: "",
                      },
                    ])
                  }
                  className="h-8 gap-1.5 text-xs cursor-pointer"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add More Item
                </Button>
              </div>

              {saleStockIssues.length > 0 && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                >
                  Insufficient stock: {saleStockIssues.join(" | ")}
                </div>
              )}

              <div className="space-y-2.5">
                {saleRows.map((row, index) => {
                  const selectedItem = state.items.find((i) => i.id === row.itemId);
                  const avail = row.itemId ? (availableStockMap.get(row.itemId) ?? 0) : 0;
                  const lineAmount = roundMoney(Number(row.quantity || 0) * Number(row.rate || 0));
                  return (
                    <div
                      key={row.rowId}
                      className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`sale-item-${row.rowId}`}
                          className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground"
                        >
                          <span>Select Item #{index + 1}</span>
                          {selectedItem && (
                            <span
                              className={`font-semibold ${
                                avail > 0 ? "text-emerald-700" : "text-rose-700"
                              }`}
                            >
                              Available: {avail} {selectedItem.unit}
                            </span>
                          )}
                        </label>
                        <Select
                          value={row.itemId}
                          onValueChange={(val) => handleSaleItemSelect(row.rowId, val)}
                        >
                          <SelectTrigger
                            id={`sale-item-${row.rowId}`}
                            className="h-10 w-full bg-background"
                          >
                            <SelectValue placeholder="Choose Item" />
                          </SelectTrigger>
                          <SelectContent>
                            {state.items.map((itm) => {
                              const st = availableStockMap.get(itm.id) ?? 0;
                              return (
                                <SelectItem key={itm.id} value={itm.id}>
                                  {itm.itemName} ({itm.itemCode}) — Stock: {st} {itm.unit}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`sale-qty-${row.rowId}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Quantity
                        </label>
                        <Input
                          id={`sale-qty-${row.rowId}`}
                          type="number"
                          min="0.001"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            setSaleRows((prev) =>
                              prev.map((r) =>
                                r.rowId === row.rowId ? { ...r, quantity: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-10 bg-background"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`sale-rate-${row.rowId}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Rate (₹)
                        </label>
                        <Input
                          id={`sale-rate-${row.rowId}`}
                          type="number"
                          min="0"
                          step="any"
                          value={row.rate}
                          onChange={(e) =>
                            setSaleRows((prev) =>
                              prev.map((r) =>
                                r.rowId === row.rowId ? { ...r, rate: e.target.value } : r,
                              ),
                            )
                          }
                          className="h-10 bg-background"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <span className="mb-1 block text-xs font-medium text-muted-foreground">
                          Amount
                        </span>
                        <div className="flex h-10 items-center rounded-md border border-border bg-muted/40 px-3 text-sm font-semibold tabular-nums">
                          {formatMoneyInr(lineAmount)}
                        </div>
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        {saleRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove sale item row ${index + 1}`}
                            onClick={() =>
                              setSaleRows((prev) => prev.filter((r) => r.rowId !== row.rowId))
                            }
                            className="h-10 px-2 text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3 sm:items-end">
              <div>
                <label htmlFor="pvt-sale-notes" className="mb-1.5 block text-sm font-medium">
                  Notes (Optional)
                </label>
                <Input
                  id="pvt-sale-notes"
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  placeholder="Optional delivery or memo note"
                  className="h-10"
                />
              </div>

              <div>
                {salePaymentMode !== "Credit" ? (
                  <>
                    <label htmlFor="pvt-sale-received" className="mb-1.5 block text-sm font-medium">
                      Received Amount (Leave blank for Paid)
                    </label>
                    <Input
                      id="pvt-sale-received"
                      type="number"
                      min="0"
                      step="any"
                      value={saleReceivedAmount}
                      onChange={(e) => setSaleReceivedAmount(e.target.value)}
                      placeholder={String(saleGrandTotal)}
                      className="h-10"
                    />
                  </>
                ) : (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Credit Sale: ₹0.00 added to Cash Book now. Invoice marked Unpaid with full
                    Balance Due.
                  </div>
                )}
              </div>

              <div className="flex flex-col items-stretch justify-end gap-2 sm:items-end">
                <p className="text-sm text-muted-foreground">
                  Grand Total (No GST):{" "}
                  <strong className="text-xl text-foreground tabular-nums">
                    {formatMoneyInr(saleGrandTotal)}
                  </strong>
                </p>
                <Button
                  type="submit"
                  disabled={isSavingSale}
                  className="h-11 px-6 text-base font-semibold cursor-pointer"
                >
                  Save Sale
                </Button>
              </div>
            </div>
          </form>

          {/* Sales History */}
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-base font-semibold">Sales History</h3>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Invoice No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3 text-right">Grand Total</th>
                    <th className="px-4 py-3 text-right">Received</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {state.sales.map((s) => {
                    const inv = state.invoices.find((i) => i.id === s.invoiceId);
                    return (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold">
                          {s.invoiceNumber}
                        </td>
                        <td className="px-4 py-3">{s.date}</td>
                        <td className="px-4 py-3 font-medium">{s.customerName}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {s.items.map((i) => `${i.itemName} (${i.quantity} ${i.unit})`).join(", ")}
                        </td>
                        <td className="px-4 py-3">{s.paymentMode}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatMoneyInr(s.grandTotal)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatMoneyInr(s.receivedAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                          {formatMoneyInr(s.balanceDue)}
                        </td>
                        <td className="px-4 py-3">
                          <PrivateInvoiceStatusBadge status={s.paymentStatus} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {inv && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-label={`View invoice ${inv.invoiceNumber}`}
                                onClick={() => setViewingInvoice(inv)}
                                className="h-8 px-2.5 text-xs cursor-pointer"
                              >
                                View
                              </Button>
                            )}
                            {s.balanceDue > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setSettleTarget({
                                    kind: "sale",
                                    id: s.id,
                                    docNumber: s.invoiceNumber,
                                    partyName: s.customerName,
                                    balanceDue: s.balanceDue,
                                  });
                                  setSettleDate(todayIso());
                                  setSettleAmount(String(s.balanceDue));
                                  setSettleMode("Cash");
                                  setSettleNote("");
                                }}
                                className="h-8 px-2.5 text-xs cursor-pointer"
                              >
                                Collect Due
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {state.sales.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                        No sales recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-border">
              {state.sales.map((s) => {
                const inv = state.invoices.find((i) => i.id === s.invoiceId);
                return (
                  <div key={s.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-muted-foreground">
                          {s.invoiceNumber} · {s.date}
                        </p>
                        <p className="text-sm font-semibold break-words">{s.customerName}</p>
                      </div>
                      <PrivateInvoiceStatusBadge status={s.paymentStatus} />
                    </div>
                    <p className="text-xs text-muted-foreground break-words">
                      {s.items.map((i) => `${i.itemName} (${i.quantity} ${i.unit})`).join(", ")}
                    </p>
                    <div className="grid grid-cols-3 gap-2 rounded bg-muted/40 p-2 text-xs">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Total ({s.paymentMode})</p>
                        <p className="font-semibold tabular-nums">{formatMoneyInr(s.grandTotal)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Received</p>
                        <p className="tabular-nums">{formatMoneyInr(s.receivedAmount)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">Due</p>
                        <p className="font-semibold text-rose-700 tabular-nums">
                          {formatMoneyInr(s.balanceDue)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      {inv && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`View invoice ${inv.invoiceNumber}`}
                          onClick={() => setViewingInvoice(inv)}
                          className="h-9 px-3 text-xs cursor-pointer"
                        >
                          View
                        </Button>
                      )}
                      {s.balanceDue > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setSettleTarget({
                              kind: "sale",
                              id: s.id,
                              docNumber: s.invoiceNumber,
                              partyName: s.customerName,
                              balanceDue: s.balanceDue,
                            });
                            setSettleDate(todayIso());
                            setSettleAmount(String(s.balanceDue));
                            setSettleMode("Cash");
                            setSettleNote("");
                          }}
                          className="h-9 px-3 text-xs cursor-pointer"
                        >
                          Collect Due
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              {state.sales.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No sales recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5. CASH BOOK ==================== */}
      {activeSection === "cashbook" && (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-card p-4 sm:p-5 sm:flex-row sm:items-center">
            <div className="grid grid-cols-2 gap-4 sm:gap-6 sm:grid-cols-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Opening Balance</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <p className="text-base sm:text-lg font-bold tabular-nums">
                    {formatMoneyInr(summary.openingCashBalance)}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Edit opening cash balance"
                    onClick={() => {
                      setOpeningBalanceInput(String(summary.openingCashBalance));
                      setOpeningBalanceDialogOpen(true);
                    }}
                    className="h-7 px-1.5 cursor-pointer"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">+ Total Cash In</p>
                <p className="mt-1 text-base sm:text-lg font-bold text-emerald-700 tabular-nums">
                  {formatMoneyInr(summary.totalCashIn)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">− Total Cash Out</p>
                <p className="mt-1 text-base sm:text-lg font-bold text-rose-700 tabular-nums">
                  {formatMoneyInr(summary.totalCashOut)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">= Current Balance</p>
                <p className="mt-1 text-lg sm:text-xl font-bold text-foreground tabular-nums">
                  {formatMoneyInr(summary.currentCashBalance)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => openQuickCashModal("Cash In")}
                className="h-10 gap-2 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
              >
                <ArrowDownLeft className="size-4" aria-hidden="true" />
                Add Cash In
              </Button>
              <Button
                type="button"
                onClick={() => openQuickCashModal("Cash Out")}
                className="h-10 gap-2 bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                <ArrowUpRight className="size-4" aria-hidden="true" />
                Add Cash Out
              </Button>
            </div>
          </div>

          <div className="relative w-full sm:w-80">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search cash book entries"
              placeholder="Search by date, description, or mode..."
              value={cashSearch}
              onChange={(e) => setCashSearch(e.target.value)}
              className="h-10 pl-9"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Section 1: Cash In */}
            <section className="overflow-hidden rounded-lg border border-border bg-card min-w-0">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-emerald-50/70 px-4 py-3">
                <h2 className="text-base font-bold text-emerald-900">
                  Cash In ({cashInTransactions.length})
                </h2>
                <span className="text-sm font-bold text-emerald-800 tabular-nums">
                  {formatMoneyInr(summary.totalCashIn)}
                </span>
              </div>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-left text-sm">
                  <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Description</th>
                      <th className="px-4 py-2.5">Mode</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {cashInTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs">{tx.date}</td>
                        <td className="px-4 py-2.5 font-medium">{tx.description}</td>
                        <td className="px-4 py-2.5 text-xs">{tx.paymentMode}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                          {formatMoneyInr(tx.amount)}
                        </td>
                      </tr>
                    ))}
                    {cashInTransactions.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                          No Cash In entries yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="sm:hidden divide-y divide-border">
                {cashInTransactions.map((tx) => (
                  <div key={tx.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium break-words">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {tx.date} · {tx.paymentMode}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-bold text-emerald-700 tabular-nums">
                      +{formatMoneyInr(tx.amount)}
                    </p>
                  </div>
                ))}
                {cashInTransactions.length === 0 && (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No Cash In entries yet.
                  </p>
                )}
              </div>
            </section>

            {/* Section 2: Cash Out */}
            <section className="overflow-hidden rounded-lg border border-border bg-card min-w-0">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-rose-50/70 px-4 py-3">
                <h2 className="text-base font-bold text-rose-900">
                  Cash Out ({cashOutTransactions.length})
                </h2>
                <span className="text-sm font-bold text-rose-800 tabular-nums">
                  {formatMoneyInr(summary.totalCashOut)}
                </span>
              </div>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-left text-sm">
                  <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Description</th>
                      <th className="px-4 py-2.5">Mode</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {cashOutTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs">{tx.date}</td>
                        <td className="px-4 py-2.5 font-medium">{tx.description}</td>
                        <td className="px-4 py-2.5 text-xs">{tx.paymentMode}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-rose-700 tabular-nums">
                          {formatMoneyInr(tx.amount)}
                        </td>
                      </tr>
                    ))}
                    {cashOutTransactions.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                          No Cash Out entries yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="sm:hidden divide-y divide-border">
                {cashOutTransactions.map((tx) => (
                  <div key={tx.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium break-words">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {tx.date} · {tx.paymentMode}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-bold text-rose-700 tabular-nums">
                      −{formatMoneyInr(tx.amount)}
                    </p>
                  </div>
                ))}
                {cashOutTransactions.length === 0 && (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No Cash Out entries yet.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== 6. PRIVATE INVENTORY ==================== */}
      {activeSection === "inventory" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Private Items</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{stockSummary.length}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Total Available Qty
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{summary.availableStock}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Stock Value (Cost)
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {formatMoneyInr(
                  stockSummary.reduce((sum, row) => sum + row.stockValueAtPurchase, 0),
                )}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Stock Value (Sale)
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {formatMoneyInr(stockSummary.reduce((sum, row) => sum + row.stockValueAtSale, 0))}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-base font-semibold">Item-wise Private Stock</h2>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Item Code</th>
                    <th className="px-4 py-3">Item Name</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3 text-right">Opening Stock</th>
                    <th className="px-4 py-3 text-right">Purchased (+)</th>
                    <th className="px-4 py-3 text-right">Sold (−)</th>
                    <th className="px-4 py-3 text-right">Available Stock</th>
                    <th className="px-4 py-3 text-right">Value (Cost)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stockSummary.map((row) => (
                    <tr key={row.itemId}>
                      <td className="px-4 py-3 font-mono text-xs">{row.itemCode}</td>
                      <td className="px-4 py-3 font-medium">{row.itemName}</td>
                      <td className="px-4 py-3">{row.unit}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.openingStock}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                        +{row.purchasedQty}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-700 tabular-nums">
                        −{row.soldQty}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {row.availableStock}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoneyInr(row.stockValueAtPurchase)}
                      </td>
                    </tr>
                  ))}
                  {stockSummary.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                        No items in Private Inventory yet. Add items under Masters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-border">
              {stockSummary.map((row) => (
                <div key={row.itemId} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold break-words">{row.itemName}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {row.itemCode} · {row.unit}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] text-muted-foreground">Available</p>
                      <p className="text-sm font-bold tabular-nums">{row.availableStock}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 rounded bg-muted/40 p-2 text-xs">
                    <div>
                      <p className="text-[10px] text-muted-foreground">Opening</p>
                      <p className="tabular-nums">{row.openingStock}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">In (+)</p>
                      <p className="text-emerald-700 tabular-nums">+{row.purchasedQty}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">Out (−)</p>
                      <p className="text-rose-700 tabular-nums">−{row.soldQty}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-muted-foreground">Value</p>
                      <p className="font-semibold tabular-nums">
                        {formatMoneyInr(row.stockValueAtPurchase)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
              {stockSummary.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No items in Private Inventory yet. Add items under Masters.
                </p>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-base font-semibold">Private Stock Movement History</h2>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {state.stockMovements.slice(0, 50).map((mov) => (
                    <tr key={mov.id}>
                      <td className="px-4 py-2.5 text-xs">{mov.date}</td>
                      <td className="px-4 py-2.5 font-medium">
                        {mov.itemName}{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({mov.itemCode})
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${
                            mov.direction === "Sale"
                              ? "bg-rose-50 text-rose-800"
                              : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {mov.direction}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        {mov.direction === "Sale" ? "−" : "+"}
                        {mov.quantity} {mov.unit}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{mov.reference}</td>
                    </tr>
                  ))}
                  {state.stockMovements.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No stock movements yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-border">
              {state.stockMovements.slice(0, 50).map((mov) => (
                <div key={mov.id} className="p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">
                        {mov.itemName}{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({mov.itemCode})
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">{mov.date}</p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${
                        mov.direction === "Sale"
                          ? "bg-rose-50 text-rose-800"
                          : "bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      {mov.direction}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground break-words">{mov.reference}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {mov.direction === "Sale" ? "−" : "+"}
                      {mov.quantity} {mov.unit}
                    </span>
                  </div>
                </div>
              ))}
              {state.stockMovements.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No stock movements yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 7. INVOICES (NO GST) ==================== */}
      {activeSection === "invoices" && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-base font-semibold">
              Saved Non-GST Invoices ({state.invoices.length})
            </h2>
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Invoice Number</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer Details</th>
                  <th className="px-4 py-3">Payment Mode</th>
                  <th className="px-4 py-3 text-right">Grand Total</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3">{inv.date}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{inv.customerName}</p>
                      <p className="text-xs text-muted-foreground">{inv.customerPhone || "—"}</p>
                    </td>
                    <td className="px-4 py-3">{inv.paymentMode}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatMoneyInr(inv.grandTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                      {formatMoneyInr(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-3">
                      <PrivateInvoiceStatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`View invoice ${inv.invoiceNumber}`}
                          onClick={() => setViewingInvoice(inv)}
                          className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          View Invoice
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Download PDF ${inv.invoiceNumber}`}
                          onClick={() => void downloadPrivateInvoicePdf(inv)}
                          className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                        >
                          <FileDown className="size-3.5" aria-hidden="true" />
                          PDF
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Print invoice ${inv.invoiceNumber}`}
                          onClick={() => printPrivateInvoice(inv)}
                          className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                        >
                          <Printer className="size-3.5" aria-hidden="true" />
                          Print
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {state.invoices.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                      No invoices generated yet. Complete a Sale to generate an invoice without GST.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-border">
            {state.invoices.map((inv) => (
              <div key={inv.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-muted-foreground">
                      {inv.invoiceNumber} · {inv.date}
                    </p>
                    <p className="text-sm font-semibold break-words">{inv.customerName}</p>
                    <p className="text-xs text-muted-foreground">
                      {inv.customerPhone || "No phone"}
                    </p>
                  </div>
                  <PrivateInvoiceStatusBadge status={inv.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded bg-muted/40 p-2 text-xs">
                  <div>
                    <p className="text-[10px] text-muted-foreground">Mode</p>
                    <p className="font-medium">{inv.paymentMode}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Total</p>
                    <p className="font-semibold tabular-nums">{formatMoneyInr(inv.grandTotal)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-muted-foreground">Due</p>
                    <p className="font-semibold text-rose-700 tabular-nums">
                      {formatMoneyInr(inv.balanceDue)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`View invoice ${inv.invoiceNumber}`}
                    onClick={() => setViewingInvoice(inv)}
                    className="h-9 gap-1 px-2.5 text-xs cursor-pointer"
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    View
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Download PDF ${inv.invoiceNumber}`}
                    onClick={() => void downloadPrivateInvoicePdf(inv)}
                    className="h-9 gap-1 px-2.5 text-xs cursor-pointer"
                  >
                    <FileDown className="size-3.5" aria-hidden="true" />
                    PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Print invoice ${inv.invoiceNumber}`}
                    onClick={() => printPrivateInvoice(inv)}
                    className="h-9 gap-1 px-2.5 text-xs cursor-pointer"
                  >
                    <Printer className="size-3.5" aria-hidden="true" />
                    Print
                  </Button>
                </div>
              </div>
            ))}
            {state.invoices.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No invoices generated yet. Complete a Sale to generate an invoice without GST.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================== 8. REPORTS (ALL 7) ==================== */}
      {activeSection === "reports" && <PrivateReportsSection state={state} />}

      {/* ==================== DIALOGS ==================== */}
      {/* Quick Cash In / Cash Out Modal */}
      <Dialog open={cashModalOpen} onOpenChange={setCashModalOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="size-5" aria-hidden="true" />
              {cashModalDirection === "Cash In" ? "Record Cash In" : "Record Cash Out"}
            </DialogTitle>
            <DialogDescription>
              Add a manual {cashModalDirection.toLowerCase()} entry to your Private Cash Book.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveManualCash(e)} className="space-y-4">
            <div>
              <label htmlFor="pvt-cash-date" className="mb-1.5 block text-sm font-medium">
                Date *
              </label>
              <Input
                id="pvt-cash-date"
                type="date"
                value={cashDate}
                onChange={(e) => setCashDate(e.target.value)}
                className="h-10"
                required
              />
            </div>
            <div>
              <label htmlFor="pvt-cash-desc" className="mb-1.5 block text-sm font-medium">
                Description *
              </label>
              <Input
                id="pvt-cash-desc"
                value={cashDescription}
                onChange={(e) => setCashDescription(e.target.value)}
                placeholder={
                  cashModalDirection === "Cash In"
                    ? "e.g. Owner Cash Deposit"
                    : "e.g. Transport / Shop Expense"
                }
                className="h-10"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pvt-cash-amount" className="mb-1.5 block text-sm font-medium">
                  Amount (₹) *
                </label>
                <Input
                  id="pvt-cash-amount"
                  type="number"
                  min="0.01"
                  step="any"
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-10"
                  required
                />
              </div>
              <div>
                <label htmlFor="pvt-cash-mode" className="mb-1.5 block text-sm font-medium">
                  Payment Mode *
                </label>
                <Select value={cashMode} onValueChange={(v) => setCashMode(v as PrivateCashMode)}>
                  <SelectTrigger id="pvt-cash-mode" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCashModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                className={`cursor-pointer ${
                  cashModalDirection === "Cash In"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                Save {cashModalDirection}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Opening Cash Balance Modal */}
      <Dialog open={openingBalanceDialogOpen} onOpenChange={setOpeningBalanceDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IndianRupee className="size-5" aria-hidden="true" />
              Set Opening Cash Balance
            </DialogTitle>
            <DialogDescription>
              Current Cash Balance = Opening Balance + Total Cash In − Total Cash Out
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveOpeningBalance(e)} className="space-y-4">
            <div>
              <label htmlFor="pvt-opening-bal" className="mb-1.5 block text-sm font-medium">
                Opening Balance (₹)
              </label>
              <Input
                id="pvt-opening-bal"
                type="number"
                min="0"
                step="any"
                value={openingBalanceInput}
                onChange={(e) => setOpeningBalanceInput(e.target.value)}
                className="h-10"
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpeningBalanceDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="cursor-pointer">
                Save Opening Balance
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Collect Due / Pay Due Modal */}
      <Dialog open={Boolean(settleTarget)} onOpenChange={(open) => !open && setSettleTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>
              {settleTarget?.kind === "sale"
                ? `Collect Due — ${settleTarget.docNumber}`
                : `Pay Due — ${settleTarget?.docNumber}`}
            </DialogTitle>
            <DialogDescription>
              {settleTarget?.partyName} · Balance Due:{" "}
              {formatMoneyInr(settleTarget?.balanceDue ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmSettlement(e)} className="space-y-4">
            <div>
              <label htmlFor="pvt-settle-date" className="mb-1.5 block text-sm font-medium">
                Date *
              </label>
              <Input
                id="pvt-settle-date"
                type="date"
                value={settleDate}
                onChange={(e) => setSettleDate(e.target.value)}
                className="h-10"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pvt-settle-amt" className="mb-1.5 block text-sm font-medium">
                  Amount (₹) *
                </label>
                <Input
                  id="pvt-settle-amt"
                  type="number"
                  min="0.01"
                  max={settleTarget?.balanceDue}
                  step="any"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="h-10"
                  required
                />
              </div>
              <div>
                <label htmlFor="pvt-settle-mode" className="mb-1.5 block text-sm font-medium">
                  Payment Mode *
                </label>
                <Select
                  value={settleMode}
                  onValueChange={(v) => setSettleMode(v as PrivateCashMode)}
                >
                  <SelectTrigger id="pvt-settle-mode" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label htmlFor="pvt-settle-note" className="mb-1.5 block text-sm font-medium">
                Note (Optional)
              </label>
              <Input
                id="pvt-settle-note"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                placeholder="Optional note"
                className="h-10"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSettleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" className="cursor-pointer">
                Confirm &amp; Update Cash Book
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Non-GST Private Invoice Modal */}
      <PrivateInvoiceModal
        invoice={viewingInvoice}
        open={Boolean(viewingInvoice)}
        onOpenChange={(open) => {
          if (!open) setViewingInvoice(null);
        }}
      />
    </div>
  );
}
