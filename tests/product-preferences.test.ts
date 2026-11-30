import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { saveClientSession } from "../src/adapters/client/session";
import { clientPreferencesApi } from "../src/adapters/client/preferences";
import { productLibraryApi } from "../src/adapters/client/products";
import { useClientPreferencesStore } from "../src/stores/client-preferences";
import { useProductLibraryStore } from "../src/stores/product-library";
import { useProductLookupStore } from "../src/stores/product-lookup";
import {
  emptyPreferences,
  preferenceFilters,
  preferenceInput,
  type ClientPreferences,
} from "../src/core/client-preferences";
import {
  newProductFilters,
  outlineNodeRows,
  outlineDescription,
  productLabel,
  productQuery,
  updateProductFilter,
  type ProductLookupPage,
  type ProductOutline,
} from "../src/core/product-library";
import { ClientApiError } from "../src/adapters/client/http";
const storage = new Map<string, unknown>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    request: () => {
      throw new Error("unexpected request");
    },
  },
});
function owner(name = "owner") {
  setActivePinia(createPinia());
  saveClientSession(`token-${name}`, { username: name, displayName: name });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const defaults = (): ClientPreferences => ({
  ...emptyPreferences(),
  subject: "MATH",
  textbookVersion: "人教版",
  grade: "G4",
  term: "FIRST",
  rowVersion: "1",
});
const emptyPage = () => ({ rows: [], total: 0, pageNum: 1, pageSize: 20 });
test("教材辅助信息使用真实选项标签，保留自定义可读名称且不改筛选码", () => {
  const options = {
    resourceTypes: [],
    textbookVersions: [
      { value: "RENJIAO", label: "人教版" },
      { value: "ZHEJIAO", label: "浙教版" },
    ],
    grades: [{ value: "G4", label: "四年级" }],
    terms: [{ value: "SECOND", label: "下学期" }],
  };
  const outline: ProductOutline = {
    id: "book",
    title: "数学",
    subject: "MATH",
    textbookVersion: "RENJIAO",
    grade: "G4",
    term: "SECOND",
  };
  assert.equal(
    outlineDescription(outline, options),
    "人教版 · 四年级 · 下学期",
  );
  assert.equal(outline.textbookVersion, "RENJIAO");
  assert.equal(outline.grade, "G4");
  assert.equal(
    outlineDescription(
      { ...outline, textbookVersion: "自编数学教材" },
      options,
    ),
    "自编数学教材 · 四年级 · 下学期",
  );
  assert.equal(
    outlineDescription(
      {
        ...outline,
        textbookVersion: "UNRECOGNIZED_CODE",
        grade: "G99",
        term: "UNKNOWN",
      },
      options,
    ),
    "教材版本待补 · 年级待补 · 学期待补",
  );
});

test("偏好写入只带四个可空默认字段和并发版本，不提交用户身份或更新时间", () => {
  assert.deepEqual(
    preferenceInput({ ...defaults(), textbookVersion: "  ", updatedAt: 99 }),
    {
      subject: "MATH",
      textbookVersion: null,
      grade: "G4",
      term: "FIRST",
      rowVersion: "1",
    },
  );
});
test("真实偏好适配使用PUT本人接口并保留字符串并发版本", async (t) => {
  owner("http");
  let method = "",
    path = "",
    body: unknown;
  t.mock.method(uni, "request", (options: UniApp.RequestOptions) => {
    method = options.method || "GET";
    path = options.url;
    body = options.data;
    options.success?.({
      statusCode: 200,
      data: { code: 200, data: defaults() },
      header: {},
      cookies: [],
      errMsg: "request:ok",
    });
    return {} as UniApp.RequestTask;
  });
  const saved = await clientPreferencesApi.save(defaults());
  assert.equal(method, "PUT");
  assert.ok(path.endsWith("/knowledge/client/preferences"));
  assert.deepEqual(body, preferenceInput(defaults()));
  assert.equal(saved.rowVersion, "1");
});
test("更改学科或教材范围清理失效章节与考点，改名称保持原层级", () => {
  const chosen = {
    ...newProductFilters(),
    outlineId: "book",
    outlineNodeId: "lesson",
    outlineLabel: "书 / 课",
    kpId: "point",
    kpLabel: "运算 / 简便",
  };
  for (const key of ["subject", "textbookVersion", "grade", "term"] as const) {
    const next = updateProductFilter(chosen, key, "new");
    assert.equal(next.outlineId, "");
    assert.equal(next.outlineNodeId, "");
    assert.equal(next.kpId, "");
    assert.equal(next.kpLabel, "");
  }
  assert.equal(updateProductFilter(chosen, "title", "资料").kpId, "point");
  assert.equal(chosen.outlineNodeId, "lesson");
});
test("首次查询先等待偏好；手动筛选和普通刷新不覆盖，恢复默认重新读账号偏好", async (t) => {
  owner();
  const waiting = deferred<ClientPreferences>();
  t.mock.method(clientPreferencesApi, "get", () => waiting.promise);
  const calls: string[] = [];
  t.mock.method(productLibraryApi, "list", async (filters) => {
    calls.push(productQuery(filters));
    return emptyPage();
  });
  const library = useProductLibraryStore();
  const opening = library.open();
  assert.equal(library.initializing, true);
  assert.equal(calls.length, 0);
  waiting.resolve(defaults());
  await opening;
  assert.match(calls[0], /subject=MATH/);
  assert.match(calls[0], /grade=G4/);
  assert.equal(library.usingPreferences, true);
  const manual = {
    ...newProductFilters(),
    subject: "SCIENCE",
    title: "临时条件",
  };
  await library.loadPage(manual, 1);
  await library.open();
  assert.equal(library.filters.subject, "SCIENCE");
  assert.equal(library.filters.title, "临时条件");
  assert.equal(library.usingPreferences, false);
  assert.equal(useClientPreferencesStore().value.subject, "MATH");
  t.mock.method(clientPreferencesApi, "get", async () => ({
    ...defaults(),
    subject: "SCIENCE",
    rowVersion: "2",
  }));
  await library.open(true);
  assert.equal(library.filters.title, "");
  assert.equal(library.filters.subject, "SCIENCE");
  assert.equal(library.usingPreferences, true);
});
test("偏好读取失败显示错误且不悄悄全库查询；重试后应用真实默认", async (t) => {
  owner("offline");
  t.mock.method(clientPreferencesApi, "get", async () => {
    throw new Error("偏好网络中断");
  });
  let lists = 0;
  t.mock.method(productLibraryApi, "list", async () => {
    lists++;
    return emptyPage();
  });
  const library = useProductLibraryStore();
  await library.open();
  assert.equal(lists, 0);
  assert.match(library.error, /偏好网络中断/);
  assert.equal(library.filtersInitialized, false);
  t.mock.method(clientPreferencesApi, "get", async () => defaults());
  await library.open();
  assert.equal(lists, 1);
  assert.equal(library.error, "");
});
test("保存新版偏好后直接应用四项查询，保留名称/类型并清理旧范围", async (t) => {
  owner("saved-preferences");
  t.mock.method(clientPreferencesApi, "get", async () => defaults());
  const calls: { query: string; page: number }[] = [];
  t.mock.method(productLibraryApi, "list", async (filters, pageNum) => {
    calls.push({ query: productQuery(filters), page: pageNum });
    return { ...emptyPage(), pageNum };
  });
  const library = useProductLibraryStore(),
    preferences = useClientPreferencesStore();
  await library.open();
  const manual = {
    ...newProductFilters(),
    subject: "SCIENCE",
    textbookVersion: "ZHEJIAO",
    grade: "G8",
    term: "SECOND",
    title: "保留名称",
    resourceType: "SPECIAL_PRACTICE",
    containsRole: "ANSWER_INLINE",
    outlineId: "old-outline",
    outlineNodeId: "old-node",
    kpId: "old-kp",
  };
  await library.loadPage(manual, 3);
  const saved = { ...defaults(), textbookVersion: "RENJIAO", rowVersion: "2" };
  t.mock.method(clientPreferencesApi, "save", async () => saved);
  assert.equal(
    await preferences.save({
      ...preferences.value,
      textbookVersion: "RENJIAO",
    }),
    true,
  );
  await library.open();
  assert.deepEqual(library.filters, preferenceFilters(saved, manual));
  for (const [key, expected] of Object.entries({
    subject: "MATH",
    textbookVersion: "RENJIAO",
    grade: "G4",
    term: "FIRST",
    title: "保留名称",
    resourceType: "SPECIAL_PRACTICE",
    containsRole: "ANSWER_INLINE",
    outlineId: "",
    outlineNodeId: "",
    kpId: "",
  }))
    assert.equal(
      library.filters[key as keyof typeof library.filters],
      expected,
    );
  assert.equal(library.pageNum, 1);
  assert.equal(library.preferenceVersion, "2");
  assert.match(calls.at(-1)!.query, /subject=MATH/);
  assert.match(calls.at(-1)!.query, /textbookVersion=RENJIAO/);
  assert.match(calls.at(-1)!.query, /grade=G4/);
  assert.match(calls.at(-1)!.query, /term=FIRST/);
  assert.equal(calls.at(-1)!.page, 1);
  const temporary = { ...library.filters, subject: "SCIENCE" };
  await library.loadPage(temporary, 2);
  t.mock.method(clientPreferencesApi, "save", async () => {
    throw new ClientApiError("conflict", "409");
  });
  assert.equal(await preferences.save({ ...saved, subject: "SCIENCE" }), false);
  await library.open();
  assert.equal(library.filters.subject, "SCIENCE");
  assert.equal(library.pageNum, 2);
  assert.equal(library.preferenceVersion, "2");
});
test("新版偏好查询完成后，旧临时列表响应不能覆盖条件、页码和结果", async (t) => {
  owner("preference-race");
  t.mock.method(clientPreferencesApi, "get", async () => defaults());
  const oldPage = deferred<ReturnType<typeof emptyPage>>();
  t.mock.method(productLibraryApi, "list", async (_filters, pageNum) =>
    pageNum === 3 ? oldPage.promise : { ...emptyPage(), total: 7 },
  );
  const library = useProductLibraryStore(),
    preferences = useClientPreferencesStore();
  await library.open();
  const old = library.loadPage(
    { ...newProductFilters(), subject: "SCIENCE" },
    3,
  );
  const saved = { ...defaults(), rowVersion: "2" };
  t.mock.method(clientPreferencesApi, "save", async () => saved);
  await preferences.save(preferences.value);
  await library.open();
  oldPage.resolve({ ...emptyPage(), total: 99, pageNum: 3 });
  await old;
  assert.equal(library.filters.subject, "MATH");
  assert.equal(library.preferenceVersion, "2");
  assert.equal(library.pageNum, 1);
  assert.equal(library.total, 7);
});
test("离开页面后迟到的偏好不再发起列表请求", async (t) => {
  owner("leaving");
  const waiting = deferred<ClientPreferences>();
  t.mock.method(clientPreferencesApi, "get", () => waiting.promise);
  let lists = 0;
  t.mock.method(productLibraryApi, "list", async () => {
    lists++;
    return emptyPage();
  });
  const library = useProductLibraryStore(),
    pending = library.open();
  library.stopList();
  waiting.resolve(defaults());
  await pending;
  assert.equal(lists, 0);
  assert.equal(library.filtersInitialized, false);
});
test("偏好账号隔离，旧响应和旧保存不能覆盖新身份；409保留版本并明确重读", async (t) => {
  owner("A");
  const a = deferred<ClientPreferences>();
  t.mock.method(clientPreferencesApi, "get", () => a.promise);
  const preferences = useClientPreferencesStore(),
    pending = preferences.load();
  saveClientSession("token-B", { username: "B", displayName: "B" });
  t.mock.method(clientPreferencesApi, "get", async () => ({
    ...emptyPreferences(),
    subject: "SCIENCE",
    rowVersion: "4",
  }));
  await preferences.load();
  a.resolve(defaults());
  assert.equal(await pending, false);
  assert.equal(preferences.value.subject, "SCIENCE");
  t.mock.method(clientPreferencesApi, "save", async () => {
    throw new ClientApiError("conflict", "409");
  });
  assert.equal(
    await preferences.save({ ...preferences.value, subject: "MATH" }),
    false,
  );
  assert.match(preferences.error, /重新读取/);
  assert.equal(preferences.value.rowVersion, "4");
  assert.equal(preferences.value.subject, "SCIENCE");
});
test("资料类型从服务端树读取，父子共用resourceType字段；null children正常展示", async (t) => {
  owner("types");
  const types = [
    {
      value: "WORKSHEET",
      label: "练习",
      children: [
        { value: "DAILY_PRACTICE", label: "每日打卡", children: null },
      ],
    },
  ];
  const lookup = useProductLookupStore();
  await lookup.open("type", newProductFilters(), types);
  assert.equal(lookup.rows[1].label, "练习");
  await lookup.enter(lookup.rows[1]);
  assert.equal(lookup.current?.id, "WORKSHEET");
  assert.equal(lookup.rows[0].id, "DAILY_PRACTICE");
  assert.equal(productLabel("DAILY_PRACTICE", types, "未知"), "每日打卡");
  assert.match(
    productQuery({ ...newProductFilters(), resourceType: "WORKSHEET" }),
    /resourceType=WORKSHEET/,
  );
  assert.match(
    productQuery({ ...newProductFilters(), resourceType: "DAILY_PRACTICE" }),
    /resourceType=DAILY_PRACTICE/,
  );
  t.mock.method(productLibraryApi, "filterOptions", async () => ({
    resourceTypes: types,
    grades: [],
    terms: [],
    textbookVersions: [],
  }));
  const library = useProductLibraryStore();
  await library.loadOptions();
  assert.deepEqual(library.options.resourceTypes, types);
});
test("教材章节按parentId和sortOrder下钻，路径和章节ID精确提交", () => {
  const outline: ProductOutline = {
    id: "book",
    title: "四上数学",
    subject: "MATH",
    textbookVersion: "人教版",
    grade: "G4",
    term: "FIRST",
    nodes: [
      { id: "unit", parentId: "0", title: "运算", sortOrder: 1 },
      { id: "lesson", parentId: "unit", title: "简便运算", sortOrder: 1 },
    ],
  };
  const units = outlineNodeRows(outline, [{ id: "book", label: "四上数学" }]);
  assert.equal(units[0].hasChildren, true);
  const lessons = outlineNodeRows(outline, units[0].path!);
  assert.deepEqual(
    lessons[0].path?.map((item) => item.label),
    ["四上数学", "运算", "简便运算"],
  );
  assert.match(
    productQuery({
      ...newProductFilters(),
      outlineId: "book",
      outlineNodeId: "lesson",
    }),
    /outlineNodeId=lesson/,
  );
});
test("考点按层服务端分页与路径搜索，返回上级不逐条追父", async (t) => {
  owner("tree");
  const calls: unknown[] = [];
  t.mock.method(
    productLibraryApi,
    "knowledgePoints",
    async (_filters, parentId, keyword, pageNum) => {
      calls.push({ parentId, keyword, pageNum });
      return {
        rows: [
          {
            id: "math",
            label: "运算",
            parentId: "0",
            hasChildren: true,
            path: [{ id: "math", label: "运算" }],
          },
        ],
        total: 42,
        pageNum: pageNum || 1,
        pageSize: 20,
      };
    },
  );
  const lookup = useProductLookupStore();
  await lookup.open("kp", newProductFilters(), []);
  await lookup.enter(lookup.rows[0]);
  assert.equal(lookup.current?.label, "运算");
  await lookup.load(2);
  await lookup.search("简便");
  assert.equal(lookup.current, null);
  await lookup.back(-1);
  assert.deepEqual(calls, [
    { parentId: "0", keyword: "", pageNum: 1 },
    { parentId: "math", keyword: "", pageNum: 1 },
    { parentId: "math", keyword: "", pageNum: 2 },
    { parentId: "0", keyword: "简便", pageNum: 1 },
    { parentId: "0", keyword: "", pageNum: 1 },
  ]);
});
test("旧账号的层级响应不关闭新账号选择器或覆盖其内容", async (t) => {
  owner("old-tree");
  const pendingPage = deferred<ProductLookupPage>();
  t.mock.method(
    productLibraryApi,
    "knowledgePoints",
    () => pendingPage.promise,
  );
  const lookup = useProductLookupStore(),
    pending = lookup.open("kp", newProductFilters(), []);
  saveClientSession("token-new-tree", {
    username: "new-tree",
    displayName: "new-tree",
  });
  t.mock.method(productLibraryApi, "knowledgePoints", async () => ({
    rows: [
      {
        id: "new",
        label: "新账号考点",
        path: [{ id: "new", label: "新账号考点" }],
      },
    ],
    total: 1,
    pageNum: 1,
    pageSize: 20,
  }));
  await lookup.open("kp", newProductFilters(), []);
  pendingPage.resolve({
    rows: [{ id: "old", label: "旧账号私有" }],
    total: 1,
    pageNum: 1,
    pageSize: 20,
  });
  await pending;
  assert.equal(lookup.visible, true);
  assert.equal(lookup.rows[0].id, "new");
});
