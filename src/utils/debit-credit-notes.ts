import type { PurchaseOrder } from "@/components/ProcurementWorkflow";
import type { GoodsReceipt } from "@/components/PurchaseReceivingModule";
import {
  deriveSalesInvoiceNumber,
  normalizePaymentDate,
  type DirectPaymentEntry,
} from "./payments";
import type { ReportMasterLike } from "./reports";
import { roundCurrency, type SaleOrder } from "./sale-orders";

export type NoteType = "Credit Note" | "Debit Note";

export type NotePartyContext = "Vendor" | "Customer";

export type NoteApprovalStatus = "Pending Approval" | "Approved" | "Posted" | "Rejected";

export type NoteReferenceDocType =
  | "Vendor Bill"
  | "GRN"
  | "Invoice"
  | "Purchase Order"
  | "Payment Voucher"
  | "Party Ledger"
  | "Vendor Bill / GRN"
  | "Sales Invoice / SO";

export const PRIMARY_REFERENCE_DOC_TYPES: ReadonlyArray<NoteReferenceDocType> = [
  "Vendor Bill",
  "GRN",
  "Invoice",
  "Purchase Order",
];

export const ALL_REFERENCE_DOC_TYPES: ReadonlyArray<NoteReferenceDocType> = [
  "Vendor Bill",
  "GRN",
  "Invoice",
  "Purchase Order",
  "Payment Voucher",
  "Party Ledger",
];

export type NoteFormValidationErrors = {
  partyName?: string;
  noteDate?: string;
  subtotalInput?: string;
  taxPercent?: string;
  reason?: string;
  referenceDocId?: string;
};

export type NoteFormValidationResult = {
  valid: boolean;
  errors: NoteFormValidationErrors;
  amounts: {
    subtotalAmount: number;
    taxPercent: number;
    taxAmount: number;
    totalAmount: number;
  };
};

export type NoteAttachmentMeta = {
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
};

export type NoteAuditLogEntry = {
  id: string;
  timestamp: string;
  action: string;
  status: NoteApprovalStatus;
  remarks?: string | undefined;
};

export type DebitCreditNoteRecord = {
  id: string;
  noteNumber: string;
  noteType: NoteType;
  partyContext: NotePartyContext;
  partyId?: string | undefined;
  partyCode?: string | undefined;
  partyName: string;
  dateIso: string;
  referenceDocType: NoteReferenceDocType;
  referenceDocId: string;
  referenceDocNumber: string;
  reason: string;
  subtotalAmount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  status: NoteApprovalStatus;
  attachment?: NoteAttachmentMeta | undefined;
  postedAt?: string | undefined;
  ledgerPostingId?: string | undefined;
  createdAt: string;
  updatedAt: string;
  auditLog: NoteAuditLogEntry[];
};

export type ReferenceDocumentOption = {
  id: string;
  docNumber: string;
  docType: NoteReferenceDocType;
  partyContext: NotePartyContext;
  partyName: string;
  dateIso: string;
  amount?: number | undefined;
  label: string;
};

export type DebitCreditNoteFilterOptions = {
  searchQuery?: string | undefined;
  noteTypeFilter?: "ALL" | NoteType | undefined;
  statusFilter?: "ALL" | NoteApprovalStatus | undefined;
  contextFilter?: "ALL" | NotePartyContext | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
};

export const DEBIT_CREDIT_NOTES_STORAGE_KEY = "ssa_erp_debit_credit_notes_v1";

export const SEED_DEBIT_CREDIT_NOTES: DebitCreditNoteRecord[] = [
  {
    id: "dcn-seed-1",
    noteNumber: "DN-2026-001",
    noteType: "Debit Note",
    partyContext: "Vendor",
    partyCode: "VND-001",
    partyName: "Apex Packaging & Boards",
    dateIso: "2026-12-05",
    referenceDocType: "Vendor Bill / GRN",
    referenceDocId: "seed-v1-dec-bill-1",
    referenceDocNumber: "APB/26-27/182 (GRN-125)",
    reason: "Rate difference & damaged outer master cartons adjustment",
    subtotalAmount: 4000,
    taxPercent: 18,
    taxAmount: 720,
    totalAmount: 4720,
    status: "Posted",
    attachment: {
      fileName: "inspection-claim-grn125.pdf",
      fileSize: 148200,
      mimeType: "application/pdf",
      uploadedAt: "2026-12-05T11:20:00Z",
    },
    postedAt: "2026-12-05T14:00:00Z",
    ledgerPostingId: "POST-DN-2026-001",
    createdAt: "2026-12-05T11:20:00Z",
    updatedAt: "2026-12-05T14:00:00Z",
    auditLog: [
      {
        id: "aud-seed-1a",
        timestamp: "2026-12-05 11:20",
        action: "Created Debit Note against APB/26-27/182 (GRN-125)",
        status: "Pending Approval",
      },
      {
        id: "aud-seed-1b",
        timestamp: "2026-12-05 13:45",
        action: "Approved for ledger posting",
        status: "Approved",
      },
      {
        id: "aud-seed-1c",
        timestamp: "2026-12-05 14:00",
        action: "Posted to Vendor Ledger (Apex Packaging & Boards)",
        status: "Posted",
      },
    ],
  },
  {
    id: "dcn-seed-2",
    noteNumber: "CN-2026-001",
    noteType: "Credit Note",
    partyContext: "Vendor",
    partyCode: "VND-002",
    partyName: "National Adhesives & Tapes",
    dateIso: "2026-12-06",
    referenceDocType: "Vendor Bill / GRN",
    referenceDocId: "seed-v2-nov-bill-1",
    referenceDocNumber: "NAT/GST/118 (GRN-117)",
    reason: "Secondary freight & special packing credit allowed to supplier",
    subtotalAmount: 1500,
    taxPercent: 18,
    taxAmount: 270,
    totalAmount: 1770,
    status: "Pending Approval",
    createdAt: "2026-12-06T10:15:00Z",
    updatedAt: "2026-12-06T10:15:00Z",
    auditLog: [
      {
        id: "aud-seed-2a",
        timestamp: "2026-12-06 10:15",
        action: "Created Credit Note against NAT/GST/118 (GRN-117)",
        status: "Pending Approval",
      },
    ],
  },
];

export function loadStoredDebitCreditNotes(): DebitCreditNoteRecord[] {
  if (typeof window === "undefined") return SEED_DEBIT_CREDIT_NOTES;
  try {
    const raw = window.localStorage.getItem(DEBIT_CREDIT_NOTES_STORAGE_KEY);
    if (!raw) return SEED_DEBIT_CREDIT_NOTES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return SEED_DEBIT_CREDIT_NOTES;
    }
    return parsed as DebitCreditNoteRecord[];
  } catch {
    return SEED_DEBIT_CREDIT_NOTES;
  }
}

export function persistDebitCreditNotes(notes: DebitCreditNoteRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEBIT_CREDIT_NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors
  }
}

export function calculateNoteAmounts(subtotalAmount: number, taxPercent: number) {
  const safeSubtotal = Math.max(0, roundCurrency(Number(subtotalAmount) || 0));
  const safeTaxPct = Math.max(0, roundCurrency(Number(taxPercent) || 0));
  const taxAmount = roundCurrency((safeSubtotal * safeTaxPct) / 100);
  const totalAmount = roundCurrency(safeSubtotal + taxAmount);
  return {
    subtotalAmount: safeSubtotal,
    taxPercent: safeTaxPct,
    taxAmount,
    totalAmount,
  };
}

export function getNextNoteNumber(
  existingNotes: DebitCreditNoteRecord[],
  noteType: NoteType,
  year = 2026,
): string {
  const prefix = noteType === "Debit Note" ? "DN" : "CN";
  let maxSeq = 0;
  const regex = new RegExp(`^${prefix}-(?:\\d{4}-)?(\\d+)$`, "i");
  for (const n of existingNotes) {
    const match = n.noteNumber.trim().match(regex);
    if (match?.[1]) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(3, "0")}`;
}

function estimatePoAmount(po: PurchaseOrder): number | undefined {
  if (!Array.isArray(po.items) || po.items.length === 0) return undefined;
  let total = 0;
  for (const item of po.items) {
    const qty = Number(item.expectedQty) || 0;
    const rate = Number(item.rate) || 0;
    const gstPct = Number(item.gstPercent) || 0;
    const base = qty * rate;
    total += base + (base * gstPct) / 100;
  }
  const rounded = roundCurrency(total);
  return rounded > 0 ? rounded : undefined;
}

export function buildReferenceDocumentOptions(params: {
  masterRecords: ReportMasterLike[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  directPayments?: DirectPaymentEntry[];
}): ReferenceDocumentOption[] {
  const { masterRecords, purchaseOrders, goodsReceipts, saleOrders, directPayments = [] } = params;

  const options: ReferenceDocumentOption[] = [];
  const seenIds = new Set<string>();

  function addOption(opt: ReferenceDocumentOption) {
    if (seenIds.has(opt.id)) return;
    seenIds.add(opt.id);
    options.push(opt);
  }

  let liveVendorBillCount = 0;
  let liveGrnCount = 0;
  let liveInvoiceCount = 0;
  let livePoCount = 0;

  // 1. Live Vendor Bills & GRNs (explicitly separated so user can link either a Vendor Bill or a GRN)
  for (const grn of goodsReceipts) {
    const bill = grn.vendorBill;
    const vendorName = bill?.vendorName?.trim() || grn.supplierNames[0]?.trim() || "Direct Vendor";
    const grnDateIso = normalizePaymentDate(grn.date);
    const billDateIso = normalizePaymentDate(bill?.billDate || grn.date);
    const amount = bill?.totalAmount;

    if (bill?.billNumber?.trim()) {
      liveVendorBillCount += 1;
      const billNo = bill.billNumber.trim();
      addOption({
        id: `vbill-${grn.id}`,
        docNumber: billNo,
        docType: "Vendor Bill",
        partyContext: "Vendor",
        partyName: vendorName,
        dateIso: billDateIso,
        amount,
        label: `[Vendor Bill] ${billNo} · ${vendorName}${
          amount ? ` · ₹${amount.toLocaleString("en-IN")}` : ""
        }`,
      });
    }

    if (grn.grnNumber?.trim()) {
      liveGrnCount += 1;
      const grnNo = grn.grnNumber.trim();
      const poHint = grn.poNumbers.length > 0 ? ` (${grn.poNumbers.join(", ")})` : "";
      addOption({
        id: `grn-${grn.id}`,
        docNumber: grnNo,
        docType: "GRN",
        partyContext: "Vendor",
        partyName: vendorName,
        dateIso: grnDateIso,
        amount,
        label: `[GRN] ${grnNo}${poHint} · ${vendorName}${
          amount ? ` · ₹${amount.toLocaleString("en-IN")}` : ""
        }`,
      });
    }
  }

  // Baseline Vendor Bills so reference selector always has Vendor Bills available
  const baselineVendorBills: ReferenceDocumentOption[] = [
    {
      id: "seed-v1-dec-bill-1",
      docNumber: "APB/26-27/182",
      docType: "Vendor Bill",
      partyContext: "Vendor",
      partyName: "Apex Packaging & Boards",
      dateIso: "2026-12-03",
      amount: 63720,
      label: "[Vendor Bill] APB/26-27/182 · Apex Packaging & Boards · ₹63,720",
    },
    {
      id: "seed-v1-nov-bill-1",
      docNumber: "APB/26-27/149",
      docType: "Vendor Bill",
      partyContext: "Vendor",
      partyName: "Apex Packaging & Boards",
      dateIso: "2026-11-06",
      amount: 75520,
      label: "[Vendor Bill] APB/26-27/149 · Apex Packaging & Boards · ₹75,520",
    },
    {
      id: "seed-v2-nov-bill-1",
      docNumber: "NAT/GST/118",
      docType: "Vendor Bill",
      partyContext: "Vendor",
      partyName: "National Adhesives & Tapes",
      dateIso: "2026-11-14",
      amount: 42480,
      label: "[Vendor Bill] NAT/GST/118 · National Adhesives & Tapes · ₹42,480",
    },
  ];
  for (const b of baselineVendorBills) {
    addOption(b);
  }

  // Baseline GRNs when no live GRNs exist yet (or alongside baseline Vendor Bills)
  if (liveGrnCount === 0 || liveVendorBillCount === 0) {
    const baselineGrns: ReferenceDocumentOption[] = [
      {
        id: "seed-grn-125",
        docNumber: "GRN-125",
        docType: "GRN",
        partyContext: "Vendor",
        partyName: "Apex Packaging & Boards",
        dateIso: "2026-12-03",
        amount: 63720,
        label: "[GRN] GRN-125 · Apex Packaging & Boards · ₹63,720",
      },
      {
        id: "seed-grn-112",
        docNumber: "GRN-112",
        docType: "GRN",
        partyContext: "Vendor",
        partyName: "Apex Packaging & Boards",
        dateIso: "2026-11-06",
        amount: 75520,
        label: "[GRN] GRN-112 · Apex Packaging & Boards · ₹75,520",
      },
      {
        id: "seed-grn-117",
        docNumber: "GRN-117",
        docType: "GRN",
        partyContext: "Vendor",
        partyName: "National Adhesives & Tapes",
        dateIso: "2026-11-14",
        amount: 42480,
        label: "[GRN] GRN-117 · National Adhesives & Tapes · ₹42,480",
      },
    ];
    for (const g of baselineGrns) {
      addOption(g);
    }
  }

  // 2. Live Sales Invoices
  for (const so of saleOrders) {
    liveInvoiceCount += 1;
    const invNo = so.invoicePayment?.invoiceNumber || deriveSalesInvoiceNumber(so.soNumber);
    const docNo = `${invNo} (${so.soNumber})`;
    const dateIso = normalizePaymentDate(so.invoicePayment?.invoiceDate || so.date);
    const amount = so.invoicePayment?.totalAmount;

    addOption({
      id: `so-${so.id}`,
      docNumber: docNo,
      docType: "Invoice",
      partyContext: "Customer",
      partyName: so.partyName,
      dateIso,
      amount,
      label: `[Invoice] ${docNo} · ${so.partyName}${
        amount ? ` · ₹${amount.toLocaleString("en-IN")}` : ""
      }`,
    });
  }

  if (liveInvoiceCount === 0) {
    const baselineInvoices: ReferenceDocumentOption[] = [
      {
        id: "seed-inv-2026-101",
        docNumber: "INV-2026-101",
        docType: "Invoice",
        partyContext: "Customer",
        partyName: "Metro Retail Enterprises",
        dateIso: "2026-12-04",
        amount: 48600,
        label: "[Invoice] INV-2026-101 · Metro Retail Enterprises · ₹48,600",
      },
      {
        id: "seed-inv-2026-104",
        docNumber: "INV-2026-104",
        docType: "Invoice",
        partyContext: "Customer",
        partyName: "Bharat Industrial Traders",
        dateIso: "2026-12-06",
        amount: 31860,
        label: "[Invoice] INV-2026-104 · Bharat Industrial Traders · ₹31,860",
      },
    ];
    for (const inv of baselineInvoices) {
      addOption(inv);
    }
  }

  // 3. Purchase Orders
  for (const po of purchaseOrders) {
    livePoCount += 1;
    const dateIso = normalizePaymentDate(po.date);
    const amount = estimatePoAmount(po);
    addOption({
      id: `po-${po.id}`,
      docNumber: po.poNumber,
      docType: "Purchase Order",
      partyContext: "Vendor",
      partyName: po.supplierName,
      dateIso,
      amount,
      label: `[Purchase Order] ${po.poNumber} · ${po.supplierName} (${dateIso})${
        amount ? ` · ₹${amount.toLocaleString("en-IN")}` : ""
      }`,
    });
  }

  if (livePoCount === 0) {
    const baselinePos: ReferenceDocumentOption[] = [
      {
        id: "seed-po-2026-041",
        docNumber: "PO-2026-041",
        docType: "Purchase Order",
        partyContext: "Vendor",
        partyName: "Apex Packaging & Boards",
        dateIso: "2026-12-01",
        amount: 63720,
        label: "[Purchase Order] PO-2026-041 · Apex Packaging & Boards (2026-12-01) · ₹63,720",
      },
      {
        id: "seed-po-2026-044",
        docNumber: "PO-2026-044",
        docType: "Purchase Order",
        partyContext: "Vendor",
        partyName: "National Adhesives & Tapes",
        dateIso: "2026-12-02",
        amount: 42480,
        label: "[Purchase Order] PO-2026-044 · National Adhesives & Tapes (2026-12-02) · ₹42,480",
      },
    ];
    for (const po of baselinePos) {
      addOption(po);
    }
  }

  // 4. Direct Payment Vouchers
  for (const dp of directPayments) {
    const partyContext: NotePartyContext = dp.type === "Vendor Payment" ? "Vendor" : "Customer";
    addOption({
      id: `dp-${dp.id}`,
      docNumber: dp.voucherNumber,
      docType: "Payment Voucher",
      partyContext,
      partyName: dp.counterpartyName,
      dateIso: normalizePaymentDate(dp.date),
      amount: dp.totalAmount,
      label: `[Payment Voucher] ${dp.voucherNumber} · ${dp.counterpartyName} · ₹${dp.totalAmount.toLocaleString("en-IN")}`,
    });
  }

  // 5. Master Party Ledgers
  for (const m of masterRecords) {
    if (m.category !== "Party") continue;
    const partyContext: NotePartyContext = m.partyType === "Customer" ? "Customer" : "Vendor";
    addOption({
      id: `party-${m.id}`,
      docNumber: m.code || m.name,
      docType: "Party Ledger",
      partyContext,
      partyName: m.name,
      dateIso: new Date().toISOString().slice(0, 10),
      label: `[Party Ledger] ${m.code} · ${m.name} (${m.partyType || "Vendor"})`,
    });
  }

  return options;
}

export function filterReferenceDocumentOptions(
  options: ReferenceDocumentOption[],
  docTypeFilter: "ALL" | NoteReferenceDocType,
  searchQuery = "",
): ReferenceDocumentOption[] {
  const q = searchQuery.trim().toLowerCase();
  return options.filter((opt) => {
    if (docTypeFilter !== "ALL" && opt.docType !== docTypeFilter) return false;
    if (q) {
      const hay = `${opt.docType} ${opt.docNumber} ${opt.partyName} ${opt.dateIso}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function validateCreateNoteInput(input: {
  partyContext: NotePartyContext;
  partyName: string;
  noteDate: string;
  subtotalInput: string;
  taxPercent: number;
  reason: string;
}): NoteFormValidationResult {
  const errors: NoteFormValidationErrors = {};
  const cleanParty = input.partyName.trim();
  const cleanDate = input.noteDate.trim();
  const cleanReason = input.reason.trim();
  const rawSubtotal = input.subtotalInput.trim();
  const parsedSubtotal = rawSubtotal === "" ? Number.NaN : Number(rawSubtotal);
  const parsedTax = Number(input.taxPercent);

  if (!cleanParty) {
    errors.partyName =
      input.partyContext === "Vendor"
        ? "Select a vendor account before saving."
        : "Select a customer account before saving.";
  }

  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    errors.noteDate = "Select a valid note date.";
  }

  if (!Number.isFinite(parsedSubtotal) || parsedSubtotal <= 0) {
    errors.subtotalInput = "Enter a valid subtotal amount greater than ₹0.";
  }

  if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
    errors.taxPercent = "Select a valid GST rate.";
  }

  if (!cleanReason) {
    errors.reason = "Enter a reason or narration for this note.";
  }

  const amounts = calculateNoteAmounts(
    Number.isFinite(parsedSubtotal) && parsedSubtotal > 0 ? parsedSubtotal : 0,
    Number.isFinite(parsedTax) && parsedTax >= 0 ? parsedTax : 0,
  );

  if (amounts.totalAmount <= 0 && !errors.subtotalInput) {
    errors.subtotalInput = "Total note amount must be greater than ₹0.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    amounts,
  };
}

function nowAuditTimestamp(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 16);
}

export function transitionNoteApprovalStatus(
  note: DebitCreditNoteRecord,
  targetStatus: NoteApprovalStatus,
  remarks?: string,
): { ok: boolean; error?: string; updatedNote: DebitCreditNoteRecord } {
  if (note.status === "Posted" && targetStatus === "Posted") {
    return {
      ok: false,
      error: `Note ${note.noteNumber} is already posted to the ledger.`,
      updatedNote: note,
    };
  }

  if (note.status === "Rejected" && targetStatus === "Posted") {
    return {
      ok: false,
      error: `Rejected note ${note.noteNumber} must be approved before posting.`,
      updatedNote: note,
    };
  }

  const nowIso = new Date().toISOString();
  const auditEntry: NoteAuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowAuditTimestamp(),
    action:
      targetStatus === "Approved"
        ? "Approved for ledger posting"
        : targetStatus === "Posted"
          ? `Finalized and posted to ${note.partyContext} Ledger (${note.partyName})`
          : targetStatus === "Rejected"
            ? note.status === "Posted"
              ? `Reversed ledger posting and marked Rejected`
              : "Marked Rejected / Cancelled"
            : "Moved back to Pending Approval",
    status: targetStatus,
    remarks,
  };

  const updatedNote: DebitCreditNoteRecord = {
    ...note,
    status: targetStatus,
    postedAt: targetStatus === "Posted" ? nowIso : note.postedAt,
    ledgerPostingId:
      targetStatus === "Posted" ? note.ledgerPostingId || `POST-${note.noteNumber}` : undefined,
    updatedAt: nowIso,
    auditLog: [...note.auditLog, auditEntry],
  };

  return { ok: true, updatedNote };
}

export function filterDebitCreditNotes(
  notes: DebitCreditNoteRecord[],
  filters?: DebitCreditNoteFilterOptions,
): DebitCreditNoteRecord[] {
  if (!filters) return notes;

  const q = filters.searchQuery?.trim().toLowerCase() ?? "";
  const noteType = filters.noteTypeFilter ?? "ALL";
  const status = filters.statusFilter ?? "ALL";
  const context = filters.contextFilter ?? "ALL";
  const fromDate = filters.fromDate?.trim() ?? "";
  const toDate = filters.toDate?.trim() ?? "";

  return notes
    .filter((n) => {
      if (noteType !== "ALL" && n.noteType !== noteType) return false;
      if (status !== "ALL" && n.status !== status) return false;
      if (context !== "ALL" && n.partyContext !== context) return false;
      if (fromDate && n.dateIso < fromDate) return false;
      if (toDate && n.dateIso > toDate) return false;
      if (q) {
        const haystack = [
          n.noteNumber,
          n.noteType,
          n.partyContext,
          n.partyCode ?? "",
          n.partyName,
          n.dateIso,
          n.referenceDocType,
          n.referenceDocNumber,
          n.reason,
          n.status,
          n.attachment?.fileName ?? "",
          String(n.subtotalAmount),
          String(n.taxAmount),
          String(n.totalAmount),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateCmp = b.dateIso.localeCompare(a.dateIso);
      if (dateCmp !== 0) return dateCmp;
      return b.noteNumber.localeCompare(a.noteNumber);
    });
}
