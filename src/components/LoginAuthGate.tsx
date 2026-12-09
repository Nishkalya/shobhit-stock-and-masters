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
import { AlertCircle, Eye, EyeOff, Lock, LogIn } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { emailForUserId, erpUsersFetch } from "@/integrations/supabase/erp-users-api";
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

type ProfileResult =
  | { ok: true; user: ErpUserPublic }
  | { ok: false; locked: boolean; message: string };

async function fetchProfile(accessToken: string): Promise<ProfileResult> {
  try {
    const res = await erpUsersFetch("/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const body = (await res.json().catch(() => ({}))) as { user?: ErpUserPublic; error?: string };
    if (res.ok && body.user) return { ok: true, user: body.user };
    return {
      ok: false,
      locked: res.status === 403,
      message: body.error || "Unable to load your account.",
    };
  } catch {
    return { ok: false, locked: false, message: "Could not connect to login service." };
  }
}

export function LoginAuthGate({ children }: { children: ReactNode }) {
  // The session itself is managed by Supabase Auth; `token` mirrors the current access token.
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<ErpUserPublic | null>(null);
  const [booting, setBooting] = useState(true);

  // Login form state
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLockedError, setIsLockedError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const clearSession = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
  }, []);

  const signOut = useCallback(() => {
    clearSession();
    setUserId("");
    setPassword("");
    setErrorMessage(null);
    setIsLockedError(false);
    void supabase.auth.signOut();
  }, [clearSession]);

  // Restore an existing session on load and keep the token fresh.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!session) return;
        const profile = await fetchProfile(session.access_token);
        if (cancelled) return;
        if (profile.ok) {
          setToken(session.access_token);
          setCurrentUser(profile.user);
        } else {
          void supabase.auth.signOut();
          if (profile.locked) {
            setErrorMessage(profile.message);
            setIsLockedError(true);
          }
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Synchronous state updates only: calling Supabase from here can deadlock.
      if (event === "SIGNED_OUT") {
        setToken(null);
        setCurrentUser(null);
      } else if (event === "TOKEN_REFRESHED" && session) {
        setToken(session.access_token);
      }
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    if (!token) return;
    const profile = await fetchProfile(token);
    if (profile.ok) {
      setCurrentUser(profile.user);
    } else if (profile.locked) {
      clearSession();
      setErrorMessage(profile.message);
      setIsLockedError(true);
      void supabase.auth.signOut();
    }
    // Keep the current session on transient network errors.
  }, [token, clearSession]);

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
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailForUserId(userId),
        password,
      });
      if (error || !data.session) {
        const msg = error?.message?.toLowerCase() ?? "";
        if (msg.includes("banned")) {
          setErrorMessage("Account Locked — Contact Admin");
          setIsLockedError(true);
        } else if (error?.status === 429 || msg.includes("rate limit")) {
          setErrorMessage("Too many attempts. Please wait a few minutes and try again.");
        } else {
          setErrorMessage("Invalid User ID or Password.");
        }
        return;
      }

      const profile = await fetchProfile(data.session.access_token);
      if (!profile.ok) {
        void supabase.auth.signOut();
        setErrorMessage(profile.message);
        setIsLockedError(profile.locked);
        return;
      }

      setToken(data.session.access_token);
      setCurrentUser(profile.user);
      setPassword("");
      toast.success(`Signed in as ${profile.user.fullName}`);
    } catch {
      setErrorMessage("Could not connect to login service. Please try again.");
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

  if (booting) {
    return <div className="min-h-screen w-full bg-background" aria-busy="true" />;
  }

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
            <label htmlFor="login-user-id" className="block text-xs font-semibold text-foreground">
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
            <label htmlFor="login-password" className="block text-xs font-semibold text-foreground">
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
      </div>
    </div>
  );
}
