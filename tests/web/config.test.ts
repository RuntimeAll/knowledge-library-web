import assert from "node:assert/strict";
import { test } from "node:test";
import { canonical } from "../../src/web/canonical";
import { blankPreferences, deliverablesFor, newSpec, validate } from "../../src/web/config";
import type { CatalogItem, ConfigSchema } from "../../src/web/contracts";

test("C14N uses Unicode code points, preserves null and rejects unsafe scalars", () => {
  assert.equal(canonical({ "𐀀": 2, "": 1, order: [null, 3, "学"] }), '{"order":[null,3,"学"],"":1,"𐀀":2}');
  assert.throws(() => canonical(1.2));
  assert.throws(() => canonical(String.fromCharCode(0xd800)));
});
const variant = { skillId: "variant", skillVersion: "1", taskType: "VARIANT", displayName: "举一反三" } satisfies CatalogItem;
const schema = { configSchemaVersion: "task-config/VARIANT/1", fields: [
  { key: "originalCount", control: "number", defaultValue: 1, required: true, minimum: 0, maximum: 20 },
  { key: "variantCount", control: "number", defaultValue: 2, required: true, minimum: 0, maximum: 20 },
  { key: "extensionCount", control: "number", defaultValue: 1, required: true, minimum: 0, maximum: 20 },
  { key: "difficulty", control: "select", defaultValue: "保持难度", required: true, options: ["保持难度"] },
] } satisfies ConfigSchema;
test("variant personal defaults can select separate answer and only affect a new spec", () => {
  const prefs = blankPreferences();
  const initial = newSpec(variant, schema, prefs, "按母题顺序制作", [{assetId:"7",order:1}]);
  prefs.typeDefaults.VARIANT = { parameters: { variantCount: 3 }, answerMode: "SEPARATE", materialTemplateSelection: { templateId:"9007199254740993", policy:"LATEST_PUBLISHED" } };
  const next = newSpec(variant, schema, prefs, "按母题顺序制作", [{assetId:"7",order:1}]);
  assert.equal(initial.parameters.variantCount, 2);
  assert.equal(next.parameters.variantCount, 3);
  assert.equal(next.materialTemplateSelection?.templateId, "9007199254740993");
  assert.equal(next.deliverables.find(f=>f.key==="answers")?.answerFor, "student");
  assert.equal(validate(next, schema), "");
  next.parameters.variantCount = 21;
  assert.match(validate(next, schema), /超出/);
});
test("error collection ignores global teacher defaults and preserves three independent defaults", () => {
  const spec = newSpec({...variant,taskType:"ERROR_COLLECTION"}, {}, blankPreferences(), "整理", [{assetId:"7",order:1}]);
  assert.deepEqual(spec.deliverables.map(f=>[f.role,f.format]), [["STUDENT","PDF"],["STUDENT","HTML"],["REPORT","PDF"]]);
  assert.equal(deliverablesFor("ERROR_COLLECTION","INLINE",false).filter(d=>d.role==="TEACHER").length,1);
});


test("variant's default and explicit answer placements produce distinct, paired roles", () => {
  const prefs = blankPreferences();
  const task = newSpec(variant, schema, prefs, "按母题顺序制作", [{ assetId: "7", order: 1 }]);
  assert.deepEqual(task.deliverables.map(({key, role, answerFor}) => [key, role, answerFor]), [
    ["student", "STUDENT", undefined],
    ["answers", "ANSWER", "student"],
  ]);
  assert.deepEqual(deliverablesFor("VARIANT", "INLINE")[1],
    { key: "teacher", kind: "DOCUMENT", role: "TEACHER", format: "PDF", answerFor: "student" });
});
