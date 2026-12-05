import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  adminClaimSchema, adminLoginSchema, salespersonLoginSchema, tokenInputSchema,
  createSalespersonSchema, updateSalespersonSchema, salespersonStatusSchema,
  stockDashboardSchema, stockTransferSchema, invoiceSchema, paymentSchema,
  validateServerInput,
} from "./salesperson-schemas";

function extractSalesAuthToken(fallbackToken?: string): string | null {
  try {
    const req = getRequest();
    const customHeader = req?.headers?.get("x-sales-auth");
    if (customHeader) return customHeader;
  } catch {
    // Request context unavailable outside HTTP handler
  }
  return fallbackToken ?? null;
}

export const getSalespersonBootstrapStatusFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const mod = await import("./salesperson-auth.server");
    const stockMod = await import("./salesperson-stock.server");
    const base = await mod.getAuthBootstrapStatusServer();
    const cloudStockTablesReady = await stockMod.checkCloudStockTablesAvailable();
    return {
      ...base,
      cloudStockTablesReady,
    };
  },
);

export const claimInitialAdminPasswordFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(adminClaimSchema, input))
  .handler(async ({ data }) => {
    const mod = await import("./salesperson-auth.server");
    return mod.claimInitialAdminPasswordServer(data);
  });

export const loginSalespersonAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(adminLoginSchema, input))
  .handler(async ({ data }) => {
    const mod = await import("./salesperson-auth.server");
    return mod.loginAdminServer(data);
  });

export const loginSalespersonAccountFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(salespersonLoginSchema, input))
  .handler(async ({ data }) => {
    const mod = await import("./salesperson-auth.server");
    return mod.loginSalespersonServer(data);
  });

export const recheckSalespersonCloudTablesFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(tokenInputSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const mod = await import("./salesperson-auth.server");
    const stockMod = await import("./salesperson-stock.server");
    const token = extractSalesAuthToken(data.token);
    await mod.listSalespersonsAdminServer(token);
    const synced = await mod.syncMemoryToCloudAfterTableSetup();
    const cloudStockTablesReady = await stockMod.checkCloudStockTablesAvailable();
    return {
      ...synced,
      cloudStockTablesReady,
    };
  });

export const listSalespersonsAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(tokenInputSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const mod = await import("./salesperson-auth.server");
    return mod.listSalespersonsAdminServer(extractSalesAuthToken(data.token));
  });

export const createSalespersonAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(createSalespersonSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const mod = await import("./salesperson-auth.server");
    return mod.createSalespersonAdminServer(extractSalesAuthToken(data.token), data.record);
  });

export const updateSalespersonAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(updateSalespersonSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const mod = await import("./salesperson-auth.server");
    return mod.updateSalespersonAdminServer(
      extractSalesAuthToken(data.token),
      data.id,
      data.record,
    );
  });

export const toggleSalespersonStatusAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(salespersonStatusSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const mod = await import("./salesperson-auth.server");
    return mod.toggleSalespersonStatusAdminServer(
      extractSalesAuthToken(data.token),
      data.id,
      data.status,
    );
  });

export const getAdminStockDashboardFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(stockDashboardSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const stockMod = await import("./salesperson-stock.server");
    return stockMod.getAdminStockDashboardServer(
      extractSalesAuthToken(data.token),
      data.clientInventory,
    );
  });

export const createStockIssueAdminFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(stockTransferSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const stockMod = await import("./salesperson-stock.server");
    return stockMod.createStockIssueAdminServer(
      extractSalesAuthToken(data.token),
      data.issue,
      data.clientInventory,
    );
  });

export const createStockReturnFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(stockTransferSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), undefined);
    const stockMod = await import("./salesperson-stock.server");
    return stockMod.createStockReturnServer(
      extractSalesAuthToken(data.token),
      data.issue,
      data.clientInventory,
    );
  });

export const getSalespersonPortalDataFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(tokenInputSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "salesperson");
    const mod = await import("./salesperson-auth.server");
    const stockMod = await import("./salesperson-stock.server");
    const invoiceMod = await import("./salesperson-invoices.server");
    const token = extractSalesAuthToken(data.token);
    const portal = await mod.getSalespersonPortalDataServer(token);
    if (!portal.ok) {
      return portal;
    }
    const ownStock = await stockMod.getSalespersonOwnStockServer(portal.profile.id);
    const invRes = await invoiceMod.getSalespersonInvoicesAndPaymentsServer(token ?? "");
    return {
      ...portal,
      cloudStockTablesReady: ownStock.cloudStockTablesReady,
      cloudInvoiceTablesReady: invRes.cloudTablesReady,
      stockBalances: ownStock.balances,
      stockIssues: ownStock.issues,
      stockLedger: ownStock.ledger,
      invoices: invRes.invoices,
      payments: invRes.payments,
    };
  });

export const getAdminInvoicesDashboardFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(tokenInputSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "admin");
    const invoiceMod = await import("./salesperson-invoices.server");
    const token = extractSalesAuthToken(data.token);
    return invoiceMod.getSalespersonInvoicesAndPaymentsServer(token ?? "");
  });

export const createSalespersonInvoiceFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(invoiceSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), "salesperson");
    const invoiceMod = await import("./salesperson-invoices.server");
    return invoiceMod.createSalespersonInvoiceServer(
      extractSalesAuthToken(data.token) ?? "",
      data.invoice,
    );
  });

export const createSalespersonPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => validateServerInput(paymentSchema, input))
  .handler(async ({ data }) => {
    const auth = await import("./salesperson-auth.server");
    await auth.authorizeSession(extractSalesAuthToken(data.token), undefined);
    const invoiceMod = await import("./salesperson-invoices.server");
    return invoiceMod.createSalespersonPaymentServer(
      extractSalesAuthToken(data.token) ?? "",
      data.payment,
    );
  });
