import {
  createHmac,
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { hashSync, compareSync } from "bcryptjs";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import {
  getNextSalespersonCode,
  normalizeLoginId,
  validateAdminPasswordInput,
  validateSalespersonInput,
  type SalespersonAuditLogEntry,
  type SalespersonAuthSession,
  type SalespersonBootstrapStatus,
  type SalespersonFormInput,
  type SalespersonRecord,
  type SalespersonStatus,
} from "./salesperson-types";

type StoredSalespersonInternal = SalespersonRecord & {
  passwordHash: string;
};

export type SalespersonMemoryStore = {
  adminPasswordHash: string | null;
  salespersons: StoredSalespersonInternal[];
  auditLogs: SalespersonAuditLogEntry[];
};

const GLOBAL_KEY = "__ssaSalespersonPhase1Store";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export function getSalespersonMemoryStore(): SalespersonMemoryStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = {
      adminPasswordHash: null,
      salespersons: [],
      auditLogs: [],
    } satisfies SalespersonMemoryStore;
  }
  return g[GLOBAL_KEY] as SalespersonMemoryStore;
}

const getMemoryStore = getSalespersonMemoryStore;

function getSigningSecret(): string {
  const fromEnv = process.env["SALES_SESSION_SECRET"]?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return fromEnv;
  }
  if (process.env["NODE_ENV"] === "test") return "test-only-sales-session-signing-secret";
  throw new Error("Sign-in is temporarily unavailable.");
}

export function hashPassword(password: string): string {
  // Bcrypt truncates after 72 bytes; prehash uniformly so legacy long passwords stay distinct.
  const digest = createHash("sha256").update(password).digest("base64");
  return `bcrypt-sha256$${hashSync(digest, 12)}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith("scrypt$")) return verifyPasswordScrypt(password, storedHash);
  try {
    if (storedHash.startsWith("bcrypt-sha256$")) {
      return compareSync(createHash("sha256").update(password).digest("base64"), storedHash.slice(14));
    }
    if (/^\$2[aby]\$/.test(storedHash)) return compareSync(password, storedHash);
    return false;
  } catch { return false; }
}

export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a).digest();
  const digestB = createHash("sha256").update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

type TokenClaims = {
  role: "admin" | "salesperson";
  displayName: string;
  salespersonId?: string;
  salespersonCode?: string;
  loginId?: string;
  exp: number;
};

export function signSessionToken(claims: Omit<TokenClaims, "exp">, ttlMs = TOKEN_TTL_MS): string {
  const payload: TokenClaims = {
    ...claims,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySignedToken(rawToken: string | null | undefined): TokenClaims | null {
  if (!rawToken) return null;
  const cleaned = rawToken.replace(/^Bearer\s+/i, "").trim();
  const parts = cleaned.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  const bufA = Buffer.from(providedSig, "utf8");
  const bufB = Buffer.from(expectedSig, "utf8");
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = z.object({
      role: z.enum(["admin", "salesperson"]), displayName: z.string().max(200),
      salespersonId: z.string().min(1).max(200).optional(),
      salespersonCode: z.string().max(200).optional(), loginId: z.string().max(200).optional(),
      exp: z.number().finite(),
    }).parse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    if (parsed.role === "salesperson" && !parsed.salespersonId) return null;
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
      return null;
    }
    if (parsed.role !== "admin" && parsed.role !== "salesperson") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getSupabaseEnvInfo(): { configured: boolean; projectRef: string } {
  const url = String(process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"] ?? "")
    .trim()
    .replace(/\/+$/, "");
  const key = String(
    process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "",
  ).trim();
  const configured = /^https?:\/\/.+/.test(url) && key.length > 0 && !key.includes("MOCK_");
  const match = url.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co$/i);
  const projectRef =
    match?.[1] ??
    String(
      process.env["SUPABASE_PROJECT_ID"] ?? process.env["VITE_SUPABASE_PROJECT_ID"] ?? "",
    ).trim();
  return { configured, projectRef };
}

export function isMissingTableErr(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  const code = String(err.code ?? "");
  const msg = String(err.message ?? "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const untypedSupabase = supabase as any;

export async function checkCloudTablesAvailable(): Promise<boolean> {
  const { configured } = getSupabaseEnvInfo();
  if (!configured) return false;
  try {
    const { error } = await untypedSupabase.from("salespersons").select("id").limit(1);
    if (error && isMissingTableErr(error)) return false;
    return !error;
  } catch {
    return false;
  }
}

function toPublicRecord(row: StoredSalespersonInternal): SalespersonRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    mobile: row.mobile,
    loginId: row.loginId,
    address: row.address,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
  };
}

function mapSupabaseSalespersonRow(rec: Record<string, unknown>): StoredSalespersonInternal {
  return {
    id: String(rec["id"] ?? ""),
    code: String(rec["code"] ?? ""),
    name: String(rec["name"] ?? ""),
    mobile: String(rec["mobile"] ?? ""),
    loginId: String(rec["login_id"] ?? ""),
    passwordHash: String(rec["password_hash"] ?? ""),
    address: String(rec["address"] ?? ""),
    status: rec["status"] === "Inactive" ? "Inactive" : "Active",
    createdBy: String(rec["created_by"] ?? "Admin"),
    createdAt: String(rec["created_at"] ?? ""),
    updatedAt: String(rec["updated_at"] ?? ""),
  };
}

async function readAdminConfigHash(): Promise<{ hash: string | null; cloudReady: boolean }> {
  const mem = getMemoryStore();
  const cloudReady = await checkCloudTablesAvailable();
  if (!cloudReady) {
    return { hash: mem.adminPasswordHash, cloudReady: false };
  }
  const { data, error } = await untypedSupabase
    .from("salesperson_auth_config")
    .select("password_hash")
    .eq("id", "admin")
    .maybeSingle();

  if (error) {
    return { hash: mem.adminPasswordHash, cloudReady: !isMissingTableErr(error) };
  }
  const cloudHash = data?.password_hash ? String(data.password_hash) : null;
  if (cloudHash) {
    mem.adminPasswordHash = cloudHash;
    return { hash: cloudHash, cloudReady: true };
  }
  return { hash: mem.adminPasswordHash, cloudReady: true };
}

export async function readAllSalespersonsInternal(): Promise<{
  rows: StoredSalespersonInternal[];
  cloudReady: boolean;
}> {
  const mem = getMemoryStore();
  const cloudReady = await checkCloudTablesAvailable();
  if (!cloudReady) {
    return { rows: [...mem.salespersons], cloudReady: false };
  }
  const { data, error } = await untypedSupabase
    .from("salespersons")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return { rows: [...mem.salespersons], cloudReady: !isMissingTableErr(error) };
  }
  const mapped = (Array.isArray(data) ? data : []).map((r) =>
    mapSupabaseSalespersonRow(r as Record<string, unknown>),
  );
  mem.salespersons = mapped;
  return { rows: mapped, cloudReady: true };
}

async function readAuditLogsInternal(): Promise<SalespersonAuditLogEntry[]> {
  const mem = getMemoryStore();
  const cloudReady = await checkCloudTablesAvailable();
  if (!cloudReady) {
    return [...mem.auditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
  }
  const { data, error } = await untypedSupabase
    .from("salesperson_audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !Array.isArray(data)) {
    return [...mem.auditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
  }
  return data.map((r: Record<string, unknown>) => ({
    id: String(r["id"] ?? ""),
    actorRole:
      (String(r["actor_role"] ?? "admin") as SalespersonAuditLogEntry["actorRole"]) || "admin",
    actorName: String(r["actor_name"] ?? "Admin"),
    action: String(r["action"] ?? ""),
    targetType: r["target_type"] === "auth" ? "auth" : "salesperson",
    targetId: String(r["target_id"] ?? ""),
    summary: String(r["summary"] ?? ""),
    createdAt: String(r["created_at"] ?? ""),
  }));
}

export async function appendAuditLog(
  entry: Omit<SalespersonAuditLogEntry, "id" | "createdAt">,
): Promise<void> {
  const full: SalespersonAuditLogEntry = {
    id: randomUUID(),
    ...entry,
    createdAt: new Date().toISOString(),
  };
  const mem = getMemoryStore();
  mem.auditLogs.unshift(full);
  if (mem.auditLogs.length > 200) mem.auditLogs.length = 200;

  const cloudReady = await checkCloudTablesAvailable();
  if (cloudReady) {
    await untypedSupabase.from("salesperson_audit_logs").insert({
      id: full.id,
      actor_role: full.actorRole,
      actor_name: full.actorName,
      action: full.action,
      target_type: full.targetType,
      target_id: full.targetId,
      summary: full.summary,
      created_at: full.createdAt,
    });
  }
}

export async function syncMemoryToCloudAfterTableSetup(): Promise<{ cloudTablesReady: boolean }> {
  const cloudReady = await checkCloudTablesAvailable();
  if (!cloudReady) return { cloudTablesReady: false };

  const mem = getMemoryStore();
  if (mem.adminPasswordHash) {
    const { data: existingAdmin } = await untypedSupabase
      .from("salesperson_auth_config")
      .select("id")
      .eq("id", "admin")
      .maybeSingle();
    if (!existingAdmin) {
      await untypedSupabase.from("salesperson_auth_config").upsert(
        {
          id: "admin",
          password_hash: mem.adminPasswordHash,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
    }
  }

  if (mem.salespersons.length > 0) {
    await untypedSupabase.from("salespersons").upsert(
      mem.salespersons.map((sp) => ({
        id: sp.id,
        code: sp.code,
        name: sp.name,
        mobile: sp.mobile,
        login_id: sp.loginId,
        password_hash: sp.passwordHash,
        address: sp.address,
        status: sp.status,
        created_by: sp.createdBy,
        created_at: sp.createdAt,
        updated_at: sp.updatedAt,
      })),
      { onConflict: "id" },
    );
  }

  if (mem.auditLogs.length > 0) {
    await untypedSupabase.from("salesperson_audit_logs").upsert(
      mem.auditLogs.map((log) => ({
        id: log.id,
        actor_role: log.actorRole,
        actor_name: log.actorName,
        action: log.action,
        target_type: log.targetType,
        target_id: log.targetId,
        summary: log.summary,
        created_at: log.createdAt,
      })),
      { onConflict: "id" },
    );
  }

  return { cloudTablesReady: true };
}

export async function getAuthBootstrapStatusServer(): Promise<SalespersonBootstrapStatus> {
  const envPasscode = process.env["SALES_ADMIN_PASSCODE"]?.trim() ?? "";
  const envPasscodeActive = envPasscode.length > 0;
  const { projectRef } = getSupabaseEnvInfo();
  const { hash, cloudReady } = await readAdminConfigHash();

  return {
    needsAdminSetup: !envPasscodeActive && !hash,
    envPasscodeActive,
    cloudTablesReady: cloudReady,
    projectRef,
  };
}

export async function claimInitialAdminPasswordServer(input: {
  password: string;
  confirmPassword: string;
}): Promise<
  | { ok: true; session: SalespersonAuthSession; bootstrap: SalespersonBootstrapStatus }
  | { ok: false; error: string }
> {
  const envPasscode = process.env["SALES_ADMIN_PASSCODE"]?.trim() ?? "";
  if (envPasscode.length > 0) {
    return {
      ok: false,
      error: "Admin setup is unavailable.",
    };
  }

  const existing = await readAdminConfigHash();
  if (existing.hash) {
    return {
      ok: false,
      error: "Admin password is already claimed. Sign in with the existing Admin password.",
    };
  }

  const validated = validateAdminPasswordInput(input.password, input.confirmPassword);
  if (!validated.ok) {
    return validated;
  }

  const passwordHash = hashPassword(validated.password);
  const mem = getMemoryStore();

  const cloudReady = await checkCloudTablesAvailable();
  if (cloudReady) {
    const { error } = await untypedSupabase.from("salesperson_auth_config").insert(
      {
        id: "admin",
        password_hash: passwordHash,
        updated_at: new Date().toISOString(),
      },
    );
    if (error) {
      return { ok: false, error: "Unable to complete the request. Please try again." };
    }
  }

  mem.adminPasswordHash = passwordHash;
  await appendAuditLog({
    actorRole: "admin",
    actorName: "Admin",
    action: "ADMIN_SETUP",
    targetType: "auth",
    targetId: "admin",
    summary: "Initial Admin password configured for Salesperson Selling module.",
  });

  const token = signSessionToken({
    role: "admin",
    displayName: "Admin",
  });

  const bootstrap = await getAuthBootstrapStatusServer();
  return {
    ok: true,
    session: {
      token,
      role: "admin",
      displayName: "Admin",
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    },
    bootstrap,
  };
}

export async function loginAdminServer(input: {
  password: string;
}): Promise<{ ok: true; session: SalespersonAuthSession } | { ok: false; error: string }> {
  const password = input.password.trim();
  if (!password) {
    return { ok: false, error: "Please enter the Admin password." };
  }

  const envPasscode = process.env["SALES_ADMIN_PASSCODE"]?.trim() ?? "";
  if (envPasscode.length > 0) {
    if (!constantTimeStringEqual(password, envPasscode)) {
      return { ok: false, error: "Invalid login credentials." };
    }
  } else {
    const { hash } = await readAdminConfigHash();
    if (!hash) {
      return { ok: false, error: "Invalid login credentials." };
    }
    if (!verifyPassword(password, hash)) {
      return { ok: false, error: "Invalid login credentials." };
    }
  }

  await appendAuditLog({
    actorRole: "admin",
    actorName: "Admin",
    action: "ADMIN_LOGIN",
    targetType: "auth",
    targetId: "admin",
    summary: "Admin signed into Salesperson Selling workspace.",
  });

  const token = signSessionToken({
    role: "admin",
    displayName: "Admin",
  });

  return {
    ok: true,
    session: {
      token,
      role: "admin",
      displayName: "Admin",
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    },
  };
}

export async function loginSalespersonServer(input: {
  loginId: string;
  password: string;
}): Promise<
  | { ok: true; session: SalespersonAuthSession; profile: SalespersonRecord }
  | { ok: false; error: string }
> {
  const loginId = normalizeLoginId(input.loginId);
  const password = input.password.trim();
  if (!loginId || !password) {
    return { ok: false, error: "Enter both Login ID and Password." };
  }

  const { rows } = await readAllSalespersonsInternal();
  const matched = rows.find((sp) => sp.loginId.toLowerCase() === loginId);
  if (!matched) {
    return { ok: false, error: "Invalid Login ID or Password." };
  }
  if (!verifyPassword(password, matched.passwordHash)) {
    return { ok: false, error: "Invalid Login ID or Password." };
  }
  if (matched.status !== "Active") {
    return {
      ok: false,
      error: "Invalid Login ID or Password.",
    };
  }

  await appendAuditLog({
    actorRole: "salesperson",
    actorName: matched.name,
    action: "SALESPERSON_LOGIN",
    targetType: "auth",
    targetId: matched.id,
    summary: `${matched.code} (${matched.loginId}) signed in.`,
  });

  const token = signSessionToken({
    role: "salesperson",
    displayName: matched.name,
    salespersonId: matched.id,
    salespersonCode: matched.code,
    loginId: matched.loginId,
  });

  return {
    ok: true,
    session: {
      token,
      role: "salesperson",
      displayName: matched.name,
      salespersonId: matched.id,
      salespersonCode: matched.code,
      loginId: matched.loginId,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    },
    profile: toPublicRecord(matched),
  };
}

export async function authorizeSession(token: string | null | undefined, role?: "admin" | "salesperson"): Promise<TokenClaims> {
  const claims = verifySignedToken(token);
  if (!claims || (role && claims.role !== role)) throw new Error("Sign-in required or access denied.");
  if (claims.role === "salesperson") {
    const { rows } = await readAllSalespersonsInternal();
    const current = rows.find((row) => row.id === claims.salespersonId);
    if (!current || current.status !== "Active") throw new Error("Sign-in required or access denied.");
  }
  return claims;
}

export async function authorizeAdmin(token: string | null | undefined): Promise<TokenClaims> {
  const claims = verifySignedToken(token);
  if (!claims || claims.role !== "admin") {
    throw new Error("Unauthorized: Admin authentication required.");
  }
  return claims;
}

export async function getSalespersonPortalDataServer(token: string | null | undefined): Promise<
  | {
      ok: true;
      profile: SalespersonRecord;
    }
  | { ok: false; error: string }
> {
  const claims = verifySignedToken(token);
  if (!claims || claims.role !== "salesperson" || !claims.salespersonId) {
    return { ok: false, error: "Unauthorized: Salesperson session expired or invalid." };
  }

  const { rows } = await readAllSalespersonsInternal();
  const current = rows.find((sp) => sp.id === claims.salespersonId);
  if (!current) {
    return { ok: false, error: "Salesperson account no longer exists." };
  }
  if (current.status !== "Active") {
    return { ok: false, error: "Account has been deactivated by Admin." };
  }
  return { ok: true, profile: toPublicRecord(current) };
}

export async function listSalespersonsAdminServer(token: string | null | undefined): Promise<{
  salespersons: SalespersonRecord[];
  auditLogs: SalespersonAuditLogEntry[];
  cloudTablesReady: boolean;
}> {
  await authorizeAdmin(token);
  const { rows, cloudReady } = await readAllSalespersonsInternal();
  const auditLogs = await readAuditLogsInternal();
  return {
    salespersons: rows.map(toPublicRecord),
    auditLogs,
    cloudTablesReady: cloudReady,
  };
}

export async function createSalespersonAdminServer(
  token: string | null | undefined,
  input: SalespersonFormInput,
): Promise<
  { ok: true; record: SalespersonRecord; cloudTablesReady: boolean } | { ok: false; error: string }
> {
  const claims = await authorizeAdmin(token);
  const { rows, cloudReady } = await readAllSalespersonsInternal();

  const validation = validateSalespersonInput(input, {
    isEdit: false,
    existing: rows,
  });
  if (!validation.ok) {
    return validation;
  }

  const nowIso = new Date().toISOString();
  const newRow: StoredSalespersonInternal = {
    id: randomUUID(),
    code: getNextSalespersonCode(rows),
    name: validation.normalized.name,
    mobile: validation.normalized.mobile,
    loginId: validation.normalized.loginId,
    passwordHash: hashPassword(validation.normalized.password ?? ""),
    address: validation.normalized.address,
    status: validation.normalized.status,
    createdBy: claims.displayName || "Admin",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (cloudReady) {
    const { error } = await untypedSupabase.from("salespersons").insert({
      id: newRow.id,
      code: newRow.code,
      name: newRow.name,
      mobile: newRow.mobile,
      login_id: newRow.loginId,
      password_hash: newRow.passwordHash,
      address: newRow.address,
      status: newRow.status,
      created_by: newRow.createdBy,
      created_at: newRow.createdAt,
      updated_at: newRow.updatedAt,
    });
    if (error) {
      return { ok: false, error: "Unable to complete the request. Please try again." };
    }
  }

  const mem = getMemoryStore();
  mem.salespersons = [...rows, newRow];

  await appendAuditLog({
    actorRole: "admin",
    actorName: claims.displayName || "Admin",
    action: "CREATE_SALESPERSON",
    targetType: "salesperson",
    targetId: newRow.id,
    summary: `Created ${newRow.code} · ${newRow.name} (Login ID: ${newRow.loginId}, Status: ${newRow.status}).`,
  });

  return { ok: true, record: toPublicRecord(newRow), cloudTablesReady: cloudReady };
}

export async function updateSalespersonAdminServer(
  token: string | null | undefined,
  id: string,
  input: SalespersonFormInput,
): Promise<
  { ok: true; record: SalespersonRecord; cloudTablesReady: boolean } | { ok: false; error: string }
> {
  const claims = await authorizeAdmin(token);
  const { rows, cloudReady } = await readAllSalespersonsInternal();
  const target = rows.find((sp) => sp.id === id);
  if (!target) {
    return { ok: false, error: "Salesperson record not found." };
  }

  const validation = validateSalespersonInput(input, {
    isEdit: true,
    existing: rows,
    editingId: id,
  });
  if (!validation.ok) {
    return validation;
  }

  const updatedRow: StoredSalespersonInternal = {
    ...target,
    name: validation.normalized.name,
    mobile: validation.normalized.mobile,
    loginId: validation.normalized.loginId,
    passwordHash: validation.normalized.password
      ? hashPassword(validation.normalized.password)
      : target.passwordHash,
    address: validation.normalized.address,
    status: validation.normalized.status,
    updatedAt: new Date().toISOString(),
  };

  if (cloudReady) {
    const { error } = await untypedSupabase
      .from("salespersons")
      .update({
        name: updatedRow.name,
        mobile: updatedRow.mobile,
        login_id: updatedRow.loginId,
        password_hash: updatedRow.passwordHash,
        address: updatedRow.address,
        status: updatedRow.status,
        updated_at: updatedRow.updatedAt,
      })
      .eq("id", id);
    if (error) {
      return { ok: false, error: "Unable to complete the request. Please try again." };
    }
  }

  const mem = getMemoryStore();
  mem.salespersons = rows.map((r) => (r.id === id ? updatedRow : r));

  await appendAuditLog({
    actorRole: "admin",
    actorName: claims.displayName || "Admin",
    action: "UPDATE_SALESPERSON",
    targetType: "salesperson",
    targetId: updatedRow.id,
    summary: `Updated ${updatedRow.code} · ${updatedRow.name}${
      validation.normalized.password ? " (password reset)" : ""
    }.`,
  });

  return { ok: true, record: toPublicRecord(updatedRow), cloudTablesReady: cloudReady };
}

export async function toggleSalespersonStatusAdminServer(
  token: string | null | undefined,
  id: string,
  status: SalespersonStatus,
): Promise<{ ok: true; record: SalespersonRecord } | { ok: false; error: string }> {
  const claims = await authorizeAdmin(token);
  const { rows, cloudReady } = await readAllSalespersonsInternal();
  const target = rows.find((sp) => sp.id === id);
  if (!target) {
    return { ok: false, error: "Salesperson record not found." };
  }

  const nextStatus: SalespersonStatus = status === "Inactive" ? "Inactive" : "Active";
  const updatedRow: StoredSalespersonInternal = {
    ...target,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };

  if (cloudReady) {
    const { error } = await untypedSupabase
      .from("salespersons")
      .update({ status: nextStatus, updated_at: updatedRow.updatedAt })
      .eq("id", id);
    if (error) {
      return { ok: false, error: "Unable to complete the request. Please try again." };
    }
  }

  const mem = getMemoryStore();
  mem.salespersons = rows.map((r) => (r.id === id ? updatedRow : r));

  await appendAuditLog({
    actorRole: "admin",
    actorName: claims.displayName || "Admin",
    action: nextStatus === "Active" ? "ACTIVATE_SALESPERSON" : "DEACTIVATE_SALESPERSON",
    targetType: "salesperson",
    targetId: updatedRow.id,
    summary: `${updatedRow.code} · ${updatedRow.name} marked ${nextStatus}.`,
  });

  return { ok: true, record: toPublicRecord(updatedRow) };
}
