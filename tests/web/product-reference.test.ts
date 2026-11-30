import assert from "node:assert/strict";
import { test } from "node:test";
import { frozenProductReference, productReferenceIntent, type ProductReferenceContext } from "../../src/web/product-reference";

test("a saved draft restores exact historical product/version and origin without snapshot internals", () => {
  const origin = {taskId:"task-first",resultId:"result-first",resultVersion:2,manifestHash:"a".repeat(64)};
  const context = {
    kind:"PRODUCT_REFERENCE",action:"SET",contextHash:"b".repeat(64),
    snapshot:{workId:"9007199254740993",versionId:"9007199254740994",versionNo:3,originResult:origin,members:[{assetId:"private"}]},
  } as ProductReferenceContext;
  assert.deepEqual(frozenProductReference(context),{
    referenceProduct:{workId:"9007199254740993",versionId:"9007199254740994"},originResult:origin,versionNo:3,
  });
  assert.equal(frozenProductReference({...context,action:"CLEAR",snapshot:null}),null);
  assert.throws(()=>frozenProductReference({...context,snapshot:null}),/无法核对/);
  assert.throws(()=>productReferenceIntent("1","2",{...origin,resultVersion:NaN}),/无法核对/);
});

