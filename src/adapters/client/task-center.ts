import { requestData } from "./http";
import { openRemoteFile, downloadRemoteFile } from "../platform/remote-files";
import type {
  CommandReceipt,
  DraftView,
  ManifestFile,
  SkillOption,
  TaskDetail,
  TaskRoundPage,
  TaskAction,
  TaskPage,
  TaskResult,
  TaskView,
} from "../../core/task-center";

export const taskCenterPath = "/knowledge/task-center";
export const taskCenterApi = {
  skills: () => requestData<SkillOption[]>(`${taskCenterPath}/skills`),
  list: (pageNum = 1, state = "") =>
    requestData<TaskPage<TaskView>>(
      `${taskCenterPath}/tasks?pageNum=${pageNum}&pageSize=10${state ? `&state=${encodeURIComponent(state)}` : ""}`,
    ),
  detail: (taskId: string) =>
    requestData<TaskDetail>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}`,
    ),
  rounds: (taskId: string, pageNum = 1) =>
    requestData<TaskRoundPage>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/rounds?pageNum=${pageNum}&pageSize=10`,
    ),
  results: (taskId: string, pageNum = 1) =>
    requestData<TaskPage<TaskResult>>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/results?pageNum=${pageNum}&pageSize=10`,
    ),
  result: (taskId: string, resultId: string) =>
    requestData<TaskResult>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/results/${encodeURIComponent(resultId)}`,
    ),
  events: (taskId: string, pageNum = 1) =>
    requestData<TaskPage<TaskAction>>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/events?pageNum=${pageNum}&pageSize=10`,
    ),
  draft: (draftId: string) =>
    requestData<DraftView>(
      `${taskCenterPath}/drafts/${encodeURIComponent(draftId)}`,
    ),
  post: (path: string, body: unknown) =>
    requestData<CommandReceipt | DraftView>(
      `${taskCenterPath}${path}`,
      "POST",
      body,
    ),
  findSubmission: (key: string) =>
    requestData<CommandReceipt>(
      `${taskCenterPath}/submission-operations/${encodeURIComponent(key)}`,
    ),
  findDraft: (key: string) =>
    requestData<DraftView>(
      `${taskCenterPath}/draft-operations/${encodeURIComponent(key)}`,
    ),
  findOperation: (taskId: string, key: string) =>
    requestData<CommandReceipt>(
      `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/operations/${encodeURIComponent(key)}`,
    ),
};
export function taskCenterFilePath(taskId: string, fileId: string): string {
  return `${taskCenterPath}/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`;
}
export function openTaskCenterFile(taskId: string, file: ManifestFile) {
  return openRemoteFile(taskCenterFilePath(taskId, file.fileId), {
    fileName: file.name,
    contentType: file.contentType,
  });
}
export function downloadTaskCenterFile(taskId: string, file: ManifestFile) {
  return downloadRemoteFile(taskCenterFilePath(taskId, file.fileId), {
    fileName: file.name,
    contentType: file.contentType,
  });
}
