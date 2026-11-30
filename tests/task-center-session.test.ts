import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import {
  saveClientSession,
  clearClientSession,
} from "../src/adapters/client/session";
import { ClientApiError } from "../src/adapters/client/http";
import { useTaskCenterStore } from "../src/stores/task-center";
import { taskCenterApi } from "../src/adapters/client/task-center";
import { useTaskCenterSession } from "../src/adapters/platform/task-center-session";
import {
  openTaskCenterLogin,
  rememberTaskCenterReturn,
  taskCenterLoginDestination,
} from "../src/adapters/platform/task-center-navigation";
import { go } from "../src/adapters/platform/navigation";
const storage = new Map<string, unknown>();
let loginNavigations = 0;
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    reLaunch: (value: { url: string }) => {
      assert.equal(value.url, "/pages/login/index");
      loginNavigations++;
    },
    request: () => {
      throw new Error("unexpected business request");
    },
  },
});
function owner(name: string) {
  setActivePinia(createPinia());
  saveClientSession(`token-${name}`, { username: name, displayName: name });
  const center = useTaskCenterStore();
  center.syncSession();
  return center;
}
test("任务详情401停止轮询并保存原任务/结果页，同账号登录只返回页面而不提交任务", () => {
  owner("expired-reader");
  let stops = 0;
  const route = "/pages/task-center/task?id=task-1&result=result-2";
  const auth = useTaskCenterSession(
    () => route,
    () => "expired-reader",
    () => {
      stops++;
    },
  );
  assert.equal(auth.sessionExpired.value, false);
  assert.equal(auth.sessionError(new ClientApiError("无权限", "403")), false);
  clearClientSession();
  assert.equal(auth.sessionError(new ClientApiError("认证失败", "401")), true);
  assert.equal(stops, 1);
  assert.equal(auth.sessionExpired.value, true);
  const before = loginNavigations;
  openTaskCenterLogin(route, "expired-reader");
  assert.equal(loginNavigations, before + 1);
  saveClientSession("new-reader-token", {
    username: "expired-reader",
    displayName: "Reader",
  });
  assert.equal(taskCenterLoginDestination("expired-reader"), route);
  assert.equal(
    taskCenterLoginDestination("expired-reader"),
    "/pages/index/index",
  );
});
test("换账号登录不返回其他人的任务，且不接受外部或其他业务返回地址", () => {
  owner("return-owner");
  rememberTaskCenterReturn(
    "/pages/task-center/task?id=private-task",
    "return-owner",
  );
  assert.equal(taskCenterLoginDestination("other-owner"), "/pages/index/index");
  assert.equal(
    taskCenterLoginDestination("return-owner"),
    "/pages/index/index",
  );
  for (const route of [
    "https://external.invalid",
    "/pages/product-detail/index?id=x",
    "/pages/task-center/task?id=x&owner=other",
  ]) {
    rememberTaskCenterReturn(route, "return-owner");
    assert.equal(
      taskCenterLoginDestination("return-owner"),
      "/pages/index/index",
    );
  }
});
test("未知待查请求遭遇过期401仍保留原键和内容，重登不自动重交且账号隔离", async (t) => {
  const center = owner("pending-owner");
  center.spec.requirements = "保留原请求";
  const post = t.mock.method(taskCenterApi, "post", async () => {
    throw new ClientApiError("未知", "NETWORK_UNKNOWN", true);
  });
  await assert.rejects(center.submit());
  const original = JSON.parse(JSON.stringify(center.pending));
  post.mock.mockImplementation(async () => {
    clearClientSession();
    throw new ClientApiError("认证失败", "401");
  });
  await assert.rejects(center.replayPending(), /认证失败/);
  assert.deepEqual(center.pending, original);
  assert.equal(post.mock.callCount(), 2);
  center.syncSession();
  assert.equal(center.pending, null);
  const other = owner("different-owner");
  assert.equal(other.pending, null);
  const restored = owner("pending-owner");
  assert.deepEqual(restored.pending, original);
  assert.equal(restored.spec.requirements, "保留原请求");
  assert.equal(post.mock.callCount(), 2);
});
test("迟到的401保留原页面账号，不能把旧任务返回路径归给刚切换的新账号", () => {
  const center = owner("original-owner");
  const auth = useTaskCenterSession(
    () => "/pages/task-center/task?id=original-task",
    () => center.owner,
  );
  saveClientSession("changed-token", {
    username: "changed-owner",
    displayName: "Changed",
  });
  center.syncSession();
  assert.equal(
    auth.sessionError(new ClientApiError("身份已变化", "401")),
    true,
  );
  assert.equal(auth.sessionOwner.value, "original-owner");
  openTaskCenterLogin(
    "/pages/task-center/task?id=original-task",
    auth.sessionOwner.value,
  );
  assert.equal(
    taskCenterLoginDestination("changed-owner"),
    "/pages/index/index",
  );
});
test("会话已失效时挂载的页面直接显示重新登录提示状态", () => {
  clearClientSession();
  const auth = useTaskCenterSession(
    () => "/pages/task-center/task?id=retained-task",
    () => "last-owner",
  );
  assert.equal(auth.sessionExpired.value, true);
  openTaskCenterLogin("/pages/task-center/task?id=retained-task", "last-owner");
  assert.equal(
    taskCenterLoginDestination("last-owner"),
    "/pages/task-center/task?id=retained-task",
  );
});

test("v10登录后保留原生首页与已有分诊配置的返回路径", () => {
  for (const route of [
    "/pages/index/index",
    "/pages/records/index",
    "/pages/configure/index?draft=draft-v10",
  ]) {
    rememberTaskCenterReturn(route, "v10-owner");
    assert.equal(taskCenterLoginDestination("v10-owner"), route);
  }
});

test("之前的制作记录是独立普通页，同账号重登可返回且不携带其他查询", () => {
  const history = "/pages/history/index";
  rememberTaskCenterReturn(history, "history-owner");
  assert.equal(taskCenterLoginDestination("history-owner"), history);
  rememberTaskCenterReturn(history, "history-owner");
  assert.equal(taskCenterLoginDestination("other-owner"), "/pages/index/index");
  rememberTaskCenterReturn(`${history}?owner=other`, "history-owner");
  assert.equal(
    taskCenterLoginDestination("history-owner"),
    "/pages/index/index",
  );
  const routes: string[] = [];
  Object.assign(uni, {
    navigateTo: ({ url }: { url: string }) => routes.push(`page:${url}`),
    switchTab: ({ url }: { url: string }) => routes.push(`tab:${url}`),
  });
  go(history);
  go("/pages/records/index");
  assert.deepEqual(routes, [`page:${history}`, "tab:/pages/records/index"]);
});
