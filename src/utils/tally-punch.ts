import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import {
  deriveSalesInvoiceNumber,
  normalizePaymentDate,
  resolveSalesInvoiceRecord,
} from "./payments";
import { buildItemRateLookup, type ReportMasterLike } from "./reports";
import { roundCurrency, type SaleOrder } from "./sale-orders";

export type TallyVoucherKind = "Purchase" | "Sales";

export type TallyGstMode = "INTRA_STATE" | "INTER_STATE";

export type TallySyncStatus = "Pending" | "Synced" | "Failed";

export type TallyBillLineItem = {
  itemCode: string;
  itemName: string;
  qty: number;
  uom: string;
  rate: number;
  amount: number;
};

export type TallyBillQueueItem = {
  id: string;
  voucherKind: TallyVoucherKind;
  billNumber: string;
  dateIso: string;
  partyName: string;
  sourceRef: string; // e.g. GRN-125 / PO-128 or SO-104
  gstMode: TallyGstMode;
  subtotalAmount: number;
  taxPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
  lineItems: TallyBillLineItem[];
  syncStatus: TallySyncStatus;
  syncedAt?: string | undefined;
  tallyVoucherRef?: string | undefined;
  lastError?: string | undefined;
  adminOverridden?: boolean | undefined;
};

export type TallySyncRecord = {
  billId: string;
  billNumber: string;
  syncStatus: TallySyncStatus;
  syncedAt?: string | undefined;
  tallyVoucherRef?: string | undefined;
  lastError?: string | undefined;
  adminOverridden?: boolean | undefined;
};

export type TallyAuditLogEntry = {
  id: string;
  timestamp: string;
  action: "PUNCH_API" | "XML_DOWNLOAD" | "ADMIN_OVERRIDE" | "PUNCH_FAILED";
  billNumbers: string[];
  voucherRefs: string[];
  status: "Success" | "Failed";
  message: string;
};

export type TallyPersistedState = {
  syncByBillId: Record<string, TallySyncRecord>;
  auditLogs: TallyAuditLogEntry[];
};

export type TallyQueueFilters = {
  searchQuery?: string | undefined;
  statusFilter?: "ALL" | TallySyncStatus | undefined;
  voucherKindFilter?: "ALL" | TallyVoucherKind | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
};

export const TALLY_SYNC_STORAGE_KEY = "ssa_erp_tally_sync_state_v1";

export function loadStoredTallyState(): TallyPersistedState {
  if (typeof window === "undefined") {
    return { syncByBillId: {}, auditLogs: [] };
  }
  try {
    const raw = window.localStorage.getItem(TALLY_SYNC_STORAGE_KEY);
    if (!raw) return { syncByBillId: {}, auditLogs: [] };
    const parsed = JSON.parse(raw) as Partial<TallyPersistedState>;
    return {
      syncByBillId:
        parsed.syncByBillId && typeof parsed.syncByBillId === "object" ? parsed.syncByBillId : {},
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return { syncByBillId: {}, auditLogs: [] };
  }
}

export function persistTallyState(state: TallyPersistedState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TALLY_SYNC_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function splitGstBreakdown(
  subtotalAmount: number,
  taxPercent: number,
  gstMode: TallyGstMode = "INTRA_STATE",
) {
  const safeSubtotal = Math.max(0, roundCurrency(subtotalAmount));
  const safeTaxPct = Math.max(0, roundCurrency(taxPercent));
  const totalTaxAmount = roundCurrency((safeSubtotal * safeTaxPct) / 100);

  if (gstMode === "INTER_STATE") {
    return {
      subtotalAmount: safeSubtotal,
      taxPercent: safeTaxPct,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: totalTaxAmount,
      totalTaxAmount,
      totalAmount: roundCurrency(safeSubtotal + totalTaxAmount),
    };
  }

  const cgstAmount = roundCurrency(totalTaxAmount / 2);
  const sgstAmount = roundCurrency(totalTaxAmount - cgstAmount);
  return {
    subtotalAmount: safeSubtotal,
    taxPercent: safeTaxPct,
    cgstAmount,
    sgstAmount,
    igstAmount: 0,
    totalTaxAmount,
    totalAmount: roundCurrency(safeSubtotal + totalTaxAmount),
  };
}

export function escapeXml(value: string | number | undefined | null): string {
  const str = value === null || value === undefined ? "" : String(value);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function formatTallyDate(dateIso: string): string {
  const clean = normalizePaymentDate(dateIso);
  return clean.replace(/-/g, "");
}

export function generateTallyVoucherRef(
  bill: Pick<TallyBillQueueItem, "voucherKind" | "billNumber">,
): string {
  const prefix = bill.voucherKind === "Purchase" ? "TLY-PUR" : "TLY-SLS";
  const cleaned =
    bill.billNumber
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(-6) || "0001";
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${cleaned}-${suffix}`;
}

export function buildTallyVoucherXml(
  bills: TallyBillQueueItem[],
  companyName = "SHOBHIT SALES AGENCIES",
): string {
  const voucherBlocks = bills.map((bill) => {
    const tallyDate = formatTallyDate(bill.dateIso);
    const isPurchase = bill.voucherKind === "Purchase";
    const vchType = isPurchase ? "Purchase" : "Sales";
    const tradeLedgerName = isPurchase
      ? `Purchase GST @ ${bill.taxPercent}%`
      : `Sales GST @ ${bill.taxPercent}%`;
    const halfTaxRate = roundCurrency(bill.taxPercent / 2);
    const cgstLedger = isPurchase
      ? `Input CGST @ ${halfTaxRate}%`
      : `Output CGST @ ${halfTaxRate}%`;
    const sgstLedger = isPurchase
      ? `Input SGST @ ${halfTaxRate}%`
      : `Output SGST @ ${halfTaxRate}%`;
    const igstLedger = isPurchase
      ? `Input IGST @ ${bill.taxPercent}%`
      : `Output IGST @ ${bill.taxPercent}%`;

    // Tally sign convention:
    // Purchase Voucher: Party is Credit (+amount, ISDEEMEDPOSITIVE=No), Purchase & Input GST are Debit (-amount, ISDEEMEDPOSITIVE=Yes)
    // Sales Voucher: Party is Debit (-amount, ISDEEMEDPOSITIVE=Yes), Sales & Output GST are Credit (+amount, ISDEEMEDPOSITIVE=No)
    const partyDeemedPositive = isPurchase ? "No" : "Yes";
    const partySignedAmount = isPurchase
      ? bill.totalAmount.toFixed(2)
      : (-bill.totalAmount).toFixed(2);

    const tradeDeemedPositive = isPurchase ? "Yes" : "No";
    const tradeSignedAmount = isPurchase
      ? (-bill.subtotalAmount).toFixed(2)
      : bill.subtotalAmount.toFixed(2);

    const ledgerEntries: string[] = [];

    // 1. Party Ledger Entry
    ledgerEntries.push(`          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(bill.partyName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${partyDeemedPositive}</ISDEEMEDPOSITIVE>
            <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
            <AMOUNT>${partySignedAmount}</AMOUNT>
            <BILLALLOCATIONS.LIST>
              <NAME>${escapeXml(bill.billNumber)}</NAME>
              <BILLTYPE>New Ref</BILLTYPE>
              <AMOUNT>${partySignedAmount}</AMOUNT>
            </BILLALLOCATIONS.LIST>
          </ALLLEDGERENTRIES.LIST>`);

    // 2. Trade Purchase / Sales Ledger Entry
    ledgerEntries.push(`          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(tradeLedgerName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
            <AMOUNT>${tradeSignedAmount}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`);

    // 3. GST Tax Ledger Entries (CGST + SGST or IGST)
    if (bill.cgstAmount > 0) {
      const amt = isPurchase ? (-bill.cgstAmount).toFixed(2) : bill.cgstAmount.toFixed(2);
      ledgerEntries.push(`          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(cgstLedger)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
            <AMOUNT>${amt}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`);
    }
    if (bill.sgstAmount > 0) {
      const amt = isPurchase ? (-bill.sgstAmount).toFixed(2) : bill.sgstAmount.toFixed(2);
      ledgerEntries.push(`          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(sgstLedger)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
            <AMOUNT>${amt}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`);
    }
    if (bill.igstAmount > 0) {
      const amt = isPurchase ? (-bill.igstAmount).toFixed(2) : bill.igstAmount.toFixed(2);
      ledgerEntries.push(`          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(igstLedger)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
            <AMOUNT>${amt}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`);
    }

    const inventoryEntries = bill.lineItems.map((ln) => {
      const signedLineAmt = isPurchase ? (-ln.amount).toFixed(2) : ln.amount.toFixed(2);
      return `          <ALLINVENTORYENTRIES.LIST>
            <STOCKITEMNAME>${escapeXml(ln.itemName)}</STOCKITEMNAME>
            <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
            <RATE>${ln.rate.toFixed(2)}/${escapeXml(ln.uom || "PCS")}</RATE>
            <AMOUNT>${signedLineAmt}</AMOUNT>
            <ACTUALQTY>${ln.qty} ${escapeXml(ln.uom || "PCS")}</ACTUALQTY>
            <BILLEDQTY>${ln.qty} ${escapeXml(ln.uom || "PCS")}</BILLEDQTY>
            <ACCOUNTINGALLOCATIONS.LIST>
              <LEDGERNAME>${escapeXml(tradeLedgerName)}</LEDGERNAME>
              <ISDEEMEDPOSITIVE>${tradeDeemedPositive}</ISDEEMEDPOSITIVE>
              <AMOUNT>${signedLineAmt}</AMOUNT>
            </ACCOUNTINGALLOCATIONS.LIST>
          </ALLINVENTORYENTRIES.LIST>`;
    });

    const narration = `${vchType} Bill ${bill.billNumber} | Ref: ${bill.sourceRef} | Synced from SHOBHIT SALES AGENCIES ERP`;

    return `        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="${vchType}" ACTION="Create" OBJVIEW="Accounting Voucher View">
            <DATE>${tallyDate}</DATE>
            <EFFECTIVEDATE>${tallyDate}</EFFECTIVEDATE>
            <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>
            <VOUCHERNUMBER>${escapeXml(bill.billNumber)}</VOUCHERNUMBER>
            <REFERENCE>${escapeXml(bill.sourceRef)}</REFERENCE>
            <PARTYLEDGERNAME>${escapeXml(bill.partyName)}</PARTYLEDGERNAME>
            <NARRATION>${escapeXml(narration)}</NARRATION>
            <ISINVOICE>Yes</ISINVOICE>
${ledgerEntries.join("\n")}
${inventoryEntries.join("\n")}
          </VOUCHER>
        </TALLYMESSAGE>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
${voucherBlocks.join("\n")}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

const BASELINE_FINALIZED_BILLS: Array<Omit<TallyBillQueueItem, "syncStatus">> = [
  {
    id: "tally-seed-pb-1",
    voucherKind: "Purchase",
    billNumber: "APB/26-27/182",
    dateIso: "2026-12-03",
    partyName: "Apex Packaging & Boards",
    sourceRef: "GRN-125 · PO-128",
    gstMode: "INTRA_STATE",
    ...splitGstBreakdown(54000, 18, "INTRA_STATE"),
    lineItems: [
      {
        itemCode: "ITM-001",
        itemName: "Corrugated Box 5-Ply (Master)",
        qty: 800,
        uom: "PCS",
        rate: 45,
        amount: 36000,
      },
      {
        itemCode: "ITM-002",
        itemName: "Industrial Stretch Wrap Roll 500mm",
        qty: 60,
        uom: "ROLL",
        rate: 300,
        amount: 18000,
      },
    ],
  },
  {
    id: "tally-seed-pb-2",
    voucherKind: "Purchase",
    billNumber: "NAT/GST/118",
    dateIso: "2026-11-14",
    partyName: "National Adhesives & Tapes",
    sourceRef: "GRN-117 · PO-119",
    gstMode: "INTER_STATE",
    ...splitGstBreakdown(36000, 18, "INTER_STATE"),
    lineItems: [
      {
        itemCode: "ITM-003",
        itemName: "BOPP Packing Tape 48mm x 65m",
        qty: 800,
        uom: "ROLL",
        rate: 35,
        amount: 28000,
      },
      {
        itemCode: "ITM-007",
        itemName: "PP Box Strapping Roll 12mm",
        qty: 10,
        uom: "ROLL",
        rate: 800,
        amount: 8000,
      },
    ],
  },
  {
    id: "tally-seed-si-1",
    voucherKind: "Sales",
    billNumber: "INV-26-27/409",
    dateIso: "2026-12-05",
    partyName: "Metro Retail Solutions Pvt Ltd",
    sourceRef: "SO-109 · Dispatched",
    gstMode: "INTRA_STATE",
    ...splitGstBreakdown(48500, 18, "INTRA_STATE"),
    lineItems: [
      {
        itemCode: "ITM-001",
        itemName: "Corrugated Box 5-Ply (Master)",
        qty: 700,
        uom: "PCS",
        rate: 55,
        amount: 38500,
      },
      {
        itemCode: "ITM-003",
        itemName: "BOPP Packing Tape 48mm x 65m",
        qty: 200,
        uom: "ROLL",
        rate: 50,
        amount: 10000,
      },
    ],
  },
  {
    id: "tally-seed-si-2",
    voucherKind: "Sales",
    billNumber: "INV-26-27/412",
    dateIso: "2026-12-06",
    partyName: "Shree Ganesh Packaging Distributors",
    sourceRef: "SO-112 · Confirmed",
    gstMode: "INTER_STATE",
    ...splitGstBreakdown(29000, 12, "INTER_STATE"),
    lineItems: [
      {
        itemCode: "ITM-004",
        itemName: "Duplex Printed Carton 350GSM",
        qty: 580,
        uom: "PCS",
        rate: 50,
        amount: 29000,
      },
    ],
  },
];

export function buildTallyBillingQueue(params: {
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  masterRecords: ReportMasterLike[];
  syncByBillId: Record<string, TallySyncRecord>;
}): TallyBillQueueItem[] {
  const { goodsReceipts, saleOrders, masterRecords, syncByBillId } = params;
  const rateLookup = buildItemRateLookup(masterRecords);
  const rawBills: Array<Omit<TallyBillQueueItem, "syncStatus">> = [];
  const seenBillNumbers = new Set<string>();

  // 1. Live finalized Purchase Bills (from verified GRNs or sent vendor bills)
  for (const grn of goodsReceipts) {
    const bill = grn.vendorBill;
    const isFinalized = Boolean(bill) || grn.approvalStatus === "Approved";
    if (!isFinalized) continue;

    const billNumber = bill?.billNumber || grn.grnNumber;
    const key = billNumber.trim().toLowerCase();
    if (seenBillNumbers.has(key)) continue;
    seenBillNumbers.add(key);

    const lineItems: TallyBillLineItem[] =
      bill && bill.lines.length > 0
        ? bill.lines.map((ln) => ({
            itemCode: ln.code,
            itemName: ln.itemName,
            qty: ln.receivedQty,
            uom: ln.uom || "PCS",
            rate: roundCurrency(ln.rate),
            amount: roundCurrency(ln.amount),
          }))
        : grn.items.map((it) => {
            const rate =
              it.rate !== undefined && Number.isFinite(it.rate)
                ? roundCurrency(it.rate)
                : roundCurrency(
                    rateLookup.get(it.code.trim().toLowerCase()) ??
                      rateLookup.get(it.itemName.trim().toLowerCase()) ??
                      45,
                  );
            const qty = Math.max(0, it.receivedQty);
            return {
              itemCode: it.code,
              itemName: it.itemName,
              qty,
              uom: it.uom || "PCS",
              rate,
              amount: roundCurrency(qty * rate),
            };
          });

    const subtotal = bill
      ? roundCurrency(bill.subtotal)
      : roundCurrency(lineItems.reduce((s, ln) => s + ln.amount, 0));
    const taxPercent = bill ? roundCurrency(bill.taxPercent ?? 0) : 18;
    const gst = splitGstBreakdown(subtotal, taxPercent, "INTRA_STATE");

    rawBills.push({
      id: `grn-bill-${grn.id}`,
      voucherKind: "Purchase",
      billNumber,
      dateIso: normalizePaymentDate(bill?.billDate || grn.date),
      partyName: bill?.vendorName || grn.supplierNames[0] || "Direct Vendor",
      sourceRef:
        grn.poNumbers.length > 0 ? `${grn.grnNumber} · ${grn.poNumbers.join(", ")}` : grn.grnNumber,
      gstMode: "INTRA_STATE",
      ...gst,
      lineItems,
    });
  }

  // 2. Live finalized Sales Invoices (Confirmed / Dispatched or billed Sale Orders)
  for (const so of saleOrders) {
    if (so.status === "Draft" && !so.invoicePayment) continue;
    const inv = resolveSalesInvoiceRecord(so, rateLookup);
    const billNumber = inv.invoiceNumber || deriveSalesInvoiceNumber(so.soNumber);
    const key = billNumber.trim().toLowerCase();
    if (seenBillNumbers.has(key)) continue;
    seenBillNumbers.add(key);

    const gst = splitGstBreakdown(inv.subtotal, inv.taxPercent || 18, "INTRA_STATE");

    rawBills.push({
      id: `so-inv-${so.id}`,
      voucherKind: "Sales",
      billNumber,
      dateIso: normalizePaymentDate(inv.invoiceDate || so.date),
      partyName: inv.partyName || so.partyName,
      sourceRef: `${so.soNumber} · ${so.status}`,
      gstMode: "INTRA_STATE",
      ...gst,
      lineItems: inv.lines.map((ln) => ({
        itemCode: ln.code,
        itemName: ln.itemName,
        qty: ln.qty,
        uom: ln.uom || "PCS",
        rate: roundCurrency(ln.rate),
        amount: roundCurrency(ln.amount),
      })),
    });
  }

  // 3. Merge baseline finalized bills (deduplicated by billNumber)
  for (const seed of BASELINE_FINALIZED_BILLS) {
    const key = seed.billNumber.trim().toLowerCase();
    if (!seenBillNumbers.has(key)) {
      seenBillNumbers.add(key);
      rawBills.push(seed);
    }
  }

  return rawBills
    .map((bill): TallyBillQueueItem => {
      const sync = syncByBillId[bill.id];
      return {
        ...bill,
        syncStatus: sync?.syncStatus ?? "Pending",
        syncedAt: sync?.syncedAt,
        tallyVoucherRef: sync?.tallyVoucherRef,
        lastError: sync?.lastError,
        adminOverridden: sync?.adminOverridden,
      };
    })
    .sort((a, b) => {
      const dateCmp = b.dateIso.localeCompare(a.dateIso);
      return dateCmp !== 0 ? dateCmp : b.billNumber.localeCompare(a.billNumber);
    });
}

export function filterTallyBillingQueue(
  bills: TallyBillQueueItem[],
  filters?: TallyQueueFilters,
): TallyBillQueueItem[] {
  if (!filters) return bills;

  const q = filters.searchQuery?.trim().toLowerCase() ?? "";
  const status = filters.statusFilter ?? "ALL";
  const kind = filters.voucherKindFilter ?? "ALL";
  const fromDate = filters.fromDate?.trim() ?? "";
  const toDate = filters.toDate?.trim() ?? "";

  return bills.filter((bill) => {
    if (status !== "ALL" && bill.syncStatus !== status) return false;
    if (kind !== "ALL" && bill.voucherKind !== kind) return false;
    if (fromDate && bill.dateIso < fromDate) return false;
    if (toDate && bill.dateIso > toDate) return false;
    if (q) {
      const haystack = [
        bill.billNumber,
        bill.voucherKind,
        bill.partyName,
        bill.sourceRef,
        bill.dateIso,
        bill.syncStatus,
        bill.tallyVoucherRef ?? "",
        String(bill.totalAmount),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function canPunchBill(bill: TallyBillQueueItem, adminOverrideEnabled: boolean): boolean {
  if (bill.syncStatus === "Synced" && !adminOverrideEnabled) {
    return false;
  }
  return true;
}
