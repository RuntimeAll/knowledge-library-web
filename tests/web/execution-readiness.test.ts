import assert from "node:assert/strict";
import { test } from "node:test";
import { blankPreferences, newSpec } from "../../src/web/config";
import { executionReady } from "../../src/web/execution-readiness";
import type { CatalogItem, ExecutionCriteria } from "../../src/web/contracts";
const rule: ExecutionCriteria = {subject:"MATH",parametersMatch:{grade:"G4",term:"FIRST",exerciseCount:5,questionsPerExercise:12,targetPageCount:5},requiresEmptyTemplate:true,
  deliverableKeys:["student","teacher"],deliverablesMatch:[{key:"student",role:"STUDENT",format:"PDF",answerFor:null},{key:"teacher",role:"TEACHER",format:"PDF",answerFor:"student"}]};
const item: CatalogItem = {skillId:"practice",skillVersion:"1",taskType:"PRACTICE",displayName:"专项练习",executionReady:false,executionCriteria:[rule]};
test("partial readiness enables only the actual registered grade, scope, quantities, template, and output pairing",()=>{
  const spec = newSpec(item,{},blankPreferences(),"4组×3题",[]);
  Object.assign(spec.parameters,rule.parametersMatch);
  assert.equal(executionReady(spec,item),false,"prompt-only drafts do not claim an exact registered match");
  spec.parameters.subject = "MATH";
  assert.equal(executionReady(spec,item),true);
  spec.deliverables.reverse();
  assert.equal(executionReady(spec,item),true,"deliverable comparisons are order independent");
  assert.equal(executionReady({...spec,parameters:{...spec.parameters,exerciseCount:6}},item),false);
  assert.equal(executionReady({...spec,parameters:{...spec.parameters,subject:"SCIENCE"}},item),false);
  assert.equal(executionReady({...spec,materialTemplateSelection:{templateId:"7",policy:"LATEST_PUBLISHED"}},item),false);
  assert.equal(executionReady({...spec,deliverables:spec.deliverables.map(d=>d.key==="teacher"?{...d,answerFor:"other"}:d)},item),false);
  assert.equal(executionReady(spec,{...item,executionCriteria:[rule,rule]}),false,"ambiguous mappings are rejected");
  assert.equal(executionReady(spec,{...item,executionCriteria:[]}),false);
});

