import test from "node:test";
import assert from "node:assert/strict";
import {
  mountPdfCanvas,
  pdfErrorDiagnostic,
} from "../src/adapters/platform/pdf-canvas.h5";

test("PDF绘制挂载原生DOM画布和2D上下文，不把uni-canvas组件当画布", () => {
  const original = globalThis.document;
  const context = {} as CanvasRenderingContext2D;
  const canvas = {
    tagName: "CANVAS",
    getContext: (kind: string, options: unknown) => {
      assert.equal(kind, "2d");
      assert.deepEqual(options, { alpha: false });
      return context;
    },
  } as unknown as HTMLCanvasElement;
  let mounted: Node | undefined;
  Object.assign(globalThis, {
    document: {
      createElement: (tag: string) => {
        assert.equal(tag, "canvas");
        return canvas;
      },
    },
  });
  try {
    const result = mountPdfCanvas({
      replaceChildren: (node: Node) => {
        mounted = node;
      },
    } as HTMLElement);
    assert.equal(result.canvas, canvas);
    assert.equal(result.context, context);
    assert.equal(mounted, canvas);
  } finally {
    Object.assign(globalThis, { document: original });
  }
});
test("不可用2D上下文明确报错，不挂载一个无法绘制的空画布", () => {
  const original = globalThis.document;
  let mounted = false;
  Object.assign(globalThis, {
    document: { createElement: () => ({ getContext: () => null }) },
  });
  try {
    assert.throws(
      () =>
        mountPdfCanvas({
          replaceChildren: () => {
            mounted = true;
          },
        } as unknown as HTMLElement),
      /PDF_CANVAS_2D_UNAVAILABLE/,
    );
    assert.equal(mounted, false);
  } finally {
    Object.assign(globalThis, { document: original });
  }
});
test("PDF诊断保留阶段与异常名，移除资源URL和Bearer", () => {
  const error = new TypeError(
    "Failed https://private.invalid/x?token=secret and blob:http://localhost/id Bearer token-secret",
  );
  const result = pdfErrorDiagnostic(error, "render", {
    tagName: "CANVAS",
    width: 600,
    height: 800,
  } as HTMLCanvasElement);
  assert.equal(result.phase, "render");
  assert.equal(result.name, "TypeError");
  assert.equal(result.canvasTag, "CANVAS");
  assert.equal(result.canvasWidth, 600);
  assert.doesNotMatch(
    JSON.stringify(result),
    /private\.invalid|token-secret|token=secret|localhost/,
  );
});
