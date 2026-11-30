export type TaskState =
  | "PENDING"
  | "RUNNING"
  | "AWAITING_CONFIRMATION"
  | "COMPLETED"
  | "TERMINATED";
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export const taskStateLabels: Record<TaskState, string> = {
  PENDING: "待处理",
  RUNNING: "执行中",
  AWAITING_CONFIRMATION: "待确认",
  COMPLETED: "已完成",
  TERMINATED: "已终止",
};
export const taskTypeLabels: Record<string, string> = {
  PRACTICE: "专项练习",
  VARIANT: "举一反三",
  INTAKE: "题目录入",
  ERROR_COLLECTION: "错题收集",
  GRADING: "作业批改",
  COURSEWARE: "课件制作",
  KNOWLEDGE: "知识清单",
  LESSON_PLAN: "教案制作",
  ADHOC: "通用制作",
};
export const pairedTaskTypes = [
  "PRACTICE",
  "VARIANT",
  "ERROR_COLLECTION",
  "KNOWLEDGE",
] as const;
export function taskHasPairedFiles(type: string): boolean {
  return (pairedTaskTypes as readonly string[]).includes(type);
}
export interface ContinuationDraft {
  supplement: string;
  attachments: TaskAttachment[];
}
export interface QueuedContinuation {
  actionId: string;
  sourceSubmissionId: string;
  supplement: string;
  attachments: TaskAttachment[];
  nextRevision: number;
  createdAt: number;
}
const taskCheckNames: Record<string, string> = {
  "actual-files-nonempty": "文件完整性",
  "student-dom-excludes-answers": "学生版答案隔离",
  "teacher-answer-red": "教师版答案颜色",
};
export function taskCheckLabel(check: {
  key: string;
  message?: string;
}): string {
  const message = check.message?.trim();
  return (
    taskCheckNames[check.key] ||
    (message && !/^[\w.-]+$/.test(message) ? message : "其他检查")
  );
}
export function taskCheckStatusLabel(status: string): string {
  return (
    (
      {
        PASSED: "通过",
        FAILED: "未通过",
        NOT_CHECKED: "未检查",
        NOT_REPORTED: "未记录",
      } as Record<string, string>
    )[status] || "状态待核对"
  );
}
export interface TaskAttachment {
  assetId: string;
  order: number;
  selectionNote?: string;
}
export interface DeliverableDefinition {
  key: string;
  kind: string;
  role: string;
  format: string;
  answerFor?: string;
}
export interface TaskSpec {
  type: "skill" | "adhoc";
  taskType: string;
  skillRef: { skillId: string; skillVersion: string } | null;
  title: string;
  requirements: string;
  parameters: Record<string, JsonValue>;
  taskTemplateRef: null | "auto" | { id: string; version: string };
  layoutVersionId: string | null;
  attachments: TaskAttachment[];
  deliverables: DeliverableDefinition[];
}
export interface SkillOption {
  skillId: string;
  skillVersion: string;
  taskType: string;
  displayName: string;
  schemaVersion?: string;
}
export interface ManifestFile {
  fileId: string;
  order: number;
  name: string;
  role: string;
  contentType: string;
  size: number;
  sha256: string;
  assetId: string;
  productId?: string | null;
  pageCount?: number | null;
  answerForFileId?: string | null;
}
export interface TaskManifest {
  schemaVersion: "task-manifest/v1";
  files: ManifestFile[];
  knowledgeReceipt: Record<string, JsonValue>;
  templateResolution: {
    resolution: "matched" | "generic" | "unknown";
    template?: { id: string; version: string; contentHash: string } | null;
    reason?: string;
  };
  selfCheck: {
    status: "PASSED" | "FAILED" | "NOT_CHECKED" | "NOT_REPORTED";
    reason?: string;
    checks?: { key: string; status: string; message?: string }[];
  };
}
export interface TaskResult {
  resultId: string;
  resultVersion: number;
  manifestHash: string;
  manifest: TaskManifest;
  executionId?: string | null;
  createdAt?: number;
}
export interface TaskView {
  taskId: string;
  displayTitle: string;
  state: TaskState;
  origin?: string;
  taskType?: string;
  rowVersion: string;
  revision: number;
  attemptNo: number | null;
  currentSubmissionId: string;
  currentExecutionId: string | null;
  currentResultId: string | null;
  stageMessage?: string;
  parentTaskId?: string | null;
  relationType?: string | null;
  queuedContinuation?: QueuedContinuation | null;
  confirmationAvailable?: boolean;
  createdAt: number;
  updatedAt: number;
}
export interface TaskDetail extends TaskView {
  specSnapshot: TaskSpec;
  currentResult: TaskResult | null;
}
export interface TaskRound {
  revision: number;
  submissionId: string;
  inputHash: string;
  inputEnvelope: {
    spec: TaskSpec;
    feedbackSnapshot: JsonValue[];
    basedOnResult: JsonValue;
  };
  executionId: string | null;
  attemptNo: number | null;
  executionState: string | null;
  result: TaskResult | null;
  createdAt: number;
}
export interface TaskRoundPage extends TaskPage<TaskRound> {
  taskId: string;
  parentTaskId: string | null;
  relationType: string | null;
}
export function taskSpecSummary(spec: TaskSpec): string {
  const p = spec.parameters;
  if (spec.taskType === "PRACTICE")
    return `${p.exerciseCount}次不同练习，每次${p.questionsPerExercise}题，合为一份整册`;
  if (spec.taskType === "VARIANT")
    return `每道母题：原题${p.originalCount}＋同类变式${p.variantCount}＋提升${p.extensionCount}，按顺序合成一册`;
  if (spec.taskType === "INTAKE") return "整理完整题目及出处，返回处理回执";
  return "沿用本次要求与参考资料制作";
}
export interface TaskAction {
  actionId: string;
  sequence: string;
  action: string;
  actorKind: string;
  actorId: string;
  state: TaskState;
  taskVersion: string;
  submissionId: string | null;
  executionId: string | null;
  resultId: string | null;
  detail: Record<string, JsonValue>;
  createdAt: number;
}
export interface TaskPage<T> {
  rows: T[];
  total: number;
  pageNum: number;
  pageSize: number;
}
export interface CommandReceipt {
  taskId: string;
  operationKey: string;
  action?: string;
  decision?: string;
  state: TaskState;
  rowVersion: string;
  resultId?: string | null;
  newTaskId?: string;
  feedbackId?: string;
}
export interface DraftMessage {
  messageId?: string;
  role?: string;
  content?: string;
  message?: string;
  createdAt?: number;
  assetRefs?: string[];
}
export interface DraftView {
  draftId: string;
  state: "EDITING" | "PENDING_TRIAGE" | "TRIAGING" | "PROPOSED" | "CLOSED";
  draftRevision: number;
  rowVersion: string;
  messages: DraftMessage[];
  proposal: TaskSpec | { spec: TaskSpec } | null;
  proposalHash: string | null;
  diagnostic?: string | Record<string, JsonValue> | null;
  submittedTaskId?: string | null;
}
export interface DraftRef {
  draftId: string;
  draftRevision: number;
  proposalHash: string;
  expectedRowVersion: string;
}
export interface SubmitTask {
  schemaVersion: "task-center/v1";
  operationKey: string;
  origin: "WEB_FUNCTION" | "WEB_CHAT";
  draftRef: DraftRef | null;
  spec: TaskSpec;
}
export function taskCenterEnabled(): boolean {
  return import.meta.env?.VITE_TASK_CENTER_ENABLED === "true";
}
export function copySpec(spec: TaskSpec): TaskSpec {
  return JSON.parse(JSON.stringify(spec)) as TaskSpec;
}
export function newTaskSpec(taskType = "PRACTICE"): TaskSpec {
  const id: Record<string, string> = {
    PRACTICE: "practice",
    VARIANT: "variant",
    INTAKE: "intake",
    ERROR_COLLECTION: "error-collection",
  };
  const parameters: Record<string, JsonValue> = {
    subject: "MATH",
    exerciseTypeCode: taskType === "INTAKE" ? "NONE" : "STANDARD",
  };
  if (taskType === "PRACTICE") {
    parameters.exerciseCount = 20;
    parameters.questionsPerExercise = 10;
    parameters.difficulty = "保持难度";
  }
  if (taskType === "VARIANT") {
    parameters.originalCount = 1;
    parameters.variantCount = 2;
    parameters.extensionCount = 1;
    parameters.difficulty = "保持难度";
  }
  const intake = taskType === "INTAKE";
  return {
    type: id[taskType] ? "skill" : "adhoc",
    taskType,
    skillRef: id[taskType]
      ? { skillId: id[taskType], skillVersion: "1" }
      : null,
    title: "",
    requirements: "",
    parameters,
    taskTemplateRef: null,
    layoutVersionId: null,
    attachments: [],
    deliverables: intake
      ? [
          {
            key: "receipt",
            kind: "STRUCTURED",
            role: "RECEIPT",
            format: "JSON",
          },
        ]
      : !taskHasPairedFiles(taskType)
        ? [
            {
              key: "main",
              kind: "DOCUMENT",
              role:
                taskType === "GRADING"
                  ? "REPORT"
                  : taskType === "COURSEWARE"
                    ? "COURSEWARE"
                    : "MAIN",
              format: "PDF",
            },
          ]
        : [
            {
              key: "student",
              kind: "DOCUMENT",
              role: "STUDENT",
              format: "PDF",
            },
            {
              key: "teacher",
              kind: "DOCUMENT",
              role: "TEACHER",
              format: "PDF",
              answerFor: "student",
            },
          ],
  };
}
export function retypeTaskSpec(
  spec: TaskSpec,
  type: string,
  skills: SkillOption[] = [],
): TaskSpec {
  const next = newTaskSpec(type);
  next.title = spec.title;
  next.requirements = spec.requirements;
  next.attachments = spec.attachments.map((a) => ({ ...a }));
  for (const key of [
    "subject",
    "textbookVersion",
    "grade",
    "term",
    "outlineIds",
    "knowledgePointIds",
  ])
    if (spec.parameters[key] !== undefined)
      next.parameters[key] = JSON.parse(
        JSON.stringify(spec.parameters[key]),
      ) as JsonValue;
  const skill = skills.find((s) => s.taskType === type);
  if (skill) {
    next.type = "skill";
    next.skillRef = {
      skillId: skill.skillId,
      skillVersion: skill.skillVersion,
    };
  }
  return next;
}
export function proposalQuantityDefaults(
  spec: TaskSpec,
): Record<string, number> {
  const defaults: Record<string, number> =
    spec.taskType === "PRACTICE"
      ? { exerciseCount: 20, questionsPerExercise: 10 }
      : spec.taskType === "VARIANT"
        ? { originalCount: 1, variantCount: 2, extensionCount: 1 }
        : {};
  return Object.fromEntries(
    Object.entries(defaults).filter(([key]) => spec.parameters[key] == null),
  );
}
/** Only the editable copy gets visible defaults; the server's proposal/hash remains untouched. */
export function editableProposalSpec(spec: TaskSpec): TaskSpec {
  const next = copySpec(spec);
  next.parameters = { ...next.parameters, ...proposalQuantityDefaults(spec) };
  return next;
}
/** Explicit user configuration fallback; never fabricates an Agent proposal or its hash. */
export function manualDraftSpec(
  draft: DraftView,
  taskType: string,
  skills: SkillOption[] = [],
): TaskSpec {
  if (draft.state === "CLOSED")
    throw new Error("这次对话已结束，请先查看已有任务");
  if (!Object.prototype.hasOwnProperty.call(taskTypeLabels, taskType))
    throw new Error("请选择有效的资料处理类型");
  const next = retypeTaskSpec(newTaskSpec(taskType), taskType, skills);
  const userMessages = draft.messages.filter(
    (message) => message.role?.toUpperCase() === "USER",
  );
  next.requirements = userMessages
    .map((message) => message.content || message.message || "")
    .filter(Boolean)
    .join("\n\n");
  const ids = [
    ...new Set(userMessages.flatMap((message) => message.assetRefs || [])),
  ];
  next.attachments = ids.map((assetId, index) => ({
    assetId,
    order: index + 1,
  }));
  return next;
}
export function draftProgressTitle(draft: DraftView): string {
  if (draft.diagnostic) return "配置建议暂未生成";
  if (draft.state === "TRIAGING") return "正在整理制作要求";
  if (draft.state === "PENDING_TRIAGE") return "要求已保存，等待制作端整理";
  return draft.messages.some(
    (message) => message.role?.toUpperCase() === "ASSISTANT",
  )
    ? "请补充需要确认的信息"
    : "可以继续修改要求和参考资料";
}
export function continuationError(draft: ContinuationDraft): string {
  if (!draft.supplement.trim() && !draft.attachments.length)
    return "请补充要求或添加参考资料";
  if (draft.supplement.length > 4000) return "补充要求最多4000字";
  return "";
}
export function taskSpecError(spec: TaskSpec): string {
  if (spec.title.length > 80) return "资料名称最多80字";
  if (spec.requirements.length > 4000) return "制作要求最多4000字";
  if (!spec.deliverables.length) return "请明确这次的交付物";
  if (
    spec.taskType === "PRACTICE" &&
    !spec.attachments.length &&
    !spec.requirements.trim()
  )
    return "请填写制作要求或上传参考资料";
  if (
    ["VARIANT", "INTAKE", "ERROR_COLLECTION"].includes(spec.taskType) &&
    !spec.attachments.length
  )
    return "请先添加这次的原始资料";
  if (spec.type === "adhoc" && !spec.requirements.trim())
    return "请说明制作要求";
  if (spec.taskType === "PRACTICE") {
    const count = Number(spec.parameters.exerciseCount);
    const questions = Number(spec.parameters.questionsPerExercise);
    if (
      ![count, questions].every(
        (v) => Number.isInteger(v) && v >= 1 && v <= 100,
      )
    )
      return "练习次数和每次题量均须为1～100";
    if (count * questions > 500) return "首期整册总题量最多500题";
  }
  if (spec.taskType === "VARIANT") {
    const counts = ["originalCount", "variantCount", "extensionCount"].map(
      (k) => Number(spec.parameters[k]),
    );
    if (!counts.every((v) => Number.isInteger(v) && v >= 0 && v <= 20))
      return "每类题量须为0～20";
    const total = counts.reduce((a, b) => a + b, 0);
    if (total < 1 || total > 50) return "每道母题的组合须为1～50题";
  }
  return "";
}
export function proposalSpec(draft: DraftView): TaskSpec | null {
  if (!draft.proposal) return null;
  return "spec" in draft.proposal ? draft.proposal.spec : draft.proposal;
}
export function isCurrentResult(task: TaskDetail, result: TaskResult): boolean {
  return (
    task.state === "AWAITING_CONFIRMATION" &&
    task.confirmationAvailable !== false &&
    task.currentResultId === result.resultId &&
    task.currentResult?.resultVersion === result.resultVersion &&
    task.currentResult?.manifestHash === result.manifestHash &&
    (task.currentExecutionId === result.executionId ||
      (task.origin === "MAC_LOCAL" &&
        !task.currentExecutionId &&
        !result.executionId))
  );
}
