import { Redis } from "@upstash/redis";
import { createHmac } from "crypto";

/**
 * Our own record of quiz completions, so follow-ups can be timed from the
 * actual completion rather than MailerLite's subscribed_at (which is the date
 * someone first joined the LIST — wrong for anyone who was on it before they
 * took the quiz). Also the opt-out and customer flags the follow-up cron
 * checks before sending anything.
 */

let redis: Redis | null = null;
function getRedis(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  redis = new Redis({ url, token });
  return redis;
}

const KEY = "quiz:completions";
export interface Completion { email: string; slug: string; name?: string; stage?: string; ts: number;
  /** question id → chosen option indexes (since 2026-11-11), and the runner-up slug */
  answers?: Record<string, number[]>; runnerUp?: string }

export async function recordQuizCompletion(
  email: string, slug: string, name?: string, stage?: string | null,
  answers?: Record<string, number[]>, runnerUp?: string | null,
): Promise<void> {
  const r = getRedis(); if (!r) return;
  const ts = Date.now();
  // The answers are option indexes, never free text. They ride along so a
  // report bought later (the day-2 email, another device) is still written
  // from what this person said, not from the path alone.
  const hasAnswers = answers && Object.keys(answers).length > 0;
  const member = JSON.stringify({
    e: email.toLowerCase(), s: slug, n: name || "",
    ...(stage ? { st: stage } : {}), ...(hasAnswers ? { a: answers } : {}), ...(runnerUp ? { ru: runnerUp } : {}),
  });
  await r.zadd(KEY, { score: ts, member });
}

// Upstash auto-deserializes JSON members by default. Older clients may return strings.
export function decodeCompletion(raw: unknown, score: unknown): Completion | null {
  try {
    const m = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!m || typeof m.e !== "string" || !m.e.includes("@") ||
        typeof m.s !== "string" || !m.s || !Number.isFinite(Number(score))) return null;
    return { email: m.e.trim().toLowerCase(), slug: m.s, name: typeof m.n === "string" ? m.n : undefined,
      stage: m.st || undefined, ts: Number(score), answers: m.a || undefined, runnerUp: m.ru || undefined };
  } catch { return null; }
}

/** Completions whose timestamp falls in [fromMs, toMs]. */
export async function completionsBetween(fromMs: number, toMs: number): Promise<Completion[]> {
  const r = getRedis(); if (!r) return [];
  const rows = (await r.zrange(KEY, fromMs, toMs, { byScore: true, withScores: true })) as (string | number)[];
  const out: Completion[] = [];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const c = decodeCompletion(rows[i], rows[i + 1]);
    if (c) out.push(c);
  }
  return out;
}

/** The newest completion for an address: what a buyer's report falls back on
 *  when their checkout inputs have expired. Scans newest first. */
export async function latestCompletionFor(email: string): Promise<Completion | null> {
  const r = getRedis(); if (!r) return null;
  const want = email.trim().toLowerCase();
  if (!want) return null;
  const rows = (await r.zrange(KEY, 0, -1, { rev: true, withScores: true })) as (string | number)[];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const c = decodeCompletion(rows[i], rows[i + 1]);
    if (c?.email === want) return c;
  }
  return null;
}

export async function isUnsubscribed(email: string): Promise<boolean> {
  const r = getRedis(); if (!r) return false;
  return !!(await r.get(`unsub:${email.toLowerCase()}`));
}
export async function markUnsubscribed(email: string): Promise<void> {
  const r = getRedis(); if (!r) return;
  await r.set(`unsub:${email.toLowerCase()}`, "1");
}
export async function isCustomer(email: string): Promise<boolean> {
  const r = getRedis(); if (!r) return false;
  return !!(await r.get(`customer:${email.toLowerCase()}`));
}
export async function markCustomer(email: string): Promise<void> {
  const r = getRedis(); if (!r) return;
  await r.set(`customer:${email.toLowerCase()}`, "1");
}

/** Ground buyers, keyed by email, holding what they paid in cents. The full
 *  program's checkout reads this to take that amount off, so nobody pays for
 *  Week 1 twice. No expiry: the credit is good whenever OS launches. */
/** A buyer's course progress, keyed by Stripe session so it follows them across browsers. No expiry. */
export async function saveCourseProgress(sid: string, data: object): Promise<boolean> {
  const r = getRedis(); if (!r) return false;
  await r.set(`course:progress:${sid}`, JSON.stringify({ ...data, savedAt: Date.now() }));
  return true;
}
export async function loadCourseProgress(sid: string): Promise<{ progress: any | null; store: boolean }> {
  const r = getRedis(); if (!r) return { progress: null, store: false };
  const v = await r.get<string | object>(`course:progress:${sid}`);
  if (!v) return { progress: null, store: true };
  try { return { progress: typeof v === "string" ? JSON.parse(v) : v, store: true }; } catch { return { progress: null, store: true }; }
}
export async function markGroundBuyer(email: string, cents: number, sessionId: string): Promise<void> {
  const r = getRedis(); if (!r) return;
  await r.set(`ground:${email.toLowerCase()}`, JSON.stringify({ cents, sid: sessionId, at: Date.now() }));
}
export async function groundCreditFor(email: string): Promise<{ cents: number; sid: string } | null> {
  const r = getRedis(); if (!r) return null;
  const v = await r.get<string | { cents: number; sid: string }>(`ground:${email.toLowerCase()}`);
  if (!v) return null;
  try { return typeof v === "string" ? JSON.parse(v) : v; } catch { return null; }
}
export async function clearGroundBuyer(email: string): Promise<void> {
  const r = getRedis(); if (!r) return;
  await r.del(`ground:${email.toLowerCase()}`);
}
/** A refunded purchase loses access: the cookie still verifies, this says no. */
export async function revokeAccess(sessionId: string): Promise<void> {
  const r = getRedis(); if (!r) return;
  await r.set(`revoked:${sessionId}`, "1");
}
export async function isAccessRevoked(sessionId: string): Promise<boolean> {
  const r = getRedis(); if (!r) return false;
  return !!(await r.get(`revoked:${sessionId}`));
}

/** Signed opt-out link. Keyed on CRON_SECRET so no extra env var is needed. */
export function unsubToken(email: string): string {
  const secret = process.env.CRON_SECRET || "";
  return createHmac("sha256", secret).update(email.toLowerCase()).digest("hex").slice(0, 32);
}
export function unsubUrl(email: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://app.slptransitions.com";
  return `${base}/api/unsubscribe?e=${encodeURIComponent(email)}&t=${unsubToken(email)}`;
}
