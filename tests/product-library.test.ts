import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import {
  newProductFilters,
  productFileGroups,
  productFileKind,
  productQuery,
  type ProductDetail,
  type ProductFile,
  type ProductPage,
  type ProductSummary,
} from "../src/core/product-library";
import {
  productFilePath,
  productLibraryApi,
} from "../src/adapters/client/products";
import { ClientApiError } from "../src/adapters/client/http";
import {
  clearClientSession,
  readClientSession,
  saveClientSession,
} from "../src/adapters/client/session";
import { ensureSession } from "../src/adapters/platform/auth";
import { useProductLibraryStore } from "../src/stores/product-library";
import {
  closeRemotePreview,
  downloadRemoteFile,
  openRemoteFile,
  trustedFilePath,
} from "../src/adapters/platform/remote-files";
const storage = new Map<string, unknown>();
let downloads = 0;
const mountedAnchors = new Set<unknown>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
  },
  document: {
    body: { appendChild: (anchor: unknown) => mountedAnchors.add(anchor) },
    createElement: () => {
      const anchor = {
        href: "",
        download: "",
        hidden: false,
        click: () => {
          assert.ok(mountedAnchors.has(anchor));
          downloads++;
        },
        remove: () => mountedAnchors.delete(anchor),
      };
      return anchor;
    },
  },
});
function store(owner = "library-owner") {
  setActivePinia(createPinia());
  saveClientSession(`token-${owner}`, { username: owner, displayName: owner });
  const value = useProductLibraryStore();
  value.restoreSession();
  return value;
}
const summary = (id: string): ProductSummary => ({
  id,
  title: "整份练习",
  subject: "MATH",
  resourceType: "WORKSHEET",
  currentVersionId: "version",
  currentVersionNo: 1,
  mainProductId: "90071992547409931",
  contentTypes: ["MAIN", "ANSWER_INLINE"],
  fileCount: 2,
  relatedCount: 0,
  updatedAt: 1,
});
const page = (id: string, pageNum = 1): ProductPage => ({
  rows: [summary(id)],
  total: 61,
  pageNum,
  pageSize: 20,
});
const file = (
  id: string,
  role: ProductFile["role"],
  answerForId: string | null = null,
): ProductFile => ({
  id,
  productId: id,
  role,
  answerForId,
  assetId: "asset",
  fileName: "练习.pdf",
  contentType: "application/pdf",
  size: 100,
  sha256: "hash",
  pageCount: 5,
  available: true,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
test("组级查询只提交白名单条件和服务端分页，不提交历史或展示标签", () => {
  const filters = {
    ...newProductFilters(),
    title: " 简便 运算 ",
    kpId: "90071992547409931",
    kpLabel: "不应传到接口",
    containsRole: "ANSWER_INLINE",
  };
  const query = productQuery(filters, 3);
  assert.match(query, /pageNum=3&pageSize=20/);
  assert.match(query, /kpId=90071992547409931/);
  assert.ok(query.includes(`title=${encodeURIComponent("简便 运算")}`));
  assert.doesNotMatch(query, /kpLabel|history|9999/);
  assert.throws(() => productQuery(filters, 1, 101));
  assert.throws(() => productQuery(filters, 0));
});
test("答案仅依附精确主内容成员，孤立答案不会展示成另一条主成品", () => {
  const files = [
    file("main", "MAIN"),
    file("answer", "ANSWER_INLINE", "main"),
    file("orphan", "ANSWER_ONLY", "other"),
  ];
  const groups = productFileGroups(files);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].main.id, "main");
  assert.deepEqual(
    groups[0].answers.map((a) => a.id),
    ["answer"],
  );
  assert.deepEqual(productFileGroups([files[1], files[2]]), []);
});
test("同组原题可用时优先原题，原题不可用时仅以同版可用原位答案兜底", () => {
  const main = file("main", "MAIN");
  const inline = file("inline", "ANSWER_INLINE", "main");
  const standalone = file("answer", "ANSWER_ONLY", "main");
  const unrelated = file("unrelated", "ANSWER_INLINE", "different");
  const ordered = [standalone, unrelated, inline, main];
  const [ready] = productFileGroups(ordered);
  assert.equal(ready.representative.id, main.id);
  assert.deepEqual(
    ready.answers.map((answer) => answer.id),
    ["answer", "inline"],
  );

  const unavailable = { ...main, available: false };
  const [fallback] = productFileGroups([
    standalone,
    unrelated,
    inline,
    unavailable,
  ]);
  assert.equal(fallback.main.id, main.id);
  assert.equal(fallback.representative.id, inline.id);
  assert.deepEqual(
    fallback.answers.map((answer) => answer.id),
    ["answer"],
  );

  const [missing] = productFileGroups([
    standalone,
    unrelated,
    { ...inline, available: false },
    unavailable,
  ]);
  assert.equal(missing.representative.id, main.id);
  assert.equal(missing.representative.available, false);
});
test("主内容按实际文件格式打开，课件和视频不要求STUDENT角色", () => {
  assert.equal(
    productFileKind({ contentType: "text/html", fileName: "互动课件.html" }),
    "html",
  );
  assert.equal(
    productFileKind({
      contentType: "application/octet-stream",
      fileName: "课堂.mp4",
    }),
    "video",
  );
  assert.equal(
    productFileKind({ contentType: "image/png", fileName: "图.png" }),
    "image",
  );
});
test("主成品分页完全使用后端total，不按答案拆行或在前端假分页", async () => {
  const library = store();
  const original = productLibraryApi.list;
  const calls: unknown[] = [];
  productLibraryApi.list = async (filters, pageNum, pageSize) => {
    calls.push({ filters, pageNum, pageSize });
    return page("90071992547409939", pageNum);
  };
  try {
    await library.loadPage(
      { ...newProductFilters(), containsRole: "ANSWER_INLINE" },
      3,
    );
    assert.equal(library.total, 61);
    assert.equal(library.pageNum, 3);
    assert.equal(library.rows.length, 1);
    assert.equal(library.rows[0].id, "90071992547409939");
    assert.deepEqual(calls, [
      {
        filters: { ...newProductFilters(), containsRole: "ANSWER_INLINE" },
        pageNum: 3,
        pageSize: 20,
      },
    ]);
  } finally {
    productLibraryApi.list = original;
  }
});
test("旧筛选慢响应不覆盖新条件，旧请求结束也不会清掉新请求loading", async () => {
  const library = store("race");
  const original = productLibraryApi.list;
  const a = deferred<ProductPage>(),
    b = deferred<ProductPage>();
  productLibraryApi.list = (filters) =>
    filters.title === "A" ? a.promise : b.promise;
  try {
    const first = library.loadPage({ ...newProductFilters(), title: "A" }, 1);
    const second = library.loadPage({ ...newProductFilters(), title: "B" }, 1);
    a.resolve(page("private-A"));
    await first;
    assert.equal(library.loading, true);
    assert.deepEqual(library.rows, []);
    b.resolve(page("current-B"));
    await second;
    assert.equal(library.rows[0].id, "current-B");
    assert.equal(library.loading, false);
  } finally {
    productLibraryApi.list = original;
  }
});
test("切换账号丢弃旧响应、详情与筛选，下一次读取只用新账号状态", async () => {
  const library = store("A");
  const original = productLibraryApi.list;
  const waiting = deferred<ProductPage>();
  productLibraryApi.list = () => waiting.promise;
  try {
    const request = library.loadPage(
      { ...newProductFilters(), title: "A的私有名称" },
      2,
    );
    saveClientSession("token-B", { username: "B", displayName: "B" });
    library.restoreSession();
    waiting.resolve(page("A-secret"));
    await request;
    assert.deepEqual(library.rows, []);
    assert.equal(library.detail, null);
    assert.equal(library.filters.title, "");
    assert.equal(library.pageNum, 1);
  } finally {
    productLibraryApi.list = original;
  }
});
test("权限不足显示明确错误并清理旧列表，不展示假成品", async () => {
  const library = store("denied");
  const original = productLibraryApi.list;
  library.rows = [summary("old")];
  productLibraryApi.list = async () => {
    throw new ClientApiError("permission denied", "403");
  };
  try {
    await library.loadPage();
    assert.deepEqual(library.rows, []);
    assert.match(library.error, /没有成品库访问权限/);
  } finally {
    productLibraryApi.list = original;
  }
});
test("直接访问成品库但无会话时不请求列表或详情，保留可见登录提示", async () => {
  const library = store("missing");
  clearClientSession();
  const originalList = productLibraryApi.list,
    originalDetail = productLibraryApi.detail;
  let calls = 0;
  productLibraryApi.list = async () => {
    calls++;
    return page("should-not-request");
  };
  productLibraryApi.detail = async () => {
    calls++;
    throw new Error("should-not-request");
  };
  try {
    await library.loadPage();
    await library.loadDetail("private");
    await library.loadOptions();
    library.restoreSession();
    assert.equal(calls, 0);
    assert.equal(library.sessionRequired, true);
    assert.match(library.error, /请登录后查看成品库/);
    assert.match(library.detailError, /请登录后查看成品库/);
    assert.equal(library.loading, false);
    assert.equal(library.detailLoading, false);
    assert.deepEqual(library.rows, []);
    assert.equal(library.detail, null);
  } finally {
    productLibraryApi.list = originalList;
    productLibraryApi.detail = originalDetail;
  }
});
test("服务端401清除token后列表和详情保留失效提示，重新登录后可恢复读取", async () => {
  const library = store("expired");
  const original = productLibraryApi.list,
    originalDetail = productLibraryApi.detail;
  library.rows = [summary("private-old")];
  productLibraryApi.list = async () => {
    clearClientSession(); // 与真实HTTP层收到401后的行为一致。
    throw new ClientApiError("expired", "401");
  };
  productLibraryApi.detail = async () => {
    throw new ClientApiError("expired", "401");
  };
  try {
    await library.loadPage();
    assert.equal(readClientSession(), null);
    assert.equal(library.sessionRequired, true);
    assert.match(library.error, /登录已失效/);
    assert.deepEqual(library.rows, []);
    saveClientSession("token-relogin", {
      username: "expired",
      displayName: "expired",
    });
    await library.loadDetail("private");
    assert.equal(readClientSession(), null);
    assert.equal(library.sessionRequired, true);
    assert.match(library.detailError, /登录已失效/);
    saveClientSession("token-valid", {
      username: "expired",
      displayName: "expired",
    });
    productLibraryApi.list = async () => page("current");
    await library.loadPage();
    assert.equal(library.sessionRequired, false);
    assert.equal(library.error, "");
    assert.equal(library.rows[0].id, "current");
  } finally {
    productLibraryApi.list = original;
    productLibraryApi.detail = originalDetail;
  }
});
test("旧账号迟到401不注销新账号，也不覆盖新账号列表", async () => {
  const library = store("old-401");
  const original = productLibraryApi.list;
  let rejectOld!: (error: unknown) => void;
  const oldResponse = new Promise<ProductPage>((_resolve, reject) => {
    rejectOld = reject;
  });
  productLibraryApi.list = () => oldResponse;
  try {
    const pending = library.loadPage();
    saveClientSession("token-new-401", {
      username: "new-401",
      displayName: "new-401",
    });
    productLibraryApi.list = async () => page("new-account-result");
    await library.loadPage();
    rejectOld(new ClientApiError("old expired", "401"));
    await pending;
    assert.equal(readClientSession()?.token, "token-new-401");
    assert.equal(library.sessionRequired, false);
    assert.equal(library.rows[0].id, "new-account-result");
    assert.equal(library.error, "");
  } finally {
    productLibraryApi.list = original;
  }
});
test("首帧页面栈为空时成品库显式路由仍跳登录，不依赖App.onShow时序", () => {
  store("guard");
  clearClientSession();
  let redirects = 0;
  Object.assign(globalThis, { getCurrentPages: () => [] });
  Object.assign(uni, {
    reLaunch: (options: UniApp.ReLaunchOptions) => {
      assert.equal(options.url, "/pages/login/index");
      redirects++;
      options.complete?.({ errMsg: "reLaunch:ok" });
    },
  });
  assert.equal(ensureSession("pages/library/index"), false);
  assert.equal(ensureSession("pages/product-detail/index"), false);
  assert.equal(ensureSession("pages/login/index"), true);
  assert.equal(redirects, 2);
  saveClientSession("token-authorized", {
    username: "authorized",
    displayName: "authorized",
  });
  assert.equal(ensureSession("pages/library/index"), true);
  assert.equal(redirects, 2);
});
test("详情中迟到的另一成品不会替换当前版本与附属答案", async () => {
  const library = store("detail");
  const original = productLibraryApi.detail;
  const a = deferred<ProductDetail>(),
    b = deferred<ProductDetail>();
  productLibraryApi.detail = (id) => (id === "A" ? a.promise : b.promise);
  const detail = (id: string): ProductDetail => ({
    id,
    title: id,
    subject: "MATH",
    resourceType: "WORKSHEET",
    rowVersion: "1",
    currentVersion: {
      id: "v-" + id,
      workId: id,
      versionNo: 1,
      status: "READY",
      createdAt: 1,
      note: null,
      files: [file(id, "MAIN")],
    },
    related: [],
  });
  try {
    const first = library.loadDetail("A"),
      second = library.loadDetail("B");
    b.resolve(detail("B"));
    await second;
    a.resolve(detail("A"));
    await first;
    assert.equal(library.detail?.id, "B");
    assert.equal(library.detail?.currentVersion?.files[0].id, "B");
  } finally {
    productLibraryApi.detail = original;
  }
});
test("远程文件只允许受信成品/任务文件端点，拒绝外部或路径穿越", () => {
  assert.equal(
    productFilePath("work", "member"),
    "/knowledge/product-library/work/files/member",
  );
  for (const value of [
    "https://evil.invalid/file",
    "//evil.invalid/file",
    "/knowledge/product-library/../files/x",
    "/knowledge/product-library/%2e%2e/files/x",
    "/knowledge/product-library/a/files/b?url=evil",
    "/knowledge/asset/1/content",
  ])
    assert.throws(() => trustedFilePath(value));
});
test("文件下载携带当前Bearer，挂载链接后触发并延迟释放真实PDF内容", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  store("download");
  const original = globalThis.fetch;
  const before = downloads;
  let revoked = 0;
  const revoke = URL.revokeObjectURL;
  t.mock.method(URL, "revokeObjectURL", (url: string) => {
    revoked++;
    revoke(url);
  });
  let seen = "";
  globalThis.fetch = async (_input, init) => {
    seen = (init?.headers as Record<string, string>).Authorization;
    return new Response("%PDF-1.4 fixture", {
      headers: { "Content-Type": "application/octet-stream" },
    });
  };
  try {
    await downloadRemoteFile(
      productFilePath("work", "member"),
      file("member", "MAIN"),
    );
    assert.equal(seen, "Bearer token-download");
    assert.equal(downloads, before + 1);
    assert.equal(mountedAnchors.size, 0);
    assert.equal(revoked, 0);
    t.mock.timers.tick(59999);
    assert.equal(revoked, 0);
    t.mock.timers.tick(1);
    assert.equal(revoked, 1);
  } finally {
    globalThis.fetch = original;
  }
});
test("带文件声明的真实JSON回执按文件下载，未声明的JSON业务错误继续拒绝", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  store("json-file");
  const before = downloads;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response('{"checked":true}', {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="receipt.json"',
        },
      }),
  );
  await downloadRemoteFile("/knowledge/task-center/tasks/task/files/report", {
    fileName: "receipt.json",
    contentType: "application/json",
  });
  assert.equal(downloads, before + 1);
  t.mock.timers.tick(60000);
});
test("浏览器点击下载失败也移除节点并立即释放URL，不伪报成功", async (t) => {
  store("click-failed");
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("%PDF-1.4");
  let removed = false,
    revoked = false;
  t.mock.method(document, "createElement", () => ({
    click: () => {
      throw new Error("download click failed");
    },
    remove: () => {
      removed = true;
    },
  }));
  const revoke = URL.revokeObjectURL;
  t.mock.method(URL, "revokeObjectURL", (url: string) => {
    revoked = true;
    revoke(url);
  });
  try {
    await assert.rejects(
      downloadRemoteFile(
        productFilePath("work", "member"),
        file("member", "MAIN"),
      ),
      /download click failed/,
    );
    assert.equal(removed, true);
    assert.equal(revoked, true);
  } finally {
    globalThis.fetch = original;
    mountedAnchors.clear();
  }
});
test("JSON业务拒绝与403二进制失败都不能伪报下载成功", async () => {
  store("rejected");
  const original = globalThis.fetch;
  const before = downloads;
  try {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ code: 403, msg: "不可下载" }), {
        headers: { "Content-Type": "application/json" },
      });
    await assert.rejects(
      downloadRemoteFile(
        productFilePath("work", "member"),
        file("member", "MAIN"),
      ),
      /不可下载/,
    );
    globalThis.fetch = async () => new Response("denied", { status: 403 });
    await assert.rejects(
      downloadRemoteFile(
        productFilePath("work", "member"),
        file("member", "MAIN"),
      ),
      /无权/,
    );
    assert.equal(downloads, before);
  } finally {
    globalThis.fetch = original;
  }
});
test("下载中切换账号会丢弃文件，不将旧账号字节交给新账号", async () => {
  store("before");
  const original = globalThis.fetch;
  const waiting = deferred<Response>();
  const before = downloads;
  globalThis.fetch = () => waiting.promise;
  try {
    const request = downloadRemoteFile(
      productFilePath("work", "member"),
      file("member", "MAIN"),
    );
    saveClientSession("token-after", {
      username: "after",
      displayName: "after",
    });
    waiting.resolve(new Response("%PDF-1.4"));
    await assert.rejects(request, /登录身份已变化/);
    assert.equal(downloads, before);
  } finally {
    globalThis.fetch = original;
  }
});
test("HTML预览返回隔离展示内容，不创建可在同源执行的HTML地址", async () => {
  store("html");
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("<html><script>test()</script>课件</html>", {
      headers: { "Content-Type": "application/octet-stream" },
    });
  try {
    const preview = await openRemoteFile(productFilePath("work", "member"), {
      fileName: "课件.html",
      contentType: "text/html",
    });
    assert.equal(preview?.kind, "html");
    assert.equal(preview?.url, "");
    assert.ok(preview?.html.includes("课件"));
    closeRemotePreview(preview);
  } finally {
    globalThis.fetch = original;
  }
});
