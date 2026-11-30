import type { CatalogItem, EditableSpec, ExecutionCriteria, ProductionOutput } from "./contracts";

function sameSet<T>(actual: readonly T[], expected: readonly T[], key: (v:T)=>string): boolean {
  if (actual.length !== expected.length) return false;
  const values = new Set(actual.map(key));
  return values.size === expected.length && expected.every(v=>values.has(key(v)));
}
const outputKey = (v:ProductionOutput) => JSON.stringify([v.key,v.role,v.format,v.answerFor ?? null]);
function match(spec: EditableSpec, criteria: ExecutionCriteria): boolean {
  if (spec.parameters.subject !== criteria.subject) return false;
  if (criteria.requiresEmptyTemplate && (spec.materialTemplateSelection || spec.layoutVersionId ||
    (spec as EditableSpec & {materialTemplateRef?:unknown}).materialTemplateRef)) return false;
  if (!Object.entries(criteria.parametersMatch).every(([k,v]) => spec.parameters[k] === v)) return false;
  if (criteria.deliverableKeys.length && !sameSet(spec.deliverables.map(d=>d.key),criteria.deliverableKeys,v=>v)) return false;
  return !criteria.deliverablesMatch.length || sameSet(spec.deliverables,criteria.deliverablesMatch,outputKey);
}
/** Mirror the public readiness hint; Java rechecks the selected and frozen specification on publish. */
export function executionReady(spec: EditableSpec | null | undefined, skill: CatalogItem | undefined): boolean {
  if (!spec || !skill || skill.taskType !== spec.taskType) return false;
  const criteria = skill.executionCriteria;
  if (criteria?.length) return criteria.filter(rule=>match(spec,rule)).length === 1;
  return skill.executionReady === true;
}

