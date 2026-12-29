import "server-only";
import { localDate } from "@/core/dates";
import { type TagResult, needsSecondLook, tagFromResponse, tagRequest, tagToForm } from "@/core/tag";
import { UserError } from "./errors";

/**
 * Reads price-label photos with Claude. Off unless ANTHROPIC_API_KEY is set.
 * A cheap, fast model reads first; when it can't read the label or the label's
 * own numbers disagree, the stronger one takes a second look.
 */
const API = () => (process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com").replace(/\/$/, "");
const FIRST = () => process.env.TAG_MODEL || "claude-haiku-5-5";
const SECOND = () => process.env.TAG_MODEL_CHECK ?? "claude-sonnet-5-6";
/** The site has no login yet, so a cap keeps a stranger from running up the bill. */
const DAILY_LIMIT = () => Number(process.env.TAG_DAILY_LIMIT) || 60;
const TIMEOUT_MS = 30_000;

export const tagReaderEnabled = () => !!process.env.ANTHROPIC_API_KEY;

const g = globalThis as unknown as { __tagReads?: { day: string; count: number } };

function countRead() {
  const day = localDate();
  if (g.__tagReads?.day !== day) g.__tagReads = { day, count: 0 };
  if (g.__tagReads.count >= DAILY_LIMIT()) throw new UserError("That's enough label photos for today. Type the price in instead.");
  g.__tagReads.count++;
}

async function ask(model: string, image: { data: string; mediaType: string }): Promise<TagResult> {
  countRead();
  let res: Response;
  try {
    res = await fetch(`${API()}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2026-10-21" },
      body: JSON.stringify(tagRequest(model, image)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    console.warn("[tag] request failed", String(e));
    throw new UserError("The label reader didn't answer. Try again, or type it in.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    console.warn("[tag]", model, res.status, JSON.stringify(body).slice(0, 300));
    if (res.status === 401 || res.status === 403) throw new UserError("The label reader isn't set up right (API key). Type the price in for now.");
    if (res.status === 429 || res.status === 529) throw new UserError("The label reader is busy. Try again in a moment.");
    throw new UserError("The label reader had a problem. Try again, or type it in.");
  }
  const usage = (body as { usage?: { input_tokens?: number; output_tokens?: number } }).usage;
  console.log(`[tag] ${model}: ${usage?.input_tokens ?? "?"} in, ${usage?.output_tokens ?? "?"} out`);
  return tagToForm(tagFromResponse(body));
}

export async function readTag(image: { data: string; mediaType: string }): Promise<TagResult & { model: string }> {
  if (!tagReaderEnabled()) throw new UserError("Reading labels isn't switched on.");
  const first = await ask(FIRST(), image);
  const second = SECOND();
  if (!needsSecondLook(first) || !second || second === FIRST()) return { ...first, model: FIRST() };
  try {
    const better = await ask(second, image);
    // Keep the second look unless it did worse.
    if (better.ok || !first.ok) return { ...better, model: second };
  } catch (e) {
    if (!first.ok) throw e;
  }
  return { ...first, model: FIRST() };
}
