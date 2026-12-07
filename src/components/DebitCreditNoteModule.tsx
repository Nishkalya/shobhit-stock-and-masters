import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Check,
  CheckCheck,
  Download,
  Eye,
  FileCheck2,
  Paperclip,
  Plus,
  RotateCcw,
  Scale,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import type { PurchaseOrder } from "./ProcurementWorkflow";
import type { GoodsReceipt } from "./PurchaseReceivingModule";
import type { DirectPaymentEntry } from "@/utils/payments";
import { toCsvContent, type ReportMasterLike } from "@/utils/reports";
import { roundCurrency, type SaleOrder } from "@/utils/sale-orders";
import {
  buildReferenceDocumentOptions,
  calculateNoteAmounts,
  filterDebitCreditNotes,
  getNextNoteNumber,
  transitionNoteApprovalStatus,
  type DebitCreditNoteRecord,
  type NoteApprovalStatus,
  type NoteAttachmentMeta,
  type NotePartyContext,
  type NoteType,
} from "@/utils/debit-credit-notes";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getStatusBadgeClass(status: NoteApprovalStatus): string {
  switch (status) {
    case "Posted":
      return "border-emerald-300 bg-emerald-50 text-emerald-800";
    case "Approved":
      return "border-blue-300 bg-blue-50 text-blue-800";
    case "Pending Approval":
      return "border-amber-300 bg-amber-50 text-amber-800";
    case "Rejected":
      return "border-red-200 bg-red-50 text-red-700";
  }
}

function getNoteTypeBadgeClass(noteType: NoteType): string {
  return noteType === "Debit Note"
    ? "border-primary/30 bg-primary/10 text-primary"
    : "border-purple-300 bg-purple-50 text-purple-800";
}

function getLedgerEffectLabel(noteType: NoteType, partyContext: NotePartyContext): string {
  if (partyContext === "Vendor") {
    return noteType === "Debit Note"
      ? "Debit (Dr) · Reduces Payable"
      : "Credit (Cr) · Adds Payable";
  }
  return noteType === "Credit Note"
    ? "Credit (Cr) · Reduces Receivable"
    : "Debit (Dr) · Adds Receivable";
}

const STATUS_TABS: ReadonlyArray<"ALL" | NoteApprovalStatus> = [
  "ALL",
  "Pending Approval",
  "Approved",
  "Posted",
  "Rejected",
];

const GST_OPTIONS = [0, 5, 12, 18, 28] as const;

export function DebitCreditNoteModule({
  notes,
  onNotesChange,
  masterRecords,
  purchaseOrders,
  goodsReceipts,
  saleOrders,
  directPayments,
  onOpenReportLedger,
}: {
  notes: DebitCreditNoteRecord[];
  onNotesChange: (nextNotes: DebitCreditNoteRecord[]) => void;
  masterRecords: ReportMasterLike[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  saleOrders: SaleOrder[];
  directPayments: DirectPaymentEntry[];
  onOpenReportLedger?: () => void;
}) {
  // Filter states
  const [statusFilter, setStatusFilter] = useState<"ALL" | NoteApprovalStatus>("ALL");
  const [noteTypeFilter, setNoteTypeFilter] = useState<"ALL" | NoteType>("ALL");
  const [contextFilter, setContextFilter] = useState<"ALL" | NotePartyContext>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Create Note Modal states
  const [createOpen, setCreateOpen] = useState(false);
  const [noteType, setNoteType] = useState<NoteType>("Debit Note");
  const [selectedRefId, setSelectedRefId] = useState<string>("");
  const [partyContext, setPartyContext] = useState<NotePartyContext>("Vendor");
  const [partyName, setPartyName] = useState("");
  const [noteDate, setNoteDate] = useState(todayIso());
  const [subtotalInput, setSubtotalInput] = useState("");
  const [taxPercent, setTaxPercent] = useState<number>(18);
  const [reason, setReason] = useState("");
  const [attachmentMeta, setAttachmentMeta] = useState<NoteAttachmentMeta | undefined>(undefined);
  const [submitMode, setSubmitMode] = useState<"Pending Approval" | "Posted">("Pending Approval");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Detail & Audit Log Modal
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const referenceOptions = useMemo(
    () =>
      buildReferenceDocumentOptions({
        masterRecords,
        purchaseOrders,
        goodsReceipts,
        saleOrders,
        directPayments,
      }),
    [masterRecords, purchaseOrders, goodsReceipts, saleOrders, directPayments],
  );

  const partyOptions = useMemo(
    () =>
      masterRecords.filter(
        (m) => m.category === "Party" && m.status === "Active" && m.name.trim().length > 0,
      ),
    [masterRecords],
  );

  const filteredNotes = useMemo(
    () =>
      filterDebitCreditNotes(notes, {
        searchQuery,
        noteTypeFilter,
        statusFilter,
        contextFilter,
        fromDate,
        toDate,
      }),
    [notes, searchQuery, noteTypeFilter, statusFilter, contextFilter, fromDate, toDate],
  );

  const summary = useMemo(() => {
    const pendingCount = notes.filter((n) => n.status === "Pending Approval").length;
    const approvedCount = notes.filter((n) => n.status === "Approved").length;
    const postedNotes = notes.filter((n) => n.status === "Posted");
    const postedTotal = roundCurrency(postedNotes.reduce((s, n) => s + n.totalAmount, 0));
    return {
      totalCount: notes.length,
      pendingCount,
      approvedCount,
      postedCount: postedNotes.length,
      postedTotal,
    };
  }, [notes]);

  const draftAmounts = useMemo(
    () => calculateNoteAmounts(Number(subtotalInput) || 0, taxPercent),
    [subtotalInput, taxPercent],
  );

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId],
  );

  function resetCreateForm() {
    setNoteType("Debit Note");
    const defaultRef = referenceOptions[0];
    setSelectedRefId(defaultRef?.id ?? "");
    setPartyContext(defaultRef?.partyContext ?? "Vendor");
    setPartyName(defaultRef?.partyName ?? partyOptions[0]?.name ?? "Apex Packaging & Boards");
    setNoteDate(todayIso());
    setSubtotalInput("");
    setTaxPercent(18);
    setReason("");
    setAttachmentMeta(undefined);
    setSubmitMode("Pending Approval");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleOpenCreateDialog() {
    resetCreateForm();
    setCreateOpen(true);
  }

  function handleReferenceChange(refId: string) {
    setSelectedRefId(refId);
    const matched = referenceOptions.find((r) => r.id === refId);
    if (matched) {
      setPartyContext(matched.partyContext);
      setPartyName(matched.partyName);
    }
  }

  function handleAttachmentChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setAttachmentMeta(undefined);
      return;
    }
    setAttachmentMeta({
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    });
  }

  function handleCreateNoteSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanParty = partyName.trim();
    if (!cleanParty) {
      toast.error("Select a party or linked reference.");
      return;
    }
    if (draftAmounts.totalAmount <= 0) {
      toast.error("Enter a valid amount greater than zero.");
      return;
    }

    const matchedRef = referenceOptions.find((r) => r.id === selectedRefId);
    const matchedPartyMaster = partyOptions.find(
      (p) => p.name.trim().toLowerCase() === cleanParty.toLowerCase(),
    );
    const nextNumber = getNextNoteNumber(notes, noteType);
    const nowIso = new Date().toISOString();
    const auditTime = nowIso.replace("T", " ").slice(0, 16);

    const initialRecord: DebitCreditNoteRecord = {
      id: `dcn-${Date.now()}`,
      noteNumber: nextNumber,
      noteType,
      partyContext,
      partyId: matchedPartyMaster?.id,
      partyCode: matchedPartyMaster?.code,
      partyName: cleanParty,
      dateIso: noteDate || todayIso(),
      referenceDocType: matchedRef?.docType ?? "Party Ledger",
      referenceDocId: matchedRef?.id ?? `party-${cleanParty.toLowerCase()}`,
      referenceDocNumber: matchedRef?.docNumber ?? cleanParty,
      reason: reason.trim() || `${noteType} adjustment`,
      subtotalAmount: draftAmounts.subtotalAmount,
      taxPercent: draftAmounts.taxPercent,
      taxAmount: draftAmounts.taxAmount,
      totalAmount: draftAmounts.totalAmount,
      status: "Pending Approval",
      attachment: attachmentMeta,
      createdAt: nowIso,
      updatedAt: nowIso,
      auditLog: [
        {
          id: `aud-${Date.now()}-1`,
          timestamp: auditTime,
          action: `Created ${noteType} against ${matchedRef?.docNumber ?? cleanParty}`,
          status: "Pending Approval",
        },
      ],
    };

    const finalRecord =
      submitMode === "Posted"
        ? transitionNoteApprovalStatus(
            transitionNoteApprovalStatus(initialRecord, "Approved").updatedNote,
            "Posted",
          ).updatedNote
        : initialRecord;

    onNotesChange([finalRecord, ...notes]);
    setCreateOpen(false);
    toast.success(
      submitMode === "Posted"
        ? `${nextNumber} approved and posted to ${cleanParty} ledger.`
        : `${nextNumber} saved for approval.`,
    );
  }

  function handleTransitionStatus(noteId: string, targetStatus: NoteApprovalStatus) {
    const current = notes.find((n) => n.id === noteId);
    if (!current) return;

    const result = transitionNoteApprovalStatus(current, targetStatus);
    if (!result.ok) {
      toast.error(result.error ?? "Unable to update note status.");
      return;
    }

    const updatedList = notes.map((n) => (n.id === noteId ? result.updatedNote : n));
    onNotesChange(updatedList);

    if (targetStatus === "Approved") {
      toast.success(`${current.noteNumber} approved.`);
    } else if (targetStatus === "Posted") {
      toast.success(`${current.noteNumber} posted to ${current.partyName} ledger & reports.`);
    } else if (targetStatus === "Rejected") {
      toast.success(`${current.noteNumber} marked Rejected.`);
    }
  }

  function handleApproveAndPost(noteId: string) {
    const current = notes.find((n) => n.id === noteId);
    if (!current) return;
    const step1 =
      current.status === "Pending Approval"
        ? transitionNoteApprovalStatus(current, "Approved").updatedNote
        : current;
    const step2 = transitionNoteApprovalStatus(step1, "Posted");
    if (!step2.ok) {
      toast.error(step2.error ?? "Unable to post note.");
      return;
    }
    onNotesChange(notes.map((n) => (n.id === noteId ? step2.updatedNote : n)));
    toast.success(`${current.noteNumber} approved and posted to ${current.partyName} ledger.`);
  }

  function handleExportCsv() {
    const csv = toCsvContent(
      [
        "Note Number",
        "Note Type",
        "Date",
        "Context",
        "Party / Account",
        "Linked Reference",
        "Reason",
        "Subtotal (INR)",
        "GST %",
        "GST Amount (INR)",
        "Total Amount (INR)",
        "Status",
        "Attachment",
      ],
      filteredNotes.map((n) => [
        n.noteNumber,
        n.noteType,
        n.dateIso,
        n.partyContext,
        n.partyName,
        n.referenceDocNumber,
        n.reason,
        n.subtotalAmount,
        n.taxPercent,
        n.taxAmount,
        n.totalAmount,
        n.status,
        n.attachment?.fileName ?? "",
      ]),
    );
    downloadCsvFile(`debit-credit-notes-${todayIso()}.csv`, csv);
    toast.success("Downloaded Debit & Credit Notes CSV.");
  }

  const hasFilters =
    statusFilter !== "ALL" ||
    noteTypeFilter !== "ALL" ||
    contextFilter !== "ALL" ||
    searchQuery.trim() !== "" ||
    fromDate !== "" ||
    toDate !== "";

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h1 className="text-2xl sm:text-3xl font-semibold text-foreground">
          Debit &amp; Credit Notes
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenReportLedger && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenReportLedger}
              className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
            >
              <Scale className="size-3.5" aria-hidden="true" />
              Vendor Ledger &amp; Reports
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={handleExportCsv}
            className="h-9 gap-1.5 px-3 text-xs font-semibold cursor-pointer"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            type="button"
            onClick={handleOpenCreateDialog}
            className="h-9 gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="size-4" aria-hidden="true" />
            Create Note
          </Button>
        </div>
      </header>

      {/* Summary Strip */}
      <section
        aria-label="Debit and Credit Note summary metrics"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Total Notes</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {summary.totalCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Pending Approval</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700">
            {summary.pendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Approved (Ready)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-700">
            {summary.approvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5">
          <p className="text-xs text-primary font-medium">
            Posted to Ledger ({summary.postedCount})
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {formatInr(summary.postedTotal)}
          </p>
        </div>
      </section>

      {/* Filter Bar & Status Tabs */}
      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border bg-muted/20 px-4 py-3 flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          {/* Status Sliding Tabs */}
          <div
            role="tablist"
            aria-label="Filter notes by approval status"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {tab === "ALL" ? "All Notes" : tab}
                </button>
              );
            })}
          </div>

          {/* Search & Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative flex-1 min-w-[180px] xl:w-52 xl:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search debit and credit notes"
                placeholder="Search note no, party, ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 bg-background text-xs"
              />
            </div>

            <Select
              value={noteTypeFilter}
              onValueChange={(v) => setNoteTypeFilter(v as "ALL" | NoteType)}
            >
              <SelectTrigger
                aria-label="Filter by Note Type"
                className="h-8 w-36 bg-background text-xs"
              >
                <SelectValue placeholder="Note Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Note Types</SelectItem>
                <SelectItem value="Credit Note">Credit Note</SelectItem>
                <SelectItem value="Debit Note">Debit Note</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={contextFilter}
              onValueChange={(v) => setContextFilter(v as "ALL" | NotePartyContext)}
            >
              <SelectTrigger
                aria-label="Filter by Party Context"
                className="h-8 w-32 bg-background text-xs"
              >
                <SelectValue placeholder="Context" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Parties</SelectItem>
                <SelectItem value="Vendor">Vendor</SelectItem>
                <SelectItem value="Customer">Customer</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="date"
              aria-label="Notes from date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 w-[152px] bg-background text-xs font-mono"
            />
            <Input
              type="date"
              aria-label="Notes to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 w-[152px] bg-background text-xs font-mono"
            />

            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter("ALL");
                  setNoteTypeFilter("ALL");
                  setContextFilter("ALL");
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Desktop Table — Fixed Non-Overlapping Column Proportions */}
        <div className="hidden lg:block w-full">
          <table className="w-full table-fixed border-collapse text-left text-xs">
            <colgroup>
              <col className="w-[17%]" />
              <col />
              <col className="w-[19%]" />
              <col className="w-[16%]" />
              <col className="w-[14%]" />
              <col className="w-[152px] xl:w-[198px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pl-4 pr-2">Note / Date</th>
                <th className="py-2.5 px-2">Party / Ledger</th>
                <th className="py-2.5 px-2">Reference</th>
                <th className="py-2.5 px-2 text-right">Amount &amp; GST</th>
                <th className="py-2.5 px-2 text-center">Status</th>
                <th className="py-2.5 pl-2 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredNotes.map((note) => (
                <tr key={note.id} className="hover:bg-muted/20">
                  <td className="py-3 pl-4 pr-2 align-middle overflow-hidden">
                    <p className="font-mono font-bold text-foreground break-all leading-tight">
                      {note.noteNumber}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span
                        className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${getNoteTypeBadgeClass(
                          note.noteType,
                        )}`}
                      >
                        {note.noteType}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {note.dateIso}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-2 align-middle overflow-hidden">
                    <p className="font-semibold text-foreground leading-snug break-words">
                      {note.partyName}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground font-mono break-words">
                      {note.partyContext} · {getLedgerEffectLabel(note.noteType, note.partyContext)}
                    </p>
                  </td>
                  <td className="py-3 px-2 align-middle overflow-hidden">
                    <p className="font-mono text-[11px] font-semibold text-foreground break-words">
                      {note.referenceDocNumber}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                      <span>{note.referenceDocType}</span>
                      {note.attachment && (
                        <span
                          className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground truncate"
                          title={note.attachment.fileName}
                        >
                          <Paperclip className="size-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{note.attachment.fileName}</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-2 align-middle text-right font-mono overflow-hidden">
                    <p className="font-bold tabular-nums text-foreground">
                      {formatInr(note.totalAmount)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums break-words">
                      Base {formatInr(note.subtotalAmount)}
                    </p>
                    <p className="text-[10px] text-muted-foreground tabular-nums break-words">
                      GST {note.taxPercent}% ({formatInr(note.taxAmount)})
                    </p>
                  </td>
                  <td className="py-3 px-2 align-middle text-center overflow-hidden">
                    <span
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-center ${getStatusBadgeClass(
                        note.status,
                      )}`}
                    >
                      {note.status}
                    </span>
                  </td>
                  <td className="py-3 pl-2 pr-4 align-middle text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {note.status === "Pending Approval" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleApproveAndPost(note.id)}
                            className="h-7 gap-1 px-2 text-[11px] font-semibold cursor-pointer"
                          >
                            <CheckCheck className="size-3 shrink-0" aria-hidden="true" />
                            <span>Post</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="Approve only (post later)"
                            onClick={() => handleTransitionStatus(note.id, "Approved")}
                            className="h-7 gap-1 px-1.5 text-[11px] font-semibold border-blue-300 text-blue-700 hover:bg-blue-50 cursor-pointer"
                          >
                            <Check className="size-3 shrink-0" aria-hidden="true" />
                            <span className="hidden xl:inline">Approve</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Reject note"
                            onClick={() => handleTransitionStatus(note.id, "Rejected")}
                            className="h-7 px-1.5 text-[11px] text-red-600 hover:text-red-700 cursor-pointer"
                          >
                            <X className="size-3 xl:hidden" aria-hidden="true" />
                            <span className="hidden xl:inline">Reject</span>
                          </Button>
                        </>
                      )}

                      {note.status === "Approved" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleTransitionStatus(note.id, "Posted")}
                            className="h-7 gap-1 px-2 text-[11px] font-semibold cursor-pointer"
                          >
                            <FileCheck2 className="size-3 shrink-0" aria-hidden="true" />
                            Post
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleTransitionStatus(note.id, "Rejected")}
                            className="h-7 px-1.5 text-[11px] text-red-600 hover:text-red-700 cursor-pointer"
                          >
                            Reject
                          </Button>
                        </>
                      )}

                      {note.status === "Posted" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleTransitionStatus(note.id, "Rejected")}
                          className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-red-600 cursor-pointer"
                        >
                          <RotateCcw className="size-3 shrink-0" aria-hidden="true" />
                          Reverse
                        </Button>
                      )}

                      {note.status === "Rejected" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleTransitionStatus(note.id, "Pending Approval")}
                          className="h-7 px-2 text-[11px] cursor-pointer"
                        >
                          Reopen
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title={`Inspect ${note.noteNumber}`}
                        aria-label={`Inspect ${note.noteNumber}`}
                        onClick={() => setActiveNoteId(note.id)}
                        className="h-7 w-7 p-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredNotes.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                    No Debit or Credit Notes found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Tablet & Mobile Cards (< 1024px) */}
        <div className="lg:hidden divide-y divide-border">
          {filteredNotes.map((note) => (
            <div key={note.id} className="p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-foreground">{note.noteNumber}</span>
                    <span
                      className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getNoteTypeBadgeClass(
                        note.noteType,
                      )}`}
                    >
                      {note.noteType}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-sm text-foreground">{note.partyName}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {note.dateIso} · Ref: {note.referenceDocNumber}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                    note.status,
                  )}`}
                >
                  {note.status}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-border/60 font-mono">
                <span className="text-muted-foreground">
                  {formatInr(note.subtotalAmount)} + {note.taxPercent}% GST
                </span>
                <span className="font-bold text-sm text-foreground">
                  {formatInr(note.totalAmount)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                {note.status === "Pending Approval" && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTransitionStatus(note.id, "Approved")}
                      className="h-8 px-2.5 text-xs font-semibold cursor-pointer"
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleApproveAndPost(note.id)}
                      className="h-8 px-2.5 text-xs font-semibold cursor-pointer"
                    >
                      Approve &amp; Post
                    </Button>
                  </>
                )}
                {note.status === "Approved" && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleTransitionStatus(note.id, "Posted")}
                    className="h-8 px-2.5 text-xs font-semibold cursor-pointer"
                  >
                    Post to Ledger
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveNoteId(note.id)}
                  className="h-8 px-2.5 text-xs cursor-pointer"
                >
                  Details
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CREATE DEBIT / CREDIT NOTE MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Create Debit / Credit Note</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateNoteSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="dcn-note-type" className="text-xs font-semibold text-foreground">
                  Note Type
                </label>
                <Select value={noteType} onValueChange={(v) => setNoteType(v as NoteType)}>
                  <SelectTrigger id="dcn-note-type" aria-label="Note Type" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Credit Note">Credit Note</SelectItem>
                    <SelectItem value="Debit Note">Debit Note</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dcn-date" className="text-xs font-semibold text-foreground">
                  Note Date
                </label>
                <Input
                  id="dcn-date"
                  type="date"
                  value={noteDate}
                  onChange={(e) => setNoteDate(e.target.value)}
                  className="h-9 text-xs font-mono"
                  required
                />
              </div>
            </div>

            {/* Linked Reference Selector */}
            <div className="space-y-1.5">
              <label htmlFor="dcn-reference" className="text-xs font-semibold text-foreground">
                Attach Reference Document (Bill / GRN / Invoice / PO)
              </label>
              <Select value={selectedRefId} onValueChange={handleReferenceChange}>
                <SelectTrigger
                  id="dcn-reference"
                  aria-label="Attach Reference Document"
                  className="h-9 text-xs"
                >
                  <SelectValue placeholder="Select bill, invoice, GRN, PO, or ledger" />
                </SelectTrigger>
                <SelectContent>
                  {referenceOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="dcn-context" className="text-xs font-semibold text-foreground">
                  Account Context
                </label>
                <Select
                  value={partyContext}
                  onValueChange={(v) => setPartyContext(v as NotePartyContext)}
                >
                  <SelectTrigger
                    id="dcn-context"
                    aria-label="Account Context"
                    className="h-9 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Vendor">Vendor (Purchase)</SelectItem>
                    <SelectItem value="Customer">Customer (Sales)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="dcn-party" className="text-xs font-semibold text-foreground">
                  Party / Ledger Account
                </label>
                <Input
                  id="dcn-party"
                  list="dcn-party-datalist"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
                <datalist id="dcn-party-datalist">
                  {partyOptions.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Amount & GST */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="dcn-subtotal" className="text-xs font-semibold text-foreground">
                  Subtotal Amount (₹)
                </label>
                <Input
                  id="dcn-subtotal"
                  type="number"
                  min="1"
                  step="0.01"
                  value={subtotalInput}
                  onChange={(e) => setSubtotalInput(e.target.value)}
                  className="h-9 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dcn-gst" className="text-xs font-semibold text-foreground">
                  GST (%)
                </label>
                <Select value={String(taxPercent)} onValueChange={(v) => setTaxPercent(Number(v))}>
                  <SelectTrigger id="dcn-gst" aria-label="GST Percent" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GST_OPTIONS.map((rate) => (
                      <SelectItem key={rate} value={String(rate)}>
                        {rate}% GST
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-foreground">Total Note (₹)</span>
                <div className="flex h-9 items-center justify-between rounded-md border border-border bg-muted/40 px-3 font-mono text-xs font-bold text-foreground">
                  <span>{formatInr(draftAmounts.totalAmount)}</span>
                  <span className="text-[10px] font-normal text-muted-foreground">
                    {partyContext === "Vendor"
                      ? noteType === "Debit Note"
                        ? "Dr"
                        : "Cr"
                      : noteType === "Credit Note"
                        ? "Cr"
                        : "Dr"}
                  </span>
                </div>
              </div>
            </div>

            {/* Reason & Supporting File Attachment */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="dcn-reason" className="text-xs font-semibold text-foreground">
                  Reason / Narration
                </label>
                <Input
                  id="dcn-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dcn-attachment" className="text-xs font-semibold text-foreground">
                  Supporting Document Attachment
                </label>
                <Input
                  ref={fileInputRef}
                  id="dcn-attachment"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx"
                  onChange={handleAttachmentChange}
                  className="h-9 text-xs cursor-pointer"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                className="h-9 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="outline"
                onClick={() => setSubmitMode("Pending Approval")}
                className="h-9 text-xs font-semibold cursor-pointer"
              >
                Save as Pending Approval
              </Button>
              <Button
                type="submit"
                onClick={() => setSubmitMode("Posted")}
                className="h-9 text-xs font-semibold cursor-pointer"
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                Approve &amp; Post to Ledger
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* NOTE DETAIL & APPROVAL AUDIT TRAIL MODAL */}
      <Dialog
        open={Boolean(activeNote)}
        onOpenChange={(open) => {
          if (!open) setActiveNoteId(null);
        }}
      >
        {activeNote && (
          <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                <span className="font-mono">{activeNote.noteNumber}</span>
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                    activeNote.status,
                  )}`}
                >
                  {activeNote.status}
                </span>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/20 p-3">
                <div>
                  <span className="text-muted-foreground block">Note Type</span>
                  <span className="font-semibold text-foreground">{activeNote.noteType}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Date</span>
                  <span className="font-mono font-semibold text-foreground">
                    {activeNote.dateIso}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Party / Ledger Account</span>
                  <span className="font-semibold text-foreground">
                    {activeNote.partyName} ({activeNote.partyContext})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Attached Reference</span>
                  <span className="font-mono font-semibold text-foreground">
                    {activeNote.referenceDocNumber}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Subtotal + GST</span>
                  <span className="font-mono text-foreground">
                    {formatInr(activeNote.subtotalAmount)} + {activeNote.taxPercent}% (
                    {formatInr(activeNote.taxAmount)})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Total Note Amount</span>
                  <span className="font-mono text-sm font-bold text-foreground">
                    {formatInr(activeNote.totalAmount)}
                  </span>
                </div>
              </div>

              {activeNote.attachment && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2">
                  <div className="flex items-center gap-2 font-mono">
                    <Paperclip className="size-3.5 text-primary" aria-hidden="true" />
                    <span className="font-semibold text-foreground">
                      {activeNote.attachment.fileName}
                    </span>
                  </div>
                  <span className="text-muted-foreground font-mono">
                    {Math.max(1, Math.round(activeNote.attachment.fileSize / 1024))} KB
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="font-semibold text-foreground">Approval &amp; Posting Audit Trail</p>
                <div className="divide-y divide-border rounded-lg border border-border bg-card">
                  {activeNote.auditLog.map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 p-2.5">
                      <div>
                        <p className="font-medium text-foreground">{entry.action}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {entry.timestamp}
                        </p>
                      </div>
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                          entry.status,
                        )}`}
                      >
                        {entry.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              {activeNote.status === "Pending Approval" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleApproveAndPost(activeNote.id)}
                  className="h-8 text-xs font-semibold cursor-pointer"
                >
                  Approve &amp; Post to Ledger
                </Button>
              )}
              {activeNote.status === "Approved" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleTransitionStatus(activeNote.id, "Posted")}
                  className="h-8 text-xs font-semibold cursor-pointer"
                >
                  Post to Ledger
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveNoteId(null)}
                className="h-8 text-xs cursor-pointer"
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
