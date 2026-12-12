"use server";
/**
 * Ops server actions. Each one runs on the web server, adds the passcode from the
 * httpOnly cookie, and refreshes the page so the operator sees the new state.
 */
import { EngineConfigSchema, OVERRIDE_TYPES, PatientIntakeSchema } from "@luna/shared";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import { OPS_COOKIE, OPS_NAME_COOKIE, operatorName, opsApi, passcodeWorks } from "@/lib/ops";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function attempt<T>(work: () => Promise<T>, after?: () => void): Promise<Result<T>> {
  try {
    const data = await work();
    after?.();
    return { ok: true, data };
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof ApiError
        ? error.issues.length
          ? `${error.message} ${error.issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`
          : error.message
        : "Couldn't reach the API.";
    return { ok: false, error: message };
  }
}

// ── Session ─────────────────────────────────────────────────────────────────

export async function signIn(
  _: unknown,
  form: FormData,
): Promise<{ error: string; name: string } | null> {
  const passcode = String(form.get("passcode") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Add your name. It goes on every change you make.", name };
  let works: boolean;
  try {
    works = await passcodeWorks(passcode);
  } catch {
    return { error: "Couldn't reach the API. Is it running?", name };
  }
  if (!works) return { error: "That passcode isn't right.", name };
  const store = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 8,
  };
  store.set(OPS_COOKIE, passcode, options);
  store.set(OPS_NAME_COOKIE, name.slice(0, 60), options);
  redirect("/ops");
}

export async function signOut() {
  const store = await cookies();
  store.delete(OPS_COOKIE);
  store.delete(OPS_NAME_COOKIE);
  redirect("/ops/login");
}

// ── Feed, escalations, reset ────────────────────────────────────────────────

export async function setFeed(action: "start" | "stop" | "tick") {
  return attempt(() => opsApi.setFeed(action), refresh);
}

export async function resolveEscalation(id: string) {
  return attempt(() => opsApi.resolveEscalation(id), refresh);
}

export async function resetDemo() {
  return attempt(() => opsApi.reset(), refresh);
}

// ── Audit ───────────────────────────────────────────────────────────────────

export async function replayMatch(id: string) {
  return attempt(() => opsApi.replay(id));
}

// ── Rules ───────────────────────────────────────────────────────────────────

const DraftSchema = EngineConfigSchema.omit({ created_at: true });

export async function previewConfig(intake: unknown, draft: unknown) {
  const i = PatientIntakeSchema.safeParse(intake);
  const d = DraftSchema.safeParse(draft);
  if (!i.success || !d.success) return { ok: false as const, error: "The draft isn't valid." };
  return attempt(() => opsApi.preview(i.data, d.data));
}

export async function saveConfig(draft: unknown, note: string, activate: boolean) {
  const d = DraftSchema.omit({ version: true }).safeParse(draft);
  if (!d.success) return { ok: false as const, error: "The draft isn't valid." };
  if (note.trim().length < 3) {
    return { ok: false as const, error: "Say why you're making this change." };
  }
  const created_by = await operatorName();
  return attempt(
    () => opsApi.saveConfig({ config: d.data, note: note.trim(), created_by, activate }),
    refresh,
  );
}

export async function activateConfig(version: number) {
  return attempt(() => opsApi.activateConfig(version), refresh);
}

// ── Overrides ───────────────────────────────────────────────────────────────

const OverrideInput = z.object({
  type: z.enum(OVERRIDE_TYPES),
  clinician_id: z.string().min(1, "Choose a clinician."),
  boost_points: z.number().min(1).max(5).optional(),
  states: z.array(z.string()).default([]),
  reason: z.string().trim().min(3, "Give a reason (it's shown in the audit log)."),
  expires_in_days: z.number().int().min(0).max(365),
});

export async function createOverride(input: unknown) {
  const parsed = OverrideInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const o = parsed.data;
  const created_by = await operatorName();
  return attempt(
    () =>
      opsApi.createOverride({
        type: o.type,
        clinician_id: o.clinician_id,
        boost_points: o.type === "boost" ? o.boost_points : undefined,
        scope: o.states.length ? { states: o.states } : {},
        reason: o.reason,
        created_by,
        expires_at: o.expires_in_days
          ? new Date(Date.now() + o.expires_in_days * 86_400_000).toISOString()
          : null,
      }),
    refresh,
  );
}

export async function revokeOverride(id: string) {
  const by = await operatorName();
  return attempt(() => opsApi.revokeOverride(id, by), refresh);
}
