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
  type ComponentPublicInstance,
} from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import ts from "typescript";

type Node = { children: Node[]; parent?: Node; text?: string };
const renderer = createRenderer<Node, Node>({
  createElement: () => ({ children: [] }),
  createText: (text) => ({ children: [], text }),
  createComment: () => ({ children: [] }),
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
  patchProp: () => {},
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
    node.parent = undefined;
  },
});

let component: Promise<Component> | undefined;
function loadComponent() {
  return (component ||= (async () => {
    const source = await readFile(
      resolve("src/components/ui/KbSelect.vue"),
      "utf8",
    );
    const { descriptor } = parse(source);
    const compiled = compileScript(descriptor, {
      id: "kb-select-test",
      inlineTemplate: true,
    });
    const vueUrl = pathToFileURL(resolve("node_modules/vue/index.mjs")).href;
    const js = ts
      .transpileModule(compiled.content, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      })
      .outputText.replace(
        /from (['"])vue\1/g,
        `from ${JSON.stringify(vueUrl)}`,
      );
    return (
      await import(
        `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
      )
    ).default as Component;
  })());
}

async function mount(initial = "") {
  const KbSelect = await loadComponent();
  const value = ref(initial),
    options = ref([
      { value: "", label: "不限" },
      { value: "MATH", label: "数学" },
    ]),
    disabled = ref(false),
    open = ref(false);
  let closeCalls = 0;
  let control: { close: () => void } | null = null;
  let choose: (key: string) => void = () => {};
  let libraryProps: Record<string, unknown> = {};
  const received: string[] = [];
  const SelectLibrary = defineComponent({
    props: [
      "current",
      "options",
      "disabled",
      "keyName",
      "placement",
      "optionsWidth",
      "arrow",
      "label",
    ],
    emits: ["update:current"],
    setup(props, { emit, expose }) {
      libraryProps = props;
      choose = (key) => emit("update:current", key);
      expose({
        closeSelect: () => {
          closeCalls++;
          open.value = false;
        },
      });
      return () => h("view", open.value ? "open" : "closed");
    },
  });
  const app = renderer.createApp(
    defineComponent({
      setup: () => () =>
        h(KbSelect, {
          ref: (instance: Element | ComponentPublicInstance | null) => {
            control = instance as unknown as typeof control;
          },
          modelValue: value.value,
          options: options.value,
          disabled: disabled.value,
          controlLabel: "默认学科",
          "onUpdate:modelValue": (next: string) => {
            received.push(next);
            value.value = next;
          },
        }),
    }),
  );
  app.component("up-select", SelectLibrary);
  app.mount({ children: [] });
  return {
    value,
    options,
    disabled,
    open,
    received,
    choose,
    props: () => libraryProps,
    closeCalls: () => closeCalls,
    close: () => control?.close(),
    unmount: () => app.unmount(),
  };
}

function optionKey(select: Awaited<ReturnType<typeof mount>>, value: string) {
  const options = select.props().options as { key: string; value: string }[];
  return options.find((option) => option.value === value)!.key;
}

test("下拉真实空值有选中key，选择与重开保持字符串原值和已选项", async () => {
  const select = await mount();
  assert.equal(select.props().current, optionKey(select, ""));
  assert.notEqual(select.props().current, "");
  assert.equal(select.props().placement, "bottom");
  assert.equal(select.props().optionsWidth, "100%");
  assert.equal(select.props().arrow, false);
  select.choose(optionKey(select, "MATH"));
  await nextTick();
  assert.equal(select.value.value, "MATH");
  assert.equal(select.props().current, optionKey(select, "MATH"));
  select.choose(optionKey(select, ""));
  await nextTick();
  assert.equal(select.value.value, "");
  assert.equal(select.props().current, optionKey(select, ""));
  assert.deepEqual(select.received, ["MATH", ""]);
  select.unmount();
});

test("禁用、动态选项变化和页面close关闭菜单，旧选择键不能写入业务值", async () => {
  const select = await mount("MATH");
  const oldKey = optionKey(select, "MATH");
  select.open.value = true;
  select.disabled.value = true;
  await nextTick();
  assert.equal(select.open.value, false);
  select.choose(optionKey(select, ""));
  assert.equal(select.value.value, "MATH");
  select.disabled.value = false;
  await nextTick();
  select.open.value = true;
  select.options.value = [
    { value: "", label: "不限" },
    { value: "SCIENCE", label: "科学" },
  ];
  await nextTick();
  assert.equal(select.open.value, false);
  select.choose(oldKey);
  assert.equal(select.value.value, "MATH");
  select.open.value = true;
  select.close();
  assert.equal(select.open.value, false);
  const count = select.closeCalls();
  select.unmount();
  assert.ok(select.closeCalls() > count);
  assert.deepEqual(select.received, []);
});

test("内部选择键不与自定义教材代码或空值混淆", async () => {
  const select = await mount("1");
  assert.equal(select.props().label, "1");
  select.options.value = [
    { value: "", label: "不限" },
    { value: "1", label: "自编一" },
    { value: "2", label: "自编二" },
  ];
  await nextTick();
  assert.equal(select.props().current, optionKey(select, "1"));
  select.choose(optionKey(select, "2"));
  await nextTick();
  assert.equal(select.value.value, "2");
  assert.equal(select.props().current, optionKey(select, "2"));
  select.unmount();
});
