import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compileScript, parse } from "@vue/compiler-sfc";
import {
  createRenderer,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  type Component,
} from "vue";
import ts from "typescript";
import {
  copySpec,
  newTaskSpec,
  type DraftView,
  type DraftRef,
  type TaskSpec,
} from "../src/core/task-center";
import * as taskCenter from "../src/core/task-center";
import { taskAvailability } from "../src/core/task-availability";
import { clientModeLabels, clientStatusLabels } from "../src/core/client-task";
import { ClientApiError } from "../src/adapters/client/http";
import {
  layoutPreviewDocument,
  layoutExperienceSummary,
} from "../src/core/layout-experience";
type Node = {
  tag?: string;
  children: Node[];
  parent?: Node;
  text?: string;
  props: Record<string, unknown>;
};
const renderer = createRenderer<Node, Node>({
  createElement: (tag) => ({ tag, children: [], props: {} }),
  createText: (text) => ({ children: [], props: {}, text }),
  createComment: () => ({ children: [], props: {} }),
  setText: (node, text) => {
    node.text = text;
  },
  setElementText: (node, text) => {
    node.text = text;
  },
  parentNode: (node) => node.parent || null,
  nextSibling: (node) => {
    const siblings = node.parent?.children || [];
    return siblings[siblings.indexOf(node) + 1] || null;
  },
  patchProp: (node, key, _old, value) => {
    node.props[key] = value;
  },
  insert: (node, parent, anchor) => {
    if (node.parent)
      node.parent.children.splice(node.parent.children.indexOf(node), 1);
    node.parent = parent;
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node);
  },
  remove: (node) => {
    if (node.parent)
      node.parent.children.splice(node.parent.children.indexOf(node), 1);
  },
});
const slot = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("view", slots.default?.()),
});
Object.assign(globalThis, {
  v10Core: taskCenter,
  v10Availability: { taskAvailability },
  v10LegacyCore: { clientModeLabels, clientStatusLabels },
  v10Stub: slot,
  v10Button: defineComponent({
    props: ["label", "disabled"],
    emits: ["click"],
    setup:
      (props, { emit }) =>
      () =>
        h(
          "button",
          { disabled: props.disabled, onClick: () => emit("click") },
          props.label,
        ),
  }),
  v10Entry: defineComponent({
    emits: ["configure"],
    setup:
      (_props, { emit }) =>
      () =>
        h("button", { onClick: () => emit("configure") }, "开始配置"),
  }),
  v10Form: defineComponent({
    props: ["modelValue"],
    emits: ["update:modelValue", "uploading"],
    setup:
      (props, { emit }) =>
      () =>
        h(
          "button",
          {
            onClick: () => {
              emit("uploading", true);
              emit("update:modelValue", {
                ...copySpec(props.modelValue as TaskSpec),
                attachments: [{ assetId: "new-reference", order: 1 }],
              });
              emit("uploading", false);
            },
          },
          "上传参考",
        ),
  }),
});
const cache = new Map<string, Component>();
async function component(name: string) {
  if (cache.has(name)) return cache.get(name)!;
  const file = `src/components/business/${["TaskAvailabilityNotice", "TaskDraftRecovery"].includes(name) ? "task-center" : "client"}/${name}.vue`;
  const { descriptor } = parse(await readFile(resolve(file), "utf8"));
  const compiled = compileScript(descriptor, {
    id: name,
    inlineTemplate: true,
  });
  let code = ts.transpileModule(compiled.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
  code = code
    .replace(
      /from (["'])vue\1/g,
      `from ${JSON.stringify(pathToFileURL(resolve("node_modules/vue/index.mjs")).href)}`,
    )
    .replace(
      /import \{([^}]+)\} from ["']\.\.\/\.\.\/\.\.\/core\/task-center["'];/g,
      "const {$1} = globalThis.v10Core;",
    )
    .replace(
      /import \{([^}]+)\} from ["'][^"']*core\/task-availability["'];/g,
      "const {$1} = globalThis.v10Availability;",
    )
    .replace(
      /import \{[^}]+\} from ["'][^"']*stores\/task-center["'];/g,
      "const useTaskCenterStore = () => globalThis.v10Center; const taskOperationKey = (prefix) => prefix + '-test';",
    )
    .replace(
      /import \{[^}]+\} from ["'][^"']*stores\/client-tasks["'];/g,
      "const useClientTasksStore = () => globalThis.v10LegacyClient;",
    )
    .replace(
      /import \{([^}]+)\} from ["'][^"']*core\/client-task["'];/g,
      "const {$1} = globalThis.v10LegacyCore;",
    )
    .replace(
      /import \{[^}]+\} from ["'][^"']*platform\/auth["'];/g,
      "const ensureSession = () => true;",
    )
    .replace(
      /import \{[^}]+\} from ["'][^"']*task-center-session["'];/g,
      "const useTaskCenterSession = () => globalThis.v10LegacyAuth || ({sessionExpired: ref(false), sessionOwner: ref('teacher'), enterSession: () => true, sessionError: () => false});",
    )
    .replace(
      /import \{[^}]+\} from ["'][^"']*platform\/navigation["'];/g,
      "const go = (route) => globalThis.v10Routes.push(route); const notify = () => {};",
    )
    .replace(
      /import (\w+) from ["'][^"']+\.vue["'];/g,
      (_match, identifier: string) =>
        `const ${identifier} = globalThis.${identifier === "TaskEntryComposer" ? "v10Entry" : identifier === "TaskSpecForm" ? "v10Form" : identifier === "KbButton" ? "v10Button" : identifier === "TaskAvailabilityNotice" ? "v10Notice" : identifier === "TaskDraftRecovery" ? "v10Recovery" : "v10Stub"};`,
    );
  const value = (
    await import(
      `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
    )
  ).default as Component;
  cache.set(name, value);
  return value;
}
async function flush() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
    await nextTick();
  }
}
async function mount(
  name: string,
  center: Record<string, unknown>,
  draftId = "",
  props: Record<string, unknown> = {},
) {
  const routes: string[] = [];
  Object.assign(globalThis, {
    v10Center: reactive(center),
    v10Routes: routes,
    v10Notice: await component("TaskAvailabilityNotice"),
    v10Recovery: await component("TaskDraftRecovery"),
  });
  const active = ref(true),
    root: Node = { children: [], props: {} },
    Comp = await component(name);
  const app = renderer.createApp(
    defineComponent({
      setup: () => () => h(Comp, { active: active.value, draftId, ...props }),
    }),
  );
  app.component("up-popup", slot);
  app.component("scroll-view", slot);
  app.mount(root);
  await flush();
  const text = (node: Node): string =>
    `${node.text || ""}${node.children.map(text).join("")}`;
  function find(node: Node, label: string): Node | undefined {
    if (node.tag === "button" && text(node).trim() === label) return node;
    for (const child of node.children) {
      const found = find(child, label);
      if (found) return found;
    }
  }
  return {
    active,
    routes,
    app,
    text: () => text(root),
    disabled(label: string) {
      const node = find(root, label);
      assert.ok(node, `missing ${label}`);
      return !!node.props.disabled;
    },
    async click(label: string) {
      const node = find(root, label);
      assert.ok(node, `missing ${label}`);
      (node.props.onClick as () => void)();
      await flush();
    },
  };
}
function baseCenter() {
  return {
    owner: "teacher",
    rows: [],
    drafts: {} as Record<string, DraftView>,
    activeDraftId: "",
    chatText: "制作四上练习",
    chatAttachments: [{ assetId: "asset-real", order: 1 }],
    busy: false,
    pending: null,
    loading: false,
    skills: [],
    spec: newTaskSpec(),
    sourceDraft: null as DraftRef | null,
    syncSession() {},
    persist() {},
    async loadPage() {},
    async loadSkills() {},
    async loadDraft() {},
  };
}
function draft(state: DraftView["state"] = "PROPOSED"): DraftView {
  const spec = newTaskSpec("GRADING");
  spec.requirements = "按原件批改";
  return {
    draftId: "server-draft",
    draftRevision: 2,
    rowVersion: "3",
    state,
    messages: [{ role: "USER", content: "按原件批改" }],
    proposal: state === "PROPOSED" ? spec : null,
    proposalHash: state === "PROPOSED" ? "real-hash" : null,
  };
}

test("工作台先保存草稿及消息附件，随后留在要求对话，不先创建制作任务", async () => {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const center = {
    ...baseCenter(),
    async send(command: { path: string; body: Record<string, unknown> }) {
      calls.push(command);
      return command.path === "/drafts"
        ? { ...draft("EDITING"), messages: [] }
        : draft("PENDING_TRIAGE");
    },
  };
  const ui = await mount("TaskWorkbench", center);
  try {
    await ui.click("开始配置");
    assert.deepEqual(
      calls.map((call) => call.path),
      ["/drafts", "/drafts/server-draft/messages"],
    );
    assert.deepEqual(calls[1].body.assetRefs, ["asset-real"]);
    assert.equal(calls[1].body.message, "制作四上练习");
    assert.deepEqual(ui.routes, [
      "/pages/task-center/conversation?id=server-draft",
    ]);
  } finally {
    ui.app.unmount();
  }
});

test("配置采用服务端PROPOSED建议，已上传附件在上传过程中也能写回", async () => {
  const base = baseCenter();
  let adopted = 0;
  const center = {
    ...base,
    async loadDraft(id: string) {
      this.drafts[id] = draft();
    },
    useProposal(value: DraftView, spec: TaskSpec) {
      adopted++;
      this.spec = copySpec(spec);
      this.sourceDraft = {
        draftId: value.draftId,
        proposalHash: value.proposalHash!,
        draftRevision: value.draftRevision,
        expectedRowVersion: value.rowVersion,
      };
    },
  };
  const ui = await mount("TaskConfiguration", center, "server-draft");
  try {
    assert.equal(adopted, 1);
    assert.equal(center.spec.taskType, "GRADING");
    assert.equal(center.spec.requirements, "按原件批改");
    await ui.click("上传参考");
    assert.deepEqual(center.spec.attachments, [
      { assetId: "new-reference", order: 1 },
    ]);
  } finally {
    ui.app.unmount();
  }
});

test("未就绪建议仍能返回编辑和手动选类型，不伪造服务端建议或误发任务", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  let posted = 0;
  const original = draft("PENDING_TRIAGE");
  original.messages[0].assetRefs = ["real-image"];
  const center = {
    ...baseCenter(),
    manualSourceDraftId: "",
    async loadDraft(id: string) {
      this.drafts[id] = original;
    },
    useManualDraft(value: DraftView, type: string) {
      this.spec = taskCenter.manualDraftSpec(value, type);
      this.sourceDraft = null;
      this.manualSourceDraftId = value.draftId;
    },
    async submit() {
      posted++;
      return { taskId: "manual-task" };
    },
  };
  const ui = await mount("TaskConfiguration", center, original.draftId);
  try {
    assert.match(ui.text(), /等待制作端整理/);
    await ui.click("修改要求和参考");
    assert.deepEqual(ui.routes, [
      "/pages/task-center/conversation?id=server-draft",
    ]);
    await ui.click("手动选择资料处理类型");
    await ui.click("专项练习待接入");
    assert.equal(center.spec.taskType, "PRACTICE");
    assert.equal(center.sourceDraft, null);
    assert.equal(center.manualSourceDraftId, original.draftId);
    assert.deepEqual(center.spec.attachments, [
      { assetId: "real-image", order: 1 },
    ]);
    assert.match(ui.text(), /你选择的资料处理类型/);
    assert.equal(ui.disabled("发布制作任务"), true);
    assert.equal(posted, 0);
    center.spec.requirements = "我自己调整的要求";
    ui.active.value = false;
    await flush();
    original.state = "PROPOSED";
    original.proposalHash = "late-server-hash";
    original.proposal = newTaskSpec("GRADING");
    ui.active.value = true;
    await flush();
    assert.equal(center.spec.requirements, "我自己调整的要求");
    assert.equal(center.spec.taskType, "PRACTICE");
    assert.equal(posted, 0);
  } finally {
    ui.app.unmount();
  }
});

test("分诊失败和追问显示实际阶段，不再误报未发送", async () => {
  for (const failed of [true, false]) {
    const value = draft("EDITING");
    if (failed) value.diagnostic = { code: "MAC_TRIAGE_FAILED" };
    else
      value.messages.push({ role: "assistant", content: "需要哪一册教材？" });
    const center = {
      ...baseCenter(),
      async loadDraft(id: string) {
        this.drafts[id] = value;
      },
    };
    const ui = await mount("TaskConfiguration", center, value.draftId);
    try {
      assert.match(
        ui.text(),
        failed ? /配置建议暂未生成/ : /请补充需要确认的信息/,
      );
      assert.doesNotMatch(ui.text(), /这次要求尚未发送/);
      assert.equal(ui.disabled("手动选择资料处理类型"), false);
    } finally {
      ui.app.unmount();
    }
  }
});

test("首发专业配置仍可存草稿和参考，九类纠正保留且发布不能误发或改成通用", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  let saved = 0,
    submitted = 0;
  const center = {
    ...baseCenter(),
    persist() {
      saved++;
    },
    async submit() {
      submitted++;
      return { taskId: "created" };
    },
  };
  const ui = await mount("TaskConfiguration", center);
  try {
    assert.match(ui.text(), /专项练习待接入/);
    assert.equal(ui.disabled("发布制作任务"), true);
    assert.equal(ui.disabled("保存本机草稿"), false);
    await ui.click("上传参考");
    await ui.click("保存本机草稿");
    await ui.click("发布制作任务");
    assert.ok(saved >= 2);
    assert.equal(submitted, 0);
    assert.equal(center.spec.taskType, "PRACTICE");
    assert.equal(center.spec.attachments[0].assetId, "new-reference");
    await ui.click("调整");
    for (const label of Object.values(taskCenter.taskTypeLabels))
      assert.match(ui.text(), new RegExp(label));
    assert.equal((ui.text().match(/待接入/g) || []).length, 10);
    await ui.click("作业批改待接入");
    assert.equal(center.spec.taskType, "GRADING");
    assert.equal(center.spec.attachments[0].assetId, "new-reference");
    assert.match(ui.text(), /作业批改待接入/);
    assert.equal(ui.disabled("发布制作任务"), true);
  } finally {
    ui.app.unmount();
  }
});

test("首发通用文档保留可发布操作，专业与通用只经用户明确纠正切换", async (t) => {
  t.mock.method(taskAvailability, "availableTypes", () => ["ADHOC"]);
  let submitted = 0;
  const center = {
    ...baseCenter(),
    spec: newTaskSpec("ADHOC"),
    async submit() {
      submitted++;
      return { taskId: "generic-created" };
    },
  };
  center.spec.requirements = "一页活动说明";
  const ui = await mount("TaskConfiguration", center);
  try {
    assert.equal(ui.disabled("发布制作任务"), false);
    await ui.click("发布制作任务");
    assert.equal(submitted, 1);
    assert.deepEqual(ui.routes, ["/pages/task-center/task?id=generic-created"]);
    assert.equal(center.spec.taskType, "ADHOC");
  } finally {
    ui.app.unmount();
  }
});

test("配置离页后迟到的草稿响应不能覆盖当前规格或恢复轮询", async () => {
  let finish!: () => void,
    adopted = 0;
  const center = {
    ...baseCenter(),
    async loadDraft(id: string) {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      this.drafts[id] = draft();
    },
    useProposal() {
      adopted++;
    },
  };
  const ui = await mount("TaskConfiguration", center, "server-draft");
  try {
    ui.active.value = false;
    await flush();
    finish();
    await flush();
    assert.equal(adopted, 0);
    assert.equal(center.spec.taskType, "PRACTICE");
  } finally {
    ui.app.unmount();
  }
});

test("排版预览只取真实版本定义并禁用脚本、外部资源及表单", () => {
  const version = {
    id: "90071992547409999",
    experienceId: "11",
    name: "已发布经验",
    versionNo: 3,
    status: "PUBLISHED",
    definition: {
      html: "<article><h1>{{ title }}</h1>{{ sections }}</article>",
      css: "article {border-top:2px solid black}",
      page: { size: "A4", columns: 2, answerSpaceMm: 18, fontSizePt: 11 },
    },
  };
  const html = layoutPreviewDocument(version);
  assert.match(html, /border-top:2px solid black/);
  assert.match(html, /font-size:11pt/);
  assert.match(html, /〔title〕/);
  assert.match(html, /script-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /form-action 'none'/);
  assert.equal(
    layoutExperienceSummary(version),
    "A4 · 纵向 · 2栏 · 作答留白 18 mm",
  );
  assert.equal(
    layoutPreviewDocument({ ...version, definition: undefined }),
    "",
  );
});

test("新任务列表为空仍可进入之前的制作记录，不切换新协议或前置拉取旧全量", async () => {
  const center = { ...baseCenter(), stateFilter: "", total: 0, pageNum: 1 };
  const ui = await mount("TaskCenterRecords", center);
  try {
    await ui.click("查看之前的制作记录");
    assert.deepEqual(ui.routes, ["/pages/history/index"]);
  } finally {
    ui.app.unmount();
  }
});

test("之前的记录沿用服务端页码和total，隐藏时停读取，返回后保留当前页", async () => {
  const calls: number[] = [];
  const legacy = reactive({
    identity: { username: "history-reader" },
    rows: [] as {
      id: string;
      displayTitle: string;
      status: string;
      mode: string;
      revision: number;
      updatedAt: number;
    }[],
    total: 0,
    pageNum: 2,
    pageSize: 10,
    loading: false,
    restoreSession() {},
    async loadPage(page: number) {
      calls.push(page);
      this.pageNum = page;
      this.total = 21;
      this.rows = [
        {
          id: "old-task",
          displayTitle: "原来制作的资料",
          status: "COMPLETED",
          mode: "PRACTICE",
          revision: 5,
          updatedAt: 1,
        },
      ];
    },
  });
  Object.assign(globalThis, {
    v10LegacyClient: legacy,
    v10Core: { ...taskCenter, taskCenterEnabled: () => true },
  });
  const ui = await mount("LegacyTaskRecords", baseCenter(), "", {
    historical: true,
  });
  try {
    assert.deepEqual(calls, [2]);
    assert.match(ui.text(), /原来制作的资料/);
    assert.match(ui.text(), /2\s*\/\s*3/);
    await ui.click("下一页");
    assert.deepEqual(calls, [2, 3]);
    ui.active.value = false;
    await flush();
    assert.doesNotMatch(ui.text(), /原来制作的资料/);
    assert.deepEqual(calls, [2, 3]);
    ui.active.value = true;
    await flush();
    assert.deepEqual(calls, [2, 3, 3]);
  } finally {
    ui.app.unmount();
    Object.assign(globalThis, {
      v10LegacyClient: undefined,
      v10Core: taskCenter,
    });
  }
});

test("之前的记录遇到401展示重登状态，缓存旧任务不继续显示", async () => {
  const expired = ref(false);
  Object.assign(globalThis, {
    v10Core: { ...taskCenter, taskCenterEnabled: () => true },
    v10LegacyClient: reactive({
      identity: { username: "history-reader" },
      rows: [
        { id: "old-task", displayTitle: "不应显示的缓存", status: "COMPLETED" },
      ],
      total: 1,
      pageNum: 1,
      pageSize: 10,
      loading: false,
      restoreSession() {},
      async loadPage() {
        throw new ClientApiError("认证失败", "401");
      },
    }),
    v10LegacyAuth: {
      sessionExpired: expired,
      sessionOwner: ref("history-reader"),
      enterSession: () => true,
      sessionError: () => {
        expired.value = true;
        return true;
      },
    },
  });
  const ui = await mount("LegacyTaskRecords", baseCenter(), "", {
    historical: true,
  });
  try {
    assert.equal(expired.value, true);
    assert.doesNotMatch(ui.text(), /不应显示的缓存/);
  } finally {
    ui.app.unmount();
    Object.assign(globalThis, {
      v10LegacyClient: undefined,
      v10LegacyAuth: undefined,
      v10Core: taskCenter,
    });
  }
});
