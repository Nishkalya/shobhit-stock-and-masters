import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import type { DebitCreditNoteRecord } from "./debit-credit-notes";
import { normalizePaymentDate, type DirectPaymentEntry } from "./payments";
import { buildItemRateLookup, type ReportMasterLike } from "./reports";
import { roundCurrency } from "./sale-orders";

export type VendorBalanceType = "Payable (Cr)" | "Advance (Dr)" | "Settled";

export type VendorVoucherType = "Purchase Bill" | "Vendor Payment" | "Debit Note" | "Credit Note";

export type VendorVoucherStatus = "Paid" | "Partial" | "Unpaid" | "Settled";

export type VendorVoucherLineItem = {
  id: string;
  itemCode: string;
  itemName: string;
  qty: number;
  uom: string;
  rate: number;
  amount: number;
};

export type VendorLedgerVoucher = {
  id: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  dateIso: string;
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December 2026"
  voucherNumber: string;
  voucherType: VendorVoucherType;
  referenceDoc: string; // e.g. PO-001 / GRN-001 / UTR
  particulars: string; // Tally style "By Purchase A/c" or "To HDFC Bank A/c (NEFT)"
  narration: string;
  subtotalAmount: number;
  taxPercent: number;
  taxAmount: number;
  debitAmount: number; // Dr (Payments / Debit Notes reducing payable)
  creditAmount: number; // Cr (Purchase Bills increasing payable)
  runningBalanceCr: number; // Net Credit balance after this voucher
  paymentMode?: string | undefined;
  status: VendorVoucherStatus;
  lineItems: VendorVoucherLineItem[];
};

export type VendorMonthLedgerRow = {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December 2026"
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  openingBalanceCr: number;
  totalDebit: number;
  totalCredit: number;
  closingBalanceCr: number;
  balanceType: VendorBalanceType;
  voucherCount: number;
  purchaseBillCount: number;
  paymentVoucherCount: number;
  vouchers: VendorLedgerVoucher[];
};

export type VendorLedgerAccountRow = {
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  partyStatus: string;
  openingBalanceCr: number;
  totalDebit: number;
  totalCredit: number;
  closingBalanceCr: number;
  balanceType: VendorBalanceType;
  voucherCount: number;
  activeMonthsCount: number;
  lastActivityDate: string;
  months: VendorMonthLedgerRow[];
  vouchers: VendorLedgerVoucher[];
};

export type VendorLedgerColumnFilters = {
  searchQuery?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
  codeFilter?: string | undefined;
  vendorFilter?: string | undefined;
  openingFilter?: string | undefined;
  debitFilter?: string | undefined;
  creditFilter?: string | undefined;
  closingFilter?: string | undefined;
  vouchersFilter?: string | undefined;
  balanceTypeFilter?: string | undefined;
};

export type VendorMonthColumnFilters = {
  searchQuery?: string | undefined;
  monthFilter?: string | undefined;
  vouchersFilter?: string | undefined;
  openingFilter?: string | undefined;
  debitFilter?: string | undefined;
  creditFilter?: string | undefined;
  closingFilter?: string | undefined;
  balanceTypeFilter?: string | undefined;
};

export type VendorVoucherColumnFilters = {
  searchQuery?: string | undefined;
  dateFilter?: string | undefined;
  voucherNoFilter?: string | undefined;
  voucherTypeFilter?: string | undefined;
  particularsFilter?: string | undefined;
  refFilter?: string | undefined;
  debitFilter?: string | undefined;
  creditFilter?: string | undefined;
  balanceFilter?: string | undefined;
  statusFilter?: string | undefined;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function toMonthKey(dateIso: string): string {
  const clean = normalizePaymentDate(dateIso);
  return clean.slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const monthIdx = Number(monthStr) - 1;
  const monthName = MONTH_NAMES[monthIdx] ?? monthKey;
  return yearStr ? `${monthName} ${yearStr}` : monthKey;
}

export function getVendorBalanceType(netCredit: number): VendorBalanceType {
  const rounded = roundCurrency(netCredit);
  if (rounded > 0.005) return "Payable (Cr)";
  if (rounded < -0.005) return "Advance (Dr)";
  return "Settled";
}

export function formatTallyInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTallyBalance(netCredit: number): string {
  const rounded = roundCurrency(netCredit);
  if (Math.abs(rounded) <= 0.005) {
    return "₹0.00";
  }
  const suffix = rounded > 0 ? "Cr" : "Dr";
  return `${formatTallyInr(Math.abs(rounded))} ${suffix}`;
}

type RawVoucherSeed = Omit<
  VendorLedgerVoucher,
  "vendorId" | "vendorCode" | "vendorName" | "monthKey" | "monthLabel" | "runningBalanceCr"
>;

function getBaselineSeedVouchers(
  vendorCode: string,
  vendorName: string,
): { openingBalanceCr: number; vouchers: RawVoucherSeed[] } {
  const normalizedCode = vendorCode.trim().toUpperCase();
  const normalizedName = vendorName.trim().toLowerCase();

  if (normalizedCode === "VND-001" || normalizedName.includes("apex packaging")) {
    return {
      openingBalanceCr: 18500,
      vouchers: [
        {
          id: "seed-v1-oct-bill-1",
          dateIso: "2026-10-08",
          voucherNumber: "APB/26-27/104",
          voucherType: "Purchase Bill",
          referenceDoc: "PO-101 · GRN-101",
          particulars: "By Corrugated Packaging Purchase A/c",
          narration: "5-Ply Master Cartons & Duplex Inner Boxes received at Rack A-01",
          subtotalAmount: 42000,
          taxPercent: 18,
          taxAmount: 7560,
          debitAmount: 0,
          creditAmount: 49560,
          status: "Paid",
          lineItems: [
            {
              id: "ln-104-1",
              itemCode: "ITM-001",
              itemName: "Corrugated Box 5-Ply (Master)",
              qty: 600,
              uom: "PCS",
              rate: 45,
              amount: 27000,
            },
            {
              id: "ln-104-2",
              itemCode: "ITM-004",
              itemName: "Duplex Printed Carton 350GSM",
              qty: 500,
              uom: "PCS",
              rate: 30,
              amount: 15000,
            },
          ],
        },
        {
          id: "seed-v1-oct-pmt-1",
          dateIso: "2026-10-21",
          voucherNumber: "VP-2026-041",
          voucherType: "Vendor Payment",
          referenceDoc: "NEFT/UTR-628190441",
          particulars: "To HDFC Current A/c (NEFT)",
          narration: "Part settlement against opening balance & Bill APB/26-27/104",
          subtotalAmount: 50000,
          taxPercent: 0,
          taxAmount: 0,
          debitAmount: 50000,
          creditAmount: 0,
          paymentMode: "NEFT / RTGS",
          status: "Settled",
          lineItems: [],
        },
        {
          id: "seed-v1-nov-bill-1",
          dateIso: "2026-11-06",
          voucherNumber: "APB/26-27/149",
          voucherType: "Purchase Bill",
          referenceDoc: "PO-114 · GRN-112",
          particulars: "By Corrugated Packaging Purchase A/c",
          narration: "Heavy-duty export cartons & partition pads batch #11",
          subtotalAmount: 64000,
          taxPercent: 18,
          taxAmount: 11520,
          debitAmount: 0,
          creditAmount: 75520,
          status: "Partial",
          lineItems: [
            {
              id: "ln-149-1",
              itemCode: "ITM-001",
              itemName: "Corrugated Box 5-Ply (Master)",
              qty: 1000,
              uom: "PCS",
              rate: 45,
              amount: 45000,
            },
            {
              id: "ln-149-2",
              itemCode: "ITM-005",
              itemName: "Die-Cut Kraft Partition Tray",
              qty: 1000,
              uom: "PCS",
              rate: 19,
              amount: 19000,
            },
          ],
        },
        {
          id: "seed-v1-nov-pmt-1",
          dateIso: "2026-11-19",
          voucherNumber: "VP-2026-068",
          voucherType: "Vendor Payment",
          referenceDoc: "RTGS/UTR-774120988",
          particulars: "To HDFC Current A/c (RTGS)",
          narration: "On-account RTGS transfer against November supplies",
          subtotalAmount: 45000,
          taxPercent: 0,
          taxAmount: 0,
          debitAmount: 45000,
          creditAmount: 0,
          paymentMode: "NEFT / RTGS",
          status: "Settled",
          lineItems: [],
        },
        {
          id: "seed-v1-dec-bill-1",
          dateIso: "2026-12-03",
          voucherNumber: "APB/26-27/182",
          voucherType: "Purchase Bill",
          referenceDoc: "PO-128 · GRN-125",
          particulars: "By Corrugated Packaging Purchase A/c",
          narration: "December dispatch lot — 5-Ply Master Cartons & Stretch Film Rolls",
          subtotalAmount: 54000,
          taxPercent: 18,
          taxAmount: 9720,
          debitAmount: 0,
          creditAmount: 63720,
          status: "Unpaid",
          lineItems: [
            {
              id: "ln-182-1",
              itemCode: "ITM-001",
              itemName: "Corrugated Box 5-Ply (Master)",
              qty: 800,
              uom: "PCS",
              rate: 45,
              amount: 36000,
            },
            {
              id: "ln-182-2",
              itemCode: "ITM-002",
              itemName: "Industrial Stretch Wrap Roll 500mm",
              qty: 60,
              uom: "ROLL",
              rate: 300,
              amount: 18000,
            },
          ],
        },
      ],
    };
  }

  if (normalizedCode === "VND-002" || normalizedName.includes("national adhesives")) {
    return {
      openingBalanceCr: 12000,
      vouchers: [
        {
          id: "seed-v2-oct-bill-1",
          dateIso: "2026-10-12",
          voucherNumber: "NAT/GST/089",
          voucherType: "Purchase Bill",
          referenceDoc: "PO-105 · GRN-104",
          particulars: "By Packing Consumables & Tapes A/c",
          narration: "BOPP Brown Packing Tape 48mm & Hot-Melt Adhesive Granules",
          subtotalAmount: 28500,
          taxPercent: 18,
          taxAmount: 5130,
          debitAmount: 0,
          creditAmount: 33630,
          status: "Paid",
          lineItems: [
            {
              id: "ln-089-1",
              itemCode: "ITM-003",
              itemName: "BOPP Packing Tape 48mm x 65m",
              qty: 500,
              uom: "ROLL",
              rate: 35,
              amount: 17500,
            },
            {
              id: "ln-089-2",
              itemCode: "ITM-006",
              itemName: "Hot-Melt Sealing Resin 25Kg Bag",
              qty: 5,
              uom: "BAG",
              rate: 2200,
              amount: 11000,
            },
          ],
        },
        {
          id: "seed-v2-oct-pmt-1",
          dateIso: "2026-10-27",
          voucherNumber: "VP-2026-049",
          voucherType: "Vendor Payment",
          referenceDoc: "UPI/REF-449182731",
          particulars: "To ICICI Bank A/c (IMPS)",
          narration: "Full settlement of invoice NAT/GST/089",
          subtotalAmount: 33630,
          taxPercent: 0,
          taxAmount: 0,
          debitAmount: 33630,
          creditAmount: 0,
          paymentMode: "UPI / IMPS",
          status: "Settled",
          lineItems: [],
        },
        {
          id: "seed-v2-nov-bill-1",
          dateIso: "2026-11-14",
          voucherNumber: "NAT/GST/118",
          voucherType: "Purchase Bill",
          referenceDoc: "PO-119 · GRN-117",
          particulars: "By Packing Consumables & Tapes A/c",
          narration: "Printed Fragile BOPP Tapes & Strapping Rolls",
          subtotalAmount: 36000,
          taxPercent: 18,
          taxAmount: 6480,
          debitAmount: 0,
          creditAmount: 42480,
          status: "Partial",
          lineItems: [
            {
              id: "ln-118-1",
              itemCode: "ITM-003",
              itemName: "BOPP Packing Tape 48mm x 65m",
              qty: 800,
              uom: "ROLL",
              rate: 35,
              amount: 28000,
            },
            {
              id: "ln-118-2",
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
          id: "seed-v2-dec-pmt-1",
          dateIso: "2026-12-04",
          voucherNumber: "VP-2026-082",
          voucherType: "Vendor Payment",
          referenceDoc: "CHQ-004918",
          particulars: "To HDFC Current A/c (Cheque)",
          narration: "Part cheque payment against NAT/GST/118 & opening balance",
          subtotalAmount: 30000,
          taxPercent: 0,
          taxAmount: 0,
          debitAmount: 30000,
          creditAmount: 0,
          paymentMode: "Cheque",
          status: "Settled",
          lineItems: [],
        },
      ],
    };
  }

  return {
    openingBalanceCr: 9500,
    vouchers: [
      {
        id: `seed-${normalizedCode || "vnd"}-nov-bill`,
        dateIso: "2026-11-10",
        voucherNumber: `INV/${normalizedCode || "VND"}/101`,
        voucherType: "Purchase Bill",
        referenceDoc: "PO-GEN-01 · GRN-GEN-01",
        particulars: "By General Trade Purchase A/c",
        narration: `Standard material supply received from ${vendorName}`,
        subtotalAmount: 25000,
        taxPercent: 18,
        taxAmount: 4500,
        debitAmount: 0,
        creditAmount: 29500,
        status: "Partial",
        lineItems: [
          {
            id: `ln-${normalizedCode || "vnd"}-1`,
            itemCode: "ITM-001",
            itemName: "Standard Packaging Supply Lot",
            qty: 500,
            uom: "PCS",
            rate: 50,
            amount: 25000,
          },
        ],
      },
      {
        id: `seed-${normalizedCode || "vnd"}-dec-pmt`,
        dateIso: "2026-12-02",
        voucherNumber: `VP/${normalizedCode || "VND"}/012`,
        voucherType: "Vendor Payment",
        referenceDoc: "NEFT/UTR-99102831",
        particulars: "To Bank Current A/c (NEFT)",
        narration: `Part payment transferred to ${vendorName}`,
        subtotalAmount: 20000,
        taxPercent: 0,
        taxAmount: 0,
        debitAmount: 20000,
        creditAmount: 0,
        paymentMode: "NEFT / RTGS",
        status: "Settled",
        lineItems: [],
      },
    ],
  };
}

export function buildVendorLedgerAccounts(params: {
  masterRecords: ReportMasterLike[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  directPayments?: DirectPaymentEntry[];
  debitCreditNotes?: DebitCreditNoteRecord[];
  fromDate?: string | undefined;
  toDate?: string | undefined;
}): VendorLedgerAccountRow[] {
  const {
    masterRecords,
    purchaseOrders,
    goodsReceipts,
    directPayments = [],
    debitCreditNotes = [],
    fromDate = "",
    toDate = "",
  } = params;

  const cleanFrom = fromDate.trim();
  const cleanTo = toDate.trim();
  const rateLookup = buildItemRateLookup(masterRecords);

  // 1. Collect all unique vendors from Master Records, POs, GRNs, and Direct Payments
  const vendorMetaByNameKey = new Map<
    string,
    { id: string; code: string; name: string; status: string }
  >();

  let autoVendorIdx = 1;
  for (const m of masterRecords) {
    if (
      m.category === "Party" &&
      (m.partyType === "Vendor" || m.partyType === "Both" || !m.partyType)
    ) {
      const key = m.name.trim().toLowerCase();
      if (!key) continue;
      vendorMetaByNameKey.set(key, {
        id: m.id,
        code: m.code || `VND-${String(autoVendorIdx++).padStart(3, "0")}`,
        name: m.name.trim(),
        status: m.status || "Active",
      });
    }
  }

  function ensureVendor(rawName: string) {
    const cleanName = rawName.trim();
    if (!cleanName) return null;
    const key = cleanName.toLowerCase();
    const existing = vendorMetaByNameKey.get(key);
    if (existing) return existing;
    const code = `VND-${String(vendorMetaByNameKey.size + 1).padStart(3, "0")}`;
    const created = {
      id: `vendor-${key.replace(/[^a-z0-9]+/g, "-")}`,
      code,
      name: cleanName,
      status: "Active",
    };
    vendorMetaByNameKey.set(key, created);
    return created;
  }

  for (const po of purchaseOrders) {
    ensureVendor(po.supplierName);
  }
  for (const grn of goodsReceipts) {
    if (grn.vendorBill?.vendorName) {
      ensureVendor(grn.vendorBill.vendorName);
    }
    for (const sName of grn.supplierNames) {
      ensureVendor(sName);
    }
  }
  for (const dp of directPayments) {
    if (dp.type === "Vendor Payment") {
      ensureVendor(dp.counterpartyName);
    }
  }
  for (const note of debitCreditNotes) {
    if (note.partyContext === "Vendor" && note.status === "Posted") {
      ensureVendor(note.partyName);
    }
  }

  // Ensure default seed vendors exist if masterRecords were empty
  if (vendorMetaByNameKey.size === 0) {
    ensureVendor("Apex Packaging & Boards");
    ensureVendor("National Adhesives & Tapes");
  }

  // 2. Collect live vouchers per vendor key
  const liveVouchersByVendorKey = new Map<string, RawVoucherSeed[]>();

  function pushLiveVoucher(vendorName: string, voucher: RawVoucherSeed) {
    const meta = ensureVendor(vendorName);
    if (!meta) return;
    const key = meta.name.toLowerCase();
    const list = liveVouchersByVendorKey.get(key) ?? [];
    list.push(voucher);
    liveVouchersByVendorKey.set(key, list);
  }

  for (const grn of goodsReceipts) {
    const bill = grn.vendorBill;
    const primaryVendor =
      bill?.vendorName?.trim() || grn.supplierNames[0]?.trim() || "Direct Vendor";
    const dateIso = normalizePaymentDate(bill?.billDate || grn.date);
    const refDoc =
      grn.poNumbers.length > 0 ? `${grn.grnNumber} (${grn.poNumbers.join(", ")})` : grn.grnNumber;

    const lineItems: VendorVoucherLineItem[] =
      bill && bill.lines.length > 0
        ? bill.lines.map((ln, idx) => ({
            id: `${grn.id}-bln-${idx}`,
            itemCode: ln.code,
            itemName: ln.itemName,
            qty: ln.receivedQty,
            uom: ln.uom || "PCS",
            rate: roundCurrency(ln.rate),
            amount: roundCurrency(ln.amount),
          }))
        : grn.items.map((it, idx) => {
            const resolvedRate =
              it.rate !== undefined && Number.isFinite(it.rate)
                ? roundCurrency(it.rate)
                : roundCurrency(
                    rateLookup.get(it.code.trim().toLowerCase()) ??
                      rateLookup.get(it.itemName.trim().toLowerCase()) ??
                      45,
                  );
            const qty = Math.max(0, it.receivedQty);
            return {
              id: `${grn.id}-gln-${idx}`,
              itemCode: it.code,
              itemName: it.itemName,
              qty,
              uom: it.uom || "PCS",
              rate: resolvedRate,
              amount: roundCurrency(qty * resolvedRate),
            };
          });

    const computedSubtotal = roundCurrency(lineItems.reduce((sum, ln) => sum + ln.amount, 0));
    const subtotalAmount = bill ? roundCurrency(bill.subtotal) : computedSubtotal;
    const taxPercent = bill ? roundCurrency(bill.taxPercent ?? 0) : 18;
    const taxAmount = bill
      ? roundCurrency(bill.taxAmount ?? 0)
      : roundCurrency((subtotalAmount * taxPercent) / 100);
    const totalCredit = bill
      ? roundCurrency(bill.totalAmount)
      : roundCurrency(subtotalAmount + taxAmount);

    if (totalCredit > 0) {
      pushLiveVoucher(primaryVendor, {
        id: `grn-bill-${grn.id}`,
        dateIso,
        voucherNumber: bill?.billNumber || grn.grnNumber,
        voucherType: "Purchase Bill",
        referenceDoc: refDoc,
        particulars: "By Purchase / GRN Inward A/c",
        narration:
          bill?.notes ||
          grn.notes ||
          `Goods received under ${grn.grnNumber} (${lineItems.length} item line(s))`,
        subtotalAmount,
        taxPercent,
        taxAmount,
        debitAmount: 0,
        creditAmount: totalCredit,
        status: bill?.paymentStatus ?? "Unpaid",
        lineItems,
      });
    }

    if (bill && roundCurrency(bill.paidAmount) > 0) {
      const paidAmt = roundCurrency(bill.paidAmount);
      const payDateIso = normalizePaymentDate(bill.paymentDate || bill.billDate || grn.date);
      pushLiveVoucher(primaryVendor, {
        id: `grn-pmt-${grn.id}`,
        dateIso: payDateIso,
        voucherNumber: bill.paymentReference || `PMT-${bill.billNumber}`,
        voucherType: "Vendor Payment",
        referenceDoc: bill.billNumber,
        particulars: `To Bank / Cash A/c (${bill.paymentMode || "NEFT"})`,
        narration: `Payment settled against ${bill.billNumber}`,
        subtotalAmount: paidAmt,
        taxPercent: 0,
        taxAmount: 0,
        debitAmount: paidAmt,
        creditAmount: 0,
        paymentMode: bill.paymentMode || "NEFT",
        status: "Settled",
        lineItems: [],
      });
    }

    if (grn.creditNotes && grn.creditNotes.length > 0) {
      for (const cn of grn.creditNotes) {
        const rate = roundCurrency(
          rateLookup.get(cn.code.trim().toLowerCase()) ??
            rateLookup.get(cn.itemName.trim().toLowerCase()) ??
            45,
        );
        const cnAmount = roundCurrency(Math.max(0, cn.shortageQty) * rate);
        if (cnAmount > 0) {
          pushLiveVoucher(cn.supplierName || primaryVendor, {
            id: `grn-cn-${cn.id}`,
            dateIso: normalizePaymentDate(cn.date || grn.date),
            voucherNumber: cn.creditNoteNumber,
            voucherType: "Debit Note",
            referenceDoc: `${grn.grnNumber} · ${cn.piNumber}`,
            particulars: "To Purchase Return / Shortage Claim A/c",
            narration: `Shortage claim for ${cn.itemName} (${cn.shortageQty} units short)`,
            subtotalAmount: cnAmount,
            taxPercent: 0,
            taxAmount: 0,
            debitAmount: cnAmount,
            creditAmount: 0,
            status: "Settled",
            lineItems: [
              {
                id: `cn-ln-${cn.id}`,
                itemCode: cn.code,
                itemName: cn.itemName,
                qty: cn.shortageQty,
                uom: "PCS",
                rate,
                amount: cnAmount,
              },
            ],
          });
        }
      }
    }
  }

  for (const dp of directPayments) {
    if (dp.type !== "Vendor Payment") continue;
    const paidAmt = roundCurrency(dp.settledAmount > 0 ? dp.settledAmount : dp.totalAmount);
    if (paidAmt <= 0) continue;
    pushLiveVoucher(dp.counterpartyName, {
      id: `dp-${dp.id}`,
      dateIso: normalizePaymentDate(dp.date),
      voucherNumber: dp.voucherNumber,
      voucherType: "Vendor Payment",
      referenceDoc: dp.referenceDoc || dp.paymentReference || "Direct Voucher",
      particulars: `To Bank / Cash A/c (${dp.paymentMode || "NEFT"})`,
      narration: dp.notes || `Direct vendor payment voucher (${dp.paymentMode || "NEFT"})`,
      subtotalAmount: paidAmt,
      taxPercent: roundCurrency(dp.taxPercent ?? 0),
      taxAmount: roundCurrency(dp.taxAmount ?? 0),
      debitAmount: paidAmt,
      creditAmount: 0,
      paymentMode: dp.paymentMode,
      status: "Settled",
      lineItems: [],
    });
  }

  for (const note of debitCreditNotes) {
    if (note.partyContext !== "Vendor" || note.status !== "Posted") continue;
    const totalAmt = roundCurrency(note.totalAmount);
    if (totalAmt <= 0) continue;
    const isDebitNote = note.noteType === "Debit Note";
    pushLiveVoucher(note.partyName, {
      id: `dcn-${note.id}`,
      dateIso: normalizePaymentDate(note.dateIso),
      voucherNumber: note.noteNumber,
      voucherType: isDebitNote ? "Debit Note" : "Credit Note",
      referenceDoc: note.referenceDocNumber || note.referenceDocType,
      particulars: isDebitNote
        ? "To Purchase Return / Debit Note A/c"
        : "By Vendor Credit Note Adjustment A/c",
      narration: `${note.noteType} against ${note.referenceDocNumber} — ${note.reason}`,
      subtotalAmount: roundCurrency(note.subtotalAmount),
      taxPercent: roundCurrency(note.taxPercent),
      taxAmount: roundCurrency(note.taxAmount),
      debitAmount: isDebitNote ? totalAmt : 0,
      creditAmount: isDebitNote ? 0 : totalAmt,
      status: "Settled",
      lineItems: [],
    });
  }

  // 3. Build each vendor's complete chronological ledger & month-wise drill-down
  const accounts: VendorLedgerAccountRow[] = [];

  for (const [vendorKey, meta] of vendorMetaByNameKey.entries()) {
    const baseline = getBaselineSeedVouchers(meta.code, meta.name);
    const liveList = liveVouchersByVendorKey.get(vendorKey) ?? [];

    // Combine baseline historical vouchers with live ERP vouchers (deduplicating by voucherNumber)
    const seenVoucherNumbers = new Set(liveList.map((v) => v.voucherNumber.trim().toLowerCase()));
    const combinedRaw: RawVoucherSeed[] = [
      ...baseline.vouchers.filter(
        (b) => !seenVoucherNumbers.has(b.voucherNumber.trim().toLowerCase()),
      ),
      ...liveList,
    ];

    combinedRaw.sort((a, b) => {
      const dateCmp = a.dateIso.localeCompare(b.dateIso);
      if (dateCmp !== 0) return dateCmp;
      // Put Purchase Bills before Payments on the same day for natural Tally running balance
      if (a.voucherType !== b.voucherType) {
        return a.voucherType === "Purchase Bill" ? -1 : 1;
      }
      return a.voucherNumber.localeCompare(b.voucherNumber);
    });

    // Calculate opening balance (including any vouchers prior to cleanFrom)
    let openingBalanceCr = roundCurrency(baseline.openingBalanceCr);
    const filteredRaw: RawVoucherSeed[] = [];

    for (const raw of combinedRaw) {
      if (cleanFrom && raw.dateIso < cleanFrom) {
        openingBalanceCr = roundCurrency(openingBalanceCr + raw.creditAmount - raw.debitAmount);
        continue;
      }
      if (cleanTo && raw.dateIso > cleanTo) {
        continue;
      }
      filteredRaw.push(raw);
    }

    let runningCr = openingBalanceCr;
    const vouchers: VendorLedgerVoucher[] = [];

    for (const raw of filteredRaw) {
      runningCr = roundCurrency(runningCr + raw.creditAmount - raw.debitAmount);
      const monthKey = toMonthKey(raw.dateIso);
      vouchers.push({
        ...raw,
        vendorId: meta.id,
        vendorCode: meta.code,
        vendorName: meta.name,
        monthKey,
        monthLabel: formatMonthLabel(monthKey),
        runningBalanceCr: runningCr,
      });
    }

    // Group vouchers into Month-Wise Tally Summary rows
    const monthMap = new Map<string, VendorLedgerVoucher[]>();
    for (const v of vouchers) {
      const list = monthMap.get(v.monthKey) ?? [];
      list.push(v);
      monthMap.set(v.monthKey, list);
    }

    const sortedMonthKeys = Array.from(monthMap.keys()).sort((a, b) => a.localeCompare(b));
    const months: VendorMonthLedgerRow[] = [];
    let monthOpeningCr = openingBalanceCr;

    for (const mKey of sortedMonthKeys) {
      const mVouchers = monthMap.get(mKey) ?? [];
      const mDebit = roundCurrency(mVouchers.reduce((s, v) => s + v.debitAmount, 0));
      const mCredit = roundCurrency(mVouchers.reduce((s, v) => s + v.creditAmount, 0));
      const mClosingCr = roundCurrency(monthOpeningCr + mCredit - mDebit);

      months.push({
        monthKey: mKey,
        monthLabel: formatMonthLabel(mKey),
        vendorId: meta.id,
        vendorCode: meta.code,
        vendorName: meta.name,
        openingBalanceCr: monthOpeningCr,
        totalDebit: mDebit,
        totalCredit: mCredit,
        closingBalanceCr: mClosingCr,
        balanceType: getVendorBalanceType(mClosingCr),
        voucherCount: mVouchers.length,
        purchaseBillCount: mVouchers.filter((v) => v.voucherType === "Purchase Bill").length,
        paymentVoucherCount: mVouchers.filter((v) => v.voucherType !== "Purchase Bill").length,
        vouchers: mVouchers,
      });

      monthOpeningCr = mClosingCr;
    }

    const totalDebit = roundCurrency(vouchers.reduce((s, v) => s + v.debitAmount, 0));
    const totalCredit = roundCurrency(vouchers.reduce((s, v) => s + v.creditAmount, 0));
    const closingBalanceCr = roundCurrency(openingBalanceCr + totalCredit - totalDebit);
    const lastVoucher = vouchers[vouchers.length - 1];

    accounts.push({
      vendorId: meta.id,
      vendorCode: meta.code,
      vendorName: meta.name,
      partyStatus: meta.status,
      openingBalanceCr,
      totalDebit,
      totalCredit,
      closingBalanceCr,
      balanceType: getVendorBalanceType(closingBalanceCr),
      voucherCount: vouchers.length,
      activeMonthsCount: months.length,
      lastActivityDate: lastVoucher?.dateIso ?? "—",
      months,
      vouchers,
    });
  }

  return accounts.sort((a, b) => a.vendorCode.localeCompare(b.vendorCode));
}

export function filterVendorLedgerAccounts(
  accounts: VendorLedgerAccountRow[],
  filters?: VendorLedgerColumnFilters,
): VendorLedgerAccountRow[] {
  if (!filters) return accounts;

  const q = filters.searchQuery?.trim().toLowerCase() ?? "";
  const codeQ = filters.codeFilter?.trim().toLowerCase() ?? "";
  const vendorQ = filters.vendorFilter?.trim().toLowerCase() ?? "";
  const openingQ = filters.openingFilter?.trim().toLowerCase() ?? "";
  const debitQ = filters.debitFilter?.trim().toLowerCase() ?? "";
  const creditQ = filters.creditFilter?.trim().toLowerCase() ?? "";
  const closingQ = filters.closingFilter?.trim().toLowerCase() ?? "";
  const vouchersQ = filters.vouchersFilter?.trim().toLowerCase() ?? "";
  const balanceType = filters.balanceTypeFilter?.trim() ?? "";

  return accounts.filter((acc) => {
    if (balanceType && balanceType !== "ALL" && acc.balanceType !== balanceType) {
      return false;
    }
    if (codeQ && !acc.vendorCode.toLowerCase().includes(codeQ)) {
      return false;
    }
    if (vendorQ && !acc.vendorName.toLowerCase().includes(vendorQ)) {
      return false;
    }
    if (
      openingQ &&
      !String(acc.openingBalanceCr).includes(openingQ) &&
      !formatTallyBalance(acc.openingBalanceCr).toLowerCase().includes(openingQ)
    ) {
      return false;
    }
    if (
      debitQ &&
      !String(acc.totalDebit).includes(debitQ) &&
      !formatTallyInr(acc.totalDebit).toLowerCase().includes(debitQ)
    ) {
      return false;
    }
    if (
      creditQ &&
      !String(acc.totalCredit).includes(creditQ) &&
      !formatTallyInr(acc.totalCredit).toLowerCase().includes(creditQ)
    ) {
      return false;
    }
    if (
      closingQ &&
      !String(acc.closingBalanceCr).includes(closingQ) &&
      !formatTallyBalance(acc.closingBalanceCr).toLowerCase().includes(closingQ)
    ) {
      return false;
    }
    if (vouchersQ && !String(acc.voucherCount).includes(vouchersQ)) {
      return false;
    }
    if (q) {
      const voucherTerms = acc.vouchers
        .map((v) => `${v.voucherNumber} ${v.referenceDoc} ${v.monthLabel} ${v.particulars}`)
        .join(" ");
      const haystack = [
        acc.vendorCode,
        acc.vendorName,
        acc.balanceType,
        acc.lastActivityDate,
        String(acc.openingBalanceCr),
        String(acc.totalDebit),
        String(acc.totalCredit),
        String(acc.closingBalanceCr),
        formatTallyBalance(acc.closingBalanceCr),
        voucherTerms,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function filterVendorMonthRows(
  months: VendorMonthLedgerRow[],
  filters?: VendorMonthColumnFilters,
): VendorMonthLedgerRow[] {
  if (!filters) return months;

  const q = filters.searchQuery?.trim().toLowerCase() ?? "";
  const monthQ = filters.monthFilter?.trim().toLowerCase() ?? "";
  const vouchersQ = filters.vouchersFilter?.trim().toLowerCase() ?? "";
  const openingQ = filters.openingFilter?.trim().toLowerCase() ?? "";
  const debitQ = filters.debitFilter?.trim().toLowerCase() ?? "";
  const creditQ = filters.creditFilter?.trim().toLowerCase() ?? "";
  const closingQ = filters.closingFilter?.trim().toLowerCase() ?? "";
  const balanceType = filters.balanceTypeFilter?.trim() ?? "";

  return months.filter((m) => {
    if (balanceType && balanceType !== "ALL" && m.balanceType !== balanceType) {
      return false;
    }
    if (
      monthQ &&
      !m.monthLabel.toLowerCase().includes(monthQ) &&
      !m.monthKey.toLowerCase().includes(monthQ)
    ) {
      return false;
    }
    if (vouchersQ && !String(m.voucherCount).includes(vouchersQ)) {
      return false;
    }
    if (
      openingQ &&
      !String(m.openingBalanceCr).includes(openingQ) &&
      !formatTallyBalance(m.openingBalanceCr).toLowerCase().includes(openingQ)
    ) {
      return false;
    }
    if (
      debitQ &&
      !String(m.totalDebit).includes(debitQ) &&
      !formatTallyInr(m.totalDebit).toLowerCase().includes(debitQ)
    ) {
      return false;
    }
    if (
      creditQ &&
      !String(m.totalCredit).includes(creditQ) &&
      !formatTallyInr(m.totalCredit).toLowerCase().includes(creditQ)
    ) {
      return false;
    }
    if (
      closingQ &&
      !String(m.closingBalanceCr).includes(closingQ) &&
      !formatTallyBalance(m.closingBalanceCr).toLowerCase().includes(closingQ)
    ) {
      return false;
    }
    if (q) {
      const voucherTerms = m.vouchers
        .map((v) => `${v.voucherNumber} ${v.referenceDoc} ${v.particulars} ${v.narration}`)
        .join(" ");
      const haystack = [
        m.monthKey,
        m.monthLabel,
        m.balanceType,
        String(m.voucherCount),
        String(m.openingBalanceCr),
        String(m.totalDebit),
        String(m.totalCredit),
        String(m.closingBalanceCr),
        voucherTerms,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function filterVendorVouchers(
  vouchers: VendorLedgerVoucher[],
  filters?: VendorVoucherColumnFilters,
): VendorLedgerVoucher[] {
  if (!filters) return vouchers;

  const q = filters.searchQuery?.trim().toLowerCase() ?? "";
  const dateQ = filters.dateFilter?.trim().toLowerCase() ?? "";
  const voucherNoQ = filters.voucherNoFilter?.trim().toLowerCase() ?? "";
  const voucherType = filters.voucherTypeFilter?.trim() ?? "";
  const particularsQ = filters.particularsFilter?.trim().toLowerCase() ?? "";
  const refQ = filters.refFilter?.trim().toLowerCase() ?? "";
  const debitQ = filters.debitFilter?.trim().toLowerCase() ?? "";
  const creditQ = filters.creditFilter?.trim().toLowerCase() ?? "";
  const balanceQ = filters.balanceFilter?.trim().toLowerCase() ?? "";
  const status = filters.statusFilter?.trim() ?? "";

  return vouchers.filter((v) => {
    if (voucherType && voucherType !== "ALL" && v.voucherType !== voucherType) {
      return false;
    }
    if (status && status !== "ALL" && v.status !== status) {
      return false;
    }
    if (dateQ && !v.dateIso.toLowerCase().includes(dateQ)) {
      return false;
    }
    if (voucherNoQ && !v.voucherNumber.toLowerCase().includes(voucherNoQ)) {
      return false;
    }
    if (
      particularsQ &&
      !v.particulars.toLowerCase().includes(particularsQ) &&
      !v.narration.toLowerCase().includes(particularsQ)
    ) {
      return false;
    }
    if (refQ && !v.referenceDoc.toLowerCase().includes(refQ)) {
      return false;
    }
    if (
      debitQ &&
      !String(v.debitAmount).includes(debitQ) &&
      !formatTallyInr(v.debitAmount).toLowerCase().includes(debitQ)
    ) {
      return false;
    }
    if (
      creditQ &&
      !String(v.creditAmount).includes(creditQ) &&
      !formatTallyInr(v.creditAmount).toLowerCase().includes(creditQ)
    ) {
      return false;
    }
    if (
      balanceQ &&
      !String(v.runningBalanceCr).includes(balanceQ) &&
      !formatTallyBalance(v.runningBalanceCr).toLowerCase().includes(balanceQ)
    ) {
      return false;
    }
    if (q) {
      const itemTerms = v.lineItems.map((ln) => `${ln.itemCode} ${ln.itemName}`).join(" ");
      const haystack = [
        v.dateIso,
        v.voucherNumber,
        v.voucherType,
        v.referenceDoc,
        v.particulars,
        v.narration,
        v.status,
        String(v.debitAmount),
        String(v.creditAmount),
        String(v.runningBalanceCr),
        itemTerms,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}
