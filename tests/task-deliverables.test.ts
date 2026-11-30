import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createRenderer,
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import ts from "typescript";
import type { DeliverableDefinition } from "../src/core/task-center";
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
  nextSibling: () => null,
  patchProp: (node, key, _prev, value) => {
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
let cached: Promise<Component> | undefined;
async function component() {
  return (cached ||= (async () => {
    const source = await readFile(
      resolve("src/components/business/task-center/TaskDeliverables.vue"),
      "utf8",
    );
    const { descriptor } = parse(source);
    const compiled = compileScript(descriptor, {
      id: "task-deliverables-test",
      inlineTemplate: true,
    });
    const vueUrl = pathToFileURL(resolve("node_modules/vue/index.mjs")).href;
    const code = ts
      .transpileModule(compiled.content, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      })
      .outputText.replace(/from (['"])vue\1/g, `from ${JSON.stringify(vueUrl)}`)
      .replace(
        /import KbSelect from [^;]+;/,
        "const KbSelect = globalThis.taskDeliverableSelect;",
      );
    return (
      await import(
        `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
      )
    ).default as Component;
  })());
}
let activeControls = new Map<string, (format: string) => void>();
async function mount(initial: DeliverableDefinition[]) {
  const controls = new Map<string, (format: string) => void>();
  activeControls = controls;
  Object.assign(globalThis, {
    taskDeliverableSelect: defineComponent({
      props: ["controlLabel", "modelValue", "options", "disabled"],
      emits: ["update:modelValue"],
      setup(props, { emit }) {
        activeControls.set(props.controlLabel, (value) =>
          emit("update:modelValue", value),
        );
        return () => h("view");
      },
    }),
  });
  const Editor = await component(),
    value = ref(initial),
    disabled = ref(false);
  const root: Node = { children: [], props: {} };
  const app = renderer.createApp(
    defineComponent({
      setup: () => () =>
        h(Editor, {
          modelValue: value.value,
          disabled: disabled.value,
          "onUpdate:modelValue": (next: DeliverableDefinition[]) => {
            value.value = next;
          },
        }),
    }),
  );
  app.mount(root);
  function text(node: Node): string {
    return [node.text || "", ...node.children.map(text)].join("");
  }
  function find(node: Node, label: string): Node | undefined {
    if (node.tag === "button" && text(node).trim() === label) return node;
    for (const child of node.children) {
      const found = find(child, label);
      if (found) return found;
    }
  }
  return {
    value,
    disabled,
    controls,
    app,
    async click(label: string) {
      const node = find(root, label);
      assert.ok(node, `missing UI button ${label}`);
      (node.props.onClick as () => void)();
      await nextTick();
    },
  };
}
const main = (): DeliverableDefinition => ({
  key: "main",
  kind: "DOCUMENT",
  role: "MAIN",
  format: "PDF",
});
test("临时任务真实组件可明确三份同用途文件，并分别选择PDF、HTML、JSON", async () => {
  const ui = await mount([main()]);
  try {
    await ui.click("添加交付文件");
    await ui.click("添加交付文件");
    ui.controls.get("交付文件 2 格式")!("HTML");
    await nextTick();
    ui.controls.get("交付文件 3 格式")!("JSON");
    await nextTick();
    assert.deepEqual(
      ui.value.value.map((file) => [file.role, file.format, file.kind]),
      [
        ["MAIN", "PDF", "DOCUMENT"],
        ["MAIN", "HTML", "DOCUMENT"],
        ["MAIN", "JSON", "STRUCTURED"],
      ],
    );
    assert.equal(new Set(ui.value.value.map((file) => file.key)).size, 3);
    assert.equal(
      ui.value.value.some((file) => "answerFor" in file),
      false,
    );
  } finally {
    ui.app.unmount();
  }
});
test("分诊已有交付清单原样显示，编辑一项只改该格式且保护配套引用", async () => {
  const initial: DeliverableDefinition[] = [
    { key: "original", kind: "DOCUMENT", role: "STUDENT", format: "PDF" },
    {
      key: "answers",
      kind: "DOCUMENT",
      role: "TEACHER",
      format: "PDF",
      answerFor: "original",
    },
  ];
  const ui = await mount(initial);
  try {
    assert.deepEqual(ui.value.value, initial);
    await ui.click("移除文件 1");
    assert.equal(ui.value.value.length, 2);
    ui.controls.get("交付文件 2 格式")!("HTML");
    await nextTick();
    assert.deepEqual(ui.value.value[0], initial[0]);
    assert.deepEqual(ui.value.value[1], { ...initial[1], format: "HTML" });
    await ui.click("移除文件 2");
    assert.deepEqual(ui.value.value, [initial[0]]);
  } finally {
    ui.app.unmount();
  }
});
test("提交时锁定的临时任务交付清单不能被增删改", async () => {
  const ui = await mount([main()]);
  try {
    ui.disabled.value = true;
    await nextTick();
    await ui.click("添加交付文件");
    ui.controls.get("交付文件 1 格式")!("JSON");
    await nextTick();
    assert.deepEqual(ui.value.value, [main()]);
  } finally {
    ui.app.unmount();
  }
});
