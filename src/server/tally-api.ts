import { z } from "zod";
import {
  buildTallyVoucherXml,
  generateTallyVoucherRef,
  type TallyBillQueueItem,
} from "../utils/tally-punch";

const TallyLineItemSchema = z.object({
  itemCode: z.string().max(80),
  itemName: z.string().min(1).max(240),
  qty: z.number().nonnegative(),
  uom: z.string().max(40),
  rate: z.number().nonnegative(),
  amount: z.number().nonnegative(),
});

const TallyBillSchema = z.object({
  id: z.string().min(1).max(120),
  voucherKind: z.enum(["Purchase", "Sales"]),
  billNumber: z.string().min(1).max(120),
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partyName: z.string().min(1).max(240),
  sourceRef: z.string().max(240),
  gstMode: z.enum(["INTRA_STATE", "INTER_STATE"]),
  subtotalAmount: z.number().nonnegative(),
  taxPercent: z.number().min(0).max(100),
  cgstAmount: z.number().nonnegative(),
  sgstAmount: z.number().nonnegative(),
  igstAmount: z.number().nonnegative(),
  totalTaxAmount: z.number().nonnegative(),
  totalAmount: z.number().positive(),
  lineItems: z.array(TallyLineItemSchema).default([]),
  syncStatus: z.enum(["Pending", "Synced", "Failed"]).optional(),
});

const PunchRequestSchema = z.object({
  companyName: z.string().min(1).max(160).default("SHOBHIT SALES AGENCIES"),
  mode: z.enum(["bridge", "live_local"]).default("bridge"),
  localTallyUrl: z.string().max(120).optional(),
  bills: z.array(TallyBillSchema).min(1).max(100),
});

function isAllowedLocalTallyUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const allowedHosts = new Set(["localhost", "127.0.0.1"]);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      allowedHosts.has(parsed.hostname.toLowerCase())
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function handleTallyPunchApi(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = PunchRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        error: "Invalid voucher payload",
        details: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 },
    );
  }

  const { companyName, mode, localTallyUrl, bills } = parsed.data;
  const typedBills: TallyBillQueueItem[] = bills.map((b) => ({
    ...b,
    syncStatus: b.syncStatus ?? "Pending",
  }));

  const tallyXml = buildTallyVoucherXml(typedBills, companyName);
  const syncedAt = new Date().toISOString();

  // Optional live HTTP push to local TallyPrime XML server (strictly localhost/127.0.0.1 only)
  if (mode === "live_local") {
    const safeUrl = isAllowedLocalTallyUrl(localTallyUrl ?? "http://localhost:9000");
    if (!safeUrl) {
      return Response.json(
        {
          ok: false,
          error: "Only local TallyPrime endpoints (localhost / 127.0.0.1) are permitted.",
          tallyXml,
        },
        { status: 400 },
      );
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const tallyResp = await fetch(safeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/xml; charset=utf-8" },
        body: tallyXml,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const responseText = await tallyResp.text();
      if (!tallyResp.ok || /<LINEERROR>/i.test(responseText)) {
        const errMatch = responseText.match(/<LINEERROR>([^<]+)<\/LINEERROR>/i);
        const errMsg = errMatch?.[1]?.trim() || `TallyPrime returned HTTP ${tallyResp.status}`;
        return Response.json(
          {
            ok: false,
            error: errMsg,
            tallyXml,
            results: typedBills.map((b) => ({
              billId: b.id,
              billNumber: b.billNumber,
              syncStatus: "Failed" as const,
              lastError: errMsg,
            })),
          },
          { status: 502 },
        );
      }

      return Response.json({
        ok: true,
        mode: "live_local",
        syncedAt,
        tallyXml,
        results: typedBills.map((b) => ({
          billId: b.id,
          billNumber: b.billNumber,
          syncStatus: "Synced" as const,
          syncedAt,
          tallyVoucherRef: generateTallyVoucherRef(b),
        })),
      });
    } catch {
      const offlineMsg =
        "Local TallyPrime server (localhost:9000) is offline. Use Download Tally XML for manual import.";
      return Response.json(
        {
          ok: false,
          error: offlineMsg,
          tallyXml,
          results: typedBills.map((b) => ({
            billId: b.id,
            billNumber: b.billNumber,
            syncStatus: "Failed" as const,
            lastError: offlineMsg,
          })),
        },
        { status: 503 },
      );
    }
  }

  // Standard ERP-to-Tally Bridge Punch: validates & builds balanced TallyPrime XML envelope
  return Response.json({
    ok: true,
    mode: "bridge",
    syncedAt,
    tallyXml,
    results: typedBills.map((b) => ({
      billId: b.id,
      billNumber: b.billNumber,
      syncStatus: "Synced" as const,
      syncedAt,
      tallyVoucherRef: generateTallyVoucherRef(b),
    })),
  });
}
