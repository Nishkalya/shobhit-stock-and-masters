import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  canPerformModuleAction,
  createFullPermissions,
  createRoleDefaultPermissions,
  normalizeApprovals,
  normalizePermissions,
  validateUserFormInput,
  type ApprovalWorkflowKey,
  type ErpModuleKey,
  type ErpUserPublic,
  type ModulePermissionSet,
  type UserAccountStatus,
  type UserApprovalsMap,
  type UserPermissionsMap,
} from "../utils/user-management";

type StoredUserRecord = ErpUserPublic & {
  passwordHash: string;
  passwordSalt: string;
};

type PersistedUsersFile = {
  version: 1;
  users: StoredUserRecord[];
};

const DATA_DIR = path.resolve(process.cwd(), ".data");
const USERS_FILE = path.resolve(DATA_DIR, "erp-users.json");

// Ephemeral fallback secret per process when ERP_SESSION_SECRET is not set in env
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function getSessionSecret(): string {
  const envSecret = process.env["ERP_SESSION_SECRET"]?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : FALLBACK_SESSION_SECRET;
}

function getEnvAdminPasscode(): string {
  return process.env["ERP_ADMIN_PASSCODE"]?.trim() ?? "";
}

function assertSafeStorePath(targetPath: string) {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error("Invalid storage path");
  }
}

export function hashPasswordScrypt(
  password: string,
  existingSalt?: string,
): {
  salt: string;
  hash: string;
} {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}

export function verifyPasswordScrypt(
  password: string,
  salt: string,
  expectedHash: string,
): boolean {
  if (!salt || !expectedHash) return false;
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, "hex");
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64").toString("utf8");
}

export function signSessionToken(userIdRecordId: string): string {
  const payload = JSON.stringify({
    sub: userIdRecordId,
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  });
  const encoded = toBase64Url(payload);
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest();
  return `${encoded}.${toBase64Url(sig)}`;
}

export function verifySessionToken(token: string): { sub: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sigPart] = parts;
  if (!encoded || !sigPart) return null;

  const expectedSig = toBase64Url(
    crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest(),
  );
  const a = Buffer.from(sigPart);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as { sub?: unknown; exp?: unknown };
    if (typeof parsed.sub !== "string" || typeof parsed.exp !== "number") return null;
    if (Date.now() > parsed.exp) return null;
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

function sanitizeUser(record: StoredUserRecord): ErpUserPublic {
  return {
    id: record.id,
    fullName: record.fullName,
    userId: record.userId,
    role: record.role,
    status: record.status,
    permissions: normalizePermissions(record.permissions),
    approvals: normalizeApprovals(record.approvals, record.role),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

let cachedUsers: StoredUserRecord[] | null = null;
let cachedMtimeMs: number | null = null;
const loginAttempts = new Map<string, { count: number; lockoutUntil: number }>();

function recordFailedAttempt(key: string) {
  const existing = loginAttempts.get(key) || { count: 0, lockoutUntil: 0 };
  const count = existing.count + 1;
  let lockoutUntil = 0;
  if (count >= 5) {
    lockoutUntil = Date.now() + 15 * 60 * 1000; // 15 min lockout
  }
  loginAttempts.set(key, { count, lockoutUntil });
}

function readUsersFromDisk(): StoredUserRecord[] {
  try {
    if (!fs || typeof fs.existsSync !== "function" || typeof fs.readFileSync !== "function") {
      if (!cachedUsers) cachedUsers = [];
      return cachedUsers;
    }
    assertSafeStorePath(USERS_FILE);
    if (!fs.existsSync(USERS_FILE)) {
      cachedUsers = [];
      cachedMtimeMs = null;
      return cachedUsers;
    }
    const stat = fs.statSync(USERS_FILE);
    if (cachedUsers !== null && cachedMtimeMs === stat.mtimeMs) {
      return cachedUsers;
    }
    const raw = fs.readFileSync(USERS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedUsersFile>;
    const list = Array.isArray(parsed.users) ? parsed.users : [];
    cachedUsers = list.map((u) => ({
      ...u,
      permissions: normalizePermissions(u.permissions),
      approvals: normalizeApprovals(u.approvals, u.role),
      status: u.status === "Locked" ? "Locked" : "Active",
    }));
    cachedMtimeMs = stat.mtimeMs;
    return cachedUsers;
  } catch (err) {
    console.warn(
      "[UserManagement] Read disk fallback to memory:",
      err instanceof Error ? err.message : err,
    );
    if (!cachedUsers) {
      cachedUsers = [];
    }
    return cachedUsers;
  }
}

function writeUsersToDisk(users: StoredUserRecord[]) {
  cachedUsers = users;
  try {
    if (!fs || typeof fs.writeFileSync !== "function" || typeof fs.mkdirSync !== "function") {
      return;
    }
    assertSafeStorePath(USERS_FILE);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = path.resolve(DATA_DIR, `erp-users.${process.pid ?? 1}.${Date.now()}.tmp`);
    assertSafeStorePath(tempFile);
    const payload: PersistedUsersFile = {
      version: 1,
      users,
    };
    fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), "utf8");
    fs.renameSync(tempFile, USERS_FILE);
    cachedMtimeMs = fs.statSync(USERS_FILE).mtimeMs;
  } catch (err) {
    console.warn(
      "[UserManagement] Disk write fallback to memory:",
      err instanceof Error ? err.message : err,
    );
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function authenticateRequest(request: Request): {
  user?: StoredUserRecord;
  errorResponse?: Response;
} {
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return { errorResponse: jsonResponse({ error: "Authentication required." }, 401) };
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    return {
      errorResponse: jsonResponse({ error: "Session expired. Please sign in again." }, 401),
    };
  }
  const users = readUsersFromDisk();
  const found = users.find((u) => u.id === verified.sub);
  if (!found) {
    return { errorResponse: jsonResponse({ error: "User account no longer exists." }, 401) };
  }
  if (found.status === "Locked") {
    return {
      errorResponse: jsonResponse({ error: "Account Locked — Contact Admin" }, 403),
    };
  }
  return { user: found };
}

function countOtherActiveAdmins(users: StoredUserRecord[], excludeId: string): number {
  return users.filter(
    (u) =>
      u.id !== excludeId &&
      u.status === "Active" &&
      Boolean(u.permissions["user-management"]?.view) &&
      Boolean(u.permissions["user-management"]?.edit),
  ).length;
}

export async function handleUserManagementApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // 1. Public bootstrap status check
  if (pathname === "/api/users/status" && method === "GET") {
    const users = readUsersFromDisk();
    return jsonResponse({
      hasUsers: users.length > 0,
      envPasscodeConfigured: getEnvAdminPasscode().length > 0,
    });
  }

  // 2. First-run Admin bootstrap (locked immediately once first user exists)
  if (pathname === "/api/users/bootstrap" && method === "POST") {
    const users = readUsersFromDisk();
    if (users.length > 0) {
      return jsonResponse({ error: "Admin account is already configured. Please sign in." }, 409);
    }

    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: "Invalid request payload." }, 400);

    const fullName = String(body["fullName"] ?? "").trim();
    const userId = String(body["userId"] ?? "").trim();
    const password = String(body["password"] ?? "");

    const check = validateUserFormInput({
      fullName,
      userId,
      password,
      requirePassword: true,
      role: "Admin",
    });
    if (!check.valid) {
      return jsonResponse({ error: check.error }, 400);
    }

    const { salt, hash } = hashPasswordScrypt(password);
    const fullAccess = createFullPermissions();
    const nowIso = new Date().toISOString();

    const adminUser: StoredUserRecord = {
      id: `usr-${crypto.randomUUID()}`,
      fullName,
      userId,
      role: "Admin",
      status: "Active",
      passwordHash: hash,
      passwordSalt: salt,
      permissions: fullAccess.permissions,
      approvals: fullAccess.approvals,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    writeUsersToDisk([adminUser]);
    const token = signSessionToken(adminUser.id);
    return jsonResponse({ token, user: sanitizeUser(adminUser) }, 201);
  }

  // 3. Login (User ID + Password, enforcing Account Locked check & brute-force protection)
  if (pathname === "/api/users/login" && method === "POST") {
    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: "Invalid request payload." }, 400);

    const userIdInput = String(body["userId"] ?? "").trim();
    const passwordInput = String(body["password"] ?? "");

    if (!userIdInput || !passwordInput) {
      return jsonResponse({ error: "Enter both User ID and Password." }, 400);
    }

    const attemptKey = userIdInput.toLowerCase();
    const currentAttempt = loginAttempts.get(attemptKey);
    const now = Date.now();
    if (currentAttempt && currentAttempt.lockoutUntil > now) {
      const minutesLeft = Math.ceil((currentAttempt.lockoutUntil - now) / 60000);
      return jsonResponse(
        {
          error: `Too many failed login attempts. Account temporarily locked for ${minutesLeft} minute(s).`,
        },
        429,
      );
    }

    const users = readUsersFromDisk();
    const matched = users.find((u) => u.userId.toLowerCase() === userIdInput.toLowerCase());

    if (!matched) {
      recordFailedAttempt(attemptKey);
      return jsonResponse({ error: "Invalid User ID or Password." }, 401);
    }

    // Check password against scrypt hash (or configured ERP_ADMIN_PASSCODE override for Admin)
    const envPasscode = getEnvAdminPasscode();
    const matchesEnvOverride =
      envPasscode.length > 0 &&
      matched.role.toLowerCase() === "admin" &&
      passwordInput.length === envPasscode.length &&
      crypto.timingSafeEqual(Buffer.from(passwordInput), Buffer.from(envPasscode));

    const passwordOk =
      matchesEnvOverride ||
      verifyPasswordScrypt(passwordInput, matched.passwordSalt, matched.passwordHash);

    if (!passwordOk) {
      recordFailedAttempt(attemptKey);
      return jsonResponse({ error: "Invalid User ID or Password." }, 401);
    }

    if (matched.status === "Locked") {
      return jsonResponse({ error: "Account Locked — Contact Admin" }, 403);
    }

    loginAttempts.delete(attemptKey);
    const token = signSessionToken(matched.id);
    return jsonResponse({ token, user: sanitizeUser(matched) });
  }

  // 4. Fetch current authenticated user & latest permissions
  if (pathname === "/api/users/me" && method === "GET") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    return jsonResponse({ user: sanitizeUser(auth.user) });
  }

  // 5. List all users (requires user-management.view)
  if (pathname === "/api/users" && method === "GET") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "view")) {
      return jsonResponse({ error: "Permission denied." }, 403);
    }
    const users = readUsersFromDisk().map(sanitizeUser);
    return jsonResponse({ users });
  }

  // 6. Create new user (requires user-management.create)
  if (pathname === "/api/users" && method === "POST") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "create")) {
      return jsonResponse({ error: "Permission denied to create users." }, 403);
    }

    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: "Invalid request payload." }, 400);

    const fullName = String(body["fullName"] ?? "").trim();
    const userId = String(body["userId"] ?? "").trim();
    const password = String(body["password"] ?? "");
    const role = String(body["role"] ?? "Staff").trim() || "Staff";
    const status: UserAccountStatus = body["status"] === "Locked" ? "Locked" : "Active";

    const check = validateUserFormInput({
      fullName,
      userId,
      password,
      requirePassword: true,
      role,
    });
    if (!check.valid) {
      return jsonResponse({ error: check.error }, 400);
    }

    const users = readUsersFromDisk();
    if (users.some((u) => u.userId.toLowerCase() === userId.toLowerCase())) {
      return jsonResponse({ error: `User ID "${userId}" already exists.` }, 409);
    }

    const defaults = createRoleDefaultPermissions(role);
    const { salt, hash } = hashPasswordScrypt(password);
    const nowIso = new Date().toISOString();

    const nextUser: StoredUserRecord = {
      id: `usr-${crypto.randomUUID()}`,
      fullName,
      userId,
      role,
      status,
      passwordHash: hash,
      passwordSalt: salt,
      permissions: defaults.permissions,
      approvals: defaults.approvals,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    writeUsersToDisk([...users, nextUser]);
    return jsonResponse({ user: sanitizeUser(nextUser) }, 201);
  }

  // 7. Reset Password: POST /api/users/:id/reset-password
  const resetMatch = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (resetMatch && method === "POST") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "edit")) {
      return jsonResponse({ error: "Permission denied to reset passwords." }, 403);
    }

    const targetId = decodeURIComponent(resetMatch[1]!);
    const body = await readJsonBody(request);
    const newPassword = String(body?.["password"] ?? "");
    if (!newPassword.trim() || newPassword.length > 128) {
      return jsonResponse({ error: "Enter a valid new password." }, 400);
    }

    const users = readUsersFromDisk();
    const index = users.findIndex((u) => u.id === targetId);
    if (index < 0) return jsonResponse({ error: "User not found." }, 404);

    const { salt, hash } = hashPasswordScrypt(newPassword);
    const updated: StoredUserRecord = {
      ...users[index]!,
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: new Date().toISOString(),
    };
    const nextUsers = [...users];
    nextUsers[index] = updated;
    writeUsersToDisk(nextUsers);
    return jsonResponse({ user: sanitizeUser(updated) });
  }

  // 8. Save Permissions & Approvals: PUT /api/users/:id/permissions
  const permMatch = pathname.match(/^\/api\/users\/([^/]+)\/permissions$/);
  if (permMatch && method === "PUT") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "edit")) {
      return jsonResponse({ error: "Permission denied to update permissions." }, 403);
    }

    const targetId = decodeURIComponent(permMatch[1]!);
    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: "Invalid permissions payload." }, 400);

    const users = readUsersFromDisk();
    const index = users.findIndex((u) => u.id === targetId);
    if (index < 0) return jsonResponse({ error: "User not found." }, 404);

    const nextPermissions: UserPermissionsMap = normalizePermissions(
      body["permissions"] as
        Partial<Record<ErpModuleKey, Partial<ModulePermissionSet>>> | undefined,
    );
    const nextApprovals: UserApprovalsMap = normalizeApprovals(
      body["approvals"] as Partial<Record<ApprovalWorkflowKey, boolean>> | undefined,
    );

    // Prevent removing User Management access from the only active administrator
    const losingAdminControl =
      !nextPermissions["user-management"].view || !nextPermissions["user-management"].edit;
    if (losingAdminControl && countOtherActiveAdmins(users, targetId) === 0) {
      return jsonResponse(
        { error: "At least one active user must retain User Management view & edit access." },
        400,
      );
    }

    const updated: StoredUserRecord = {
      ...users[index]!,
      permissions: nextPermissions,
      approvals: nextApprovals,
      updatedAt: new Date().toISOString(),
    };
    const nextUsers = [...users];
    nextUsers[index] = updated;
    writeUsersToDisk(nextUsers);
    return jsonResponse({ user: sanitizeUser(updated) });
  }

  // 9. Update User Profile / Lock Toggle: PATCH /api/users/:id
  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && method === "PATCH") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "edit")) {
      return jsonResponse({ error: "Permission denied to edit users." }, 403);
    }

    const targetId = decodeURIComponent(userMatch[1]!);
    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: "Invalid request payload." }, 400);

    const users = readUsersFromDisk();
    const index = users.findIndex((u) => u.id === targetId);
    if (index < 0) return jsonResponse({ error: "User not found." }, 404);

    const current = users[index]!;
    const fullName =
      body["fullName"] !== undefined ? String(body["fullName"]).trim() : current.fullName;
    const userId = body["userId"] !== undefined ? String(body["userId"]).trim() : current.userId;
    const role = body["role"] !== undefined ? String(body["role"]).trim() : current.role;
    const status: UserAccountStatus =
      body["status"] === "Locked"
        ? "Locked"
        : body["status"] === "Active"
          ? "Active"
          : current.status;

    const check = validateUserFormInput({
      fullName,
      userId,
      requirePassword: false,
      role,
    });
    if (!check.valid) {
      return jsonResponse({ error: check.error }, 400);
    }

    if (users.some((u) => u.id !== targetId && u.userId.toLowerCase() === userId.toLowerCase())) {
      return jsonResponse({ error: `User ID "${userId}" is already in use.` }, 409);
    }

    if (status === "Locked" && countOtherActiveAdmins(users, targetId) === 0) {
      return jsonResponse({ error: "Cannot lock the only active administrator account." }, 400);
    }

    const updated: StoredUserRecord = {
      ...current,
      fullName,
      userId,
      role,
      status,
      updatedAt: new Date().toISOString(),
    };
    const nextUsers = [...users];
    nextUsers[index] = updated;
    writeUsersToDisk(nextUsers);
    return jsonResponse({ user: sanitizeUser(updated) });
  }

  // 10. Delete User: DELETE /api/users/:id
  if (userMatch && method === "DELETE") {
    const auth = authenticateRequest(request);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const caller = sanitizeUser(auth.user);
    if (!canPerformModuleAction(caller, "user-management", "delete")) {
      return jsonResponse({ error: "Permission denied to delete users." }, 403);
    }

    const targetId = decodeURIComponent(userMatch[1]!);
    if (targetId === auth.user.id) {
      return jsonResponse({ error: "You cannot delete your currently signed-in account." }, 400);
    }

    const users = readUsersFromDisk();
    if (!users.some((u) => u.id === targetId)) {
      return jsonResponse({ error: "User not found." }, 404);
    }
    if (countOtherActiveAdmins(users, targetId) === 0) {
      return jsonResponse({ error: "Cannot delete the only active administrator account." }, 400);
    }

    writeUsersToDisk(users.filter((u) => u.id !== targetId));
    return jsonResponse({ deleted: true, id: targetId });
  }

  return jsonResponse({ error: "Not found." }, 404);
}
