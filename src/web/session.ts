import { shallowRef } from "vue";

export interface Identity { username: string; displayName: string; permissions?: string[] }
export interface Session { token: string; identity: Identity }
export const session = shallowRef<Session | null>(null);
const oldKey = "knowledge-library:client-auth:v1";
const key = "knowledge-library:web-auth:v2:/api";
export function stored<T>(name: string): T | null {
  try {
    const raw = localStorage.getItem(name);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return (value?.type && "data" in value ? value.data : value) as T;
  } catch { return null; }
}
export function save(name: string, value: unknown): boolean {
  try { localStorage.setItem(name, JSON.stringify(value)); return true; }
  catch { return false; }
}
export function setSession(next: Session | null) {
  session.value = next;
  if (next) save(key, next);
  else { localStorage.removeItem(key); localStorage.removeItem(oldKey); }
}
export function restoreToken() {
  const candidate = stored<Session>(key) ?? stored<Session>(oldKey);
  return typeof candidate?.token === "string" ? candidate.token : "";
}

