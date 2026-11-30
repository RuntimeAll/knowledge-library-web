import { session, setSession, type Identity } from "./session";
import type { CommandReceipt, DraftView, SkillOption, TaskDetail, TaskPage, TaskRoundPage, TaskResult, TaskView } from "../core/task-center";
import type { ProductDetail, ProductPage, ProductVersion } from "../core/product-library";
import type { CatalogItem, ConfigSchema, PreferenceView, TemplateCandidate, UploadAsset, OriginPage, ThreadRow } from "./contracts";

export class ApiError extends Error {
  constructor(message: string, public code: number, public uncertain = false) { super(message); }
}
interface Envelope<T> { code: number; msg?: string; data?: T; token?: string }
type Method = "GET" | "POST" | "PUT";
const base = "/api";
async function request(path: string, method: Method, data?: unknown, auth: string | false = session.value?.token ?? "") {
  if (!path.startsWith("/") || path.startsWith("//")) throw new ApiError("接口路径无效", 400);
  if (auth === "") throw new ApiError("请先登录", 401);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const headers = new Headers(auth ? { Authorization: `Bearer ${auth}` } : {});
    const multipart = data instanceof FormData;
    if (data !== undefined && !multipart) headers.set("Content-Type", "application/json");
    const response = await fetch(base + path, {
      method, headers, body: data === undefined ? undefined : multipart ? data : JSON.stringify(data),
      signal: controller.signal, redirect: "error", cache: "no-store",
    });
    assertSession(auth, response.status);
    if (!response.ok) {
      const info = await response.json().catch(() => null);
      assertSession(auth, response.status);
      throw new ApiError(info?.msg || `请求未完成（${response.status}）`, response.status, method !== "GET" && response.status >= 500);
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("连接未完成，请核对本次请求", 0, method !== "GET");
  } finally { clearTimeout(timeout); }
}
function assertSession(auth: string | false, status?: number) {
  if (auth && session.value?.token && session.value.token !== auth) throw new ApiError("登录身份已变化", 401);
  if (auth && status === 401 && session.value?.token === auth) setSession(null);
}
export async function envelope<T>(path: string, method: Method = "GET", data?: unknown, auth: string | false = session.value?.token ?? "") {
  const before = session.value;
  const response = await request(path, method, data, auth);
  const body = await response.json().catch(() => null) as Envelope<T> | null;
  if (before && session.value !== before) throw new ApiError("登录身份已变化", 401);
  if (body?.code !== 200) {
    assertSession(auth, body?.code);
    throw new ApiError(body?.msg || "服务返回无法核对", body?.code ?? 502, method !== "GET" && (!body || body.code >= 500));
  }
  return body;
}
export async function data<T>(path: string, method: Method = "GET", payload?: unknown): Promise<T> {
  return (await envelope<T>(path, method, payload)).data as T;
}
export async function identity(token: string): Promise<Identity> {
  const body = await envelope<never>("/getInfo", "GET", undefined, token) as Envelope<never> & { user?: { userName?: string; nickName?: string }; permissions?: string[] };
  if (!body.user?.userName) throw new ApiError("无法核对当前登录账号", 401);
  return { username: body.user.userName, displayName: body.user.nickName || body.user.userName, permissions: body.permissions };
}
const tc = "/knowledge/task-center";
const products = "/knowledge/product-library";
export const segment = encodeURIComponent;
export function query(fields: Record<string, string | number | boolean | string[] | null | undefined>) {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) v.forEach(value => out.append(k, value));
    else if (v !== null && v !== undefined && v !== "") out.set(k, String(v));
  }
  return out.toString();
}
export const api = {
  catalog: () => data<(CatalogItem & SkillOption)[]>(tc + "/skills"),
  schema: (item: CatalogItem, subject?: string) => data<ConfigSchema>(`${tc}/skills/${segment(item.skillId)}/schema?${query({ version: item.skillVersion, subject })}`),
  prefs: () => data<PreferenceView>(tc + "/workspace-preferences"),
  updatePrefs: (body: unknown) => data<PreferenceView>(tc + "/workspace-preferences", "PUT", body),
  threads: (pageNum: number, keyword = "", state = "") => data<TaskPage<ThreadRow>>(`${tc}/workspace-threads?${query({ pageNum, pageSize: 15, keyword, state })}`),
  threadRounds: (id: string, pageNum: number) => data<TaskRoundPage>(`${tc}/workspace-threads/${segment(id)}/rounds?pageNum=${pageNum}&pageSize=15`),
  tasks: (pageNum: number, state = "") => data<TaskPage<TaskView>>(`${tc}/tasks?${query({ pageNum, pageSize: 15, state })}`),
  task: (id: string) => data<TaskDetail>(`${tc}/tasks/${segment(id)}`),
  rounds: (id: string, pageNum: number) => data<TaskRoundPage>(`${tc}/tasks/${segment(id)}/rounds?pageNum=${pageNum}&pageSize=15`),
  result: (id: string, result: string) => data<TaskResult>(`${tc}/tasks/${segment(id)}/results/${segment(result)}`),
  draft: (id: string) => data<DraftView>(`${tc}/drafts/${segment(id)}`),
  post: (path: string, body: unknown) => data<DraftView | CommandReceipt>(tc + path, "POST", body),
  findDraft: (key: string) => data<DraftView>(`${tc}/draft-operations/${segment(key)}`),
  findDraftMessage: (id: string, key: string) => data<DraftView>(`${tc}/drafts/${segment(id)}/message-operations/${segment(key)}`),
  findSubmission: (key: string) => data<CommandReceipt>(`${tc}/submission-operations/${segment(key)}`),
  findOperation: (id: string, key: string) => data<CommandReceipt>(`${tc}/tasks/${segment(id)}/operations/${segment(key)}`),
  upload: (file: File, key: string) => {
    const body = new FormData();
    body.set("file", file);
    body.set("purpose", "TASK_PRIVATE_INPUT");
    body.set("idempotencyKey", key);
    return data<UploadAsset>("/knowledge/asset/upload", "POST", body);
  },
  uploadByKey: (key: string) => data<UploadAsset>(`/knowledge/asset/by-key?${query({ externalKey: key })}`),
  templates: (fields: Record<string, string | undefined>) => data<TemplateCandidate[]>(`/knowledge/experience-versions/options?${query({ ...fields, selectionMode: "LATEST_PER_TEMPLATE" })}`),
  template: (id: string) => data<TemplateCandidate>(`/knowledge/experience-versions/${segment(id)}`),
  productList: (fields: Record<string, string | number | string[] | undefined>) => data<ProductPage>(`${products}/list?${query(fields)}`),
  product: (id: string) => data<ProductDetail>(`${products}/${segment(id)}`),
  productVersion: (id: string, version: string) => data<ProductVersion>(`${products}/${segment(id)}/versions/${segment(version)}`),
  origins: (id: string, version: string, pageNum: number) => data<OriginPage>(`${products}/${segment(id)}/versions/${segment(version)}/origins?pageNum=${pageNum}&pageSize=15`),
  outlineOptions: () => data<{ subjects: { code: string; name: string }[] }>("/knowledge/outline/options"),
  taskFile: (id: string, file: string) => `${tc}/tasks/${segment(id)}/files/${segment(file)}`,
  productFile: (id: string, member: string) => `${products}/${segment(id)}/files/${segment(member)}`,
};
export async function fileBlob(path: string, contentType: string): Promise<Blob> {
  if (!/^\/knowledge\/(?:(?:product-library|task-center\/tasks|client\/tasks)\/[\w-]+\/files\/[\w-]+|asset\/[\w-]+\/content)$/.test(path))
    throw new ApiError("文件路径无效", 400);
  const before = session.value;
  const response = await request(path, "GET");
  if ((response.headers.get("content-type") || "").includes("json") && !response.headers.get("content-disposition")) {
    const error = await response.json().catch(() => null);
    assertSession(before?.token ?? false, error?.code);
    throw new ApiError(error?.msg || "文件暂时不可取用", error?.code ?? 502);
  }
  const bytes = await response.arrayBuffer();
  if (!before || session.value !== before) throw new ApiError("登录身份已变化", 401);
  if (!bytes.byteLength) throw new ApiError("文件没有内容", 502);
  return new Blob([bytes], { type: contentType || "application/octet-stream" });
}

