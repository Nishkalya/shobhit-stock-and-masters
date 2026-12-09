import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  CheckCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Save,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  XCircle,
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
import { Switch } from "@/components/ui/switch";
import { erpUsersFetch } from "@/integrations/supabase/erp-users-api";
import { useUserAuth } from "./LoginAuthGate";
import {
  createEmptyPermissions,
  createFullPermissions,
  ERP_APPROVAL_DEFINITIONS,
  ERP_MODULE_DEFINITIONS,
  ERP_USER_ROLES,
  normalizeApprovals,
  normalizePermissions,
  type ApprovalWorkflowKey,
  type ErpModuleKey,
  type ErpUserPublic,
  type ModuleActionKey,
  type UserAccountStatus,
  type UserApprovalsMap,
  type UserPermissionsMap,
} from "@/utils/user-management";

type ActiveTab = "users" | "permissions";

export function UserManagementModule() {
  const { currentUser, token, refreshCurrentUser, canCreate, canEdit, canDelete } = useUserAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>("users");
  const [users, setUsers] = useState<ErpUserPublic[]>([]);
  const [loading, setLoading] = useState(true);

  // Tab 1: Create User Form State
  const [fullName, setFullName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [role, setRole] = useState<string>("Staff");
  const [accountLocked, setAccountLocked] = useState(false);
  const [creating, setCreating] = useState(false);

  // Quick Action Dialogs
  const [editingUser, setEditingUser] = useState<ErpUserPublic | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editLoginId, setEditLoginId] = useState("");
  const [editRole, setEditRole] = useState("Staff");
  const [editLocked, setEditLocked] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [resetTarget, setResetTarget] = useState<ErpUserPublic | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ErpUserPublic | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Tab 2: Permissions & Approvals State
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [draftPermissions, setDraftPermissions] = useState<UserPermissionsMap>(
    () => createEmptyPermissions().permissions,
  );
  const [draftApprovals, setDraftApprovals] = useState<UserApprovalsMap>(
    () => createEmptyPermissions().approvals,
  );
  const [savingPermissions, setSavingPermissions] = useState(false);

  const canCreateUsers = canCreate("user-management");
  const canEditUsers = canEdit("user-management");
  const canDeleteUsers = canDelete("user-management");

  const fetchUsers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await erpUsersFetch("/users", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        users?: ErpUserPublic[];
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not load users.");
        return;
      }
      const list = data.users ?? [];
      setUsers(list);
      setSelectedUserId((prev) => {
        if (prev && list.some((u) => u.id === prev)) return prev;
        return list[0]?.id ?? "";
      });
    } catch {
      toast.error("Failed to fetch user directory.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? null,
    [users, selectedUserId],
  );

  useEffect(() => {
    if (!selectedUser) return;
    setDraftPermissions(normalizePermissions(selectedUser.permissions));
    setDraftApprovals(normalizeApprovals(selectedUser.approvals));
  }, [selectedUser]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    if (!token || !canCreateUsers) return;

    setCreating(true);
    try {
      const res = await erpUsersFetch("/users", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          userId: loginId.trim(),
          password,
          role,
          status: (accountLocked ? "Locked" : "Active") as UserAccountStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: ErpUserPublic;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not create user.");
        return;
      }
      if (data.user) {
        setUsers((prev) => [...prev, data.user!]);
        setSelectedUserId(data.user.id);
        setFullName("");
        setLoginId("");
        setPassword("");
        setRole("Staff");
        setAccountLocked(false);
        toast.success(`User "${data.user.fullName}" created.`);
      }
    } catch {
      toast.error("Network error while creating user.");
    } finally {
      setCreating(false);
    }
  }

  function openEditDialog(user: ErpUserPublic) {
    setEditingUser(user);
    setEditFullName(user.fullName);
    setEditLoginId(user.userId);
    setEditRole(user.role);
    setEditLocked(user.status === "Locked");
  }

  async function handleSaveEditUser(e: FormEvent) {
    e.preventDefault();
    if (!token || !editingUser || !canEditUsers) return;
    setSavingEdit(true);
    try {
      const res = await erpUsersFetch(`/users/${encodeURIComponent(editingUser.id)}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: editFullName.trim(),
          userId: editLoginId.trim(),
          role: editRole,
          status: editLocked ? "Locked" : "Active",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: ErpUserPublic;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not update user.");
        return;
      }
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
        if (currentUser?.id === data.user.id) {
          await refreshCurrentUser();
        }
        setEditingUser(null);
        toast.success(`Updated ${data.user.fullName}.`);
      }
    } catch {
      toast.error("Network error while updating user.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleLock(user: ErpUserPublic) {
    if (!token || !canEditUsers) return;
    const nextStatus: UserAccountStatus = user.status === "Locked" ? "Active" : "Locked";
    try {
      const res = await erpUsersFetch(`/users/${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: ErpUserPublic;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not update lock status.");
        return;
      }
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
        toast.success(
          nextStatus === "Locked"
            ? `${data.user.fullName} is now Locked.`
            : `${data.user.fullName} is now Active.`,
        );
      }
    } catch {
      toast.error("Network error while changing account lock.");
    }
  }

  async function handleResetPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token || !resetTarget || !canEditUsers) return;
    if (!resetPasswordInput.trim()) {
      toast.error("Enter a new password.");
      return;
    }
    setResettingPassword(true);
    try {
      const res = await erpUsersFetch(`/users/${encodeURIComponent(resetTarget.id)}/reset-password`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: resetPasswordInput }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Could not reset password.");
        return;
      }
      toast.success(`Password updated for ${resetTarget.fullName}.`);
      setResetTarget(null);
      setResetPasswordInput("");
      setShowResetPassword(false);
    } catch {
      toast.error("Network error while resetting password.");
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleConfirmDelete() {
    if (!token || !deleteTarget || !canDeleteUsers) return;
    setDeleting(true);
    try {
      const res = await erpUsersFetch(`/users/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Could not delete user.");
        return;
      }
      setUsers((prev) => {
        const next = prev.filter((u) => u.id !== deleteTarget.id);
        if (selectedUserId === deleteTarget.id) {
          setSelectedUserId(next[0]?.id ?? "");
        }
        return next;
      });
      toast.success(`Deleted user "${deleteTarget.fullName}".`);
      setDeleteTarget(null);
    } catch {
      toast.error("Network error while deleting user.");
    } finally {
      setDeleting(false);
    }
  }

  function handleModulePermissionToggle(
    moduleKey: ErpModuleKey,
    action: ModuleActionKey,
    checked: boolean,
  ) {
    setDraftPermissions((prev) => {
      const current = prev[moduleKey];
      if (action === "view" && !checked) {
        return {
          ...prev,
          [moduleKey]: { view: false, create: false, edit: false, delete: false },
        };
      }
      return {
        ...prev,
        [moduleKey]: {
          ...current,
          [action]: checked,
          view: checked ? true : current.view,
        },
      };
    });
  }

  function handleApprovalToggle(approvalKey: ApprovalWorkflowKey, checked: boolean) {
    setDraftApprovals((prev) => ({
      ...prev,
      [approvalKey]: checked,
    }));
  }

  function handleGrantAll() {
    const full = createFullPermissions();
    setDraftPermissions(full.permissions);
    setDraftApprovals(full.approvals);
  }

  function handleRevokeAll() {
    const empty = createEmptyPermissions();
    setDraftPermissions(empty.permissions);
    setDraftApprovals(empty.approvals);
  }

  async function handleSavePermissions() {
    if (!token || !selectedUser || !canEditUsers) return;
    setSavingPermissions(true);
    try {
      const res = await erpUsersFetch(`/users/${encodeURIComponent(selectedUser.id)}/permissions`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          permissions: draftPermissions,
          approvals: draftApprovals,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: ErpUserPublic;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not save permissions.");
        return;
      }
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
        if (currentUser?.id === data.user.id) {
          await refreshCurrentUser();
        }
        toast.success(`Permissions saved for ${data.user.fullName}.`);
      }
    } catch {
      toast.error("Network error while saving permissions.");
    } finally {
      setSavingPermissions(false);
    }
  }

  const activeCount = users.filter((u) => u.status === "Active").length;
  const lockedCount = users.filter((u) => u.status === "Locked").length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-foreground tracking-tight">
            User Management
          </h1>
          <p className="mt-1 text-xs text-muted-foreground font-mono tabular-nums">
            {users.length} total · {activeCount} active · {lockedCount} locked
          </p>
        </div>

        {/* Two Main Tabs */}
        <div
          role="tablist"
          aria-label="User management sections"
          className="flex items-center gap-1 rounded-lg bg-muted p-1 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "users"}
            onClick={() => setActiveTab("users")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === "users"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="size-3.5" aria-hidden="true" />
            Users (Create &amp; List)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "permissions"}
            onClick={() => setActiveTab("permissions")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === "permissions"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Permissions &amp; Approvals
          </button>
        </div>
      </header>

      {/* TAB 1: USERS (CREATE & LIST) */}
      {activeTab === "users" && (
        <div className="space-y-6">
          {/* Create User Form */}
          {canCreateUsers && (
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <UserPlus className="size-4 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-foreground">Create New User</h2>
              </div>

              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="um-full-name"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Full Name
                    </label>
                    <Input
                      id="um-full-name"
                      type="text"
                      placeholder="e.g. Ravi Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-10 text-xs bg-background"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="um-login-id"
                      className="block text-xs font-semibold text-foreground"
                    >
                      User ID / Login ID
                    </label>
                    <Input
                      id="um-login-id"
                      type="text"
                      placeholder="e.g. ravi"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      className="h-10 text-xs font-mono bg-background"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="um-password"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Input
                        id="um-password"
                        type={showCreatePassword ? "text" : "password"}
                        placeholder="Enter simple password like 1234"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-10 pr-9 text-xs bg-background"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePassword((prev) => !prev)}
                        aria-label={showCreatePassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {showCreatePassword ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="um-role"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Role / Department
                    </label>
                    <Select value={role} onValueChange={setRole}>
                      <SelectTrigger
                        id="um-role"
                        aria-label="Role or Department"
                        className="h-10 w-full text-xs bg-background"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ERP_USER_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                  <div className="flex items-center gap-3">
                    <Switch
                      id="um-create-lock"
                      checked={!accountLocked}
                      onCheckedChange={(checked) => setAccountLocked(!checked)}
                      aria-label="Account active status"
                    />
                    <label htmlFor="um-create-lock" className="text-xs font-medium text-foreground">
                      Account Status:{" "}
                      <span
                        className={
                          accountLocked
                            ? "font-semibold text-red-700"
                            : "font-semibold text-emerald-700"
                        }
                      >
                        {accountLocked ? "Locked" : "Active"}
                      </span>
                    </label>
                  </div>

                  <Button
                    type="submit"
                    disabled={creating}
                    className="h-10 px-5 gap-2 text-xs font-semibold cursor-pointer"
                  >
                    <UserPlus className="size-4" aria-hidden="true" />
                    {creating ? "Creating..." : "Create User"}
                  </Button>
                </div>
              </form>
            </section>
          )}

          {/* User List Table */}
          <section className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border bg-muted/20 px-5 py-3.5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">All ERP Users</h2>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {users.length} accounts
              </span>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Loading users...
              </div>
            ) : (
              <>
                {/* Desktop Fixed-Width Table (lg+) */}
                <div className="hidden lg:block w-full">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[22%]" />
                      <col className="w-[16%]" />
                      <col className="w-[14%]" />
                      <col className="w-[13%]" />
                      <col className="w-[35%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="py-3 pl-5 pr-2">Name</th>
                        <th className="py-3 px-2">User ID</th>
                        <th className="py-3 px-2">Role</th>
                        <th className="py-3 px-2 text-center">Status</th>
                        <th className="py-3 pl-2 pr-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {users.map((user) => {
                        const isSelf = currentUser?.id === user.id;
                        const isLocked = user.status === "Locked";
                        return (
                          <tr key={user.id} className="hover:bg-muted/20">
                            <td className="py-3.5 pl-5 pr-2 align-middle overflow-hidden">
                              <p className="font-semibold text-foreground break-words">
                                {user.fullName}
                                {isSelf && (
                                  <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                    (You)
                                  </span>
                                )}
                              </p>
                            </td>
                            <td className="py-3.5 px-2 align-middle font-mono text-foreground break-all">
                              {user.userId}
                            </td>
                            <td className="py-3.5 px-2 align-middle text-foreground break-words">
                              {user.role}
                            </td>
                            <td className="py-3.5 px-2 align-middle text-center">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                  isLocked
                                    ? "border-red-200 bg-red-50 text-red-700"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                }`}
                              >
                                {isLocked ? "Locked" : "Active"}
                              </span>
                            </td>
                            <td className="py-3.5 pl-2 pr-5 align-middle text-right">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {canEditUsers && (
                                  <>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => openEditDialog(user)}
                                      className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                                    >
                                      <Pencil className="size-3" aria-hidden="true" />
                                      Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleToggleLock(user)}
                                      className={`h-8 gap-1 px-2.5 text-xs cursor-pointer ${
                                        isLocked
                                          ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                          : "border-amber-300 text-amber-800 hover:bg-amber-50"
                                      }`}
                                    >
                                      {isLocked ? (
                                        <>
                                          <Unlock className="size-3" aria-hidden="true" />
                                          Unlock
                                        </>
                                      ) : (
                                        <>
                                          <Lock className="size-3" aria-hidden="true" />
                                          Lock
                                        </>
                                      )}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        setResetTarget(user);
                                        setResetPasswordInput("");
                                        setShowResetPassword(false);
                                      }}
                                      className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                                    >
                                      <KeyRound className="size-3" aria-hidden="true" />
                                      Reset Password
                                    </Button>
                                  </>
                                )}
                                {canDeleteUsers && !isSelf && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Delete ${user.fullName}`}
                                    onClick={() => setDeleteTarget(user)}
                                    className="h-8 gap-1 px-2 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {users.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-10 text-center text-xs text-muted-foreground"
                          >
                            No users created yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & Tablet Stacked Cards (< 1024px) */}
                <div className="lg:hidden divide-y divide-border">
                  {users.map((user) => {
                    const isSelf = currentUser?.id === user.id;
                    const isLocked = user.status === "Locked";
                    return (
                      <div key={user.id} className="p-4 space-y-3 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-foreground break-words">
                              {user.fullName}
                              {isSelf && (
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                  (You)
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                              {user.userId} · {user.role}
                            </p>
                          </div>
                          <span
                            className={`inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              isLocked
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-emerald-200 bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            {isLocked ? "Locked" : "Active"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                          {canEditUsers && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEditDialog(user)}
                                className="h-9 gap-1.5 px-3 text-xs cursor-pointer"
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleToggleLock(user)}
                                className="h-9 gap-1.5 px-3 text-xs cursor-pointer"
                              >
                                {isLocked ? (
                                  <>
                                    <Unlock className="size-3.5" aria-hidden="true" />
                                    Unlock
                                  </>
                                ) : (
                                  <>
                                    <Lock className="size-3.5" aria-hidden="true" />
                                    Lock
                                  </>
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setResetTarget(user);
                                  setResetPasswordInput("");
                                  setShowResetPassword(false);
                                }}
                                className="h-9 gap-1.5 px-3 text-xs cursor-pointer"
                              >
                                <KeyRound className="size-3.5" aria-hidden="true" />
                                Reset Password
                              </Button>
                            </>
                          )}
                          {canDeleteUsers && !isSelf && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(user)}
                              className="h-9 gap-1.5 px-3 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: PERMISSIONS & APPROVALS */}
      {activeTab === "permissions" && (
        <div className="space-y-6">
          {/* Top Bar: Select User + Grant All / Revoke All */}
          <section className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="space-y-1.5 w-full md:max-w-sm">
              <label
                htmlFor="um-select-user"
                className="block text-xs font-semibold text-foreground"
              >
                Select User
              </label>
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger
                  id="um-select-user"
                  aria-label="Select User"
                  className="h-10 w-full text-xs bg-background"
                >
                  <SelectValue placeholder="Choose a user to configure" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} ({u.userId}) — {u.role}
                      {u.status === "Locked" ? " [Locked]" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {canEditUsers && selectedUser && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGrantAll}
                  className="h-9 gap-1.5 px-3.5 text-xs font-semibold border-emerald-300 text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                >
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  Grant All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRevokeAll}
                  className="h-9 gap-1.5 px-3.5 text-xs font-semibold border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Revoke All
                </Button>
              </div>
            )}
          </section>

          {selectedUser && (
            <>
              {/* Section A: Module Permissions */}
              <section className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/20 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-foreground">
                    Section A — Module Permissions
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Turn switches ON or OFF to control what {selectedUser.fullName} can see and do
                    in each ERP module.
                  </p>
                </div>

                {/* Desktop Table (md+) */}
                <div className="hidden md:block w-full">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[44%]" />
                      <col className="w-[14%]" />
                      <col className="w-[14%]" />
                      <col className="w-[14%]" />
                      <col className="w-[14%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="py-3 pl-5 pr-2">ERP Module</th>
                        <th className="py-3 px-2 text-center">View</th>
                        <th className="py-3 px-2 text-center">Create</th>
                        <th className="py-3 px-2 text-center">Edit</th>
                        <th className="py-3 pl-2 pr-5 text-center">Delete</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {ERP_MODULE_DEFINITIONS.map((mod) => {
                        const perm = draftPermissions[mod.key];
                        return (
                          <tr key={mod.key} className="hover:bg-muted/20">
                            <td className="py-3 pl-5 pr-2 align-middle">
                              <p className="font-semibold text-foreground">{mod.label}</p>
                              <p className="text-[11px] text-muted-foreground">{mod.scope}</p>
                            </td>
                            {(["view", "create", "edit", "delete"] as const).map((action) => (
                              <td key={action} className="py-3 px-2 align-middle text-center">
                                <div className="inline-flex items-center justify-center">
                                  <Switch
                                    checked={perm[action]}
                                    disabled={!canEditUsers}
                                    aria-label={`${mod.label} ${action}`}
                                    onCheckedChange={(checked) =>
                                      handleModulePermissionToggle(mod.key, action, checked)
                                    }
                                  />
                                </div>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Permission Cards (< md) */}
                <div className="md:hidden divide-y divide-border">
                  {ERP_MODULE_DEFINITIONS.map((mod) => {
                    const perm = draftPermissions[mod.key];
                    return (
                      <div key={mod.key} className="p-4 space-y-3">
                        <div>
                          <p className="text-sm font-semibold text-foreground">{mod.label}</p>
                          <p className="text-xs text-muted-foreground">{mod.scope}</p>
                        </div>
                        <div className="grid grid-cols-2 gap-3 pt-1">
                          {(["view", "create", "edit", "delete"] as const).map((action) => (
                            <label
                              key={action}
                              className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs font-medium capitalize text-foreground"
                            >
                              <span>{action}</span>
                              <Switch
                                checked={perm[action]}
                                disabled={!canEditUsers}
                                aria-label={`${mod.label} ${action}`}
                                onCheckedChange={(checked) =>
                                  handleModulePermissionToggle(mod.key, action, checked)
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Section B: Approval Access */}
              <section className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/20 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-foreground">
                    Section B — Approval Access
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Control which ERP approval actions {selectedUser.fullName} is allowed to
                    authorize.
                  </p>
                </div>

                <div className="divide-y divide-border">
                  {ERP_APPROVAL_DEFINITIONS.map((item) => {
                    const allowed = draftApprovals[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-muted/20"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{item.label}</p>
                          <p className="text-xs text-muted-foreground">{item.scope}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-xs font-semibold ${
                              allowed ? "text-emerald-700" : "text-muted-foreground"
                            }`}
                          >
                            {allowed ? "Allowed" : "Not Allowed"}
                          </span>
                          <Switch
                            checked={allowed}
                            disabled={!canEditUsers}
                            aria-label={`${item.label} Can Approve`}
                            onCheckedChange={(checked) => handleApprovalToggle(item.key, checked)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Prominent Save Permissions Action */}
              {canEditUsers && (
                <div className="flex items-center justify-end gap-3 pt-1">
                  <Button
                    type="button"
                    disabled={savingPermissions}
                    onClick={handleSavePermissions}
                    className="h-11 px-6 gap-2 text-sm font-semibold cursor-pointer"
                  >
                    <Save className="size-4" aria-hidden="true" />
                    {savingPermissions ? "Saving Permissions..." : "Save Permissions"}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* EDIT USER DIALOG */}
      <Dialog
        open={Boolean(editingUser)}
        onOpenChange={(open) => {
          if (!open) setEditingUser(null);
        }}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEditUser} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-um-name" className="block text-xs font-semibold text-foreground">
                Full Name
              </label>
              <Input
                id="edit-um-name"
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="h-10 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-um-id" className="block text-xs font-semibold text-foreground">
                User ID / Login ID
              </label>
              <Input
                id="edit-um-id"
                value={editLoginId}
                onChange={(e) => setEditLoginId(e.target.value)}
                className="h-10 text-xs font-mono"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-um-role" className="block text-xs font-semibold text-foreground">
                Role / Department
              </label>
              <Select value={editRole} onValueChange={setEditRole}>
                <SelectTrigger id="edit-um-role" className="h-10 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ERP_USER_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
              <span className="text-xs font-medium text-foreground">
                Account Status: <strong>{editLocked ? "Locked" : "Active"}</strong>
              </span>
              <Switch
                checked={!editLocked}
                onCheckedChange={(checked) => setEditLocked(!checked)}
                aria-label="Edit user active status"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingUser(null)}
                className="h-9 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="h-9 gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Check className="size-3.5" aria-hidden="true" />
                {savingEdit ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* RESET PASSWORD DIALOG */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Reset Password — {resetTarget?.fullName}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reset-um-password"
                className="block text-xs font-semibold text-foreground"
              >
                New Password
              </label>
              <div className="relative">
                <Input
                  id="reset-um-password"
                  type={showResetPassword ? "text" : "password"}
                  placeholder="Enter simple password like 1234"
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  className="h-10 pr-10 text-xs"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((prev) => !prev)}
                  aria-label={showResetPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showResetPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetTarget(null)}
                className="h-9 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={resettingPassword}
                className="h-9 text-xs font-semibold cursor-pointer"
              >
                {resettingPassword ? "Updating..." : "Update Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DELETE USER CONFIRMATION DIALOG */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete User Account?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Remove <strong className="text-foreground">{deleteTarget?.fullName}</strong> (
            <span className="font-mono">{deleteTarget?.userId}</span>) from the ERP. This user will
            no longer be able to sign in.
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="h-9 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="h-9 text-xs font-semibold cursor-pointer"
            >
              {deleting ? "Deleting..." : "Delete User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
