import { api, ApiError } from "./api";
import { operationKey } from "./commands";
import type { UploadAsset } from "./contracts";
export interface Reference { key: string; name: string; contentType: string; assetId?: string; sha256?: string; status: "uploading" | "ready" | "unknown" | "failed"; message?: string }
export function reference(file: File): Reference {
  return { key: operationKey("source"), name: file.name, contentType: file.type, status: "uploading" };
}
export function checkAsset(a: UploadAsset | null | undefined) {
  if (!a || (a.status ?? a.state) !== "READY" || typeof (a.assetId ?? a.id) !== "string" || !/^[a-f0-9]{64}$/.test(a.sha256 || ""))
    throw new ApiError("未查到可用的原件，请保留原件后核对", 409, true);
  return { assetId: (a.assetId ?? a.id)!, sha256: a.sha256, status: "ready" as const, message: undefined };
}
export async function upload(item: Reference, file?: File) {
  try {
    const info = file ? await api.upload(file, item.key) : await api.uploadByKey(item.key);
    return { ...item, ...checkAsset(info) };
  } catch (e) {
    const status = !file || (e as ApiError).uncertain ? "unknown" : "failed";
    return { ...item, status: status as "unknown" | "failed", message: (e as Error).message };
  }
}

