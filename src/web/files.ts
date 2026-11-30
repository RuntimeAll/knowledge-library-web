import { shallowRef, watch } from "vue";
import { fileBlob } from "./api";
import { session } from "./session";
export interface FileAccess { path: string; name: string; contentType: string; sha256?: string }
export const preview = shallowRef<FileAccess>();
watch(session, () => { preview.value = undefined; }, { flush: "sync" });
export function openFile(item: FileAccess) { preview.value = item; }
export function saveBlob(bytes: Blob, name: string) {
  const url = URL.createObjectURL(bytes);
  const a = document.createElement("a");
  a.href = url; a.download = Array.from(name, c => c === "/" || c === "\\" || c.charCodeAt(0) < 32 ? "-" : c).join(""); a.hidden = true;
  document.body.append(a);
  try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
export async function checkedBlob(file: FileAccess) {
  const before = session.value;
  const bytes = await fileBlob(file.path, file.contentType);
  if (file.sha256) {
    const digest = await crypto.subtle.digest("SHA-256", await bytes.arrayBuffer());
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    if (hex !== file.sha256.toLowerCase()) throw new Error("文件校验未通过，未交给浏览器保存");
  }
  if (!before || before !== session.value) throw new Error("登录身份已变化");
  return bytes;
}
export async function downloadFile(file: FileAccess) { saveBlob(await checkedBlob(file), file.name); }

