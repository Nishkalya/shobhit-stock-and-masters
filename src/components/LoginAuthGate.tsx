import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { AlertCircle, Eye, EyeOff, Lock, LogIn, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  canApproveWorkflow,
  canPerformModuleAction,
  canViewModule,
  type ApprovalWorkflowKey,
  type ErpModuleKey,
  type ErpUserPublic,
  type ModuleActionKey,
} from "@/utils/user-management";

export type UserAuthContextValue = {
  currentUser: ErpUserPublic | null;
  token: string | null;
  signOut: () => void;
  refreshCurrentUser: () => Promise<void>;
  canView: (moduleKey: ErpModuleKey) => boolean;
  canCreate: (moduleKey: ErpModuleKey) => boolean;
  canEdit: (moduleKey: ErpModuleKey) => boolean;
  canDelete: (moduleKey: ErpModuleKey) => boolean;
  canApprove: (approvalKey: ApprovalWorkflowKey) => boolean;
};

const defaultContext: UserAuthContextValue = {
  currentUser: null,
  token: null,
  signOut: () => {},
  refreshCurrentUser: async () => {},
  canView: () => true,
  canCreate: () => true,
  canEdit: () => true,
  canDelete: () => true,
  canApprove: () => true,
};

const UserAuthContext = createContext<UserAuthContextValue>(defaultContext);

export function useUserAuth(): UserAuthContextValue {
  return useContext(UserAuthContext);
}

export function LoginAuthGate({ children }: { children: ReactNode }) {
  // Keep auth token strictly in React memory (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<ErpUserPublic | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [hasUsers, setHasUsers] = useState<boolean>(true);

  // Login / First-run setup form state
  const [fullName, setFullName] = useState("");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLockedError, setIsLockedError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const checkBootstrapStatus = useCallback(async () => {
    setBootLoading(true);
    try {
      const res = await fetch("/api/users/status");
      if (res.ok) {
        const data = (await res.json()) as { hasUsers?: boolean };
        setHasUsers(Boolean(data.hasUsers));
      }
    } catch {
      // Keep default login form visible if status check briefly fails
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkBootstrapStatus();
  }, [checkBootstrapStatus]);

  const signOut = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
    setPassword("");
    setErrorMessage(null);
    setIsLockedError(false);
    setHasUsers(true);
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/users/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 403) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setToken(null);
        setCurrentUser(null);
        setErrorMessage(body.error || "Account Locked — Contact Admin");
        setIsLockedError(true);
        return;
      }
      if (!res.ok) {
        setToken(null);
        setCurrentUser(null);
        return;
      }
      const data = (await res.json()) as { user?: ErpUserPublic };
      if (data.user) {
        setCurrentUser(data.user);
      }
    } catch {
      // Keep current session active on transient network error
    }
  }, [token]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setIsLockedError(false);

    if (!userId.trim() || !password) {
      setErrorMessage("Enter both User ID and Password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/users/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: userId.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: ErpUserPublic;
        error?: string;
      };

      if (!res.ok) {
        const msg = data.error || "Unable to sign in.";
        setErrorMessage(msg);
        setIsLockedError(res.status === 403 || msg.toLowerCase().includes("locked"));
        return;
      }

      if (data.token && data.user) {
        setToken(data.token);
        setCurrentUser(data.user);
        setPassword("");
        toast.success(`Signed in as ${data.user.fullName}`);
      }
    } catch {
      setErrorMessage("Could not connect to login service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBootstrapSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setIsLockedError(false);

    if (!fullName.trim() || !userId.trim() || !password.trim()) {
      setErrorMessage("Enter Full Name, Admin User ID, and Password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/users/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          userId: userId.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: ErpUserPublic;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 409) {
          setHasUsers(true);
        }
        setErrorMessage(data.error || "Could not create initial admin account.");
        return;
      }

      if (data.token && data.user) {
        setHasUsers(true);
        setToken(data.token);
        setCurrentUser(data.user);
        setPassword("");
        toast.success(`Admin account created for ${data.user.fullName}`);
      }
    } catch {
      setErrorMessage("Could not connect to server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const contextValue = useMemo<UserAuthContextValue>(
    () => ({
      currentUser,
      token,
      signOut,
      refreshCurrentUser,
      canView: (moduleKey: ErpModuleKey) => canViewModule(currentUser, moduleKey),
      canCreate: (moduleKey: ErpModuleKey) =>
        canPerformModuleAction(currentUser, moduleKey, "create" as ModuleActionKey),
      canEdit: (moduleKey: ErpModuleKey) =>
        canPerformModuleAction(currentUser, moduleKey, "edit" as ModuleActionKey),
      canDelete: (moduleKey: ErpModuleKey) =>
        canPerformModuleAction(currentUser, moduleKey, "delete" as ModuleActionKey),
      canApprove: (approvalKey: ApprovalWorkflowKey) =>
        canApproveWorkflow(currentUser, approvalKey),
    }),
    [currentUser, token, signOut, refreshCurrentUser],
  );

  if (currentUser && token) {
    return <UserAuthContext.Provider value={contextValue}>{children}</UserAuthContext.Provider>;
  }

  return (
    <div className="min-h-screen w-full bg-background text-foreground flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3.5 border-b border-border pb-5">
          <div className="size-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
            <img
              src="/assets/aistudio/1796112331322_e32cb9ab.jpg"
              alt="Shobhit Sales Agencies logo"
              className="size-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-foreground">
              SHOBHIT SALES AGENCIES
            </p>
            <p className="text-xs text-muted-foreground">ERP Workspace Access</p>
          </div>
        </div>

        {bootLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Checking workspace access...
          </div>
        ) : !hasUsers ? (
          <form onSubmit={handleBootstrapSubmit} className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-foreground">
                <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                <h1 className="text-xl font-semibold">Set Up First Admin Account</h1>
              </div>
              <p className="text-xs text-muted-foreground">
                Create the first Admin User ID and simple password to open the ERP.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="setup-full-name"
                className="block text-xs font-semibold text-foreground"
              >
                Full Name
              </label>
              <Input
                id="setup-full-name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Shobhit Gupta"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-10 text-sm bg-background"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="setup-user-id"
                className="block text-xs font-semibold text-foreground"
              >
                Admin User ID / Login ID
              </label>
              <Input
                id="setup-user-id"
                type="text"
                autoComplete="username"
                placeholder="e.g. admin"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="h-10 text-sm font-mono bg-background"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="setup-password"
                className="block text-xs font-semibold text-foreground"
              >
                Password
              </label>
              <div className="relative">
                <Input
                  id="setup-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Enter simple password like 1234"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 pr-10 text-sm bg-background"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-10 w-full gap-2 text-sm font-semibold cursor-pointer"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              {submitting ? "Creating Admin..." : "Create Admin & Enter ERP"}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-foreground">Sign In to ERP</h1>
              <p className="text-xs text-muted-foreground">
                Enter your User ID and Password to continue.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
                  isLockedError
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {isLockedError ? (
                  <Lock className="size-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                ) : (
                  <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="login-user-id"
                className="block text-xs font-semibold text-foreground"
              >
                User ID
              </label>
              <Input
                id="login-user-id"
                type="text"
                autoComplete="username"
                placeholder="Enter your User ID"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="h-10 text-sm font-mono bg-background"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-foreground"
              >
                Password
              </label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 pr-10 text-sm bg-background"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-10 w-full gap-2 text-sm font-semibold cursor-pointer"
            >
              <LogIn className="size-4" aria-hidden="true" />
              {submitting ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
