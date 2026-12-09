// ERP user management, backed by Supabase Auth.
// Runs with the project's service role key (injected by Supabase), so the Worker never needs it.
// Every request must carry a signed-in user's access token; permissions are checked against erp_profiles.
import { createClient } from "npm:@supabase/supabase-js@2";

const MODULE_KEYS = [
  "masters",
  "inventory",
  "procurement",
  "receiving",
  "sales",
  "payment",
  "billing-tally",
  "debit-credit-notes",
  "report",
  "reminder-tasks",
  "private-cash-inventory",
  "user-management",
  "marketing-sales",
  "marketing-sales-admin",
] as const;

const APPROVAL_KEYS = [
  "purchaseIndentApproval",
  "vendorApproval",
  "grnStockIntakeApproval",
  "saleOrderDispatchApproval",
  "billingTallyPunchApproval",
  "debitCreditNoteApproval",
] as const;

type Perm = { view: boolean; create: boolean; edit: boolean; delete: boolean };
type PermMap = Record<string, Perm>;
type ApprovalMap = Record<string, boolean>;
type Action = "view" | "create" | "edit" | "delete";

type Profile = {
  id: string;
  user_id: string;
  full_name: string;
  role: string;
  status: "Active" | "Locked";
  permissions: PermMap;
  approvals: ApprovalMap;
  created_at: string;
  updated_at: string;
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// Supabase Auth needs an email; the ERP login ID is mapped to a private, never-mailed address.
export function emailForUserId(userId: string): string {
  return `${userId.trim().toLowerCase().replace(/@/g, ".at.")}@login.example.com`;
}

function emptyPerms(): { permissions: PermMap; approvals: ApprovalMap } {
  const permissions: PermMap = {};
  for (const k of MODULE_KEYS) {
    permissions[k] = { view: false, create: false, edit: false, delete: false };
  }
  const approvals: ApprovalMap = {};
  for (const k of APPROVAL_KEYS) approvals[k] = false;
  return { permissions, approvals };
}

function fullPerms() {
  const base = emptyPerms();
  for (const k of MODULE_KEYS) {
    base.permissions[k] = { view: true, create: true, edit: true, delete: true };
  }
  for (const k of APPROVAL_KEYS) base.approvals[k] = true;
  return base;
}

function roleDefaults(role: string) {
  const r = role.trim().toLowerCase();
  if (r === "admin") return fullPerms();
  const b = emptyPerms();
  const set = (k: string, view: boolean, create: boolean, edit: boolean) => {
    b.permissions[k] = { view, create, edit, delete: false };
  };
  if (r === "accounts") {
    set("masters", true, false, false);
    set("inventory", true, false, false);
    set("procurement", true, false, false);
    set("receiving", true, false, false);
    set("sales", true, false, false);
    set("payment", true, true, true);
    set("billing-tally", true, true, true);
    set("debit-credit-notes", true, true, true);
    set("report", true, false, false);
    set("reminder-tasks", true, true, true);
    b.approvals.billingTallyPunchApproval = true;
    b.approvals.debitCreditNoteApproval = true;
  } else if (r === "purchase") {
    set("masters", true, true, true);
    set("procurement", true, true, true);
    set("receiving", true, true, true);
    set("inventory", true, false, false);
    set("sales", true, false, false);
    set("report", true, false, false);
    set("reminder-tasks", true, true, true);
    b.approvals.purchaseIndentApproval = true;
  } else if (r === "warehouse") {
    set("masters", true, false, false);
    set("inventory", true, true, true);
    set("receiving", true, true, true);
    set("procurement", true, false, false);
    set("sales", true, false, true);
    set("reminder-tasks", true, true, true);
    b.approvals.grnStockIntakeApproval = true;
    b.approvals.saleOrderDispatchApproval = true;
  } else if (r === "sales" || r === "salesperson") {
    set("masters", true, true, false);
    set("sales", true, true, true);
    set("marketing-sales", true, true, true);
    set("inventory", true, false, false);
    set("payment", true, true, false);
    set("report", true, false, false);
    set("reminder-tasks", true, true, true);
    b.approvals.saleOrderDispatchApproval = true;
  } else {
    set("masters", true, false, false);
    set("inventory", true, false, false);
    set("procurement", true, false, false);
    set("receiving", true, false, false);
    set("sales", true, false, false);
    set("report", true, false, false);
    set("reminder-tasks", true, true, true);
  }
  return b;
}

function normalizePerms(raw: unknown): PermMap {
  const out = emptyPerms().permissions;
  if (!raw || typeof raw !== "object") return out;
  for (const k of MODULE_KEYS) {
    const e = (raw as Record<string, Partial<Perm> | undefined>)[k];
    if (e && typeof e === "object") {
      out[k] = {
        view: Boolean(e.view),
        create: Boolean(e.create),
        edit: Boolean(e.edit),
        delete: Boolean(e.delete),
      };
    }
  }
  return out;
}

function normalizeApprovals(raw: unknown): ApprovalMap {
  const out = emptyPerms().approvals;
  if (!raw || typeof raw !== "object") return out;
  for (const k of APPROVAL_KEYS) out[k] = Boolean((raw as Record<string, unknown>)[k]);
  return out;
}

function toPublic(p: Profile) {
  return {
    id: p.id,
    fullName: p.full_name,
    userId: p.user_id,
    role: p.role,
    status: p.status,
    permissions: normalizePerms(p.permissions),
    approvals: normalizeApprovals(p.approvals),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

function can(p: Profile, moduleKey: string, action: Action): boolean {
  if (p.status !== "Active") return false;
  const m = normalizePerms(p.permissions)[moduleKey];
  if (!m || !m.view) return false;
  return action === "view" ? true : Boolean(m[action]);
}

function isAdminProfile(p: Profile): boolean {
  const m = normalizePerms(p.permissions)["user-management"];
  return p.status === "Active" && Boolean(m?.view && m?.edit);
}

function validateInput(input: {
  fullName: string;
  userId: string;
  password?: string;
  requirePassword: boolean;
  role: string;
}): string | null {
  if (!input.fullName.trim()) return "Enter the user's full name.";
  if (input.fullName.trim().length > 100) return "Full name must be 100 characters or fewer.";
  if (!input.userId.trim()) return "Enter a User ID / Login ID.";
  if (!/^[a-zA-Z0-9._@-]{2,50}$/.test(input.userId.trim())) {
    return "User ID must be 2–50 characters (letters, numbers, ., _, -, @).";
  }
  if (!input.role.trim()) return "Select or enter a Role / Department.";
  if (input.requirePassword) {
    const pw = input.password ?? "";
    const err = validatePassword(pw);
    if (err) return err;
  }
  return null;
}

function validatePassword(pw: string): string | null {
  if (!pw.trim()) return "Enter a password.";
  if (pw.length < 4) return "Password must be at least 4 characters long.";
  if (pw.length > 128) return "Password is too long.";
  return null;
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function loadProfile(id: string): Promise<Profile | null> {
  const { data } = await admin.from("erp_profiles").select("*").eq("id", id).maybeSingle();
  return (data as Profile | null) ?? null;
}

async function listProfiles(): Promise<Profile[]> {
  const { data } = await admin
    .from("erp_profiles")
    .select("*")
    .order("created_at", { ascending: true });
  return (data as Profile[] | null) ?? [];
}

function otherActiveAdmins(all: Profile[], excludeId: string): number {
  return all.filter((p) => p.id !== excludeId && isAdminProfile(p)).length;
}

const LOCK_BAN = "876000h";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  try {
    const url = new URL(req.url);
    const idx = url.pathname.indexOf("/erp-users");
    const path =
      (idx >= 0 ? url.pathname.slice(idx + "/erp-users".length) : url.pathname).replace(
        /\/+$/,
        "",
      ) || "/";
    const method = req.method.toUpperCase();

    // Authenticate: a valid Supabase Auth session is required for everything.
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "Authentication required." }, 401);
    const { data: authData, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !authData.user) {
      return json({ error: "Session expired. Please sign in again." }, 401);
    }
    const caller = await loadProfile(authData.user.id);
    if (!caller) return json({ error: "User account no longer exists." }, 401);
    if (caller.status === "Locked") return json({ error: "Account Locked — Contact Admin" }, 403);

    if (path === "/me" && method === "GET") {
      return json({ user: toPublic(caller) });
    }

    if (path === "/users" && method === "GET") {
      if (!can(caller, "user-management", "view")) {
        // Marketing admin only needs a name list of active users.
        if (can(caller, "marketing-sales-admin", "view")) {
          const all = await listProfiles();
          return json({
            users: all.map((p) => ({
              id: p.id,
              fullName: p.full_name,
              userId: p.user_id,
              role: p.role,
              status: p.status,
            })),
          });
        }
        return json({ error: "Permission denied." }, 403);
      }
      return json({ users: (await listProfiles()).map(toPublic) });
    }

    if (path === "/users" && method === "POST") {
      if (!can(caller, "user-management", "create")) {
        return json({ error: "Permission denied to create users." }, 403);
      }
      const body = await readBody(req);
      if (!body) return json({ error: "Invalid request payload." }, 400);
      const fullName = String(body.fullName ?? "").trim();
      const userId = String(body.userId ?? "").trim();
      const password = String(body.password ?? "");
      const role = String(body.role ?? "Staff").trim() || "Staff";
      const status = body.status === "Locked" ? "Locked" : "Active";
      const bad = validateInput({ fullName, userId, password, requirePassword: true, role });
      if (bad) return json({ error: bad }, 400);

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: emailForUserId(userId),
        password,
        email_confirm: true,
        user_metadata: { user_id: userId },
        ...(status === "Locked" ? { ban_duration: LOCK_BAN } : {}),
      });
      if (createErr || !created.user) {
        const msg = createErr?.message ?? "";
        if (/already|registered|exists/i.test(msg)) {
          return json({ error: `User ID "${userId}" already exists.` }, 409);
        }
        return json({ error: msg || "Could not create user." }, 400);
      }

      const defaults = roleDefaults(role);
      const { data: row, error: insErr } = await admin
        .from("erp_profiles")
        .insert({
          id: created.user.id,
          user_id: userId,
          full_name: fullName,
          role,
          status,
          permissions: defaults.permissions,
          approvals: defaults.approvals,
        })
        .select("*")
        .single();
      if (insErr || !row) {
        await admin.auth.admin.deleteUser(created.user.id);
        if (insErr?.code === "23505") {
          return json({ error: `User ID "${userId}" already exists.` }, 409);
        }
        return json({ error: "Could not create user." }, 500);
      }
      return json({ user: toPublic(row as Profile) }, 201);
    }

    const resetMatch = path.match(/^\/users\/([^/]+)\/reset-password$/);
    if (resetMatch && method === "POST") {
      if (!can(caller, "user-management", "edit")) {
        return json({ error: "Permission denied to reset passwords." }, 403);
      }
      const targetId = decodeURIComponent(resetMatch[1]);
      const body = await readBody(req);
      const pw = String(body?.password ?? "");
      const bad = validatePassword(pw);
      if (bad) return json({ error: bad }, 400);
      const target = await loadProfile(targetId);
      if (!target) return json({ error: "User not found." }, 404);
      const { error } = await admin.auth.admin.updateUserById(targetId, { password: pw });
      if (error) return json({ error: error.message }, 400);
      return json({ user: toPublic(target) });
    }

    const permMatch = path.match(/^\/users\/([^/]+)\/permissions$/);
    if (permMatch && method === "PUT") {
      if (!can(caller, "user-management", "edit")) {
        return json({ error: "Permission denied to update permissions." }, 403);
      }
      const targetId = decodeURIComponent(permMatch[1]);
      const body = await readBody(req);
      if (!body) return json({ error: "Invalid permissions payload." }, 400);
      const all = await listProfiles();
      const target = all.find((p) => p.id === targetId);
      if (!target) return json({ error: "User not found." }, 404);

      const permissions = normalizePerms(body.permissions);
      const approvals = normalizeApprovals(body.approvals);
      const losing = !permissions["user-management"].view || !permissions["user-management"].edit;
      if (losing && isAdminProfile(target) && otherActiveAdmins(all, targetId) === 0) {
        return json(
          { error: "At least one active user must retain User Management view & edit access." },
          400,
        );
      }
      const { data: row, error } = await admin
        .from("erp_profiles")
        .update({ permissions, approvals, updated_at: new Date().toISOString() })
        .eq("id", targetId)
        .select("*")
        .single();
      if (error || !row) return json({ error: "Could not save permissions." }, 500);
      return json({ user: toPublic(row as Profile) });
    }

    const userMatch = path.match(/^\/users\/([^/]+)$/);
    if (userMatch && method === "PATCH") {
      if (!can(caller, "user-management", "edit")) {
        return json({ error: "Permission denied to edit users." }, 403);
      }
      const targetId = decodeURIComponent(userMatch[1]);
      const body = await readBody(req);
      if (!body) return json({ error: "Invalid request payload." }, 400);
      const all = await listProfiles();
      const current = all.find((p) => p.id === targetId);
      if (!current) return json({ error: "User not found." }, 404);

      const fullName =
        body.fullName !== undefined ? String(body.fullName).trim() : current.full_name;
      const userId = body.userId !== undefined ? String(body.userId).trim() : current.user_id;
      const role = body.role !== undefined ? String(body.role).trim() : current.role;
      const status: "Active" | "Locked" =
        body.status === "Locked" ? "Locked" : body.status === "Active" ? "Active" : current.status;
      const bad = validateInput({ fullName, userId, requirePassword: false, role });
      if (bad) return json({ error: bad }, 400);
      if (all.some((p) => p.id !== targetId && p.user_id.toLowerCase() === userId.toLowerCase())) {
        return json({ error: `User ID "${userId}" is already in use.` }, 409);
      }
      if (
        status === "Locked" &&
        isAdminProfile(current) &&
        otherActiveAdmins(all, targetId) === 0
      ) {
        return json({ error: "Cannot lock the only active administrator account." }, 400);
      }

      const authUpdate: Record<string, unknown> = {};
      if (userId.toLowerCase() !== current.user_id.toLowerCase()) {
        authUpdate.email = emailForUserId(userId);
        authUpdate.email_confirm = true;
        authUpdate.user_metadata = { user_id: userId };
      }
      if (status !== current.status) {
        authUpdate.ban_duration = status === "Locked" ? LOCK_BAN : "none";
      }
      if (Object.keys(authUpdate).length > 0) {
        const { error } = await admin.auth.admin.updateUserById(targetId, authUpdate);
        if (error) return json({ error: error.message }, 400);
      }
      const { data: row, error } = await admin
        .from("erp_profiles")
        .update({
          full_name: fullName,
          user_id: userId,
          role,
          status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetId)
        .select("*")
        .single();
      if (error || !row) return json({ error: "Could not update user." }, 500);
      return json({ user: toPublic(row as Profile) });
    }

    if (userMatch && method === "DELETE") {
      if (!can(caller, "user-management", "delete")) {
        return json({ error: "Permission denied to delete users." }, 403);
      }
      const targetId = decodeURIComponent(userMatch[1]);
      if (targetId === caller.id) {
        return json({ error: "You cannot delete your currently signed-in account." }, 400);
      }
      const all = await listProfiles();
      const target = all.find((p) => p.id === targetId);
      if (!target) return json({ error: "User not found." }, 404);
      if (isAdminProfile(target) && otherActiveAdmins(all, targetId) === 0) {
        return json({ error: "Cannot delete the only active administrator account." }, 400);
      }
      const { error } = await admin.auth.admin.deleteUser(targetId);
      if (error) return json({ error: error.message }, 400);
      return json({ deleted: true, id: targetId });
    }

    return json({ error: "Not found." }, 404);
  } catch (err) {
    console.error("[erp-users]", err);
    return json({ error: "Internal error." }, 500);
  }
});
