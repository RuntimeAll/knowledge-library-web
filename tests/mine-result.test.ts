import test from "node:test";
import assert from "node:assert/strict";
import {
  mineEntryAction,
  mineTools,
  mineSettings,
  mineProfile,
  mineRecordEntries,
} from "../src/core/mine-entries";
import { activateMineEntry } from "../src/adapters/platform/mine";
import { saveClientSession } from "../src/adapters/client/session";
import { openClientFile, clientFilePath } from "../src/adapters/client/tasks";
import { closeRemotePreview } from "../src/adapters/platform/remote-files";
import {
  selectedClientResult,
  type ClientResult,
} from "../src/core/client-task";
const storage = new Map<string, unknown>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
  },
});
test("我的保留v8五个工具，未接入入口点击说明用途和待办，不发起模拟业务", () => {
  assert.deepEqual(
    mineTools.map((item) => item.label),
    ["资料模板", "教材与考点", "发布台", "科学素材库", "课时记录"],
  );
  let dialogs = 0,
    navigations = 0;
  Object.assign(uni, {
    showModal: (options: UniApp.ShowModalOptions) => {
      dialogs++;
      assert.match(options.title!, /待办/);
      assert.match(options.content!, /待办/);
      assert.equal(options.showCancel, false);
    },
    navigateTo: (options: UniApp.NavigateToOptions) => {
      navigations++;
      assert.equal(options.url, "/pages/settings/index");
    },
  });
  for (const entry of [
    ...mineTools,
    ...mineSettings,
    mineProfile,
    ...mineRecordEntries,
  ].filter((item) => !item.path)) {
    assert.equal(mineEntryAction(entry).kind, "pending");
    activateMineEntry(entry);
  }
  assert.equal(dialogs, 9);
  activateMineEntry(mineSettings[0]);
  assert.equal(navigations, 1);
});
test("结果预览保持任务与文件身份，复用受信下载及真实contentType", async (t) => {
  saveClientSession("preview-token", {
    username: "admin",
    displayName: "admin",
  });
  let path = "",
    auth = "";
  const nativeFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    path = String(input);
    auth = (init?.headers as Record<string, string>).Authorization;
    return new Response("%PDF-1.4", {
      headers: { "Content-Type": "application/octet-stream" },
    });
  });
  const preview = await openClientFile("task-id", "teacher-file", {
    fileName: "教师整册.pdf",
    contentType: "application/pdf",
  });
  assert.equal(preview?.kind, "pdf");
  assert.ok(path.endsWith(clientFilePath("task-id", "teacher-file")));
  assert.equal(auth, "Bearer preview-token");
  assert.equal(preview?.title, "教师整册.pdf");
  const loaded = await nativeFetch(preview!.url);
  assert.equal(loaded.headers.get("content-type"), "application/pdf");
  assert.equal(await loaded.text(), "%PDF-1.4");
  closeRemotePreview(preview);
});
test("指定结果ID失效时不偷换成另一个历史或当前版本", () => {
  const results = [
    { id: "current", files: [] },
    { id: "historical", files: [] },
  ] as unknown as ClientResult[];
  assert.equal(selectedClientResult(results, "historical")?.id, "historical");
  assert.equal(selectedClientResult(results, "missing"), undefined);
  assert.equal(selectedClientResult(results, "")?.id, "current");
});
