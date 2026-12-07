import { z } from "zod";
import { safeServerError } from "@/lib/safe-server-error";

const text = (max: number) => z.string().trim().max(max);
const id = text(200).min(1);
const password = z.string().min(1).max(256);
const status = z.enum(["Active", "Inactive"]);
const money = z.number().finite().min(0).max(1_000_000_000);
const quantity = z.number().finite().positive().max(1_000_000_000);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  });
const mode = z.enum(["Cash", "UPI", "Bank Transfer", "Credit"]);
export const tokenInputSchema = z.object({ token: z.string().max(4096).optional() });
export const adminLoginSchema = z.object({ password });
export const salespersonLoginSchema = z.object({ loginId: id, password });
export const adminClaimSchema = z.object({ password, confirmPassword: password });
export const salespersonRecordSchema = z.object({
  name: text(200).min(1),
  mobile: text(30),
  loginId: id,
  password: z.string().max(256).optional(),
  address: text(2000).optional(),
  status,
});
export const createSalespersonSchema = tokenInputSchema.extend({ record: salespersonRecordSchema });
export const updateSalespersonSchema = createSalespersonSchema.extend({ id });
export const salespersonStatusSchema = tokenInputSchema.extend({ id, status });
const inventoryItem = z.object({
  id,
  code: id,
  name: text(200).min(1),
  onHand: z.number().finite(),
  reorderAt: money,
  location: text(200),
  uom: text(30).optional(),
  rate: money.optional(),
});
export const stockDashboardSchema = tokenInputSchema.extend({
  clientInventory: z.array(inventoryItem).max(10000).optional(),
});
const invoiceLine = z.object({
  itemCode: id,
  itemName: text(200).min(1),
  uom: text(30),
  qty: quantity,
  rate: money,
});
export const stockTransferSchema = stockDashboardSchema.extend({
  issue: z.object({
    salespersonId: id,
    issueDate: date,
    notes: text(4000).optional(),
    items: z
      .array(invoiceLine.extend({ itemId: id }))
      .min(1)
      .max(500),
  }),
});
export const invoiceSchema = tokenInputSchema.extend({
  invoice: z.object({
    customerName: text(200).min(1),
    customerPhone: text(30).optional(),
    customerAddress: text(2000).optional(),
    invoiceDate: date,
    paymentMode: mode,
    initialPayment: money,
    notes: text(4000).optional(),
    items: z.array(invoiceLine).min(1).max(500),
  }),
});
export const paymentSchema = tokenInputSchema.extend({
  payment: z.object({
    invoiceId: id,
    amount: quantity,
    paymentMode: mode,
    referenceNumber: text(200).optional(),
    paymentDate: date,
    notes: text(4000).optional(),
  }),
});

// Validation errors must never echo the submitted payload or internal schema details.
export function validateServerInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw safeServerError("Invalid request. Please check the entered values.");
  return result.data;
}
