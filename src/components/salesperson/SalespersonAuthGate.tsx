import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  claimInitialAdminPasswordFn,
  loginSalespersonAccountFn,
  loginSalespersonAdminFn,
} from "@/utils/salesperson-server-fns";
import type { SalespersonAuthSession, SalespersonBootstrapStatus } from "@/utils/salesperson-types";

export function SalespersonAuthGate({
  bootstrap,
  loadingBootstrap,
  activeTab = "dashboard",
  allowAdminLogin = false,
  onSignedIn,
  onBootstrapUpdated,
}: {
  bootstrap: SalespersonBootstrapStatus | null;
  loadingBootstrap: boolean;
  activeTab?: "dashboard" | "stock" | "invoices" | "payments" | undefined;
  allowAdminLogin?: boolean | undefined;
  onSignedIn: (session: SalespersonAuthSession) => void;
  onBootstrapUpdated: (next: SalespersonBootstrapStatus) => void;
}) {
  const [loginMode, setLoginMode] = useState<"salesperson" | "admin">(
    allowAdminLogin && bootstrap?.needsAdminSetup ? "admin" : "salesperson",
  );

  useEffect(() => {
    if (!allowAdminLogin && loginMode !== "salesperson") {
      setLoginMode("salesperson");
      setErrorMessage(null);
    }
  }, [allowAdminLogin, loginMode]);

  const effectiveLoginMode: "salesperson" | "admin" = allowAdminLogin ? loginMode : "salesperson";

  // Admin setup / sign-in state
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirmPassword, setAdminConfirmPassword] = useState("");
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Salesperson sign-in state
  const [loginId, setLoginId] = useState("");
  const [spPassword, setSpPassword] = useState("");
  const [showSpPassword, setShowSpPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const needsAdminSetup = Boolean(bootstrap?.needsAdminSetup);
  const activeTabLabel =
    activeTab === "stock"
      ? "Stock"
      : activeTab === "invoices"
        ? "Invoices"
        : activeTab === "payments"
          ? "Payments"
          : "Dashboard";

  async function handleAdminSetupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allowAdminLogin) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await claimInitialAdminPasswordFn({
        data: {
          password: adminPassword,
          confirmPassword: adminConfirmPassword,
        },
      });
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      onBootstrapUpdated(res.bootstrap);
      toast.success("Admin password configured and signed in.");
      onSignedIn(res.session);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save admin password.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allowAdminLogin) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await loginSalespersonAdminFn({
        data: { password: adminPassword },
      });
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      toast.success("Signed in as Admin.");
      onSignedIn(res.session);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Admin sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSalespersonLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await loginSalespersonAccountFn({
        data: {
          loginId,
          password: spPassword,
        },
      });
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      toast.success(`Welcome, ${res.session.displayName} (${res.session.salespersonCode}).`);
      onSignedIn(res.session);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Salesperson sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl py-2 space-y-6">
      <header className="border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl sm:text-3xl font-semibold leading-tight text-foreground">
            Salesperson Selling &amp; Invoice Management
          </h1>
          <span className="inline-flex items-center rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            Section: {activeTabLabel}
          </span>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-5 items-start">
        {/* Login Card */}
        <section
          aria-label="Salesperson Selling Sign In"
          className="lg:col-span-3 rounded-xl border border-border bg-card p-5 sm:p-6 shadow-2xs space-y-5"
        >
          {allowAdminLogin && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setLoginMode("salesperson");
                  setErrorMessage(null);
                }}
                aria-pressed={effectiveLoginMode === "salesperson"}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  effectiveLoginMode === "salesperson"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <UserCheck className="size-4 shrink-0" aria-hidden="true" />
                Salesperson Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode("admin");
                  setErrorMessage(null);
                }}
                aria-pressed={effectiveLoginMode === "admin"}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  effectiveLoginMode === "admin"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                {needsAdminSetup ? "Admin Setup" : "Admin Login"}
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {errorMessage}
            </div>
          )}

          {loadingBootstrap ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Checking authentication configuration...
            </div>
          ) : effectiveLoginMode === "admin" ? (
            needsAdminSetup ? (
              <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
                    First-Run Admin Setup
                  </p>
                  <p className="text-amber-900/90">
                    Set the initial Admin password for Salesperson Management. Once saved, this
                    setup form locks automatically.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-admin-setup-pass"
                    className="text-xs font-medium text-foreground"
                  >
                    Create Admin Password *
                  </label>
                  <div className="relative">
                    <Input
                      id="sp-admin-setup-pass"
                      type={showAdminPassword ? "text" : "password"}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="h-11 pr-11 bg-background"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      aria-label={showAdminPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowAdminPassword((v) => !v)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sp-admin-setup-confirm"
                    className="text-xs font-medium text-foreground"
                  >
                    Confirm Admin Password *
                  </label>
                  <Input
                    id="sp-admin-setup-confirm"
                    type={showAdminPassword ? "text" : "password"}
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="h-11 bg-background"
                    autoComplete="new-password"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 min-h-[44px] w-full font-semibold cursor-pointer"
                >
                  {submitting ? "Saving..." : "Save Admin Password & Sign In"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Admin Sign In</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Create salesperson logins, manage active/inactive access, and view reports.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sp-admin-pass" className="text-xs font-medium text-foreground">
                    Admin Password *
                  </label>
                  <div className="relative">
                    <Input
                      id="sp-admin-pass"
                      type={showAdminPassword ? "text" : "password"}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter Admin password"
                      className="h-11 pr-11 bg-background"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      aria-label={showAdminPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowAdminPassword((v) => !v)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 min-h-[44px] w-full font-semibold cursor-pointer"
                >
                  <Lock className="size-4" aria-hidden="true" />
                  {submitting ? "Signing in..." : "Sign In as Admin"}
                </Button>
              </form>
            )
          ) : (
            <form onSubmit={handleSalespersonLoginSubmit} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Salesperson Sign In</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Use the Login ID and Password created by Admin for your salesperson account.
                </p>
              </div>

              {needsAdminSetup && (
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                  {allowAdminLogin ? (
                    <>
                      No Admin account configured yet? Switch to{" "}
                      <button
                        type="button"
                        onClick={() => setLoginMode("admin")}
                        className="inline-flex min-h-[44px] items-center font-semibold text-primary underline underline-offset-2 cursor-pointer"
                      >
                        Admin Setup
                      </button>{" "}
                      first to create salesperson accounts.
                    </>
                  ) : (
                    "Salesperson portal accounts are not configured yet. Please contact your Administrator."
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="sp-login-id" className="text-xs font-medium text-foreground">
                  Login ID *
                </label>
                <Input
                  id="sp-login-id"
                  type="text"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. rahul01"
                  className="h-11 font-mono bg-background"
                  autoComplete="username"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sp-login-pass" className="text-xs font-medium text-foreground">
                  Password *
                </label>
                <div className="relative">
                  <Input
                    id="sp-login-pass"
                    type={showSpPassword ? "text" : "password"}
                    value={spPassword}
                    onChange={(e) => setSpPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-11 pr-11 bg-background"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showSpPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowSpPassword((v) => !v)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showSpPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="h-11 min-h-[44px] w-full font-semibold cursor-pointer"
              >
                <UserCheck className="size-4" aria-hidden="true" />
                {submitting ? "Verifying..." : "Sign In as Salesperson"}
              </Button>
            </form>
          )}
        </section>

        {/* Access & Isolation Summary */}
        <aside className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {allowAdminLogin ? "Account & Access Control" : "Salesperson Workspace"}
            </p>
            <h2 className="mt-1 text-base font-semibold text-foreground">
              {allowAdminLogin ? "Role-Isolated Workspace" : "Personal Field Portal"}
            </h2>
          </div>

          <ul className="space-y-2.5 text-xs text-muted-foreground">
            {allowAdminLogin && (
              <li className="flex items-start gap-2">
                <span className="mt-0.5 size-1.5 rounded-full bg-primary shrink-0" />
                <span>
                  <strong className="text-foreground">Admin:</strong> Create, edit, and activate or
                  deactivate 10+ salesperson accounts with individual passwords and audit tracking.
                </span>
              </li>
            )}
            <li className="flex items-start gap-2">
              <span className="mt-0.5 size-1.5 rounded-full bg-primary shrink-0" />
              <span>
                <strong className="text-foreground">Salesperson:</strong> Access only your own stock
                balance, selling invoices, collections, and dues.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 size-1.5 rounded-full bg-primary shrink-0" />
              <span>
                <strong className="text-foreground">Protected Access:</strong> Sign in with the
                Login ID and password assigned to your salesperson profile.
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
