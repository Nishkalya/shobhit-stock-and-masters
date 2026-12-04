import { useState } from "react";
import { Toaster } from "sonner";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Receipt,
  BarChart3,
  Users,
} from "lucide-react";
import { SalespersonSellingModule } from "./components/SalespersonSellingModule";

export default function App() {
  const [activeTab, setActiveTab] = useState<
    "dashboard" | "inventory" | "sales" | "purchase" | "bills" | "reports" | "salesperson"
  >("salesperson");

  const [inventoryItems] = useState([
    {
      id: "inv-1",
      code: "ITM-01",
      name: "Premium Widget A",
      onHand: 500,
      reorderAt: 50,
      location: "Warehouse A",
      uom: "PCS",
      rate: 250,
    },
    {
      id: "inv-2",
      code: "ITM-02",
      name: "Standard Widget B",
      onHand: 350,
      reorderAt: 40,
      location: "Warehouse A",
      uom: "PCS",
      rate: 180,
    },
    {
      id: "inv-3",
      code: "ITM-03",
      name: "Heavy Duty Bracket",
      onHand: 200,
      reorderAt: 25,
      location: "Warehouse B",
      uom: "PCS",
      rate: 450,
    },
    {
      id: "inv-4",
      code: "ITM-04",
      name: "Industrial Fastener",
      onHand: 1200,
      reorderAt: 200,
      location: "Warehouse B",
      uom: "BOX",
      rate: 90,
    },
  ]);

  return (
    <div className="flex h-screen bg-slate-100 text-slate-900 overflow-hidden font-sans">
      <Toaster position="top-right" richColors />

      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <h1 className="text-base font-bold text-white tracking-wide">SHOBHIT SALES AGENCIES</h1>
          <p className="text-[11px] text-slate-400 mt-0.5">Enterprise Resource Planning</p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setActiveTab("dashboard")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "dashboard"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <LayoutDashboard className="size-4" /> Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("inventory")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "inventory"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <Package className="size-4" /> Inventory & Stock
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("sales")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "sales"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <ShoppingCart className="size-4" /> Sales Orders
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("purchase")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "purchase"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <Truck className="size-4" /> Purchase & Receiving
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("bills")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "bills"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <Receipt className="size-4" /> Vendor Bills & Payments
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("reports")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "reports"
                ? "bg-indigo-600 text-white"
                : "hover:bg-slate-800 text-slate-300"
            }`}
          >
            <BarChart3 className="size-4" /> Reports
          </button>

          <div className="pt-4 pb-2">
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Modules
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("salesperson")}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === "salesperson"
                ? "bg-emerald-600 text-white"
                : "hover:bg-slate-800 text-emerald-400"
            }`}
          >
            <Users className="size-4" /> Salesperson Selling
          </button>
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-500">
          Shobhit Sales ERP v2.4
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col overflow-y-auto bg-slate-50">
        <header className="h-16 border-b border-slate-200 bg-white px-8 flex items-center justify-between shadow-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 text-lg">Shobhit Sales Agencies</span>
            <span className="text-slate-400">/</span>
            <span className="text-sm font-medium text-slate-600 capitalize">
              {activeTab === "salesperson" ? "Salesperson Selling Module" : activeTab}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
              Active Channel
            </span>
          </div>
        </header>

        <div className="p-8 flex-1">
          {activeTab === "salesperson" ? (
            <SalespersonSellingModule inventoryItems={inventoryItems} />
          ) : (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-xl font-bold text-slate-900 capitalize">
                  {activeTab} Management
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Existing ERP module overview. Switch to{" "}
                  <strong className="text-emerald-700">Salesperson Selling</strong> in the sidebar
                  to manage salespersons, stock transfers, selling invoices, and payment
                  collections.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {inventoryItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <p className="font-mono text-xs font-semibold text-indigo-600">{item.code}</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{item.name}</p>
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                      <span>
                        On Hand:{" "}
                        <strong className="text-slate-900 font-mono">
                          {item.onHand} {item.uom}
                        </strong>
                      </span>
                      <span className="font-mono">₹{item.rate}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
