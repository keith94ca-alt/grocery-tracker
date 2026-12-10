import "server-only";
import { NextResponse } from "next/server";
import { UserError } from "./errors";

/** Parse a JSON body. Requiring the JSON content type also stops plain cross-site form posts. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.includes("application/json")) throw new UserError("Expected a JSON body");
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    throw new UserError("Invalid JSON");
  }
}

export function isNotFound(e: unknown): boolean {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: unknown }).code === "P2025";
}

export function errorResponse(e: unknown) {
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
  if (isNotFound(e)) return NextResponse.json({ error: "That was already removed" }, { status: 404 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export function idParam(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new UserError("Bad id");
  return id;
}
