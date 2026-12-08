import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, CheckCheck, FileText, Paperclip, Save, X } from "lucide-react";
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
import { useUserAuth } from "./LoginAuthGate";
import type { ReportMasterLike } from "@/utils/reports";
import {
  ALL_REFERENCE_DOC_TYPES,
  filterReferenceDocumentOptions,
  getNextNoteNumber,
  transitionNoteApprovalStatus,
  validateCreateNoteInput,
  type DebitCreditNoteRecord,
  type NoteAttachmentMeta,
  type NoteFormValidationErrors,
  type NotePartyContext,
  type NoteReferenceDocType,
  type NoteType,
  type ReferenceDocumentOption,
} from "@/utils/debit-credit-notes";

const GST_OPTIONS = [0, 5, 12, 18, 28] as const;

const REFERENCE_FILTER_TABS: ReadonlyArray<"ALL" | NoteReferenceDocType> = [
  "ALL",
  ...ALL_REFERENCE_DOC_TYPES,
];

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

export function DebitCreditNoteCreatePage({
  existingNotes,
  referenceOptions,
  partyOptions,
  onCancel,
  onCreated,
}: {
  existingNotes: DebitCreditNoteRecord[];
  referenceOptions: ReferenceDocumentOption[];
  partyOptions: ReportMasterLike[];
  onCancel: () => void;
  onCreated: (createdNote: DebitCreditNoteRecord, mode: "Pending Approval" | "Posted") => void;
}) {
  const { canApprove } = useUserAuth();
  const canApproveNotes = canApprove("debitCreditNoteApproval");
  const [noteType, setNoteType] = useState<NoteType>("Debit Note");
  const [noteDate, setNoteDate] = useState<string>(todayIso());
  const [partyContext, setPartyContext] = useState<NotePartyContext>("Vendor");
  const [refTypeFilter, setRefTypeFilter] = useState<"ALL" | NoteReferenceDocType>("ALL");
  const [selectedRefId, setSelectedRefId] = useState<string>("");
  const [partyName, setPartyName] = useState<string>("");
  const [subtotalInput, setSubtotalInput] = useState<string>("");
  const [taxPercent, setTaxPercent] = useState<number>(18);
  const [reason, setReason] = useState<string>("");
  const [attachmentMeta, setAttachmentMeta] = useState<NoteAttachmentMeta | undefined>(undefined);
  const [submitMode, setSubmitMode] = useState<"Pending Approval" | "Posted">("Pending Approval");
  const [errors, setErrors] = useState<NoteFormValidationErrors>({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewNoteNumber = useMemo(
    () => getNextNoteNumber(existingNotes, noteType),
    [existingNotes, noteType],
  );

  const refCountsByType = useMemo(() => {
    const counts: Record<string, number> = { ALL: referenceOptions.length };
    for (const docType of ALL_REFERENCE_DOC_TYPES) {
      counts[docType] = 0;
    }
    for (const opt of referenceOptions) {
      counts[opt.docType] = (counts[opt.docType] ?? 0) + 1;
    }
    return counts;
  }, [referenceOptions]);

  const visibleReferenceOptions = useMemo(
    () => filterReferenceDocumentOptions(referenceOptions, refTypeFilter),
    [referenceOptions, refTypeFilter],
  );

  const selectedReference = useMemo(
    () => referenceOptions.find((r) => r.id === selectedRefId) ?? null,
    [referenceOptions, selectedRefId],
  );

  // Build selectable vendor/customer list combining active ERP Party masters and reference document parties
  const selectableParties = useMemo(() => {
    const map = new Map<string, { name: string; code?: string; partyType?: string }>();

    for (const p of partyOptions) {
      const clean = p.name.trim();
      if (!clean) continue;
      const matchesContext =
        partyContext === "Vendor"
          ? !p.partyType || p.partyType === "Vendor" || p.partyType === "Both"
          : !p.partyType || p.partyType === "Customer" || p.partyType === "Both";
      if (matchesContext) {
        map.set(clean.toLowerCase(), {
          name: clean,
          code: p.code,
          partyType: p.partyType ?? partyContext,
        });
      }
    }

    for (const opt of referenceOptions) {
      if (opt.partyContext !== partyContext) continue;
      const clean = opt.partyName.trim();
      if (!clean || map.has(clean.toLowerCase())) continue;
      map.set(clean.toLowerCase(), { name: clean, partyType: opt.partyContext });
    }

    if (partyName.trim() && !map.has(partyName.trim().toLowerCase())) {
      map.set(partyName.trim().toLowerCase(), {
        name: partyName.trim(),
        partyType: partyContext,
      });
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [partyOptions, referenceOptions, partyContext, partyName]);

  const liveValidation = useMemo(
    () =>
      validateCreateNoteInput({
        partyContext,
        partyName,
        noteDate,
        subtotalInput,
        taxPercent,
        reason,
      }),
    [partyContext, partyName, noteDate, subtotalInput, taxPercent, reason],
  );

  const displayErrors = hasAttemptedSubmit ? liveValidation.errors : errors;

  function handleReferenceChange(refId: string) {
    if (refId === "__NONE__") {
      setSelectedRefId("");
      return;
    }
    setSelectedRefId(refId);
    const matched = referenceOptions.find((r) => r.id === refId);
    if (matched) {
      setPartyContext(matched.partyContext);
      setPartyName(matched.partyName);
      setErrors((prev) => ({ ...prev, partyName: undefined }));
    }
  }

  function handleRefTypeTabClick(nextType: "ALL" | NoteReferenceDocType) {
    setRefTypeFilter(nextType);
    if (selectedReference && nextType !== "ALL" && selectedReference.docType !== nextType) {
      setSelectedRefId("");
    }
  }

  function handlePartyContextChange(nextContext: NotePartyContext) {
    setPartyContext(nextContext);
    if (selectedReference && selectedReference.partyContext !== nextContext) {
      setSelectedRefId("");
    }
    setPartyName("");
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

  function clearAttachment() {
    setAttachmentMeta(undefined);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setHasAttemptedSubmit(true);

    const validation = validateCreateNoteInput({
      partyContext,
      partyName,
      noteDate,
      subtotalInput,
      taxPercent,
      reason,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      const firstError =
        validation.errors.partyName ||
        validation.errors.subtotalInput ||
        validation.errors.taxPercent ||
        validation.errors.reason ||
        validation.errors.noteDate ||
        "Check required fields before saving.";
      toast.error(firstError);
      return;
    }

    const cleanParty = partyName.trim();
    const matchedPartyMaster = partyOptions.find(
      (p) => p.name.trim().toLowerCase() === cleanParty.toLowerCase(),
    );
    const nowIso = new Date().toISOString();
    const auditTime = nowIso.replace("T", " ").slice(0, 16);

    const initialRecord: DebitCreditNoteRecord = {
      id: `dcn-${Date.now()}`,
      noteNumber: previewNoteNumber,
      noteType,
      partyContext,
      partyId: matchedPartyMaster?.id,
      partyCode: matchedPartyMaster?.code,
      partyName: cleanParty,
      dateIso: noteDate,
      referenceDocType: selectedReference?.docType ?? "Party Ledger",
      referenceDocId: selectedReference?.id ?? `party-${cleanParty.toLowerCase()}`,
      referenceDocNumber: selectedReference?.docNumber ?? cleanParty,
      reason: reason.trim(),
      subtotalAmount: validation.amounts.subtotalAmount,
      taxPercent: validation.amounts.taxPercent,
      taxAmount: validation.amounts.taxAmount,
      totalAmount: validation.amounts.totalAmount,
      status: "Pending Approval",
      attachment: attachmentMeta,
      createdAt: nowIso,
      updatedAt: nowIso,
      auditLog: [
        {
          id: `aud-${Date.now()}-1`,
          timestamp: auditTime,
          action: `Created ${noteType} against ${selectedReference?.docNumber ?? cleanParty}`,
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

    onCreated(finalRecord, submitMode);
  }

  return (
    <div className="w-full space-y-6">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Debit &amp; Credit Notes</span>
          </button>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold text-foreground tracking-tight">
              Create Debit / Credit Note
            </h1>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {previewNoteNumber} · {noteType}
            </span>
          </div>
        </div>
      </header>

      {/* Dedicated Full-Width Two-Column Workspace */}
      <form onSubmit={handleSubmit} noValidate className="w-full">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
          {/* Left Main Form Surface */}
          <div className="rounded-xl border border-border bg-card divide-y divide-border">
            {/* Section 1: Note Classification */}
            <section className="p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">1. Note Details</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-note-type"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Note Type
                  </label>
                  <Select value={noteType} onValueChange={(v) => setNoteType(v as NoteType)}>
                    <SelectTrigger
                      id="dcn-note-type"
                      aria-label="Note Type"
                      className="h-10 w-full text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Credit Note">Credit Note</SelectItem>
                      <SelectItem value="Debit Note">Debit Note</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dcn-date" className="block text-xs font-semibold text-foreground">
                    Note Date
                  </label>
                  <Input
                    id="dcn-date"
                    type="date"
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    aria-invalid={Boolean(displayErrors.noteDate)}
                    className="h-10 w-full text-xs font-mono"
                    required
                  />
                  {displayErrors.noteDate && (
                    <p role="alert" className="text-xs text-destructive">
                      {displayErrors.noteDate}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-context"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Account Context
                  </label>
                  <Select
                    value={partyContext}
                    onValueChange={(v) => handlePartyContextChange(v as NotePartyContext)}
                  >
                    <SelectTrigger
                      id="dcn-context"
                      aria-label="Account Context"
                      className="h-10 w-full text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Vendor">Vendor (Purchase)</SelectItem>
                      <SelectItem value="Customer">Customer (Sales)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            {/* Section 2: Attachment Reference Selector */}
            <section className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  2. Linked Reference Document
                </h2>
                {selectedReference && (
                  <button
                    type="button"
                    onClick={() => setSelectedRefId("")}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Clear link
                  </button>
                )}
              </div>

              {/* Explicit Document Type Filter Bar */}
              <div
                role="tablist"
                aria-label="Filter reference documents by type"
                className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-muted/50 p-1"
              >
                {REFERENCE_FILTER_TABS.map((docType) => {
                  const active = refTypeFilter === docType;
                  const count = refCountsByType[docType] ?? 0;
                  const label =
                    docType === "ALL" ? "All" : docType === "Payment Voucher" ? "Payment" : docType;
                  return (
                    <button
                      key={docType}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleRefTypeTabClick(docType)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dcn-reference"
                  className="block text-xs font-semibold text-foreground"
                >
                  Attach Reference Document (Vendor Bill / GRN / Invoice / Purchase Order)
                </label>
                <Select value={selectedRefId || "__NONE__"} onValueChange={handleReferenceChange}>
                  <SelectTrigger
                    id="dcn-reference"
                    aria-label="Attach Reference Document"
                    className="h-10 w-full text-xs"
                  >
                    <SelectValue placeholder="Select Vendor Bill, GRN, Invoice, or Purchase Order" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__NONE__">
                      No linked document (Direct Party Ledger)
                    </SelectItem>
                    {visibleReferenceOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedReference && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{selectedReference.docType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-foreground">{selectedReference.docNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedReference.partyName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedReference.dateIso}</span>
                  {selectedReference.amount != null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {formatInr(selectedReference.amount)}
                      </span>
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Section 3: Vendor / Party Selection */}
            <section className="p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">
                3. {partyContext === "Vendor" ? "Vendor" : "Customer"} &amp; Ledger Account
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-party-select"
                    className="block text-xs font-semibold text-foreground"
                  >
                    {partyContext === "Vendor" ? "Vendor Account *" : "Customer Account *"}
                  </label>
                  <Select
                    value={partyName || "__UNSELECTED__"}
                    onValueChange={(v) => {
                      setPartyName(v === "__UNSELECTED__" ? "" : v);
                      if (v !== "__UNSELECTED__") {
                        setErrors((prev) => ({ ...prev, partyName: undefined }));
                      }
                    }}
                  >
                    <SelectTrigger
                      id="dcn-party-select"
                      aria-label={partyContext === "Vendor" ? "Vendor Account" : "Customer Account"}
                      aria-invalid={Boolean(displayErrors.partyName)}
                      className="h-10 w-full text-xs"
                    >
                      <SelectValue
                        placeholder={
                          partyContext === "Vendor"
                            ? "Select vendor account"
                            : "Select customer account"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__UNSELECTED__">
                        {partyContext === "Vendor"
                          ? "— Select vendor account —"
                          : "— Select customer account —"}
                      </SelectItem>
                      {selectableParties.map((p) => (
                        <SelectItem key={p.name} value={p.name}>
                          {p.code ? `${p.code} · ${p.name}` : p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {displayErrors.partyName && (
                    <p role="alert" className="text-xs text-destructive">
                      {displayErrors.partyName}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-foreground">
                    Ledger Posting Impact
                  </span>
                  <div className="flex h-10 items-center rounded-md border border-border bg-muted/30 px-3 text-xs font-medium text-foreground">
                    {getLedgerEffectLabel(noteType, partyContext)}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 4: Subtotal, GST & Total Calculation */}
            <section className="p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">
                4. Amount, GST &amp; Narration
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-subtotal"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Subtotal Amount (₹) *
                  </label>
                  <Input
                    id="dcn-subtotal"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={subtotalInput}
                    onChange={(e) => {
                      setSubtotalInput(e.target.value);
                      if (Number(e.target.value) > 0) {
                        setErrors((prev) => ({ ...prev, subtotalInput: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(displayErrors.subtotalInput)}
                    className="h-10 w-full text-xs font-mono tabular-nums"
                    required
                  />
                  {displayErrors.subtotalInput && (
                    <p role="alert" className="text-xs text-destructive">
                      {displayErrors.subtotalInput}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dcn-gst" className="block text-xs font-semibold text-foreground">
                    GST (%) *
                  </label>
                  <Select
                    value={String(taxPercent)}
                    onValueChange={(v) => setTaxPercent(Number(v))}
                  >
                    <SelectTrigger
                      id="dcn-gst"
                      aria-label="GST Percent"
                      className="h-10 w-full text-xs font-mono"
                    >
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
                  <span className="block text-xs font-semibold text-foreground">
                    GST Amount (₹)
                  </span>
                  <div
                    data-testid="dcn-gst-amount"
                    className="flex h-10 items-center justify-end rounded-md border border-border bg-muted/30 px-3 font-mono text-xs font-medium text-foreground tabular-nums"
                  >
                    {formatInr(liveValidation.amounts.taxAmount)}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-foreground">
                    Total Note (₹)
                  </span>
                  <div
                    data-testid="dcn-total-amount"
                    className="flex h-10 items-center justify-end rounded-md border border-primary/40 bg-primary/5 px-3 font-mono text-sm font-bold text-foreground tabular-nums"
                  >
                    {formatInr(liveValidation.amounts.totalAmount)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-reason"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Reason / Narration *
                  </label>
                  <Input
                    id="dcn-reason"
                    type="text"
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (e.target.value.trim()) {
                        setErrors((prev) => ({ ...prev, reason: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(displayErrors.reason)}
                    className="h-10 w-full text-xs"
                    required
                  />
                  {displayErrors.reason && (
                    <p role="alert" className="text-xs text-destructive">
                      {displayErrors.reason}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="dcn-attachment"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Supporting File Attachment
                  </label>
                  <Input
                    ref={fileInputRef}
                    id="dcn-attachment"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx"
                    onChange={handleAttachmentChange}
                    className="h-10 w-full text-xs cursor-pointer"
                  />
                  {attachmentMeta && (
                    <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-mono truncate">
                        <Paperclip className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{attachmentMeta.fileName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={clearAttachment}
                        className="text-xs text-destructive hover:underline shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Right Sticky Voucher Summary & Submit Column */}
          <aside className="rounded-xl border border-border bg-card p-5 space-y-5 xl:sticky xl:top-6">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">Voucher Summary</h2>
              </div>
              <span className="font-mono text-xs font-semibold text-muted-foreground">
                {previewNoteNumber}
              </span>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Note Type</dt>
                <dd className="font-semibold text-foreground">{noteType}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Date</dt>
                <dd className="font-mono text-foreground tabular-nums">{noteDate || "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">
                  {partyContext === "Vendor" ? "Vendor" : "Customer"}
                </dt>
                <dd className="text-right font-semibold text-foreground break-words">
                  {partyName || "Not selected"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">Reference</dt>
                <dd className="text-right font-mono text-foreground break-words">
                  {selectedReference
                    ? `${selectedReference.docType} · ${selectedReference.docNumber}`
                    : "Direct Party Ledger"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">Ledger Entry</dt>
                <dd className="text-right font-medium text-foreground">
                  {getLedgerEffectLabel(noteType, partyContext)}
                </dd>
              </div>
            </dl>

            <div className="border-t border-border pt-4 space-y-2 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-sans text-muted-foreground">Subtotal</span>
                <span className="text-foreground">
                  {formatInr(liveValidation.amounts.subtotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-sans text-muted-foreground">
                  GST ({liveValidation.amounts.taxPercent}%)
                </span>
                <span className="text-foreground">
                  {formatInr(liveValidation.amounts.taxAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2.5 text-sm font-bold">
                <span className="font-sans text-foreground">Total Amount</span>
                <span data-testid="dcn-summary-total" className="text-foreground">
                  {formatInr(liveValidation.amounts.totalAmount)}
                </span>
              </div>
            </div>

            <div className="border-t border-border pt-4 space-y-2.5">
              {canApproveNotes && (
                <Button
                  type="submit"
                  onClick={() => setSubmitMode("Posted")}
                  className="h-10 w-full gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <CheckCheck className="size-4" aria-hidden="true" />
                  Approve &amp; Post to Ledger
                </Button>
              )}
              <Button
                type="submit"
                variant={canApproveNotes ? "outline" : "default"}
                onClick={() => setSubmitMode("Pending Approval")}
                className="h-10 w-full gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Save className="size-3.5" aria-hidden="true" />
                Save as Pending Approval
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={onCancel}
                className="h-9 w-full text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Cancel
              </Button>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
