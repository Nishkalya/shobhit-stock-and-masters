import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Plus,
  Receipt,
  Route,
  Scale,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  Warehouse,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildBindingPurchaseListItems,
  parsePurchaseListPayload,
  resolveContractRate,
} from "@/lib/purchase-list-parser";
import type {
  BindingPurchaseList,
  BindingPurchaseListItem,
  DynamicReceipt,
  DynamicReceiptItem,
  DynamicRouteDetails,
  DynamicRouteType,
  IngestionSource,
  VendorContract,
  VendorInvoice,
  VendorInvoiceLine,
} from "@/types/procurement";

export type MasterLookupOption = {
  id: string;
  code: string;
  name: string;
  status: string;
};

export type ForecastPoItem = {
  id: string;
  itemName: string;
  code: string;
  expectedQty: number;
};

export type ForecastPoRecord = {
  id: string;
  poNumber: string;
  supplierName: string;
  date: string;
  status: "Pending" | "Received" | "Partial";
  items: ForecastPoItem[];
};

const TODAY_ISO = new Date().toISOString().slice(0, 10);

function formatCurrency(val: number): string {
  return `₹${val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* -------------------------------------------------------------------------- */
/* MODULE 1: Non-Binding PO (Forecast Only) & Vendor Contract Rate Card       */
/* -------------------------------------------------------------------------- */

export function NonBindingPoContractsModule({
  purchaseOrders,
  vendorContracts,
  supplierOptions,
  itemOptions,
  isSaving,
  onSavePo,
  onSaveContract,
  onToggleContractStatus,
  onNavigateToPurchaseList,
}: {
  purchaseOrders: ForecastPoRecord[];
  vendorContracts: VendorContract[];
  supplierOptions: MasterLookupOption[];
  itemOptions: MasterLookupOption[];
  isSaving: boolean;
  onSavePo: (payload: {
    poNumber: string;
    supplierName: string;
    date: string;
    items: ForecastPoItem[];
  }) => Promise<boolean>;
  onSaveContract: (payload: {
    contractCode: string;
    supplierName: string;
    itemCode: string;
    itemName: string;
    unitRate: number;
    effectiveFrom: string;
    validUntil: string;
  }) => Promise<boolean>;
  onToggleContractStatus: (id: string, current: "Active" | "Expired") => Promise<void>;
  onNavigateToPurchaseList: (poId: string) => void;
}) {
  // Non-Binding PO state
  const [poNumber, setPoNumber] = useState(() => `FPO-${Math.floor(1000 + Math.random() * 9000)}`);
  const [poSupplier, setPoSupplier] = useState("");
  const [poDate, setPoDate] = useState(TODAY_ISO);
  const [poItemCode, setPoItemCode] = useState("");
  const [poItemName, setPoItemName] = useState("");
  const [poItemQty, setPoItemQty] = useState("10");
  const [draftPoItems, setDraftPoItems] = useState<ForecastPoItem[]>([]);

  // Vendor Contract & Rate Card state
  const [contractCode, setContractCode] = useState(
    () => `CTR-${Math.floor(100 + Math.random() * 900)}`,
  );
  const [contractSupplier, setContractSupplier] = useState("");
  const [contractItemCode, setContractItemCode] = useState("");
  const [contractItemName, setContractItemName] = useState("");
  const [contractRate, setContractRate] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(TODAY_ISO);
  const [validUntil, setValidUntil] = useState("2027-03-31");

  function handleSelectPoItemMaster(masterId: string) {
    const found = itemOptions.find((i) => i.id === masterId);
    if (found) {
      setPoItemCode(found.code);
      setPoItemName(found.name);
    }
  }

  function handleSelectContractItemMaster(masterId: string) {
    const found = itemOptions.find((i) => i.id === masterId);
    if (found) {
      setContractItemCode(found.code);
      setContractItemName(found.name);
    }
  }

  function addLineToDraftPo() {
    const code = poItemCode.trim();
    const name = poItemName.trim();
    const qty = Number(poItemQty);
    if (!code || !name || !Number.isFinite(qty) || qty <= 0) {
      toast.error("Enter item code, item name, and a positive forecast quantity.");
      return;
    }
    setDraftPoItems((prev) => [
      ...prev,
      { id: globalThis.crypto.randomUUID(), code, itemName: name, expectedQty: qty },
    ]);
    setPoItemCode("");
    setPoItemName("");
    setPoItemQty("10");
  }

  async function submitForecastPo(e: FormEvent) {
    e.preventDefault();
    if (!poNumber.trim() || !poSupplier.trim() || draftPoItems.length === 0) {
      toast.error("Provide PO Number, Supplier, and at least one forecast line item.");
      return;
    }
    const ok = await onSavePo({
      poNumber: poNumber.trim(),
      supplierName: poSupplier.trim(),
      date: poDate,
      items: draftPoItems,
    });
    if (ok) {
      setPoNumber(`FPO-${Math.floor(1000 + Math.random() * 9000)}`);
      setDraftPoItems([]);
    }
  }

  async function submitContract(e: FormEvent) {
    e.preventDefault();
    const rateNum = Number(contractRate);
    if (
      !contractCode.trim() ||
      !contractSupplier.trim() ||
      !contractItemCode.trim() ||
      !contractItemName.trim() ||
      !Number.isFinite(rateNum) ||
      rateNum < 0
    ) {
      toast.error("Complete all contract fields and provide a valid unit rate.");
      return;
    }
    const ok = await onSaveContract({
      contractCode: contractCode.trim(),
      supplierName: contractSupplier.trim(),
      itemCode: contractItemCode.trim(),
      itemName: contractItemName.trim(),
      unitRate: rateNum,
      effectiveFrom,
      validUntil,
    });
    if (ok) {
      setContractCode(`CTR-${Math.floor(100 + Math.random() * 900)}`);
      setContractItemCode("");
      setContractItemName("");
      setContractRate("");
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary mb-2">
            Module 1 · Forecast Only + Auto-Pricing Engine
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
            Non-Binding PO &amp; Vendor Contract Rate Card
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create non-binding forecast POs and maintain active vendor rate contracts that
            auto-price incoming Purchase Lists.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          <div className="rounded-lg border border-border bg-card px-4 py-2.5">
            <p className="text-muted-foreground">Forecast POs</p>
            <p className="text-lg font-semibold tabular-nums">{purchaseOrders.length}</p>
          </div>
          <div className="rounded-lg border border-border bg-card px-4 py-2.5">
            <p className="text-muted-foreground">Active Rate Cards</p>
            <p className="text-lg font-semibold tabular-nums text-success">
              {vendorContracts.filter((c) => c.status === "Active").length}
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        {/* Left: Non-Binding PO Builder */}
        <section className="rounded-lg border border-border bg-card p-6 shadow-xs space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <FileText className="size-4 text-primary" aria-hidden="true" />
                Create Non-Binding PO
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Forecast only — later overridden by Binding Purchase List &amp; excluded from AP
                2-Way Match.
              </p>
            </div>
            <span className="rounded bg-warning/15 px-2 py-1 text-[11px] font-medium text-warning">
              Forecast Only
            </span>
          </div>

          <form onSubmit={submitForecastPo} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="nb-po-num" className="text-xs font-medium text-muted-foreground">
                  Forecast PO #
                </label>
                <Input
                  id="nb-po-num"
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nb-po-date" className="text-xs font-medium text-muted-foreground">
                  Forecast Date
                </label>
                <Input
                  id="nb-po-date"
                  type="date"
                  value={poDate}
                  onChange={(e) => setPoDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="nb-po-supplier"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Supplier Name
                </label>
                {supplierOptions.length > 0 ? (
                  <Select value={poSupplier} onValueChange={setPoSupplier}>
                    <SelectTrigger id="nb-po-supplier">
                      <SelectValue placeholder="Choose supplier" />
                    </SelectTrigger>
                    <SelectContent>
                      {supplierOptions.map((s) => (
                        <SelectItem key={s.id} value={s.name}>
                          {s.name} ({s.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="nb-po-supplier"
                    placeholder="Enter supplier name"
                    value={poSupplier}
                    onChange={(e) => setPoSupplier(e.target.value)}
                    required
                  />
                )}
              </div>
            </div>

            {supplierOptions.length > 0 && (
              <div className="space-y-1">
                <label
                  htmlFor="nb-po-supplier-custom"
                  className="text-[11px] text-muted-foreground"
                >
                  Or type supplier manually
                </label>
                <Input
                  id="nb-po-supplier-custom"
                  placeholder="Optional custom supplier name"
                  value={poSupplier}
                  onChange={(e) => setPoSupplier(e.target.value)}
                />
              </div>
            )}

            <div className="rounded-md border border-border bg-muted/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold">Add Forecast Line Item</p>
                {itemOptions.length > 0 && (
                  <Select onValueChange={handleSelectPoItemMaster}>
                    <SelectTrigger className="h-8 w-56 text-xs">
                      <SelectValue placeholder="Quick-fill from Items Master" />
                    </SelectTrigger>
                    <SelectContent>
                      {itemOptions.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.code} — {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <Input
                  className="sm:col-span-3"
                  placeholder="SKU / Code"
                  value={poItemCode}
                  onChange={(e) => setPoItemCode(e.target.value)}
                />
                <Input
                  className="sm:col-span-5"
                  placeholder="Item description"
                  value={poItemName}
                  onChange={(e) => setPoItemName(e.target.value)}
                />
                <Input
                  className="sm:col-span-2"
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={poItemQty}
                  onChange={(e) => setPoItemQty(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={addLineToDraftPo}
                  className="sm:col-span-2 gap-1 cursor-pointer"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add
                </Button>
              </div>

              {draftPoItems.length > 0 && (
                <div className="overflow-x-auto rounded border border-border bg-background">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Item</th>
                        <th className="px-3 py-2">Forecast Qty</th>
                        <th className="px-3 py-2">Contract Rate Preview</th>
                        <th className="px-3 py-2 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {draftPoItems.map((line) => {
                        const rateMatch = resolveContractRate(
                          vendorContracts,
                          poSupplier,
                          line.code,
                          line.itemName,
                        );
                        return (
                          <tr key={line.id}>
                            <td className="px-3 py-2 font-mono">{line.code}</td>
                            <td className="px-3 py-2 font-medium">{line.itemName}</td>
                            <td className="px-3 py-2 font-mono">{line.expectedQty}</td>
                            <td className="px-3 py-2">
                              {rateMatch ? (
                                <span className="text-success font-mono">
                                  {formatCurrency(rateMatch.unitRate)} ({rateMatch.contractCode})
                                </span>
                              ) : (
                                <span className="text-muted-foreground">No active contract</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setDraftPoItems((prev) => prev.filter((p) => p.id !== line.id))
                                }
                                className="h-7 px-2 text-destructive cursor-pointer"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving} className="cursor-pointer gap-1.5">
                <Check className="size-4" aria-hidden="true" />
                {isSaving ? "Saving..." : "Save Non-Binding Forecast PO"}
              </Button>
            </div>
          </form>
        </section>

        {/* Right: Vendor Contract & Rate Card (Auto-Pricing Engine) */}
        <section className="rounded-lg border border-border bg-card p-6 shadow-xs space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Scale className="size-4 text-primary" aria-hidden="true" />
                Vendor Contract &amp; Rate Card
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Auto-Pricing Engine automatically assigns locked contract rates when Module 2
                ingests Purchase Lists.
              </p>
            </div>
            <span className="rounded bg-success/15 px-2 py-1 text-[11px] font-medium text-success">
              Auto-Pricing Engine
            </span>
          </div>

          <form onSubmit={submitContract} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="ctr-code" className="text-xs font-medium text-muted-foreground">
                  Contract Code
                </label>
                <Input
                  id="ctr-code"
                  value={contractCode}
                  onChange={(e) => setContractCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ctr-supplier" className="text-xs font-medium text-muted-foreground">
                  Vendor / Supplier
                </label>
                <Input
                  id="ctr-supplier"
                  placeholder="Exact supplier name"
                  value={contractSupplier}
                  onChange={(e) => setContractSupplier(e.target.value)}
                  list="contract-suppliers-list"
                  required
                />
                <datalist id="contract-suppliers-list">
                  {supplierOptions.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
            </div>

            {itemOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Quick-fill Item from Master
                </label>
                <Select onValueChange={handleSelectContractItemMaster}>
                  <SelectTrigger>
                    <SelectValue placeholder="Optional: pick item master" />
                  </SelectTrigger>
                  <SelectContent>
                    {itemOptions.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.code} — {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="ctr-item-code"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Item Code / SKU
                </label>
                <Input
                  id="ctr-item-code"
                  placeholder="e.g. ITM-101"
                  value={contractItemCode}
                  onChange={(e) => setContractItemCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="ctr-item-name"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Item Name
                </label>
                <Input
                  id="ctr-item-name"
                  placeholder="e.g. Steel Rod"
                  value={contractItemName}
                  onChange={(e) => setContractItemName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ctr-rate" className="text-xs font-medium text-muted-foreground">
                  Locked Unit Rate (₹)
                </label>
                <Input
                  id="ctr-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={contractRate}
                  onChange={(e) => setContractRate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="ctr-from" className="text-xs font-medium text-muted-foreground">
                  Effective From
                </label>
                <Input
                  id="ctr-from"
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ctr-until" className="text-xs font-medium text-muted-foreground">
                  Valid Until
                </label>
                <Input
                  id="ctr-until"
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving} className="cursor-pointer gap-1.5">
                <Plus className="size-4" aria-hidden="true" />
                {isSaving ? "Saving..." : "Save Contract Rate Card"}
              </Button>
            </div>
          </form>
        </section>
      </div>

      {/* Forecast PO Registry */}
      <section className="rounded-lg border border-border bg-card shadow-xs overflow-hidden">
        <div className="border-b border-border px-6 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Non-Binding Forecast PO Registry</h3>
            <p className="text-xs text-muted-foreground">
              Reference forecasts only — pass any PO to Module 2 for binding Purchase List
              ingestion.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Forecast PO #</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Forecast Lines</th>
                <th className="px-4 py-3">Binding Rule</th>
                <th className="px-4 py-3 text-right">Next Step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {purchaseOrders.map((po) => (
                <tr key={po.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono font-semibold">{po.poNumber}</td>
                  <td className="px-4 py-3 font-medium">{po.supplierName}</td>
                  <td className="px-4 py-3 text-muted-foreground">{po.date}</td>
                  <td className="px-4 py-3">
                    {po.items.map((i) => `${i.code} (${i.expectedQty})`).join(", ") || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                      Forecast Only · Excluded from AP
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onNavigateToPurchaseList(po.id)}
                      className="h-7 gap-1 text-xs cursor-pointer"
                    >
                      Ingest Purchase List
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
              {purchaseOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No Non-Binding Forecast POs created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Contract Rate Card Directory */}
      <section className="rounded-lg border border-border bg-card shadow-xs overflow-hidden">
        <div className="border-b border-border px-6 py-4">
          <h3 className="text-base font-semibold">Active &amp; Historical Contract Rate Cards</h3>
          <p className="text-xs text-muted-foreground">
            Click status badge to toggle Active / Expired in Supabase.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Contract Code</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Auto-Price Rate</th>
                <th className="px-4 py-3">Validity Window</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {vendorContracts.map((c) => (
                <tr key={c.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono font-semibold">{c.contractCode}</td>
                  <td className="px-4 py-3 font-medium">{c.supplierName}</td>
                  <td className="px-4 py-3">
                    {c.itemName}{" "}
                    <span className="font-mono text-muted-foreground">({c.itemCode})</span>
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-primary">
                    {formatCurrency(c.unitRate)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {c.effectiveFrom} → {c.validUntil}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void onToggleContractStatus(c.id, c.status)}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        c.status === "Active"
                          ? "bg-success/15 text-success hover:bg-success/25"
                          : "bg-muted text-muted-foreground hover:bg-muted/80"
                      }`}
                    >
                      {c.status}
                    </button>
                  </td>
                </tr>
              ))}
              {vendorContracts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No Vendor Contract Rate Cards defined yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MODULE 2: Purchase List Ingestion (EDI / CSV / OCR)                        */
/* -------------------------------------------------------------------------- */

export function PurchaseListIngestionModule({
  purchaseOrders,
  vendorContracts,
  purchaseLists,
  initialSelectedPoId,
  isSaving,
  onSavePurchaseList,
  onNavigateToReceiving,
}: {
  purchaseOrders: ForecastPoRecord[];
  vendorContracts: VendorContract[];
  purchaseLists: BindingPurchaseList[];
  initialSelectedPoId: string;
  isSaving: boolean;
  onSavePurchaseList: (payload: {
    listNumber: string;
    poId: string;
    poNumber: string;
    supplierName: string;
    sourceFormat: IngestionSource;
    rawPayload: string;
    items: BindingPurchaseListItem[];
  }) => Promise<boolean>;
  onNavigateToReceiving: (purchaseListId: string) => void;
}) {
  const [selectedPoId, setSelectedPoId] = useState<string>(initialSelectedPoId || "standalone");
  const [listNumber, setListNumber] = useState(
    () => `BPL-${Math.floor(1000 + Math.random() * 9000)}`,
  );
  const [supplierName, setSupplierName] = useState(() => {
    const matched = purchaseOrders.find((p) => p.id === initialSelectedPoId);
    return matched?.supplierName ?? "";
  });
  const [sourceFormat, setSourceFormat] = useState<IngestionSource>("CSV");
  const [rawPayload, setRawPayload] = useState("");
  const [parsedItems, setParsedItems] = useState<BindingPurchaseListItem[]>([]);

  // Manual row append helper
  const [manualCode, setManualCode] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualQty, setManualQty] = useState("1");
  const [manualRate, setManualRate] = useState("0");

  const activePo = purchaseOrders.find((p) => p.id === selectedPoId);

  function handlePoChange(nextId: string) {
    setSelectedPoId(nextId);
    const po = purchaseOrders.find((p) => p.id === nextId);
    if (po) {
      setSupplierName(po.supplierName);
    }
  }

  function insertFormatTemplate() {
    const firstItem = activePo?.items[0];
    const code = firstItem?.code ?? "ITM-101";
    const name = firstItem?.itemName ?? "Industrial Valve";
    const overrideQty = firstItem ? firstItem.expectedQty + 5 : 25;

    if (sourceFormat === "EDI") {
      setRawPayload(
        `PO1*1*${overrideQty}*EA*240**VP*${code}*PD*${name}~\nPO1*2*12*EA*180**VP*EXT-901*PD*Unrequested Gasket Kit~`,
      );
    } else if (sourceFormat === "OCR") {
      setRawPayload(
        `${code} | ${name} | Qty: ${overrideQty} | Rate: 240\nEXT-901 | Unrequested Gasket Kit | Qty: 12 | Rate: 180`,
      );
    } else {
      setRawPayload(
        `code,item_name,qty,rate\n${code},${name},${overrideQty},240\nEXT-901,Unrequested Gasket Kit,12,180`,
      );
    }
  }

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setRawPayload(text);
      toast.success(
        `Loaded ${file.name} (${text.split(/\r?\n/).length} lines). Click Parse & Apply.`,
      );
    };
    reader.readAsText(file);
  }

  function handleParsePayload() {
    if (!rawPayload.trim()) {
      toast.error("Paste or upload an EDI, CSV, or OCR payload first.");
      return;
    }
    const rawLines = parsePurchaseListPayload(rawPayload, sourceFormat);
    if (rawLines.length === 0) {
      toast.error("No valid item lines could be extracted. Check format or insert template.");
      return;
    }
    const forecastLines =
      activePo?.items.map((i) => ({
        code: i.code,
        itemName: i.itemName,
        expectedQty: i.expectedQty,
      })) ?? [];

    const reconciled = buildBindingPurchaseListItems(
      rawLines,
      forecastLines,
      vendorContracts,
      supplierName,
    );
    setParsedItems(reconciled);
    toast.success(
      `Parsed ${reconciled.length} binding line(s) and applied Contract Auto-Pricing Engine.`,
    );
  }

  function handleAppendManualLine() {
    const code = manualCode.trim();
    const name = manualName.trim();
    const qty = Number(manualQty);
    const rateInput = Number(manualRate);
    if (!code || !name || !Number.isFinite(qty) || qty <= 0) {
      toast.error("Provide valid code, item name, and positive quantity.");
      return;
    }
    const forecastLines =
      activePo?.items.map((i) => ({
        code: i.code,
        itemName: i.itemName,
        expectedQty: i.expectedQty,
      })) ?? [];
    const built = buildBindingPurchaseListItems(
      [
        {
          code,
          itemName: name,
          qty,
          rate: Number.isFinite(rateInput) && rateInput > 0 ? rateInput : undefined,
        },
      ],
      forecastLines,
      vendorContracts,
      supplierName,
    );
    setParsedItems((prev) => [...prev, ...built]);
    setManualCode("");
    setManualName("");
    setManualQty("1");
    setManualRate("0");
  }

  function updateParsedLine(
    lineId: string,
    patch: Partial<Pick<BindingPurchaseListItem, "bindingQty" | "unitRate">>,
  ) {
    setParsedItems((prev) =>
      prev.map((item) => {
        if (item.id !== lineId) return item;
        const nextQty = patch.bindingQty ?? item.bindingQty;
        const nextOrigin =
          item.poForecastQty > 0
            ? nextQty === item.poForecastQty
              ? "PO Matched"
              : "PO Qty Overridden"
            : "Unrequested Appended";
        return {
          ...item,
          ...patch,
          lineOrigin: nextOrigin,
        };
      }),
    );
  }

  async function submitBindingList(e: FormEvent) {
    e.preventDefault();
    if (!listNumber.trim() || !supplierName.trim() || parsedItems.length === 0) {
      toast.error("Provide List #, Supplier, and at least one parsed/added binding item.");
      return;
    }
    const ok = await onSavePurchaseList({
      listNumber: listNumber.trim(),
      poId: activePo?.id ?? "",
      poNumber: activePo?.poNumber ?? "STANDALONE",
      supplierName: supplierName.trim(),
      sourceFormat,
      rawPayload,
      items: parsedItems,
    });
    if (ok) {
      setListNumber(`BPL-${Math.floor(1000 + Math.random() * 9000)}`);
      setRawPayload("");
      setParsedItems([]);
    }
  }

  const grandTotal = parsedItems.reduce((sum, i) => sum + i.bindingQty * i.unitRate, 0);

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary mb-2">
            Module 2 · Binding Source of Truth
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
            Purchase List Ingestion (EDI / CSV / OCR)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overrides Non-Binding PO quantities, appends unrequested vendor items, and applies
            Contract Auto-Pricing.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-xs">
          <p className="text-muted-foreground">Binding Lists Saved</p>
          <p className="text-lg font-semibold tabular-nums">{purchaseLists.length}</p>
        </div>
      </header>

      <section className="rounded-lg border border-border bg-card p-6 shadow-xs space-y-6">
        <form onSubmit={submitBindingList} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="pl-po-ref" className="text-xs font-medium text-muted-foreground">
                Reference Forecast PO (Optional)
              </label>
              <Select value={selectedPoId} onValueChange={handlePoChange}>
                <SelectTrigger id="pl-po-ref">
                  <SelectValue placeholder="Choose Forecast PO" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standalone">Standalone (No Forecast PO)</SelectItem>
                  {purchaseOrders.map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.poNumber} — {po.supplierName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-num" className="text-xs font-medium text-muted-foreground">
                Binding List #
              </label>
              <Input
                id="pl-num"
                value={listNumber}
                onChange={(e) => setListNumber(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-supplier" className="text-xs font-medium text-muted-foreground">
                Supplier Name
              </label>
              <Input
                id="pl-supplier"
                placeholder="Supplier for contract pricing"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-format" className="text-xs font-medium text-muted-foreground">
                Ingestion Channel
              </label>
              <Select
                value={sourceFormat}
                onValueChange={(v) => setSourceFormat(v as IngestionSource)}
              >
                <SelectTrigger id="pl-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CSV">CSV / Spreadsheet</SelectItem>
                  <SelectItem value="EDI">EDI (X12 PO1 / Delimited)</SelectItem>
                  <SelectItem value="OCR">OCR Scan Extract</SelectItem>
                  <SelectItem value="Manual">Manual Direct Entry</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <FileSpreadsheet className="size-4 text-primary" aria-hidden="true" />
                Ingest {sourceFormat} Payload or Upload Document
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted">
                  <Upload className="size-3.5" aria-hidden="true" />
                  Upload File
                  <input
                    type="file"
                    accept=".csv,.txt,.edi"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={insertFormatTemplate}
                  className="h-8 text-xs cursor-pointer"
                >
                  Insert {sourceFormat} Template
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleParsePayload}
                  className="h-8 text-xs cursor-pointer"
                >
                  Parse &amp; Auto-Price
                </Button>
              </div>
            </div>
            <textarea
              rows={4}
              value={rawPayload}
              onChange={(e) => setRawPayload(e.target.value)}
              placeholder={`Paste ${sourceFormat} lines here (e.g. SKU-101, Steel Rod, 45, 250) or upload a file...`}
              className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Direct / Additional Line Entry */}
          <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-12">
            <Input
              className="sm:col-span-3"
              placeholder="Code (e.g. SKU-202)"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <Input
              className="sm:col-span-4"
              placeholder="Item description"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
            />
            <Input
              className="sm:col-span-2"
              type="number"
              min="1"
              placeholder="Binding Qty"
              value={manualQty}
              onChange={(e) => setManualQty(e.target.value)}
            />
            <Input
              className="sm:col-span-2"
              type="number"
              min="0"
              step="0.01"
              placeholder="Fallback Rate"
              value={manualRate}
              onChange={(e) => setManualRate(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleAppendManualLine}
              className="sm:col-span-1 cursor-pointer"
              aria-label="Add line manually"
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Reconciled Binding Lines Review Table */}
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Code / Item</th>
                  <th className="px-3 py-2.5">PO Forecast Qty</th>
                  <th className="px-3 py-2.5">Binding Qty</th>
                  <th className="px-3 py-2.5">PO Override Status</th>
                  <th className="px-3 py-2.5">Unit Rate (₹)</th>
                  <th className="px-3 py-2.5">Pricing Engine</th>
                  <th className="px-3 py-2.5">Line Total</th>
                  <th className="px-3 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {parsedItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2.5">
                      <span className="font-mono font-semibold">{item.code}</span>{" "}
                      <span className="text-foreground">· {item.itemName}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">
                      {item.poForecastQty}
                    </td>
                    <td className="px-3 py-2.5 w-28">
                      <Input
                        type="number"
                        min="1"
                        value={item.bindingQty}
                        onChange={(e) =>
                          updateParsedLine(item.id, { bindingQty: Number(e.target.value) || 0 })
                        }
                        className="h-8 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[11px] font-medium ${
                          item.lineOrigin === "PO Matched"
                            ? "bg-success/15 text-success"
                            : item.lineOrigin === "PO Qty Overridden"
                              ? "bg-warning/15 text-warning"
                              : "bg-primary/15 text-primary"
                        }`}
                      >
                        {item.lineOrigin}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 w-32">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitRate}
                        onChange={(e) =>
                          updateParsedLine(item.id, { unitRate: Number(e.target.value) || 0 })
                        }
                        className="h-8 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      {item.rateSource === "Contract Auto-Price" ? (
                        <span className="inline-flex items-center gap-1 rounded bg-success/15 px-2 py-0.5 text-[11px] font-medium text-success">
                          Auto-Price ({item.contractCode})
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Ingested / Manual</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold">
                      {formatCurrency(item.bindingQty * item.unitRate)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setParsedItems((prev) => prev.filter((p) => p.id !== item.id))
                        }
                        className="h-7 px-2 text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {parsedItems.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                      Parse an EDI/CSV/OCR payload or add lines manually above to preview binding
                      quantities &amp; auto-pricing.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <p className="text-sm font-medium">
              Binding Total:{" "}
              <span className="font-mono font-semibold text-primary">
                {formatCurrency(grandTotal)}
              </span>
            </p>
            <Button
              type="submit"
              disabled={isSaving || parsedItems.length === 0}
              className="cursor-pointer gap-1.5"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              {isSaving ? "Saving..." : "Confirm & Save Binding Purchase List"}
            </Button>
          </div>
        </form>
      </section>

      {/* Saved Binding Purchase Lists */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Saved Binding Purchase Lists (Source of Truth)</h2>
        {purchaseLists.map((pl) => {
          const overridden = pl.items.filter((i) => i.lineOrigin === "PO Qty Overridden").length;
          const appended = pl.items.filter((i) => i.lineOrigin === "Unrequested Appended").length;
          return (
            <div key={pl.id} className="rounded-lg border border-border bg-card p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{pl.listNumber}</span>
                    <span className="rounded bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {pl.sourceFormat}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      · {pl.supplierName} (Ref Forecast: {pl.poNumber || "Standalone"})
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {pl.items.length} binding items · {overridden} PO qty overridden · {appended}{" "}
                    unrequested appended
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-success/15 px-2.5 py-1 text-xs font-medium text-success">
                    {pl.status}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigateToReceiving(pl.id)}
                    className="h-8 gap-1 text-xs cursor-pointer"
                  >
                    Dynamic Receiving
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2">PO Forecast</th>
                      <th className="px-3 py-2">Binding Qty</th>
                      <th className="px-3 py-2">Origin</th>
                      <th className="px-3 py-2">Contract Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pl.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-medium">
                          {item.itemName}{" "}
                          <span className="font-mono text-muted-foreground">({item.code})</span>
                        </td>
                        <td className="px-3 py-2 font-mono text-muted-foreground">
                          {item.poForecastQty}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">{item.bindingQty}</td>
                        <td className="px-3 py-2">{item.lineOrigin}</td>
                        <td className="px-3 py-2 font-mono">
                          {formatCurrency(item.unitRate)} ({item.rateSource})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
        {purchaseLists.length === 0 && (
          <div className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            No Binding Purchase Lists ingested yet.
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MODULE 3: Dynamic Goods Receiving (Routes A, B, C)                         */
/* -------------------------------------------------------------------------- */

const ROUTE_META: Record<
  DynamicRouteType,
  { title: string; subtitle: string; icon: typeof Warehouse; badge: string }
> = {
  "Route A": {
    title: "Route A: Unverified Storage",
    subtitle: "Own Godown / Warehouse putaway or QC hold",
    icon: Warehouse,
    badge: "Own Godown / Warehouse",
  },
  "Route B": {
    title: "Route B: Direct Party-to-Party Drop Shipping",
    subtitle: "Vendor ships directly to Customer (0 godown mutation)",
    icon: Route,
    badge: "Drop Shipment",
  },
  "Route C": {
    title: "Route C: Truck-to-Truck Cross-Docking",
    subtitle: "Direct inbound-to-outbound bay transfer proof",
    icon: Truck,
    badge: "Cross-Docking",
  },
};

export function DynamicReceivingModule({
  purchaseLists,
  dynamicReceipts,
  customerOptions,
  initialPurchaseListId,
  isSaving,
  onSaveReceipt,
  onNavigateToApMatch,
}: {
  purchaseLists: BindingPurchaseList[];
  dynamicReceipts: DynamicReceipt[];
  customerOptions: MasterLookupOption[];
  initialPurchaseListId: string;
  isSaving: boolean;
  onSaveReceipt: (payload: {
    receiptNumber: string;
    purchaseListId: string;
    listNumber: string;
    supplierName: string;
    routeType: DynamicRouteType;
    routeDetails: DynamicRouteDetails;
    items: DynamicReceiptItem[];
    proofRef: string;
    date: string;
  }) => Promise<boolean>;
  onNavigateToApMatch: (purchaseListId: string, receiptId: string) => void;
}) {
  const [selectedListId, setSelectedListId] = useState(
    initialPurchaseListId || purchaseLists[0]?.id || "",
  );
  const [receiptNumber, setReceiptNumber] = useState(
    () => `GRN-${Math.floor(1000 + Math.random() * 9000)}`,
  );
  const [routeType, setRouteType] = useState<DynamicRouteType>("Route A");
  const [proofRef, setProofRef] = useState("");
  const [date, setDate] = useState(TODAY_ISO);
  const [routeFilter, setRouteFilter] = useState<"All" | DynamicRouteType>("All");

  // Route A fields
  const [godownLocation, setGodownLocation] = useState("Main Godown - Bay A");
  const [qcStatus, setQcStatus] = useState<"Unverified Hold" | "Verified & Putaway">(
    "Unverified Hold",
  );
  // Route B fields
  const [destinationParty, setDestinationParty] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [lrNumber, setLrNumber] = useState("");
  // Route C fields
  const [inboundTruckNo, setInboundTruckNo] = useState("");
  const [outboundTruckNo, setOutboundTruckNo] = useState("");
  const [crossDockBay, setCrossDockBay] = useState("Bay 01");
  const [notes, setNotes] = useState("");

  const [qtyOverrides, setQtyOverrides] = useState<Record<string, number>>({});

  const activeList = purchaseLists.find((l) => l.id === selectedListId);

  function handleListChange(nextId: string) {
    setSelectedListId(nextId);
    setQtyOverrides({});
  }

  async function submitDynamicReceipt(e: FormEvent) {
    e.preventDefault();
    if (!activeList) {
      toast.error("Select a Binding Purchase List from Module 2 first.");
      return;
    }

    if (routeType === "Route B" && !destinationParty.trim()) {
      toast.error("Enter Destination Party / Customer for Route B Drop Shipping.");
      return;
    }
    if (routeType === "Route C" && (!inboundTruckNo.trim() || !outboundTruckNo.trim())) {
      toast.error("Enter both Inbound and Outbound Truck numbers for Route C Cross-Docking.");
      return;
    }

    const items: DynamicReceiptItem[] = activeList.items.map((item) => ({
      code: item.code,
      itemName: item.itemName,
      bindingQty: item.bindingQty,
      receivedQty: qtyOverrides[item.id] ?? item.bindingQty,
      unitRate: item.unitRate,
    }));

    const routeDetails: DynamicRouteDetails =
      routeType === "Route A"
        ? { godownLocation: godownLocation.trim(), qcStatus, notes: notes.trim() || undefined }
        : routeType === "Route B"
          ? {
              destinationParty: destinationParty.trim(),
              deliveryAddress: deliveryAddress.trim() || undefined,
              lrNumber: lrNumber.trim() || undefined,
              notes: notes.trim() || undefined,
            }
          : {
              inboundTruckNo: inboundTruckNo.trim(),
              outboundTruckNo: outboundTruckNo.trim(),
              crossDockBay: crossDockBay.trim() || undefined,
              notes: notes.trim() || undefined,
            };

    const ok = await onSaveReceipt({
      receiptNumber: receiptNumber.trim(),
      purchaseListId: activeList.id,
      listNumber: activeList.listNumber,
      supplierName: activeList.supplierName,
      routeType,
      routeDetails,
      items,
      proofRef:
        proofRef.trim() ||
        lrNumber.trim() ||
        (routeType === "Route C" ? `${inboundTruckNo}->${outboundTruckNo}` : receiptNumber.trim()),
      date,
    });

    if (ok) {
      setReceiptNumber(`GRN-${Math.floor(1000 + Math.random() * 9000)}`);
      setProofRef("");
      setQtyOverrides({});
    }
  }

  const visibleReceipts =
    routeFilter === "All"
      ? dynamicReceipts
      : dynamicReceipts.filter((r) => r.routeType === routeFilter);

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary mb-2">
            Module 3 · Multi-Route Goods Receipt &amp; Transfer Proof
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
            Dynamic Goods Receiving
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Route binding purchase lists through Unverified Godown Storage, Direct Party-to-Party
            Drop Shipping, or Truck-to-Truck Cross-Docking.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-xs">
          <p className="text-muted-foreground">Receipts / Transfer Proofs</p>
          <p className="text-lg font-semibold tabular-nums">{dynamicReceipts.length}</p>
        </div>
      </header>

      <section className="rounded-lg border border-border bg-card p-6 shadow-xs space-y-6">
        <form onSubmit={submitDynamicReceipt} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="dr-list" className="text-xs font-medium text-muted-foreground">
                Binding Purchase List
              </label>
              <Select value={selectedListId} onValueChange={handleListChange}>
                <SelectTrigger id="dr-list">
                  <SelectValue placeholder="Choose Binding List" />
                </SelectTrigger>
                <SelectContent>
                  {purchaseLists.map((pl) => (
                    <SelectItem key={pl.id} value={pl.id}>
                      {pl.listNumber} — {pl.supplierName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="dr-num" className="text-xs font-medium text-muted-foreground">
                Receipt / Transfer Proof #
              </label>
              <Input
                id="dr-num"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="dr-proof" className="text-xs font-medium text-muted-foreground">
                Document / Gate Pass Ref
              </label>
              <Input
                id="dr-proof"
                placeholder="LR / Challan / Gate Pass #"
                value={proofRef}
                onChange={(e) => setProofRef(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="dr-date" className="text-xs font-medium text-muted-foreground">
                Receipt / Transfer Date
              </label>
              <Input
                id="dr-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          {/* 3 Routing Paths */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">SELECT RECEIVING ROUTE</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {(["Route A", "Route B", "Route C"] as DynamicRouteType[]).map((r) => {
                const meta = ROUTE_META[r];
                const Icon = meta.icon;
                const active = routeType === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRouteType(r)}
                    className={`flex flex-col items-start rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-muted/20 text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
                      <Icon
                        className={`size-4 ${active ? "text-primary" : "text-muted-foreground"}`}
                        aria-hidden="true"
                      />
                      {meta.title}
                    </div>
                    <p className="mt-1 text-xs">{meta.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Route-Specific Configuration */}
          <div className="rounded-md border border-border bg-muted/25 p-4 space-y-4">
            {routeType === "Route A" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="ra-loc" className="text-xs font-medium text-muted-foreground">
                    Own Godown / Warehouse Location
                  </label>
                  <Input
                    id="ra-loc"
                    value={godownLocation}
                    onChange={(e) => setGodownLocation(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ra-qc" className="text-xs font-medium text-muted-foreground">
                    Storage Verification Status
                  </label>
                  <Select
                    value={qcStatus}
                    onValueChange={(v) =>
                      setQcStatus(v as "Unverified Hold" | "Verified & Putaway")
                    }
                  >
                    <SelectTrigger id="ra-qc">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Unverified Hold">
                        Unverified Hold (Quarantine Bay)
                      </SelectItem>
                      <SelectItem value="Verified & Putaway">
                        Verified &amp; Putaway (Sync Inventory)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ra-notes" className="text-xs font-medium text-muted-foreground">
                    Inspection Notes
                  </label>
                  <Input
                    id="ra-notes"
                    placeholder="Optional godown notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>
            )}

            {routeType === "Route B" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="rb-party" className="text-xs font-medium text-muted-foreground">
                    Destination Party / Customer
                  </label>
                  <Input
                    id="rb-party"
                    placeholder="Customer receiving direct drop-ship"
                    value={destinationParty}
                    onChange={(e) => setDestinationParty(e.target.value)}
                    list="drop-ship-customers"
                    required
                  />
                  <datalist id="drop-ship-customers">
                    {customerOptions.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="rb-addr" className="text-xs font-medium text-muted-foreground">
                    Delivery Site / City
                  </label>
                  <Input
                    id="rb-addr"
                    placeholder="Site address"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="rb-lr" className="text-xs font-medium text-muted-foreground">
                    LR / E-Way Bill #
                  </label>
                  <Input
                    id="rb-lr"
                    placeholder="Transporter POD / LR ref"
                    value={lrNumber}
                    onChange={(e) => setLrNumber(e.target.value)}
                  />
                </div>
              </div>
            )}

            {routeType === "Route C" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="rc-in" className="text-xs font-medium text-muted-foreground">
                    Inbound Vehicle / Truck #
                  </label>
                  <Input
                    id="rc-in"
                    placeholder="e.g. MH-12-AB-4410"
                    value={inboundTruckNo}
                    onChange={(e) => setInboundTruckNo(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="rc-out" className="text-xs font-medium text-muted-foreground">
                    Outbound Vehicle / Truck #
                  </label>
                  <Input
                    id="rc-out"
                    placeholder="e.g. MH-14-CD-8821"
                    value={outboundTruckNo}
                    onChange={(e) => setOutboundTruckNo(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="rc-bay" className="text-xs font-medium text-muted-foreground">
                    Cross-Dock Transfer Bay
                  </label>
                  <Input
                    id="rc-bay"
                    value={crossDockBay}
                    onChange={(e) => setCrossDockBay(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Received Quantities from Binding Purchase List */}
          {activeList ? (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Code / Item</th>
                    <th className="px-3 py-2.5">Binding List Qty</th>
                    <th className="px-3 py-2.5">Actual Received / Transferred Qty</th>
                    <th className="px-3 py-2.5">Locked Rate</th>
                    <th className="px-3 py-2.5">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeList.items.map((item) => {
                    const recQty = qtyOverrides[item.id] ?? item.bindingQty;
                    const diff = recQty - item.bindingQty;
                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5 font-medium">
                          <span className="font-mono">{item.code}</span> · {item.itemName}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{item.bindingQty}</td>
                        <td className="px-3 py-2.5 w-40">
                          <Input
                            type="number"
                            min="0"
                            value={recQty}
                            onChange={(e) =>
                              setQtyOverrides((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value) || 0,
                              }))
                            }
                            className="h-8 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono">{formatCurrency(item.unitRate)}</td>
                        <td className="px-3 py-2.5 font-mono">
                          {diff === 0 ? (
                            <span className="text-success">Matched</span>
                          ) : (
                            <span className="text-warning">{diff > 0 ? `+${diff}` : diff}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-md border border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
              Ingest a Binding Purchase List in Module 2 before recording a dynamic receipt.
            </div>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={isSaving || !activeList}
              className="cursor-pointer gap-1.5"
            >
              <GitBranch className="size-4" aria-hidden="true" />
              {isSaving ? "Saving..." : `Record ${routeType} Receipt / Transfer Proof`}
            </Button>
          </div>
        </form>
      </section>

      {/* Dynamic Receipt & Transfer Proof Log */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Goods Receipt &amp; Transfer Proof Log</h2>
          <div className="flex flex-wrap gap-2">
            {(["All", "Route A", "Route B", "Route C"] as const).map((tab) => (
              <Button
                key={tab}
                type="button"
                size="sm"
                variant={routeFilter === tab ? "default" : "outline"}
                onClick={() => setRouteFilter(tab)}
                className="h-8 text-xs cursor-pointer"
              >
                {tab === "All" ? "All Routes" : ROUTE_META[tab].badge}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {visibleReceipts.map((rec) => {
            const meta = ROUTE_META[rec.routeType];
            return (
              <div key={rec.id} className="rounded-lg border border-border bg-card p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{rec.receiptNumber}</span>
                      <span className="rounded bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                        {meta.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        · List {rec.listNumber} · {rec.supplierName}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Date: {rec.date} · Proof Ref:{" "}
                      <span className="font-mono text-foreground">{rec.proofRef}</span>
                      {rec.routeType === "Route A" &&
                        ` · ${rec.routeDetails.godownLocation ?? ""} (${rec.routeDetails.qcStatus ?? "Unverified Hold"})`}
                      {rec.routeType === "Route B" &&
                        ` · Direct to ${rec.routeDetails.destinationParty ?? ""}${rec.routeDetails.lrNumber ? ` · LR ${rec.routeDetails.lrNumber}` : ""}`}
                      {rec.routeType === "Route C" &&
                        ` · ${rec.routeDetails.inboundTruckNo ?? ""} → ${rec.routeDetails.outboundTruckNo ?? ""} (${rec.routeDetails.crossDockBay ?? ""})`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigateToApMatch(rec.purchaseListId, rec.id)}
                    className="h-8 gap-1 text-xs cursor-pointer"
                  >
                    Run AP 2-Way Match
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Item</th>
                        <th className="px-3 py-2">Binding Qty</th>
                        <th className="px-3 py-2">Received / Transferred Qty</th>
                        <th className="px-3 py-2">Unit Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rec.items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium">
                            {item.itemName}{" "}
                            <span className="font-mono text-muted-foreground">({item.code})</span>
                          </td>
                          <td className="px-3 py-2 font-mono">{item.bindingQty}</td>
                          <td className="px-3 py-2 font-mono font-semibold">{item.receivedQty}</td>
                          <td className="px-3 py-2 font-mono">{formatCurrency(item.unitRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
          {visibleReceipts.length === 0 && (
            <div className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
              No Dynamic Goods Receipts recorded for this filter yet.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MODULE 4: Accounts Payable (Strict 2-Way Match)                            */
/* -------------------------------------------------------------------------- */

function computeLineMatch(
  code: string,
  itemName: string,
  bindingRate: number,
  receiptQty: number,
  invoicedQty: number,
  invoicedRate: number,
): VendorInvoiceLine {
  const qtyVariance = Number((invoicedQty - receiptQty).toFixed(4));
  const rateVariance = Number((invoicedRate - bindingRate).toFixed(2));
  let lineStatus: VendorInvoiceLine["lineStatus"] = "Matched";
  if (qtyVariance !== 0 && rateVariance !== 0) {
    lineStatus = "Qty & Rate Variance";
  } else if (qtyVariance !== 0) {
    lineStatus = "Qty Variance";
  } else if (rateVariance !== 0) {
    lineStatus = "Rate Variance";
  }
  return {
    code,
    itemName,
    bindingRate,
    receiptQty,
    invoicedQty,
    invoicedRate,
    qtyVariance,
    rateVariance,
    lineStatus,
  };
}

export function AccountsPayableMatchModule({
  purchaseLists,
  dynamicReceipts,
  vendorInvoices,
  initialPurchaseListId,
  initialReceiptId,
  isSaving,
  onSaveInvoice,
  onToggleInvoiceStatus,
}: {
  purchaseLists: BindingPurchaseList[];
  dynamicReceipts: DynamicReceipt[];
  vendorInvoices: VendorInvoice[];
  initialPurchaseListId: string;
  initialReceiptId: string;
  isSaving: boolean;
  onSaveInvoice: (payload: {
    invoiceNumber: string;
    purchaseListId: string;
    receiptId: string;
    supplierName: string;
    invoiceDate: string;
    items: VendorInvoiceLine[];
    totalExpected: number;
    totalInvoiced: number;
    varianceAmount: number;
    matchStatus: "Matched" | "Variance";
  }) => Promise<boolean>;
  onToggleInvoiceStatus: (id: string, nextStatus: "Approved" | "Hold") => Promise<void>;
}) {
  const [selectedListId, setSelectedListId] = useState(
    initialPurchaseListId || purchaseLists[0]?.id || "",
  );
  const matchingReceipts = dynamicReceipts.filter((r) => r.purchaseListId === selectedListId);
  const [selectedReceiptId, setSelectedReceiptId] = useState(
    initialReceiptId || matchingReceipts[0]?.id || "",
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    () => `INV-${Math.floor(10000 + Math.random() * 90000)}`,
  );
  const [invoiceDate, setInvoiceDate] = useState(TODAY_ISO);
  const [draftLines, setDraftLines] = useState<
    Record<string, { invoicedQty: number; invoicedRate: number }>
  >({});

  const activeList = purchaseLists.find((l) => l.id === selectedListId);
  const activeReceipt =
    matchingReceipts.find((r) => r.id === selectedReceiptId) ?? matchingReceipts[0];

  function handleListSelect(nextListId: string) {
    setSelectedListId(nextListId);
    const firstRec = dynamicReceipts.find((r) => r.purchaseListId === nextListId);
    setSelectedReceiptId(firstRec?.id ?? "");
    setDraftLines({});
  }

  function prefillFromReceiptAndList() {
    if (!activeList || !activeReceipt) return;
    const nextDraft: Record<string, { invoicedQty: number; invoicedRate: number }> = {};
    activeReceipt.items.forEach((recItem, idx) => {
      const listLine = activeList.items.find(
        (li) => li.code.toLowerCase() === recItem.code.toLowerCase(),
      );
      nextDraft[`${recItem.code}-${idx}`] = {
        invoicedQty: recItem.receivedQty,
        invoicedRate: listLine?.unitRate ?? recItem.unitRate,
      };
    });
    setDraftLines(nextDraft);
    toast.success("Prefilled invoice lines from Receipt Qty + Binding Purchase List Rate.");
  }

  const computedLines: VendorInvoiceLine[] = (activeReceipt?.items ?? []).map((recItem, idx) => {
    const key = `${recItem.code}-${idx}`;
    const listMatch = activeList?.items.find(
      (li) => li.code.toLowerCase() === recItem.code.toLowerCase(),
    );
    const bindingRate = listMatch?.unitRate ?? recItem.unitRate;
    const invoicedQty = draftLines[key]?.invoicedQty ?? recItem.receivedQty;
    const invoicedRate = draftLines[key]?.invoicedRate ?? bindingRate;
    return computeLineMatch(
      recItem.code,
      recItem.itemName,
      bindingRate,
      recItem.receivedQty,
      invoicedQty,
      invoicedRate,
    );
  });

  const totalExpected = Number(
    computedLines.reduce((sum, l) => sum + l.receiptQty * l.bindingRate, 0).toFixed(2),
  );
  const totalInvoiced = Number(
    computedLines.reduce((sum, l) => sum + l.invoicedQty * l.invoicedRate, 0).toFixed(2),
  );
  const varianceAmount = Number((totalInvoiced - totalExpected).toFixed(2));
  const hasVariance = computedLines.some((l) => l.lineStatus !== "Matched");

  async function submitInvoiceMatch(e: FormEvent) {
    e.preventDefault();
    if (!activeList || !activeReceipt || computedLines.length === 0) {
      toast.error("Select both a Binding Purchase List and a Goods Receipt / Transfer Proof.");
      return;
    }
    if (!invoiceNumber.trim()) {
      toast.error("Enter the Vendor Invoice Number.");
      return;
    }
    const ok = await onSaveInvoice({
      invoiceNumber: invoiceNumber.trim(),
      purchaseListId: activeList.id,
      receiptId: activeReceipt.id,
      supplierName: activeList.supplierName,
      invoiceDate,
      items: computedLines,
      totalExpected,
      totalInvoiced,
      varianceAmount,
      matchStatus: hasVariance ? "Variance" : "Matched",
    });
    if (ok) {
      setInvoiceNumber(`INV-${Math.floor(10000 + Math.random() * 90000)}`);
      setDraftLines({});
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary mb-2">
            Module 4 · Strict 2-Way Match Validation
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight">
            Accounts Payable (2-Way Match)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Validates [Binding Purchase List + Goods Receipt / Transfer Proof] against [Vendor
            Invoice].
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          <div className="rounded-lg border border-border bg-card px-4 py-2.5">
            <p className="text-muted-foreground">Invoices Audited</p>
            <p className="text-lg font-semibold tabular-nums">{vendorInvoices.length}</p>
          </div>
          <div className="rounded-lg border border-border bg-card px-4 py-2.5">
            <p className="text-muted-foreground">Variance Alerts</p>
            <p className="text-lg font-semibold tabular-nums text-warning">
              {
                vendorInvoices.filter(
                  (i) => i.matchStatus === "Variance" || i.matchStatus === "Hold",
                ).length
              }
            </p>
          </div>
        </div>
      </header>

      <div
        role="note"
        className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-xs"
      >
        <ShieldCheck className="size-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold text-foreground">
            Original Non-Binding PO is completely excluded from AP Validation
          </p>
          <p className="text-muted-foreground mt-0.5">
            Invoice matching strictly compares Module 2 Contract/Binding Unit Rates &amp; Module 3
            Actual Goods Receipt / Transfer Proof Quantities against Vendor Invoice lines.
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-border bg-card p-6 shadow-xs space-y-6">
        <form onSubmit={submitInvoiceMatch} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="ap-pl" className="text-xs font-medium text-muted-foreground">
                1. Binding Purchase List
              </label>
              <Select value={selectedListId} onValueChange={handleListSelect}>
                <SelectTrigger id="ap-pl">
                  <SelectValue placeholder="Choose Binding List" />
                </SelectTrigger>
                <SelectContent>
                  {purchaseLists.map((pl) => (
                    <SelectItem key={pl.id} value={pl.id}>
                      {pl.listNumber} — {pl.supplierName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ap-rec" className="text-xs font-medium text-muted-foreground">
                2. Goods Receipt / Transfer Proof
              </label>
              <Select value={activeReceipt?.id ?? ""} onValueChange={setSelectedReceiptId}>
                <SelectTrigger id="ap-rec">
                  <SelectValue placeholder="Choose Receipt / Proof" />
                </SelectTrigger>
                <SelectContent>
                  {matchingReceipts.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.receiptNumber} ({r.routeType})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ap-inv" className="text-xs font-medium text-muted-foreground">
                Vendor Invoice #
              </label>
              <Input
                id="ap-inv"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ap-date" className="text-xs font-medium text-muted-foreground">
                Invoice Date
              </label>
              <Input
                id="ap-date"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                required
              />
            </div>
          </div>

          {activeReceipt ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Comparing{" "}
                  <span className="font-mono text-foreground">{activeList?.listNumber}</span> +{" "}
                  <span className="font-mono text-foreground">{activeReceipt.receiptNumber}</span> (
                  {activeReceipt.routeType}) vs. Vendor Invoice
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={prefillFromReceiptAndList}
                  className="h-8 text-xs cursor-pointer"
                >
                  Prefill Invoice from Receipt &amp; List
                </Button>
              </div>

              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Item</th>
                      <th className="px-3 py-2.5">Receipt Qty</th>
                      <th className="px-3 py-2.5">Invoiced Qty</th>
                      <th className="px-3 py-2.5">Binding Rate</th>
                      <th className="px-3 py-2.5">Invoiced Rate</th>
                      <th className="px-3 py-2.5">Qty / Rate Variance</th>
                      <th className="px-3 py-2.5">2-Way Line Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {computedLines.map((line, idx) => {
                      const key = `${line.code}-${idx}`;
                      return (
                        <tr key={key}>
                          <td className="px-3 py-2.5 font-medium">
                            <span className="font-mono">{line.code}</span> · {line.itemName}
                          </td>
                          <td className="px-3 py-2.5 font-mono">{line.receiptQty}</td>
                          <td className="px-3 py-2.5 w-32">
                            <Input
                              type="number"
                              min="0"
                              value={line.invoicedQty}
                              onChange={(e) =>
                                setDraftLines((prev) => ({
                                  ...prev,
                                  [key]: {
                                    invoicedQty: Number(e.target.value) || 0,
                                    invoicedRate: prev[key]?.invoicedRate ?? line.bindingRate,
                                  },
                                }))
                              }
                              className="h-8 font-mono text-xs"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {formatCurrency(line.bindingRate)}
                          </td>
                          <td className="px-3 py-2.5 w-36">
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.invoicedRate}
                              onChange={(e) =>
                                setDraftLines((prev) => ({
                                  ...prev,
                                  [key]: {
                                    invoicedQty: prev[key]?.invoicedQty ?? line.receiptQty,
                                    invoicedRate: Number(e.target.value) || 0,
                                  },
                                }))
                              }
                              className="h-8 font-mono text-xs"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            Qty: {line.qtyVariance > 0 ? `+${line.qtyVariance}` : line.qtyVariance}{" "}
                            | Rate:{" "}
                            {line.rateVariance > 0
                              ? `+${formatCurrency(line.rateVariance)}`
                              : formatCurrency(line.rateVariance)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex rounded px-2 py-0.5 text-[11px] font-medium ${
                                line.lineStatus === "Matched"
                                  ? "bg-success/15 text-success"
                                  : "bg-warning/15 text-warning"
                              }`}
                            >
                              {line.lineStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-muted/25 px-4 py-3 text-xs">
                <div className="flex flex-wrap gap-6">
                  <div>
                    <p className="text-muted-foreground">
                      Expected Payable (List Rate × Receipt Qty)
                    </p>
                    <p className="text-base font-mono font-semibold">
                      {formatCurrency(totalExpected)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Vendor Invoiced Total</p>
                    <p className="text-base font-mono font-semibold">
                      {formatCurrency(totalInvoiced)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Net Variance</p>
                    <p
                      className={`text-base font-mono font-semibold ${
                        varianceAmount === 0 ? "text-success" : "text-warning"
                      }`}
                    >
                      {varianceAmount > 0
                        ? `+${formatCurrency(varianceAmount)}`
                        : formatCurrency(varianceAmount)}
                    </p>
                  </div>
                </div>
                <Button type="submit" disabled={isSaving} className="cursor-pointer gap-1.5">
                  <Receipt className="size-4" aria-hidden="true" />
                  {isSaving ? "Saving..." : "Post Vendor Invoice (2-Way Match)"}
                </Button>
              </div>
            </>
          ) : (
            <div className="rounded-md border border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
              Select a Binding Purchase List with a recorded Goods Receipt / Transfer Proof in
              Module 3 to run 2-Way AP Matching.
            </div>
          )}
        </form>
      </section>

      {/* AP 2-Way Match Audit Ledger */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">AP 2-Way Match Audit Ledger</h2>
        {vendorInvoices.map((inv) => (
          <div key={inv.id} className="rounded-lg border border-border bg-card p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold">{inv.invoiceNumber}</span>
                  <span className="text-xs text-muted-foreground">
                    · {inv.supplierName} · Date: {inv.invoiceDate}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Expected:{" "}
                  <span className="font-mono text-foreground">
                    {formatCurrency(inv.totalExpected)}
                  </span>{" "}
                  · Invoiced:{" "}
                  <span className="font-mono text-foreground">
                    {formatCurrency(inv.totalInvoiced)}
                  </span>{" "}
                  · Variance:{" "}
                  <span
                    className={`font-mono ${inv.varianceAmount === 0 ? "text-success" : "text-warning"}`}
                  >
                    {formatCurrency(inv.varianceAmount)}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                    inv.matchStatus === "Matched" || inv.matchStatus === "Approved"
                      ? "bg-success/15 text-success"
                      : inv.matchStatus === "Hold"
                        ? "bg-destructive/15 text-destructive"
                        : "bg-warning/15 text-warning"
                  }`}
                >
                  {inv.matchStatus === "Variance" && (
                    <CircleAlert className="size-3.5" aria-hidden="true" />
                  )}
                  {inv.matchStatus}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void onToggleInvoiceStatus(
                      inv.id,
                      inv.matchStatus === "Approved" ? "Hold" : "Approved",
                    )
                  }
                  className="h-7 text-xs cursor-pointer"
                >
                  {inv.matchStatus === "Approved" ? "Place on Hold" : "Approve for Payment"}
                </Button>
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Receipt Qty</th>
                    <th className="px-3 py-2">Invoiced Qty</th>
                    <th className="px-3 py-2">Binding Rate</th>
                    <th className="px-3 py-2">Invoiced Rate</th>
                    <th className="px-3 py-2">Line Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {inv.items.map((line, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium">
                        {line.itemName}{" "}
                        <span className="font-mono text-muted-foreground">({line.code})</span>
                      </td>
                      <td className="px-3 py-2 font-mono">{line.receiptQty}</td>
                      <td className="px-3 py-2 font-mono">{line.invoicedQty}</td>
                      <td className="px-3 py-2 font-mono">{formatCurrency(line.bindingRate)}</td>
                      <td className="px-3 py-2 font-mono">{formatCurrency(line.invoicedRate)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={
                            line.lineStatus === "Matched"
                              ? "text-success font-medium"
                              : "text-warning font-medium"
                          }
                        >
                          {line.lineStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {vendorInvoices.length === 0 && (
          <div className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            No Vendor Invoices audited yet.
          </div>
        )}
      </section>
    </div>
  );
}
