import "server-only";
import { NextResponse } from "next/server";
import { publicError } from "@/lib/server/public-error";

const headers = { "cache-control": "no-store" };
export const ok = (value: unknown) => NextResponse.json(value, { headers });
export const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers });
export function failed(where: string, e: unknown) {
  publicError(where, e);
  return refuse(503, "The chain could not be read right now. Try again in a minute.");
}
