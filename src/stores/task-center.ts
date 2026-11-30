import { defineStore } from "pinia";
import { taskCenterApi } from "../adapters/client/task-center";
import { clientApiBase, ClientApiError } from "../adapters/client/http";
import { readClientSession } from "../adapters/client/session";
import { taskAvailability } from "../core/task-availability";
import {
  copySpec,
  continuationError,
  manualDraftSpec,
  editableProposalSpec,
  type ContinuationDraft,
  newTaskSpec,
  taskSpecError,
  type CommandReceipt,
  type DraftRef,
  type DraftView,
  type SkillOption,
  type TaskDetail,
  type TaskAttachment,
  type TaskSpec,
  type TaskView,
} from "../core/task-center";

export interface PendingTaskCommand {
  kind: "submit" | "draft" | "task" | "draft-message";
  path: string;
  operationKey: string;
  body: Record<string, unknown>;
  taskId?: string;
  taskType?: string;
}
export function taskOperationKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
function clone<T>(input: T): T {
  return JSON.parse(JSON.stringify(input)) as T;
}
function assertCommandResult(
  value: unknown,
): asserts value is CommandReceipt | DraftView {
  const row =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const hasId =
    (typeof row.taskId === "string" && !!row.taskId) ||
    (typeof row.draftId === "string" && !!row.draftId);
  if (
    !hasId ||
    typeof row.rowVersion !== "string" ||
    !row.rowVersion ||
    ![
      "PENDING",
      "RUNNING",
      "AWAITING_CONFIRMATION",
      "COMPLETED",
      "TERMINATED",
      "EDITING",
      "PENDING_TRIAGE",
      "TRIAGING",
      "PROPOSED",
      "CLOSED",
    ].includes(String(row.state))
  )
    throw new ClientApiError(
      "服务返回结果无法核对，请按原操作键查回",
      "RESPONSE_UNKNOWN",
      true,
    );
}
export const useTaskCenterStore = defineStore("task-center", {
  state: () => ({
    owner: "",
    token: "",
    accountGeneration: 0,
    listGeneration: 0,
    detailRequests: {} as Record<string, number>,
    draftRequests: {} as Record<string, number>,
    rows: [] as TaskView[],
    total: 0,
    pageNum: 1,
    stateFilter: "",
    loading: false,
    busy: false,
    details: {} as Record<string, TaskDetail>,
    drafts: {} as Record<string, DraftView>,
    skills: [] as SkillOption[],
    spec: newTaskSpec(),
    sourceDraft: null as DraftRef | null,
    manualSourceDraftId: "",
    chatText: "",
    chatAttachments: [] as TaskAttachment[],
    activeDraftId: "",
    continuations: {} as Record<string, ContinuationDraft>,
    pending: null as PendingTaskCommand | null,
  }),
  actions: {
    storageKey() {
      return `knowledge-library:task-center:v1:${clientApiBase()}:${this.owner}`;
    },
    syncSession(): boolean {
      const session = readClientSession();
      if (
        this.token === (session?.token || "") &&
        this.owner === (session?.identity.username || "")
      )
        return !!session;
      this.accountGeneration++;
      this.listGeneration++;
      this.owner = session?.identity.username || "";
      this.token = session?.token || "";
      this.rows = [];
      this.details = {};
      this.drafts = {};
      this.detailRequests = {};
      this.draftRequests = {};
      this.skills = [];
      this.total = 0;
      this.pageNum = 1;
      this.stateFilter = "";
      this.loading = false;
      this.busy = false;
      this.spec = newTaskSpec();
      this.sourceDraft = null;
      this.manualSourceDraftId = "";
      this.chatText = "";
      this.chatAttachments = [];
      this.activeDraftId = "";
      this.continuations = {};
      this.pending = null;
      if (session) {
        const saved = uni.getStorageSync(this.storageKey()) as {
          spec?: TaskSpec;
          sourceDraft?: DraftRef;
          manualSourceDraftId?: string;
          pending?: PendingTaskCommand;
          chatText?: string;
          chatAttachments?: TaskAttachment[];
          activeDraftId?: string;
          continuations?: Record<string, ContinuationDraft>;
        };
        if (saved?.spec) this.spec = copySpec(saved.spec);
        this.sourceDraft = saved?.sourceDraft || null;
        this.manualSourceDraftId = saved?.manualSourceDraftId || "";
        this.pending = saved?.pending || null;
        this.chatText = saved?.chatText || "";
        this.chatAttachments = saved?.chatAttachments || [];
        this.activeDraftId = saved?.activeDraftId || "";
        this.continuations = saved?.continuations || {};
      }
      return !!session;
    },
    persist() {
      if (!this.owner) return;
      uni.setStorageSync(this.storageKey(), {
        spec: clone(this.spec),
        sourceDraft: clone(this.sourceDraft),
        manualSourceDraftId: this.manualSourceDraftId,
        pending: clone(this.pending),
        chatText: this.chatText,
        chatAttachments: clone(this.chatAttachments),
        activeDraftId: this.activeDraftId,
        continuations: clone(this.continuations),
      });
    },
    assertCurrent(generation: number) {
      const token = readClientSession()?.token || "";
      if (generation !== this.accountGeneration || token !== this.token) {
        this.syncSession();
        throw new ClientApiError("登录身份已变化，请重新读取", "401");
      }
    },
    startSpec(taskType: string) {
      if (this.pending)
        throw new ClientApiError("请先核对未完成的请求", "PENDING_COMMAND");
      this.spec = newTaskSpec(taskType);
      this.sourceDraft = null;
      this.manualSourceDraftId = "";
      const skill = this.skills.find((item) => item.taskType === taskType);
      if (skill)
        this.spec.skillRef = {
          skillId: skill.skillId,
          skillVersion: skill.skillVersion,
        };
      this.persist();
    },
    async loadSkills() {
      if (!this.syncSession()) return;
      const gen = this.accountGeneration;
      const value = await taskCenterApi.skills();
      this.assertCurrent(gen);
      this.skills = value;
    },
    async loadPage(page = 1, filter?: string) {
      const requestedFilter = filter ?? this.stateFilter;
      if (!this.syncSession()) return;
      const gen = this.accountGeneration;
      const request = ++this.listGeneration;
      this.loading = true;
      try {
        const value = await taskCenterApi.list(page, requestedFilter);
        this.assertCurrent(gen);
        if (request !== this.listGeneration) return;
        this.rows = value.rows;
        this.total = value.total;
        this.pageNum = value.pageNum;
        this.stateFilter = requestedFilter;
      } finally {
        if (request === this.listGeneration) this.loading = false;
      }
    },
    async loadDetail(id: string) {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      const gen = this.accountGeneration;
      const request = (this.detailRequests[id] || 0) + 1;
      this.detailRequests[id] = request;
      const value = await taskCenterApi.detail(id);
      this.assertCurrent(gen);
      if (this.detailRequests[id] === request) this.details[id] = value;
      return value;
    },
    async loadDraft(id: string) {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      const gen = this.accountGeneration;
      const request = (this.draftRequests[id] || 0) + 1;
      this.draftRequests[id] = request;
      const value = await taskCenterApi.draft(id);
      this.assertCurrent(gen);
      if (this.draftRequests[id] === request) this.drafts[id] = value;
      return value;
    },
    async send(command: PendingTaskCommand) {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      const availability = taskAvailability.forCommand(
        command,
        command.taskId
          ? this.details[command.taskId]?.specSnapshot.taskType
          : "",
      );
      if (availability && !availability.available)
        throw new ClientApiError(
          availability.message,
          "TASK_TYPE_NOT_AVAILABLE",
        );
      if (this.busy) throw new ClientApiError("正在处理当前操作", "BUSY");
      if (this.pending && this.pending.operationKey !== command.operationKey)
        throw new ClientApiError(
          "请先查回或原样补交上一次请求",
          "PENDING_COMMAND",
        );
      const gen = this.accountGeneration;
      if (command.taskId)
        this.detailRequests[command.taskId] =
          (this.detailRequests[command.taskId] || 0) + 1;
      const draftId = command.path.match(/^\/drafts\/([^/]+)\//)?.[1];
      if (draftId)
        this.draftRequests[draftId] = (this.draftRequests[draftId] || 0) + 1;
      this.pending = clone(command);
      this.persist();
      this.busy = true;
      try {
        const value = await taskCenterApi.post(
          command.path,
          clone(command.body),
        );
        this.assertCurrent(gen);
        assertCommandResult(value);
        this.pending = null;
        if (command.taskId && command.path.endsWith("/continue"))
          delete this.continuations[command.taskId];
        if (
          command.kind === "draft-message" &&
          command.path.endsWith("/messages")
        ) {
          const original = String(command.body.message || "");
          if (
            this.chatText.trim() === original ||
            (!this.chatText.trim() && original === "请根据附件整理制作要求")
          ) {
            this.chatText = "";
            this.chatAttachments = [];
          }
        }
        if ("draftId" in value && value.draftId) {
          this.drafts[value.draftId] = value;
          this.activeDraftId = value.draftId;
        }
        this.persist();
        return value;
      } catch (error) {
        if (
          gen === this.accountGeneration &&
          error instanceof ClientApiError &&
          !error.uncertain &&
          /^(400|403|404|409|422|429)$/.test(error.code)
        ) {
          this.pending = null;
          this.persist();
        }
        throw error;
      } finally {
        if (gen === this.accountGeneration) this.busy = false;
      }
    },
    async submit() {
      const error = taskSpecError(this.spec);
      if (error) throw new ClientApiError(error, "INVALID_SPEC");
      const key = taskOperationKey("submit");
      return (await this.send({
        kind: "submit",
        path: "/tasks",
        operationKey: key,
        body: {
          schemaVersion: "task-center/v1",
          operationKey: key,
          origin: this.sourceDraft ? "WEB_CHAT" : "WEB_FUNCTION",
          draftRef: clone(this.sourceDraft),
          spec: copySpec(this.spec),
        },
      })) as CommandReceipt;
    },
    continuationDraft(taskId: string): ContinuationDraft {
      if (!this.continuations[taskId])
        this.continuations[taskId] = { supplement: "", attachments: [] };
      return this.continuations[taskId];
    },
    async continueTask(task: TaskDetail) {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      const draft = this.continuationDraft(task.taskId);
      const error = continuationError(draft);
      if (error) throw new ClientApiError(error, "INVALID_CONTINUATION");
      return this.command(task, "continue", {
        supplement: draft.supplement.trim(),
        attachments: clone(draft.attachments),
      });
    },
    async command(
      task: TaskDetail,
      action: string,
      body: Record<string, unknown>,
    ) {
      const key = taskOperationKey(action);
      return (await this.send({
        kind: "task",
        taskId: task.taskId,
        taskType: task.specSnapshot.taskType,
        path: `/tasks/${encodeURIComponent(task.taskId)}/${action}`,
        operationKey: key,
        body: {
          operationKey: key,
          expectedRowVersion: task.rowVersion,
          ...clone(body),
        },
      })) as CommandReceipt;
    },
    async replayPending() {
      if (!this.pending)
        throw new ClientApiError("没有待核对请求", "NO_PENDING");
      return this.send(clone(this.pending));
    },
    async findPending() {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      if (this.busy) throw new ClientApiError("正在核对当前请求", "BUSY");
      if (!this.pending)
        throw new ClientApiError("没有待核对请求", "NO_PENDING");
      const command = clone(this.pending),
        gen = this.accountGeneration;
      this.busy = true;
      try {
        let value: CommandReceipt | DraftView;
        if (command.kind === "submit")
          value = await taskCenterApi.findSubmission(command.operationKey);
        else if (command.kind === "draft")
          value = await taskCenterApi.findDraft(command.operationKey);
        else if (command.taskId)
          value = await taskCenterApi.findOperation(
            command.taskId,
            command.operationKey,
          );
        else
          throw new ClientApiError(
            "会话消息可点击“原样补交”按原键查回",
            "MANUAL_REPLAY",
          );
        this.assertCurrent(gen);
        assertCommandResult(value);
        this.pending = null;
        if (command.taskId && command.path.endsWith("/continue"))
          delete this.continuations[command.taskId];
        if ("draftId" in value) {
          this.drafts[value.draftId] = value;
          this.activeDraftId = value.draftId;
        }
        this.persist();
        return value;
      } finally {
        if (gen === this.accountGeneration) this.busy = false;
      }
    },
    useManualDraft(draft: DraftView, taskType: string) {
      if (!this.syncSession()) throw new ClientApiError("请先登录", "401");
      const current = this.drafts[draft.draftId];
      if (
        !current ||
        current.rowVersion !== draft.rowVersion ||
        current.draftRevision !== draft.draftRevision
      )
        throw new ClientApiError(
          "对话身份或版本已变化，请重新读取",
          "STALE_DRAFT",
        );
      if (this.busy || this.pending)
        throw new ClientApiError("请先查回当前未完成请求", "PENDING_COMMAND");
      this.spec = manualDraftSpec(draft, taskType, this.skills);
      this.sourceDraft = null;
      this.manualSourceDraftId = draft.draftId;
      this.persist();
    },
    useProposal(draft: DraftView, spec: TaskSpec) {
      if (!draft.proposalHash)
        throw new ClientApiError("当前建议已失效，请刷新会话", "STALE_DRAFT");
      this.spec = editableProposalSpec(spec);
      this.manualSourceDraftId = "";
      this.sourceDraft = {
        draftId: draft.draftId,
        draftRevision: draft.draftRevision,
        proposalHash: draft.proposalHash,
        expectedRowVersion: draft.rowVersion,
      };
      this.persist();
    },
  },
});
