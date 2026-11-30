import type { JsonValue } from "../core/task-center";
function codePoints(a: string, b: string): number {
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const delta = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (delta) return delta;
  }
  return x.length - y.length;
}
function stringValue(value: string): string {
  if (/[\uD800-\uDFFF]/u.test(value)) throw new Error("文字包含无效编码");
  return JSON.stringify(value);
}
export function canonical(value: JsonValue): string {
  if (value === null || typeof value === "boolean") return String(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("配置中含有非整数或超出范围的数值");
    return String(value);
  }
  if (typeof value === "string") return stringValue(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value).sort(codePoints).map(k => `${stringValue(k)}:${canonical(value[k])}`).join(",")}}`;
}
export async function specHash(value: unknown) {
  const bytes = new TextEncoder().encode(canonical(JSON.parse(JSON.stringify(value)) as JsonValue));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

