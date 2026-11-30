import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "@vue/compiler-sfc";
import { NodeTypes, type RootNode, type ElementNode } from "@vue/compiler-core";

async function template(path: string) {
  const parsed = parse(await readFile(resolve(path), "utf8"), {
    filename: path,
  });
  assert.deepEqual(parsed.errors, []);
  const ast = parsed.descriptor.template?.ast;
  assert.ok(ast);
  return ast;
}
function walk(node: RootNode | ElementNode): ElementNode[] {
  const elements: ElementNode[] = [];
  for (const child of node.children) {
    if (child.type === NodeTypes.TEXT) {
      assert.notEqual(
        child.content.trim(),
        ">",
        `Unexpected literal symbol becomes a layout child at line ${child.loc.start.line}`,
      );
    } else if (child.type === NodeTypes.ELEMENT) {
      elements.push(child, ...walk(child));
    }
  }
  return elements;
}
function hasClass(node: ElementNode, name: string) {
  return node.props.some(
    (prop) =>
      prop.type === NodeTypes.ATTRIBUTE &&
      prop.name === "class" &&
      prop.value?.content.split(/\s+/).includes(name),
  );
}
function visibleChildren(node: ElementNode) {
  return node.children
    .filter(
      (child) =>
        child.type !== NodeTypes.COMMENT &&
        (child.type !== NodeTypes.TEXT || child.content.trim()),
    )
    .map((child) =>
      child.type === NodeTypes.ELEMENT ? child.tag : "literal-or-expression",
    );
}

test("偏好行实际模板只有标签和选择器两个布局子项，无残留闭合符号", async () => {
  const nodes = walk(await template("src/pages/settings/index.vue"));
  const row = nodes.find((node) => hasClass(node, "preference-row"));
  assert.ok(row);
  assert.deepEqual(visibleChildren(row), ["text", "KbSelect"]);
});

test("成品库实际模板的快捷区和字段行没有孤立符号挤占选择器布局", async () => {
  const nodes = walk(
    await template("src/components/business/ProductFilters.vue"),
  );
  const quick = nodes.find((node) => hasClass(node, "product-quick"));
  const grid = nodes.find((node) => hasClass(node, "advanced-grid"));
  assert.ok(quick && grid);
  assert.deepEqual(visibleChildren(quick), ["KbSelect", "button", "button"]);
  const row = grid.children.find((node) => node.type === NodeTypes.ELEMENT);
  assert.ok(row && row.type === NodeTypes.ELEMENT);
  assert.deepEqual(visibleChildren(row), ["text", "KbSelect"]);
});
