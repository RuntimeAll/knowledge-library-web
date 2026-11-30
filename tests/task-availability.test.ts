import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { taskCenterApi } from "../src/adapters/client/task-center";
import { saveClientSession } from "../src/adapters/client/session";
import { useTaskCenterStore } from "../src/stores/task-center";
import {
  newTaskSpec,
  taskTypeLabels,
  type TaskDetail,
} from "../src/core/task-center";
import {
  newExecutionTaskType,
  parseAvailableTaskTypes,
  taskAvailability,
  taskTypeAvailability,
} from "../src/core/task-availability";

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
  const store = useTaskCenterStore();
  store.syncSession();
  return store;
}
function detail(type: string): TaskDetail {
  return {
    taskId: "existing-task",
    displayTitle: "已有资料",
    state: "COMPLETED",
    rowVersion: "1",
    revision: 1,
    attemptNo: 1,
    currentSubmissionId: "submission",
    currentExecutionId: "execution",
    currentResultId: "result",
    createdAt: 1,
    updatedAt: 1,
    specSnapshot: newTaskSpec(type),
    currentResult: null,
  };
}
test("首发显式类型只开放通用文档；未配置保持本地行为，未知配置不误放行", () => {
  assert.equal(parseAvailableTaskTypes(), null);
  assert.equal(parseAvailableTaskTypes("  "), null);
  assert.deepEqual(parseAvailableTaskTypes(" ADHOC, ADHOC "), ["ADHOC"]);
  assert.deepEqual(parseAvailableTaskTypes("ADHOC,UNKNOWN"), []);
  for (const type of Object.keys(taskTypeLabels)) {
    assert.equal(taskTypeAvailability(type, null).available, true);
    const availability = taskTypeAvailability(type, ["ADHOC"]);
    assert.equal(availability.available, type === "ADHOC");
    if (type !== "ADHOC") {
      assert.equal(availability.badge, "待接入");
      assert.match(availability.message, /可先保存制作要求和参考资料/);
    }
  }
});
test("只对新增执行判定类型，规格快照优先于原任务，确认和查回不被门禁覆盖", () => {
  assert.equal(
    newExecutionTaskType({
      path: "/tasks/task/rework",
      taskType: "ADHOC",
      body: { nextSpec: newTaskSpec("GRADING") },
    }),
    "GRADING",
  );
  assert.equal(
    newExecutionTaskType({
      path: "/tasks/task/reassign",
      taskType: "GRADING",
      body: { spec: newTaskSpec("ADHOC") },
    }),
    "ADHOC",
  );
  assert.equal(
    newExecutionTaskType(
      { path: "/tasks/task/continue", body: {} },
      "COURSEWARE",
    ),
    "COURSEWARE",
  );
  for (const action of ["confirm", "feedback", "terminate", "operations/key"])
    assert.equal(
      newExecutionTaskType({ path: `/tasks/task/${action}`, body: {} }),
      null,
    );
});
test("通用文档发布实际发出原规格，未接专业提交不发请求且不改类型和参考", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  const store = owner("availability-submit");
  const post = t.mock.method(taskCenterApi, "post", async (_path, body) => ({
    taskId: "new-task",
    operationKey: body.operationKey as string,
    rowVersion: "1",
    state: "PENDING" as const,
  }));
  store.spec = newTaskSpec("GRADING");
  store.spec.requirements = "按照片批改";
  store.spec.attachments = [{ assetId: "original-reference", order: 1 }];
  store.persist();
  const original = JSON.stringify(store.spec);
  await assert.rejects(store.submit(), /作业批改待接入/);
  assert.equal(post.mock.callCount(), 0);
  assert.equal(store.pending, null);
  assert.equal(JSON.stringify(store.spec), original);
  assert.equal(
    JSON.stringify(storage.get(store.storageKey())).includes(
      "original-reference",
    ),
    true,
  );
  store.spec = newTaskSpec("ADHOC");
  store.spec.requirements = "整理一页说明";
  await store.submit();
  assert.equal(post.mock.callCount(), 1);
  assert.equal(
    (post.mock.calls[0].arguments[1].spec as { taskType: string }).taskType,
    "ADHOC",
  );
});
test("专业类型继续、回调、重派禁止新执行，补充草稿和已有成品确认仍可用", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  const store = owner("availability-actions"),
    task = detail("PRACTICE");
  const post = t.mock.method(taskCenterApi, "post", async (_path, body) => ({
    taskId: task.taskId,
    operationKey: body.operationKey as string,
    rowVersion: "2",
    state: "COMPLETED" as const,
  }));
  store.continuationDraft(task.taskId).supplement = "补充五次";
  store.persist();
  await assert.rejects(store.continueTask(task), /专项练习待接入/);
  await assert.rejects(
    store.command(task, "rework", { nextSpec: task.specSnapshot }),
    /专项练习待接入/,
  );
  await assert.rejects(
    store.command(task, "reassign", { spec: task.specSnapshot }),
    /专项练习待接入/,
  );
  assert.equal(post.mock.callCount(), 0);
  assert.equal(store.continuations[task.taskId].supplement, "补充五次");
  await store.command(task, "confirm", { basedOnResultId: "result" });
  assert.equal(post.mock.callCount(), 1);
  assert.equal("taskType" in post.mock.calls[0].arguments[1], false);
});
test("旧的未知请求保留原键和内容，可查回已接收结果但不能补交未接类型", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  const store = owner("availability-pending");
  store.pending = {
    kind: "task",
    path: "/tasks/existing-task/continue",
    taskId: "existing-task",
    operationKey: "original-operation",
    body: { supplement: "旧补充" },
  };
  const original = JSON.stringify(store.pending);
  const post = t.mock.method(taskCenterApi, "post", async () => {
    throw new Error("must not post");
  });
  await assert.rejects(store.replayPending(), /核对这次资料处理类型/);
  assert.equal(JSON.stringify(store.pending), original);
  const find = t.mock.method(
    taskCenterApi,
    "findOperation",
    async (_id, key) => ({
      taskId: "existing-task",
      operationKey: key,
      rowVersion: "2",
      state: "COMPLETED" as const,
    }),
  );
  await store.findPending();
  assert.equal(find.mock.callCount(), 1);
  assert.equal(find.mock.calls[0].arguments[1], "original-operation");
  assert.equal(store.pending, null);
  assert.equal(post.mock.callCount(), 0);
});
