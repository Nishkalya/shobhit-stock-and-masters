import { useCallback, useEffect, useState } from "react";
import { Boxes, FileText, LayoutDashboard, Wallet } from "lucide-react";
import { toast } from "sonner";
import type { SaleOrder } from "@/utils/sale-orders";
import { canAccessSalespersonAdminLogin } from "@/utils/user-management";
import { useUserAuth } from "./LoginAuthGate";
import { SalespersonAdminPanel } from "./salesperson/SalespersonAdminPanel";
import { SalespersonAuthGate } from "./salesperson/SalespersonAuthGate";
import { SalespersonPortalPanel } from "./salesperson/SalespersonPortalPanel";
import {
  getAdminInvoicesDashboardFn,
  getAdminStockDashboardFn,
  getSalespersonBootstrapStatusFn,
  getSalespersonPortalDataFn,
  listSalespersonsAdminFn,
} from "@/utils/salesperson-server-fns";
import type {
  InventorySnapshotItem,
  SalespersonAuditLogEntry,
  SalespersonAuthSession,
  SalespersonBootstrapStatus,
  SalespersonInvoice,
  SalespersonPayment,
  SalespersonRecord,
  SalespersonStockBalance,
  SalespersonStockIssue,
  SalespersonStockLedgerEntry,
} from "@/utils/salesperson-types";

export type SalespersonNavTab = "dashboard" | "stock" | "invoices" | "payments";

const SALESPERSON_BOTTOM_NAV_ITEMS: Array<{
  id: SalespersonNavTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "stock", label: "Stock", icon: Boxes },
  { id: "invoices", label: "Invoices", icon: FileText },
  { id: "payments", label: "Payments", icon: Wallet },
];

export function SalespersonSellingModule({
  inventoryItems = [],
  saleOrders = [],
  onInventoryChanged,
}: {
  inventoryItems?: InventorySnapshotItem[] | undefined;
  saleOrders?: SaleOrder[] | undefined;
  onInventoryChanged?: (() => Promise<void> | void) | undefined;
}) {
  const { currentUser, canApprove } = useUserAuth();
  const allowAdminLogin = currentUser
    ? canAccessSalespersonAdminLogin(currentUser)
    : canApprove("salespersonAdminAccess");

  // Keep auth Bearer token strictly in React memory (never localStorage/sessionStorage)
  const [session, setSession] = useState<SalespersonAuthSession | null>(null);
  const [bootstrap, setBootstrap] = useState<SalespersonBootstrapStatus | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [activeTab, setActiveTab] = useState<SalespersonNavTab>("dashboard");

  useEffect(() => {
    if (session?.role === "admin" && !allowAdminLogin) {
      setSession(null);
    }
  }, [allowAdminLogin, session?.role]);

  // Admin state
  const [salespersons, setSalespersons] = useState<SalespersonRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<SalespersonAuditLogEntry[]>([]);
  const [cloudTablesReady, setCloudTablesReady] = useState(false);
  const [cloudStockTablesReady, setCloudStockTablesReady] = useState(false);
  const [liveInventoryItems, setLiveInventoryItems] =
    useState<InventorySnapshotItem[]>(inventoryItems);
  const [adminIssues, setAdminIssues] = useState<SalespersonStockIssue[]>([]);
  const [adminBalances, setAdminBalances] = useState<SalespersonStockBalance[]>([]);
  const [adminLedger, setAdminLedger] = useState<SalespersonStockLedgerEntry[]>([]);
  const [adminInvoices, setAdminInvoices] = useState<SalespersonInvoice[]>([]);
  const [adminPayments, setAdminPayments] = useState<SalespersonPayment[]>([]);

  // Salesperson self state
  const [portalProfile, setPortalProfile] = useState<SalespersonRecord | null>(null);
  const [portalBalances, setPortalBalances] = useState<SalespersonStockBalance[]>([]);
  const [portalIssues, setPortalIssues] = useState<SalespersonStockIssue[]>([]);
  const [portalLedger, setPortalLedger] = useState<SalespersonStockLedgerEntry[]>([]);
  const [portalInvoices, setPortalInvoices] = useState<SalespersonInvoice[]>([]);
  const [portalPayments, setPortalPayments] = useState<SalespersonPayment[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const loadBootstrap = useCallback(async () => {
    setLoadingBootstrap(true);
    try {
      const status = await getSalespersonBootstrapStatusFn();
      setBootstrap(status);
      setCloudTablesReady(status.cloudTablesReady);
      setCloudStockTablesReady(Boolean(status.cloudStockTablesReady));
    } catch (err) {
      console.error("[SalespersonSelling] Bootstrap check failed:", err);
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const loadWorkspaceData = useCallback(
    async (activeSession: SalespersonAuthSession) => {
      setLoadingWorkspace(true);
      try {
        if (activeSession.role === "admin") {
          const [res, stockRes, invRes] = await Promise.all([
            listSalespersonsAdminFn({
              data: { token: activeSession.token },
              headers: { "x-sales-auth": `Bearer ${activeSession.token}` },
            }),
            getAdminStockDashboardFn({
              data: { token: activeSession.token, clientInventory: inventoryItems },
              headers: { "x-sales-auth": `Bearer ${activeSession.token}` },
            }),
            getAdminInvoicesDashboardFn({
              data: { token: activeSession.token },
              headers: { "x-sales-auth": `Bearer ${activeSession.token}` },
            }),
          ]);
          setSalespersons(res.salespersons);
          setAuditLogs(res.auditLogs);
          setCloudTablesReady(res.cloudTablesReady);
          setCloudStockTablesReady(stockRes.cloudStockTablesReady);
          setLiveInventoryItems(
            stockRes.inventoryItems.length > 0 ? stockRes.inventoryItems : inventoryItems,
          );
          setAdminIssues(stockRes.issues);
          setAdminBalances(stockRes.balances);
          setAdminLedger(stockRes.ledger);
          setAdminInvoices(invRes.invoices ?? []);
          setAdminPayments(invRes.payments ?? []);
        } else {
          const res = await getSalespersonPortalDataFn({
            data: { token: activeSession.token },
            headers: { "x-sales-auth": `Bearer ${activeSession.token}` },
          });
          if (!res.ok) {
            toast.error(res.error);
            setSession(null);
            setPortalProfile(null);
            setPortalBalances([]);
            setPortalIssues([]);
            setPortalLedger([]);
            setPortalInvoices([]);
            setPortalPayments([]);
            return;
          }
          setPortalProfile(res.profile);
          setCloudStockTablesReady(Boolean(res.cloudStockTablesReady));
          setPortalBalances(res.stockBalances ?? []);
          setPortalIssues(res.stockIssues ?? []);
          setPortalLedger(res.stockLedger ?? []);
          setPortalInvoices(res.invoices ?? []);
          setPortalPayments(res.payments ?? []);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Session verification failed.";
        toast.error(msg);
        if (msg.toLowerCase().includes("unauthorized")) {
          setSession(null);
        }
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [inventoryItems],
  );

  useEffect(() => {
    if (session) {
      void loadWorkspaceData(session);
    }
  }, [session, loadWorkspaceData]);

  async function handleStockMutated({ updatedLiveInventory }: { updatedLiveInventory: boolean }) {
    if (session) {
      await loadWorkspaceData(session);
    }
    if (updatedLiveInventory && onInventoryChanged) {
      await onInventoryChanged();
    }
  }

  function handleSignOut() {
    setSession(null);
    setSalespersons([]);
    setAuditLogs([]);
    setAdminIssues([]);
    setAdminBalances([]);
    setAdminLedger([]);
    setAdminInvoices([]);
    setAdminPayments([]);
    setPortalProfile(null);
    setPortalBalances([]);
    setPortalIssues([]);
    setPortalLedger([]);
    setPortalInvoices([]);
    setPortalPayments([]);
    void loadBootstrap();
    toast.success("Signed out of Salesperson Selling.");
  }

  return (
    <div className="pb-24 lg:pb-4">
      {!session ? (
        <SalespersonAuthGate
          bootstrap={bootstrap}
          loadingBootstrap={loadingBootstrap}
          activeTab={activeTab}
          allowAdminLogin={allowAdminLogin}
          onSignedIn={(nextSession) => setSession(nextSession)}
          onBootstrapUpdated={(next) => {
            setBootstrap(next);
            setCloudTablesReady(next.cloudTablesReady);
            setCloudStockTablesReady(Boolean(next.cloudStockTablesReady));
          }}
        />
      ) : session.role === "admin" ? (
        <SalespersonAdminPanel
          session={session}
          salespersons={salespersons}
          auditLogs={auditLogs}
          cloudTablesReady={cloudTablesReady}
          cloudStockTablesReady={cloudStockTablesReady}
          inventoryItems={liveInventoryItems}
          saleOrders={saleOrders}
          stockIssues={adminIssues}
          stockBalances={adminBalances}
          stockLedger={adminLedger}
          invoices={adminInvoices}
          payments={adminPayments}
          clientInventoryForFallback={inventoryItems}
          projectRef={bootstrap?.projectRef ?? ""}
          loading={loadingWorkspace}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onReload={() => loadWorkspaceData(session)}
          onStockMutated={handleStockMutated}
          onSignOut={handleSignOut}
        />
      ) : (
        <SalespersonPortalPanel
          session={session}
          profile={portalProfile}
          stockBalances={portalBalances}
          stockIssues={portalIssues}
          stockLedger={portalLedger}
          invoices={portalInvoices}
          payments={portalPayments}
          clientInventoryForFallback={inventoryItems}
          loading={loadingWorkspace}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onRefresh={() => loadWorkspaceData(session)}
          onStockMutated={handleStockMutated}
          onSignOut={handleSignOut}
        />
      )}

      {/* Mobile Bottom Navigation Bar for Salesperson Selling (<1024px) */}
      <nav
        aria-label="Salesperson Selling mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur-md px-2 py-1.5 shadow-lg"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {SALESPERSON_BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-label={item.label}
                aria-current={isActive ? "page" : undefined}
                aria-pressed={isActive}
                className={`flex min-h-[48px] min-w-[48px] flex-col items-center justify-center rounded-lg px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                  isActive
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground font-medium"
                }`}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="mt-0.5 text-[11px] leading-tight truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
