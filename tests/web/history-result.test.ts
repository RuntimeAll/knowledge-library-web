import assert from "node:assert/strict";
import { test } from "node:test";
import { matchedResultRound } from "../../src/web/history-result";
import type { TaskResult, TaskRound } from "../../src/core/task-center";

test("historical result resolves to its verified submission, never the current round", () => {
  const result = {resultId:"result-old",resultVersion:1,manifestHash:"hash-old"} as TaskResult;
  const oldRound = {revision:1,submissionId:"submission-old",result,inputEnvelope:{spec:{requirements:"旧要求"}}} as TaskRound;
  const currentRound = {revision:2,submissionId:"submission-new",result:{...result,resultId:"result-new"},inputEnvelope:{spec:{requirements:"新要求"}}} as TaskRound;
  assert.equal(matchedResultRound([currentRound,oldRound],result,"submission-old")?.inputEnvelope.spec.requirements,"旧要求");
  assert.equal(matchedResultRound([currentRound,oldRound],result,"submission-new"),undefined);
  assert.equal(matchedResultRound([currentRound],result,"submission-old"),undefined);
  assert.equal(matchedResultRound([oldRound],{...result,manifestHash:"different"}, "submission-old"),undefined);
});

