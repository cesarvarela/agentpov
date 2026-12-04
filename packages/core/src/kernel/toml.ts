/**
 * `@agentpov/core/toml`: a TOML parser for any provider's file, renderer-safe
 * (no disk access). Values come back the way they cross Electron's IPC
 * boundary: integers past JavaScript's safe range as `bigint`, dates as their
 * ISO text.
 */
import { parse } from "smol-toml";

function isTable(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && !(value instanceof Date);
}

/** Parses a TOML document; throws on invalid TOML or an integer outside the signed 64-bit range. */
export function parseToml(content: string): Record<string, unknown> {
  // Electron's structured clone preserves bigint, NaN and infinities. Normalize
  // TOML dates to their original textual precision before losing the subclass.
  const parsed = parse(content, { integersAsBigInt: "asNeeded" });
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, transportValue(value)]));
}

function transportValue(value: unknown): unknown {
  if (typeof value === "bigint" && (value < -(1n << 63n) || value >= (1n << 63n))) {
    throw new RangeError("TOML integer exceeds the signed 64-bit range");
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(transportValue);
  if (isTable(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, transportValue(child)]));
  }
  return value;
}
