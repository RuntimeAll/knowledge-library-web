import type { ProductReference } from "./contracts";

export interface OriginReference { taskId: string; resultId: string; resultVersion: number; manifestHash: string }
export interface ProductReferenceContext {
  kind: "PRODUCT_REFERENCE";
  action: "SET" | "CLEAR";
  snapshot?: (ProductReference & { versionNo?: number; originResult?: OriginReference | null }) | null;
  contextHash: string;
}
export interface ProductReferenceIntent {
  referenceProduct: ProductReference;
  originResult?: OriginReference;
  versionNo?: number;
}
function asId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}
export function productReferenceIntent(workId: unknown, versionId: unknown, origin?: Partial<OriginReference> | null, versionNo?: number): ProductReferenceIntent | null {
  if (!asId(workId) || !asId(versionId)) return null;
  if (origin && (!asId(origin.taskId) || !asId(origin.resultId) || !Number.isSafeInteger(origin.resultVersion) ||
    Number(origin.resultVersion) < 1 || !/^[a-f0-9]{64}$/.test(origin.manifestHash || "")))
    throw new Error("制作来源标识无法核对，请返回成品页重新选择");
  const originResult = origin && { taskId:origin.taskId!, resultId:origin.resultId!, resultVersion:origin.resultVersion!, manifestHash:origin.manifestHash! };
  return { referenceProduct:{workId,versionId}, ...(originResult ? { originResult } : {}), ...(Number.isSafeInteger(versionNo) ? {versionNo} : {}) };
}
/** A persisted draft's SET/CLEAR is authoritative; project only exact selectors, never the snapshot wrapper. */
export function frozenProductReference(context?: ProductReferenceContext | null): ProductReferenceIntent | null {
  if (context?.kind !== "PRODUCT_REFERENCE" || context.action === "CLEAR") return null;
  const s = context.snapshot;
  const intent = context.action === "SET" && s ? productReferenceIntent(s.workId,s.versionId,s.originResult,s.versionNo) : null;
  if (!intent) throw new Error("草稿成品参考无法核对，请刷新或重新选择");
  return intent;
}

