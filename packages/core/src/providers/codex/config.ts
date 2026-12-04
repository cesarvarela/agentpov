import { parse } from "smol-toml";
import type { CodexSetting, CodexSettingsLayer, CodexSource } from "./types.js";

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
export function isTable(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && !(value instanceof Date);
}
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
export function string(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Browser-safe TOML entry point, also used by Codex's source viewers (`@agentpov/core/codex-config`). */
export function parseCodexToml(content: string): Record<string, unknown> {
  // Electron's structured clone preserves bigint, NaN and infinities. Normalize
  // TOML dates to their original textual precision before losing the subclass.
  const parsed = parse(content, { integersAsBigInt: "asNeeded" });
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, transportValue(value)]));
}

function transportValue(value: unknown): unknown {
  if (typeof value === "bigint" && (value < -(1n << 63n) || value >= (1n << 63n))) {
    throw new RangeError("TOML integer exceeds Codex's signed 64-bit range");
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(transportValue);
  if (isTable(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, transportValue(child)]));
  }
  return value;
}

export function codexKeyPath(parts: readonly string[]): string {
  return parts.map(part => /^[\w-]+$/.test(part) ? part : JSON.stringify(part)).join(".");
}

export const PROJECT_IGNORED_KEYS = new Set([
  "openai_base_url", "chatgpt_base_url", "apps_mcp_product_sku", "model_provider",
  "model_providers", "notify", "profile", "profiles", "experimental_realtime_ws_base_url", "otel",
]);

/** Tables merge recursively; arrays and scalars replace. Keep leaf provenance. */
export function mergeCodexSettings(layers: CodexSettingsLayer[]): {
  values: Record<string, unknown>; entries: CodexSetting[];
} {
  const values: Record<string, unknown> = Object.create(null);
  const sources = new Map<string, CodexSource>();
  function merge(target: Record<string, unknown>, input: Record<string, unknown>, source: CodexSource, prefix: string[] = []) {
    for (const [key, value] of Object.entries(input)) {
      const path = [...prefix, key];
      if (isTable(value)) {
        if (!Object.hasOwn(target, key) || !isTable(target[key])) target[key] = Object.create(null);
        merge(target[key] as Record<string, unknown>, value, source, path);
      } else {
        Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
        sources.set(JSON.stringify(path), source);
      }
    }
  }
  for (const layer of layers) {
    if (!layer.active) continue;
    const input = layer.layer === "project"
      ? Object.fromEntries(Object.entries(layer.values).filter(([key]) => !PROJECT_IGNORED_KEYS.has(key)))
      : layer.values;
    merge(values, input, layer);
  }
  const entries: CodexSetting[] = [];
  function flatten(table: Record<string, unknown>, prefix: string[] = []) {
    for (const [key, value] of Object.entries(table)) {
      const path = [...prefix, key];
      if (isTable(value)) flatten(value, path);
      else {
        const source = sources.get(JSON.stringify(path));
        if (source) entries.push({ path: source.path, layer: source.layer,
          key: codexKeyPath(path), value });
      }
    }
  }
  flatten(values);
  return { values, entries };
}
