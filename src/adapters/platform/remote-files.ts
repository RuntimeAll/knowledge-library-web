import { ClientApiError, clientApiBase } from "../client/http";
import { readClientSession } from "../client/session";
import { productFileKind } from "../../core/product-library";
export interface RemoteFile {
  fileName: string;
  contentType: string;
}
export interface RemotePreview {
  kind: "pdf" | "image" | "video" | "html";
  url: string;
  html: string;
  title: string;
}
export function trustedFilePath(path: string): string {
  if (
    !/^\/knowledge\/(?:product-library\/[A-Za-z0-9_-]+\/files\/[A-Za-z0-9_-]+|client\/tasks\/[A-Za-z0-9_-]+\/files\/[A-Za-z0-9_-]+|task-center\/tasks\/[A-Za-z0-9_-]+\/files\/[A-Za-z0-9_-]+)$/.test(
      path,
    )
  )
    throw new ClientApiError("文件路径无效", "INVALID_FILE_PATH");
  return path;
}
function session() {
  const token = readClientSession()?.token;
  if (!token) throw new ClientApiError("请先登录", "401");
  return token;
}
function ensureSameSession(token: string) {
  if (token !== readClientSession()?.token)
    throw new ClientApiError("登录身份已变化，请重新读取文件", "401");
}
// #ifdef H5
async function remoteBlob(path: string, contentType: string): Promise<Blob> {
  const token = session();
  const response = await fetch(`${clientApiBase()}${trustedFilePath(path)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  ensureSameSession(token);
  if (!response.ok)
    throw new ClientApiError(
      response.status === 403
        ? "当前账号无权取用该文件"
        : `文件暂时无法下载（${response.status}）`,
      String(response.status),
    );
  if (
    (response.headers.get("content-type") || "").includes("json") &&
    !response.headers.get("content-disposition")
  ) {
    const body = await response.json();
    throw new ClientApiError(
      body.msg || "文件暂时不可取用",
      String(body.code || "DOWNLOAD_REJECTED"),
    );
  }
  const bytes = await response.arrayBuffer();
  ensureSameSession(token);
  return new Blob([bytes], { type: contentType || "application/octet-stream" });
}
// #endif
// #ifndef H5
async function remoteTemporaryFile(path: string): Promise<string> {
  const token = session();
  const filePath = await new Promise<string>((resolve, reject) =>
    uni.downloadFile({
      url: `${clientApiBase()}${trustedFilePath(path)}`,
      header: { Authorization: `Bearer ${token}` },
      success: (value) =>
        value.statusCode === 200
          ? resolve(value.tempFilePath)
          : reject(
              new ClientApiError(
                value.statusCode === 403
                  ? "当前账号无权取用该文件"
                  : "文件暂时不可取用",
                String(value.statusCode),
              ),
            ),
      fail: () =>
        reject(
          new ClientApiError("文件下载未完成，请稍后重试", "DOWNLOAD_FAILED"),
        ),
    }),
  );
  ensureSameSession(token);
  return filePath;
}
// #endif
export async function downloadRemoteFile(
  path: string,
  file: RemoteFile,
): Promise<void> {
  // #ifdef H5
  const blobUrl = URL.createObjectURL(await remoteBlob(path, file.contentType));
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = file.fileName;
  anchor.hidden = true;
  let clicked = false;
  try {
    document.body.appendChild(anchor);
    anchor.click();
    clicked = true;
  } finally {
    anchor.remove();
    // A click hands the URL to the browser; it does not confirm a saved file.
    // Allow WebKit's download handoff time before releasing the Blob URL.
    if (clicked) setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    else URL.revokeObjectURL(blobUrl);
  }
  return;
  // #endif
  // #ifndef H5
  await openRemoteFile(path, file);
  // #endif
}
export async function openRemoteFile(
  path: string,
  file: RemoteFile,
): Promise<RemotePreview | null> {
  const kind = productFileKind(file);
  // #ifdef H5
  const blob = await remoteBlob(path, file.contentType);
  if (kind === "html")
    return { kind, url: "", html: await blob.text(), title: file.fileName };
  if (kind === "pdf" || kind === "image" || kind === "video")
    return {
      kind,
      url: URL.createObjectURL(blob),
      html: "",
      title: file.fileName,
    };
  throw new ClientApiError(
    "此格式请使用下载，在本机应用中打开",
    "PREVIEW_UNSUPPORTED",
  );
  // #endif
  // #ifndef H5
  if (kind === "html" || kind === "video" || kind === "other")
    throw new ClientApiError(
      "当前平台暂不支持此格式预览，请在 Web 成品库下载后打开",
      "PREVIEW_UNSUPPORTED",
    );
  const filePath = await remoteTemporaryFile(path);
  if (kind === "image") {
    await new Promise<void>((resolve, reject) =>
      uni.previewImage({
        urls: [filePath],
        success: () => resolve(),
        fail: reject,
      }),
    );
  } else {
    await new Promise<void>((resolve, reject) =>
      uni.openDocument({
        filePath,
        fileType: kind === "pdf" ? "pdf" : undefined,
        showMenu: true,
        success: () => resolve(),
        fail: () =>
          reject(
            new ClientApiError(
              "本机暂无可打开此文件的应用，请使用 Web 下载查看",
              "OPEN_FAILED",
            ),
          ),
      }),
    );
  }
  return null;
  // #endif
}
export function closeRemotePreview(preview: RemotePreview | null): void {
  // #ifdef H5
  if (preview?.url) URL.revokeObjectURL(preview.url);
  // #endif
  // #ifndef H5
  void preview;
  // #endif
}
