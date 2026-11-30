import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { taskCenterApi } from "../src/adapters/client/task-center";
import { saveClientSession } from "../src/adapters/client/session";
import { ClientApiError } from "../src/adapters/client/http";
import { useTaskCenterStore } from "../src/stores/task-center";
import {
  continuationError,
  isCurrentResult,
  newTaskSpec,
  retypeTaskSpec,
  taskHasPairedFiles,
  taskSpecError,
  type CommandReceipt,
  type TaskDetail,
  type TaskResult,
} from "../src/core/task-center";

const storage = new Map<string, unknown>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    request: () => {
      throw new Error("unexpected live request");
    },
  },
});

function owner(name: string) {
  setActivePinia(createPinia());
  saveClientSession(`token-${name}`, { username: name, displayName: name });
  const store = useTaskCenterStore();
  store.syncSession();
  return store;
}

function detail(id = "v10-task"): TaskDetail {
  const spec = newTaskSpec("ADHOC");
  spec.requirements = "原有制作要求，继续制作应由服务端沿用";
  spec.attachments = [{ assetId: "existing-reference", order: 1 }];
  return {
    taskId: id,
    displayTitle: "历史资料",
    state: "RUNNING",
    rowVersion: "90071992547409931",
    revision: 3,
    attemptNo: 3,
    currentSubmissionId: "submission-current",
    currentExecutionId: "execution-current",
    currentResultId: "result-current",
    createdAt: 1,
    updatedAt: 3,
    specSnapshot: spec,
    currentResult: null,
  };
}

function receipt(task: TaskDetail, operationKey: string): CommandReceipt {
  return {
    taskId: task.taskId,
    operationKey,
    state: "RUNNING",
    rowVersion: "90071992547409932",
    action: "CONTINUATION_QUEUED",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

test("九类制作保留分类，文档默认PDF，配套答案和录入结构化回执各守边界", () => {
  const types = [
    "PRACTICE",
    "VARIANT",
    "INTAKE",
    "ERROR_COLLECTION",
    "GRADING",
    "COURSEWARE",
    "KNOWLEDGE",
    "LESSON_PLAN",
    "ADHOC",
  ];
  const paired = new Set([
    "PRACTICE",
    "VARIANT",
    "ERROR_COLLECTION",
    "KNOWLEDGE",
  ]);
  for (const type of types) {
    const spec = newTaskSpec(type);
    spec.requirements = "真实用户制作要求";
    spec.attachments = [{ assetId: "source", order: 1 }];
    assert.equal(spec.taskType, type);
    assert.equal(spec.title, "");
    assert.equal(spec.taskTemplateRef, null);
    assert.equal(taskSpecError(spec), "");
    assert.equal(taskHasPairedFiles(type), paired.has(type));
    if (type === "INTAKE") {
      assert.deepEqual(spec.deliverables, [
        {
          key: "receipt",
          kind: "STRUCTURED",
          role: "RECEIPT",
          format: "JSON",
        },
      ]);
    } else {
      assert.ok(spec.deliverables.every((file) => file.format === "PDF"));
      assert.ok(spec.deliverables.every((file) => file.kind === "DOCUMENT"));
      if (paired.has(type)) {
        assert.deepEqual(
          spec.deliverables.map((file) => [file.role, file.answerFor]),
          [
            ["STUDENT", undefined],
            ["TEACHER", "student"],
          ],
        );
      } else {
        assert.equal(spec.deliverables.length, 1);
        assert.equal(spec.deliverables[0].answerFor, undefined);
      }
    }
    if (type !== "PRACTICE") {
      assert.equal("exerciseCount" in spec.parameters, false);
      assert.equal("questionsPerExercise" in spec.parameters, false);
    }
    if (type !== "VARIANT") {
      assert.equal("originalCount" in spec.parameters, false);
      assert.equal("variantCount" in spec.parameters, false);
      assert.equal("extensionCount" in spec.parameters, false);
    }
  }
});

test("纠正类型保留共享输入并清专项、任务模板及排版专属配置", () => {
  const original = newTaskSpec("PRACTICE");
  original.title = "已输入名称";
  original.requirements = "需要保留的原始要求";
  original.attachments = [
    { assetId: "original", order: 1, selectionNote: "第一张原件" },
  ];
  original.parameters = {
    ...original.parameters,
    textbookVersion: "浙教版",
    grade: "7",
    term: "FIRST",
    outlineIds: ["outline"],
    knowledgePointIds: ["point"],
    practiceOnly: "不能带到课件",
  };
  original.taskTemplateRef = { id: "practice-template", version: "2" };
  original.layoutVersionId = "practice-layout";
  const before = copy(original);
  const next = retypeTaskSpec(original, "COURSEWARE");
  assert.equal(next.taskType, "COURSEWARE");
  assert.equal(next.type, "adhoc");
  assert.equal(next.skillRef, null);
  assert.equal(next.title, original.title);
  assert.equal(next.requirements, original.requirements);
  assert.deepEqual(next.attachments, original.attachments);
  for (const key of [
    "subject",
    "textbookVersion",
    "grade",
    "term",
    "outlineIds",
    "knowledgePointIds",
  ]) {
    assert.deepEqual(next.parameters[key], original.parameters[key]);
  }
  assert.equal("exerciseCount" in next.parameters, false);
  assert.equal("questionsPerExercise" in next.parameters, false);
  assert.equal("practiceOnly" in next.parameters, false);
  assert.equal(next.taskTemplateRef, null);
  assert.equal(next.layoutVersionId, null);
  assert.deepEqual(original, before);
});

test("纠正后的参考和考点选择独立于原规格，后续编辑不反写历史对象", () => {
  const original = newTaskSpec("PRACTICE");
  original.attachments = [{ assetId: "old-ref", order: 1 }];
  original.parameters.outlineIds = ["outline-old"];
  original.parameters.knowledgePointIds = ["point-old"];
  const next = retypeTaskSpec(original, "KNOWLEDGE");
  next.attachments[0].assetId = "edited-ref";
  (next.parameters.outlineIds as string[]).push("outline-new");
  (next.parameters.knowledgePointIds as string[]).push("point-new");
  assert.deepEqual(original.attachments, [{ assetId: "old-ref", order: 1 }]);
  assert.deepEqual(original.parameters.outlineIds, ["outline-old"]);
  assert.deepEqual(original.parameters.knowledgePointIds, ["point-old"]);
});

test("纠正为专业意图只采用实际登记Skill，未登记时保留专业分类与空Skill", () => {
  const original = newTaskSpec("ADHOC");
  original.requirements = "按原件批改";
  const missing = retypeTaskSpec(original, "GRADING");
  assert.equal(missing.taskType, "GRADING");
  assert.equal(missing.type, "adhoc");
  assert.equal(missing.skillRef, null);
  const registered = retypeTaskSpec(original, "GRADING", [
    {
      skillId: "real-grading",
      skillVersion: "3",
      taskType: "GRADING",
      displayName: "作业批改",
    },
  ]);
  assert.equal(registered.type, "skill");
  assert.deepEqual(registered.skillRef, {
    skillId: "real-grading",
    skillVersion: "3",
  });
});

test("继续制作只发送补充要求及新增参考，不重传或覆盖被冻结的旧规格", async (t) => {
  const store = owner("continue-incremental");
  const task = detail("task/with-encoded-id");
  const before = copy(task);
  const draft = store.continuationDraft(task.taskId);
  draft.supplement = "  增加最后一页例子  ";
  draft.attachments = [
    { assetId: "new-reference", order: 1, selectionNote: "本轮补充" },
  ];
  const other = store.continuationDraft("other-task");
  other.supplement = "别的任务未提交草稿";
  const post = t.mock.method(taskCenterApi, "post", async (path, value) => {
    const body = value as Record<string, unknown>;
    assert.equal(path, "/tasks/task%2Fwith-encoded-id/continue");
    assert.deepEqual(Object.keys(body).sort(), [
      "attachments",
      "expectedRowVersion",
      "operationKey",
      "supplement",
    ]);
    assert.equal(body.supplement, "增加最后一页例子");
    assert.equal(body.expectedRowVersion, task.rowVersion);
    assert.deepEqual(body.attachments, [
      { assetId: "new-reference", order: 1, selectionNote: "本轮补充" },
    ]);
    return receipt(task, String(body.operationKey));
  });
  const result = await store.continueTask(task);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(result.action, "CONTINUATION_QUEUED");
  assert.equal(store.pending, null);
  assert.equal(store.continuations[task.taskId], undefined);
  assert.equal(store.continuations["other-task"].supplement, other.supplement);
  assert.deepEqual(task, before);
});

test("继续制作允许只加参考，空输入或过长意见不发请求", async (t) => {
  const store = owner("continue-validation");
  const task = detail();
  const post = t.mock.method(taskCenterApi, "post", async (_path, value) =>
    receipt(task, String((value as Record<string, unknown>).operationKey)),
  );
  assert.notEqual(continuationError({ supplement: "  ", attachments: [] }), "");
  await assert.rejects(store.continueTask(task), /补充要求或添加参考/);
  store.continuationDraft(task.taskId).supplement = "字".repeat(4001);
  await assert.rejects(store.continueTask(task), /最多4000/);
  assert.equal(post.mock.callCount(), 0);
  store.continuationDraft(task.taskId).supplement = "";
  store.continuationDraft(task.taskId).attachments = [
    { assetId: "only-new-ref", order: 1 },
  ];
  await store.continueTask(task);
  assert.equal(post.mock.callCount(), 1);
});

test("继续制作响应未知后刷新仍用原操作键查回，回执后清本任务草稿且不自动重交", async (t) => {
  const first = owner("continue-find-original");
  const task = detail();
  first.continuationDraft(task.taskId).supplement = "冻结意见";
  first.continuationDraft(task.taskId).attachments = [
    { assetId: "frozen-new-ref", order: 1 },
  ];
  const post = t.mock.method(taskCenterApi, "post", async () => {
    throw new ClientApiError("网络结果未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(first.continueTask(task), /网络结果未知/);
  const pending = copy(first.pending!);
  assert.equal(pending.kind, "task");
  assert.equal(pending.path, "/tasks/v10-task/continue");
  assert.equal(JSON.stringify(pending).includes("token-"), false);
  const restored = owner("continue-find-original");
  assert.deepEqual(restored.pending, pending);
  assert.equal(post.mock.callCount(), 1);
  restored.continuationDraft(task.taskId).supplement = "请求发出后的其他输入";
  await assert.rejects(restored.continueTask(task), /先查回或原样补交/);
  assert.deepEqual(restored.pending, pending);
  assert.equal(post.mock.callCount(), 1);
  const find = t.mock.method(
    taskCenterApi,
    "findOperation",
    async (id, key) => {
      assert.equal(id, task.taskId);
      assert.equal(key, pending.operationKey);
      return receipt(task, key);
    },
  );
  await restored.findPending();
  assert.equal(find.mock.callCount(), 1);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(restored.pending, null);
  assert.equal(restored.continuations[task.taskId], undefined);
  const after = owner("continue-find-original");
  assert.equal(after.pending, null);
  assert.equal(after.continuations[task.taskId], undefined);
});

test("继续制作原样补交冻结请求，不采用请求未知后新编辑的意见和参考", async (t) => {
  const store = owner("continue-replay");
  const task = detail();
  const draft = store.continuationDraft(task.taskId);
  draft.supplement = "原补充";
  draft.attachments = [{ assetId: "ref-original", order: 1 }];
  const requests: { path: string; body: unknown }[] = [];
  const post = t.mock.method(taskCenterApi, "post", async (path, body) => {
    requests.push({ path, body: copy(body) });
    throw new ClientApiError("未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(store.continueTask(task));
  const pending = copy(store.pending!);
  draft.supplement = "稍后改的要求";
  draft.attachments[0].assetId = "ref-later";
  post.mock.mockImplementation(async (path, body) => {
    requests.push({ path, body: copy(body) });
    return receipt(task, pending.operationKey);
  });
  await store.replayPending();
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(store.pending, null);
  assert.equal(store.continuations[task.taskId], undefined);
});

test("继续制作无效响应和查回无效响应都保留原键与草稿", async (t) => {
  const store = owner("continue-invalid-receipt");
  const task = detail();
  store.continuationDraft(task.taskId).supplement = "保留待核对意见";
  t.mock.method(taskCenterApi, "post", async () => ({}) as never);
  await assert.rejects(store.continueTask(task), /按原操作键查回/);
  const pending = copy(store.pending);
  t.mock.method(taskCenterApi, "findOperation", async () => ({}) as never);
  await assert.rejects(store.findPending(), /按原操作键查回/);
  assert.deepEqual(store.pending, pending);
  assert.equal(store.continuations[task.taskId].supplement, "保留待核对意见");
  assert.equal(store.busy, false);
});

test("继续制作明确失败清待查请求但保留编辑草稿，不能自动排新一轮", async (t) => {
  const store = owner("continue-definitive-failure");
  const task = detail();
  store.continuationDraft(task.taskId).supplement = "可修改的意见";
  const post = t.mock.method(taskCenterApi, "post", async () => {
    throw new ClientApiError("业务校验不通过", "422");
  });
  await assert.rejects(store.continueTask(task), /业务校验不通过/);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(store.pending, null);
  assert.equal(store.continuations[task.taskId].supplement, "可修改的意见");
});

test("账户切换隔离续作草稿和待查请求，迟到回执不清新账号草稿", async (t) => {
  const store = owner("continue-owner-a");
  const task = detail("same-task-id");
  store.continuationDraft(task.taskId).supplement = "A的私有补充";
  store.continuationDraft(task.taskId).attachments = [
    { assetId: "a-reference", order: 1 },
  ];
  const delayed = deferred<CommandReceipt>();
  const post = t.mock.method(taskCenterApi, "post", () => delayed.promise);
  const operation = store.continueTask(task);
  const pendingA = copy(store.pending!);
  saveClientSession("token-continue-b", {
    username: "continue-owner-b",
    displayName: "B",
  });
  store.syncSession();
  assert.equal(store.pending, null);
  assert.deepEqual(store.continuations, {});
  store.continuationDraft(task.taskId).supplement = "B的独立补充";
  store.persist();
  delayed.resolve(receipt(task, pendingA.operationKey));
  await assert.rejects(operation, /身份已变化/);
  assert.equal(store.owner, "continue-owner-b");
  assert.equal(store.pending, null);
  assert.equal(store.continuations[task.taskId].supplement, "B的独立补充");
  saveClientSession("token-continue-a-return", {
    username: "continue-owner-a",
    displayName: "A",
  });
  store.syncSession();
  assert.deepEqual(store.pending, pendingA);
  assert.equal(store.continuations[task.taskId].supplement, "A的私有补充");
  assert.deepEqual(store.continuations[task.taskId].attachments, [
    { assetId: "a-reference", order: 1 },
  ]);
  assert.equal(post.mock.callCount(), 1);
});

test("登录已换账号但旧页面尚未同步时，继续制作不能发送旧账号意见", async (t) => {
  const store = owner("continue-stale-page-a");
  const task = detail();
  store.continuationDraft(task.taskId).supplement = "A账号的私有修改意见";
  store.continuationDraft(task.taskId).attachments = [
    { assetId: "private-a-reference", order: 1 },
  ];
  store.persist();
  saveClientSession("token-stale-page-b", {
    username: "continue-stale-page-b",
    displayName: "B",
  });
  const post = t.mock.method(taskCenterApi, "post", async (_path, body) =>
    receipt(task, String((body as Record<string, unknown>).operationKey)),
  );
  await assert.rejects(store.continueTask(task));
  assert.equal(post.mock.callCount(), 0);
  assert.equal(store.owner, "continue-stale-page-b");
  assert.equal(store.pending, null);
  assert.equal(
    JSON.stringify(store.continuations).includes("A账号的私有修改意见"),
    false,
  );
});

test("confirmationAvailable=false时旧结果即使ID版本执行都匹配也不可确认", () => {
  const task = detail();
  const result: TaskResult = {
    resultId: task.currentResultId!,
    executionId: task.currentExecutionId,
    resultVersion: 3,
    manifestHash: "frozen-result-hash",
    manifest: {
      schemaVersion: "task-manifest/v1",
      files: [],
      knowledgeReceipt: {},
      templateResolution: { resolution: "generic" },
      selfCheck: { status: "NOT_CHECKED", reason: "待用户检查" },
    },
  };
  task.currentResult = result;
  task.state = "AWAITING_CONFIRMATION";
  assert.equal(isCurrentResult(task, result), true);
  assert.equal(
    isCurrentResult({ ...task, confirmationAvailable: false }, result),
    false,
  );
  assert.equal(
    isCurrentResult(
      { ...task, confirmationAvailable: false },
      { ...result, executionId: null },
    ),
    false,
  );
  for (const state of [
    "PENDING",
    "RUNNING",
    "COMPLETED",
    "TERMINATED",
  ] as const) {
    assert.equal(
      isCurrentResult({ ...task, state, confirmationAvailable: true }, result),
      false,
    );
  }
});
