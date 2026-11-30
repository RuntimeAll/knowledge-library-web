import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { useTaskCenterStore } from "../src/stores/task-center";
import {
  taskCenterApi,
  taskCenterFilePath,
} from "../src/adapters/client/task-center";
import { saveClientSession } from "../src/adapters/client/session";
import { ClientApiError } from "../src/adapters/client/http";
import { trustedFilePath } from "../src/adapters/platform/remote-files";
import {
  newTaskSpec,
  manualDraftSpec,
  editableProposalSpec,
  proposalQuantityDefaults,
  draftProgressTitle,
  taskCheckLabel,
  taskCheckStatusLabel,
  taskSpecError,
  isCurrentResult,
  type TaskDetail,
  type TaskResult,
  type TaskPage,
  type DraftView,
} from "../src/core/task-center";
const storage = new Map<string, unknown>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    request: () => {
      throw new Error("unexpected network");
    },
  },
});
function owner(name: string) {
  setActivePinia(createPinia());
  saveClientSession(`token-${name}`, { username: name, displayName: name });
  const value = useTaskCenterStore();
  value.syncSession();
  return value;
}
function detail(id = "task-1"): TaskDetail {
  return {
    taskId: id,
    displayTitle: "资料",
    state: "AWAITING_CONFIRMATION",
    rowVersion: "90071992547409931",
    revision: 1,
    attemptNo: 1,
    currentSubmissionId: "submission",
    currentExecutionId: "execution",
    currentResultId: "result",
    createdAt: 1,
    updatedAt: 1,
    specSnapshot: newTaskSpec(),
    currentResult: null,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
test("P0默认20次练习属同一成品，空名称和空模板不阻断", () => {
  const spec = newTaskSpec();
  spec.requirements = "四上简便运算";
  assert.equal(spec.parameters.exerciseCount, 20);
  assert.equal(spec.parameters.questionsPerExercise, 10);
  assert.equal(spec.taskTemplateRef, null);
  assert.equal(spec.title, "");
  assert.deepEqual(
    spec.deliverables.map((d) => [d.role, d.answerFor]),
    [
      ["STUDENT", undefined],
      ["TEACHER", "student"],
    ],
  );
  assert.equal(taskSpecError(spec), "");
  spec.taskTemplateRef = "auto";
  assert.equal(taskSpecError(spec), "");
});
test("四类输入独立：变式顺序组合，录入结构化回执，错题不套用专项数量", () => {
  const variant = newTaskSpec("VARIANT");
  assert.match(taskSpecError(variant), /原始资料/);
  variant.attachments = [{ assetId: "asset", order: 1 }];
  assert.equal(taskSpecError(variant), "");
  assert.deepEqual(
    [
      variant.parameters.originalCount,
      variant.parameters.variantCount,
      variant.parameters.extensionCount,
    ],
    [1, 2, 1],
  );
  const intake = newTaskSpec("INTAKE");
  assert.deepEqual(intake.deliverables, [
    { key: "receipt", kind: "STRUCTURED", role: "RECEIPT", format: "JSON" },
  ]);
  assert.equal(intake.parameters.exerciseTypeCode, "NONE");
  const mistakes = newTaskSpec("ERROR_COLLECTION");
  assert.equal("exerciseCount" in mistakes.parameters, false);
  assert.match(taskSpecError(mistakes), /原始资料/);
});
test("只有当前执行当前待确认结果可确认，旧结果与旧执行不能确认", () => {
  const task = detail();
  const result = {
    resultId: "result",
    executionId: "execution",
    resultVersion: 1,
    manifestHash: "current-hash",
  } as TaskResult;
  task.currentResult = { ...result };
  assert.equal(isCurrentResult(task, result), true);
  assert.equal(
    isCurrentResult(task, { ...result, manifestHash: "stale-hash" }),
    false,
  );
  assert.equal(isCurrentResult(task, { ...result, resultVersion: 2 }), false);
  assert.equal(isCurrentResult(task, { ...result, resultId: "old" }), false);
  assert.equal(
    isCurrentResult(task, { ...result, executionId: "old-exec" }),
    false,
  );
  assert.equal(isCurrentResult({ ...task, state: "COMPLETED" }, result), false);
  assert.equal(
    isCurrentResult(
      { ...task, origin: "MAC_LOCAL", currentExecutionId: null },
      { ...result, executionId: null },
    ),
    true,
  );
});
test("提交结果未知保留完整原请求，编辑规格后人工补交仍用原键原内容", async (t) => {
  const store = owner("unknown-submit");
  store.spec.requirements = "原内容";
  const requests: unknown[] = [];
  const post = t.mock.method(taskCenterApi, "post", async (path, body) => {
    requests.push({ path, body });
    throw new ClientApiError("网络未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(store.submit(), /网络未知/);
  const pending = JSON.parse(JSON.stringify(store.pending));
  assert.ok(pending.operationKey);
  assert.equal(pending.body.schemaVersion, "task-center/v1");
  assert.equal(pending.body.origin, "WEB_FUNCTION");
  assert.equal(pending.body.draftRef, null);
  assert.equal(JSON.stringify(pending).includes("token-"), false);
  store.spec.requirements = "后改内容";
  post.mock.mockImplementation(async (path, body) => {
    requests.push({ path, body });
    return {
      taskId: "created-task",
      operationKey: pending.operationKey,
      state: "PENDING",
      rowVersion: "1",
    };
  });
  const receipt = await store.replayPending();
  assert.deepEqual(requests[0], requests[1]);
  assert.equal((receipt as { taskId: string }).taskId, "created-task");
  assert.equal(store.pending, null);
});
test("同一实例刷新恢复原待查请求，切换账号隔离草稿和请求", async (t) => {
  const first = owner("scoped-a");
  first.spec.requirements = "A私有草稿";
  t.mock.method(taskCenterApi, "post", async () => {
    throw new ClientApiError("未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(first.submit());
  const key = first.pending!.operationKey;
  const restored = owner("scoped-a");
  assert.equal(restored.pending?.operationKey, key);
  saveClientSession("token-b", { username: "scoped-b", displayName: "B" });
  restored.syncSession();
  assert.equal(restored.pending, null);
  assert.equal(restored.spec.requirements, "");
  saveClientSession("token-a-again", {
    username: "scoped-a",
    displayName: "A",
  });
  restored.syncSession();
  assert.equal(restored.pending?.operationKey, key);
  assert.equal(restored.spec.requirements, "A私有草稿");
});
test("查回使用原提交操作键，明确失败不保留未知占位", async (t) => {
  const store = owner("find");
  store.spec.requirements = "任务";
  const post = t.mock.method(taskCenterApi, "post", async () => {
    throw new ClientApiError("未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(store.submit());
  const key = store.pending!.operationKey;
  t.mock.method(taskCenterApi, "findSubmission", async (value) => {
    assert.equal(value, key);
    return {
      taskId: "found",
      operationKey: value,
      state: "PENDING",
      rowVersion: "1",
    };
  });
  const found = await store.findPending();
  assert.equal((found as { taskId: string }).taskId, "found");
  assert.equal(store.pending, null);
  post.mock.mockImplementation(async () => {
    throw new ClientApiError("冲突", "409");
  });
  await assert.rejects(store.submit(), /冲突/);
  assert.equal(store.pending, null);
});
test("较旧详情响应不能覆盖操作后读取的新状态", async (t) => {
  const store = owner("detail-race"),
    old = deferred<TaskDetail>(),
    fresh = deferred<TaskDetail>();
  let calls = 0;
  t.mock.method(taskCenterApi, "detail", () =>
    ++calls === 1 ? old.promise : fresh.promise,
  );
  const one = store.loadDetail("task-1"),
    two = store.loadDetail("task-1");
  fresh.resolve({ ...detail(), state: "COMPLETED", rowVersion: "2" });
  await two;
  old.resolve(detail());
  await one;
  assert.equal(store.details["task-1"].state, "COMPLETED");
});
test("分页和账号变化拒收过期响应，不泄露先前账号详情", async (t) => {
  const store = owner("list-race"),
    old = deferred<TaskPage<TaskDetail>>();
  t.mock.method(taskCenterApi, "list", () => old.promise);
  const pending = store.loadPage(2, "RUNNING");
  saveClientSession("other-token", { username: "other", displayName: "Other" });
  store.syncSession();
  old.resolve({ rows: [detail()], total: 40, pageNum: 2, pageSize: 10 });
  await assert.rejects(pending, /身份已变化/);
  assert.deepEqual(store.rows, []);
});
test("回调冻结完整nextSpec和当前结果绑定，不把追加意见自动变成重做", async (t) => {
  const store = owner("commands"),
    task = detail();
  const posted: { path: string; body: unknown }[] = [];
  t.mock.method(taskCenterApi, "post", async (path, body) => {
    posted.push({ path, body });
    return {
      taskId: task.taskId,
      operationKey: "ack",
      state: "PENDING",
      rowVersion: "2",
    };
  });
  const nextSpec = newTaskSpec();
  nextSpec.requirements = "修改内容";
  await store.command(task, "rework", {
    basedOnResultId: "result",
    resultVersion: 1,
    manifestHash: "hash",
    nextSpec,
    feedbackIds: [],
    feedbackText: "修改留白",
  });
  assert.equal(posted[0].path, "/tasks/task-1/rework");
  assert.deepEqual(
    (posted[0].body as { nextSpec: unknown }).nextSpec,
    nextSpec,
  );
  assert.equal(
    (posted[0].body as { expectedRowVersion: string }).expectedRowVersion,
    task.rowVersion,
  );
  await store.command({ ...task, state: "RUNNING" }, "feedback", {
    text: "增加留白",
    targetResultId: null,
  });
  assert.equal(posted[1].path, "/tasks/task-1/feedback");
  assert.equal("nextSpec" in (posted[1].body as object), false);
});
test("成品文件只走受鉴权白名单API，不信任manifest中的任意地址", () => {
  const path = taskCenterFilePath("task-1", "file-2");
  assert.equal(
    trustedFilePath(path),
    "/knowledge/task-center/tasks/task-1/files/file-2",
  );
  for (const invalid of [
    "https://external/file.pdf",
    "/knowledge/task-center/tasks/../files/file",
    "/knowledge/task-center/executions/worker/assets",
  ])
    assert.throws(() => trustedFilePath(invalid), /路径无效/);
});

test("分诊建议只是本地规格草稿，用户提交时才冻结WEB_CHAT和完整草稿引用", async (t) => {
  const store = owner("proposal");
  const spec = newTaskSpec();
  spec.requirements = "由建议整理的要求";
  const draft: DraftView = {
    draftId: "draft",
    state: "PROPOSED",
    draftRevision: 3,
    rowVersion: "90071992547409931",
    messages: [],
    proposal: { spec },
    proposalHash: "fixed-hash",
  };
  const posted = t.mock.method(taskCenterApi, "post", async (_path, body) => {
    assert.equal((body as { origin: string }).origin, "WEB_CHAT");
    assert.deepEqual((body as { draftRef: unknown }).draftRef, {
      draftId: "draft",
      draftRevision: 3,
      proposalHash: "fixed-hash",
      expectedRowVersion: "90071992547409931",
    });
    return {
      taskId: "published",
      operationKey: "ack",
      state: "PENDING",
      rowVersion: "1",
    };
  });
  store.useProposal(draft, spec);
  assert.equal(posted.mock.callCount(), 0);
  store.spec.requirements = "用户修改确认的要求";
  await store.submit();
  assert.equal(posted.mock.callCount(), 1);
});
test("服务返回无效回执仍保留原请求，禁止因未知异常丢失操作键", async (t) => {
  const store = owner("invalid-response");
  store.spec.requirements = "资料";
  t.mock.method(taskCenterApi, "post", async () => ({}) as never);
  await assert.rejects(store.submit(), /按原操作键查回/);
  assert.ok(store.pending?.operationKey);
});

test("临时任务可不依赖分诊直接从工作台配置，保持ADHOC和实际generic登记能力", async (t) => {
  const store = owner("direct-adhoc");
  store.skills = [
    {
      skillId: "generic",
      skillVersion: "1",
      taskType: "ADHOC",
      displayName: "临时任务",
    },
  ];
  store.startSpec("ADHOC");
  store.spec.requirements = "制作本地任务说明文档";
  assert.deepEqual(store.spec.deliverables, [
    { key: "main", kind: "DOCUMENT", role: "MAIN", format: "PDF" },
  ]);
  assert.equal(store.spec.type, "adhoc");
  assert.equal(store.spec.taskType, "ADHOC");
  assert.deepEqual(store.spec.skillRef, {
    skillId: "generic",
    skillVersion: "1",
  });
  assert.equal("exerciseCount" in store.spec.parameters, false);
  t.mock.method(taskCenterApi, "post", async (path, body) => {
    assert.equal(path, "/tasks");
    assert.equal((body as { origin: string }).origin, "WEB_FUNCTION");
    return {
      taskId: "adhoc",
      operationKey: "ack",
      state: "PENDING",
      rowVersion: "1",
    };
  });
  await store.submit();
});

test("结果自检使用中文名称和真实状态，未知检查保留可读说明且不展示原始技术键", () => {
  const checks = [
    { key: "actual-files-nonempty", status: "PASSED" },
    { key: "student-dom-excludes-answers", status: "NOT_CHECKED" },
    { key: "teacher-answer-red", status: "NOT_CHECKED" },
  ];
  const frozen = JSON.stringify(checks);
  assert.deepEqual(
    checks.map(
      (item) => `${taskCheckLabel(item)}：${taskCheckStatusLabel(item.status)}`,
    ),
    ["文件完整性：通过", "学生版答案隔离：未检查", "教师版答案颜色：未检查"],
  );
  assert.equal(
    taskCheckLabel({ key: "unregistered-key", message: "字体嵌入检查" }),
    "字体嵌入检查",
  );
  assert.equal(
    taskCheckLabel({
      key: "unregistered-key",
      message: "Font embedding checked",
    }),
    "Font embedding checked",
  );
  assert.equal(
    taskCheckLabel({ key: "unregistered-key", message: "INTERNAL_CHECK" }),
    "其他检查",
  );
  assert.equal(taskCheckLabel({ key: "unregistered-key" }), "其他检查");
  assert.equal(taskCheckStatusLabel("UNKNOWN_CODE"), "状态待核对");
  assert.equal(JSON.stringify(checks), frozen);
});

test("手动类型配置完整保留本人要求和附件，不把助手追问当成用户要求", () => {
  const draft: DraftView = {
    draftId: "manual-source",
    state: "EDITING",
    draftRevision: 3,
    rowVersion: "5",
    proposal: null,
    proposalHash: null,
    messages: [
      { role: "user", content: "先整理原件", assetRefs: ["image-1", "pdf-1"] },
      {
        role: "assistant",
        content: "需要哪种处理？",
        assetRefs: ["not-a-user-file"],
      },
      { role: "USER", content: "再补足说明", assetRefs: ["pdf-1", "image-2"] },
    ],
  };
  const spec = manualDraftSpec(draft, "INTAKE");
  assert.equal(spec.taskType, "INTAKE");
  assert.equal(spec.requirements, "先整理原件\n\n再补足说明");
  assert.deepEqual(
    spec.attachments.map((a) => [a.assetId, a.order]),
    [
      ["image-1", 1],
      ["pdf-1", 2],
      ["image-2", 3],
    ],
  );
  assert.equal(draft.proposal, null);
  assert.equal(draft.proposalHash, null);
  assert.throws(
    () => manualDraftSpec({ ...draft, state: "CLOSED" }, "ADHOC"),
    /结束/,
  );
  assert.throws(() => manualDraftSpec(draft, "UNKNOWN"), /有效/);
  assert.equal(draftProgressTitle(draft), "请补充需要确认的信息");
});

test("手动选择不发请求，清除旧proposal身份，按WEB_FUNCTION显式提交且账号隔离恢复", async (t) => {
  const store = owner("manual-owner");
  store.sourceDraft = {
    draftId: "old-proposal",
    draftRevision: 9,
    proposalHash: "old-hash",
    expectedRowVersion: "2",
  };
  const draft: DraftView = {
    draftId: "new-pending",
    state: "PENDING_TRIAGE",
    draftRevision: 2,
    rowVersion: "2",
    messages: [
      { role: "user", content: "一页活动说明", assetRefs: ["source-file"] },
    ],
    proposal: null,
    proposalHash: null,
  };
  let submitted: Record<string, unknown> | undefined;
  const post = t.mock.method(taskCenterApi, "post", async (_path, body) => {
    submitted = body as Record<string, unknown>;
    return { taskId: "manual-created", state: "PENDING", rowVersion: "1" };
  });
  store.drafts[draft.draftId] = draft;
  store.useManualDraft(draft, "ADHOC");
  assert.equal(post.mock.callCount(), 0);
  assert.equal(store.sourceDraft, null);
  assert.equal(store.manualSourceDraftId, draft.draftId);
  store.spec.requirements = "完整的手动调整";
  store.persist();
  const restored = owner("manual-owner");
  assert.equal(restored.manualSourceDraftId, draft.draftId);
  assert.equal(restored.spec.requirements, "完整的手动调整");
  await restored.submit();
  assert.equal(submitted?.origin, "WEB_FUNCTION");
  assert.equal(submitted?.draftRef, null);
  assert.equal(
    (submitted?.spec as { requirements: string }).requirements,
    "完整的手动调整",
  );
  assert.equal(owner("another-manual-owner").manualSourceDraftId, "");
});

test("分诊缺数量仅给可编辑副本补显式默认，完整保留服务端建议和引用哈希", () => {
  const proposed = newTaskSpec("PRACTICE");
  proposed.parameters = { subject: "MATH", exerciseCount: 5 };
  const before = JSON.stringify(proposed);
  assert.deepEqual(proposalQuantityDefaults(proposed), {
    questionsPerExercise: 10,
  });
  const editable = editableProposalSpec(proposed);
  assert.equal(editable.parameters.exerciseCount, 5);
  assert.equal(editable.parameters.questionsPerExercise, 10);
  assert.equal(JSON.stringify(proposed), before);
  const bad = {
    ...proposed,
    parameters: { exerciseCount: -1, questionsPerExercise: 0 },
  };
  assert.deepEqual(editableProposalSpec(bad).parameters, bad.parameters);
  const variant = newTaskSpec("VARIANT");
  variant.parameters = { variantCount: 3 };
  assert.deepEqual(editableProposalSpec(variant).parameters, {
    originalCount: 1,
    variantCount: 3,
    extensionCount: 1,
  });
  const adhoc = newTaskSpec("ADHOC");
  assert.deepEqual(proposalQuantityDefaults(adhoc), {});
  assert.deepEqual(editableProposalSpec(adhoc), adhoc);
});

test("手动配置前身份切换不能把上一账号的对话或附件带给新账号", () => {
  const store = owner("old-manual-owner");
  const old: DraftView = {
    draftId: "old-private-draft",
    state: "PENDING_TRIAGE",
    rowVersion: "2",
    draftRevision: 2,
    messages: [
      { role: "user", content: "私有要求", assetRefs: ["old-private-file"] },
    ],
    proposal: null,
    proposalHash: null,
  };
  store.drafts[old.draftId] = old;
  saveClientSession("new-manual-token", {
    username: "new-manual-owner",
    displayName: "new",
  });
  assert.throws(() => store.useManualDraft(old, "ADHOC"), /身份或版本已变化/);
  assert.equal(store.manualSourceDraftId, "");
  assert.deepEqual(store.spec.attachments, []);
});
