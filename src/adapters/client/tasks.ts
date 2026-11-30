import type {
  ClientAttachment,
  ClientConfig,
  ClientTaskDetail,
  ClientTaskPage,
  ClientTaskReceipt,
  ClientTemplateOption,
} from "../../core/client-task";
import {
  clientApiBase,
  ClientApiError,
  requestData,
  unwrap,
  type Envelope,
} from "./http";
import { readClientSession } from "./session";
import {
  downloadRemoteFile,
  openRemoteFile,
  type RemoteFile,
} from "../platform/remote-files";
export const clientTasksApi = {
  findOwnAsset: (uploadKey: string) =>
    requestData<{ assetId: string; sha256: string; status: string } | null>(
      `/knowledge/asset/by-key?externalKey=${encodeURIComponent(uploadKey)}`,
    ),
  submit: (operationKey: string, config: ClientConfig) =>
    requestData<ClientTaskReceipt>("/knowledge/client/tasks", "POST", {
      operationKey,
      config,
    }),
  list: (pageNum = 1, pageSize = 10) =>
    requestData<ClientTaskPage>(
      `/knowledge/client/tasks?pageNum=${pageNum}&pageSize=${pageSize}`,
    ),
  detail: (id: string) =>
    requestData<ClientTaskDetail>(
      `/knowledge/client/tasks/${encodeURIComponent(id)}`,
    ),
  templates: (taskType: string, exerciseTypeCode: string) =>
    requestData<ClientTemplateOption[]>(
      `/knowledge/experience-versions/options?taskType=${encodeURIComponent(taskType)}&exerciseTypeCode=${encodeURIComponent(exerciseTypeCode)}`,
    ).then((values) =>
      values.filter((item) =>
        item.schemaVersion == null || item.schemaVersion === "kb-layout-template/v1",
      ),
    ),
};
export async function uploadClientAttachment(
  file: ClientAttachment,
): Promise<{ assetId: string; sha256: string }> {
  if (file.assetId) return { assetId: file.assetId, sha256: file.sha256 || "" };
  const token = readClientSession()?.token;
  if (!token) throw new ClientApiError("请先登录", "401");
  return new Promise((resolve, reject) =>
    uni.uploadFile({
      url: `${clientApiBase()}/knowledge/asset/upload`,
      filePath: file.path,
      name: "file",
      header: { Authorization: `Bearer ${token}` },
      formData: { purpose: "SOURCE_ORIGINAL", idempotencyKey: file.uploadKey },
      success: (response) => {
        try {
          if (response.statusCode < 200 || response.statusCode >= 300)
            throw new ClientApiError(
              `资料上传失败（${response.statusCode}）`,
              String(response.statusCode),
            );
          const value = unwrap(
            JSON.parse(response.data) as Envelope<{
              assetId: string;
              sha256: string;
              status: string;
            }>,
          );
          if (!value || value.status !== "READY" || !value.assetId)
            throw new ClientApiError(
              "资料尚未就绪，请保留文件后重试",
              "ASSET_NOT_READY",
            );
          resolve({ assetId: String(value.assetId), sha256: value.sha256 });
        } catch (error) {
          reject(error);
        }
      },
      fail: () =>
        reject(
          new ClientApiError(
            "资料上传结果待核对，可按原上传键重试",
            "UPLOAD_UNKNOWN",
            true,
          ),
        ),
    }),
  );
}
export async function downloadClientFile(
  taskId: string,
  fileId: string,
  fileName: string,
  contentType = "application/pdf",
): Promise<void> {
  return downloadRemoteFile(clientFilePath(taskId, fileId), {
    fileName,
    contentType,
  });
}
export function clientFilePath(taskId: string, fileId: string) {
  return `/knowledge/client/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`;
}
export function openClientFile(
  taskId: string,
  fileId: string,
  file: RemoteFile,
) {
  return openRemoteFile(clientFilePath(taskId, fileId), file);
}
