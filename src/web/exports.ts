import { saveBlob } from "./files";
import type { ConfigSchema, EditableSpec, TemplateCandidate } from "./contracts";
import { schemaFields } from "./config";
import { session } from "./session";
const plain = (s: string) => s.replace(/https?:\/\/[^\s]+/gi, "[链接已省略]").replace(/(?:Bearer\s+[\w.-]+|(?:token|api[_-]?key|password)\s*[:=]\s*\S+)/gi,"[敏感内容已省略]");
export function exportConfig(spec: EditableSpec, schema?: ConfigSchema, template?: TemplateCandidate) {
  const allowed = new Set(schemaFields(schema).map(f=>f.key).filter(k=>!/id|scope|token|key|path|secret|url/i.test(k)));
  const config = Object.fromEntries(Object.entries(spec.parameters).filter(([k,v])=>allowed.has(k) && ["boolean","string","number"].includes(typeof v))
    .map(([k,v])=>[k,typeof v==="string"?plain(v):v]));
  const result = {
    schemaVersion:"material-config-draft/v1",kind:"TASK_CONFIG",status:"TASK_NOT_SUBMITTED",exportedAt:new Date().toISOString(),
    name:plain(spec.title),taskType:spec.taskType,configSchemaVersion:spec.configSchemaVersion || null,config,
    template:template ? {name:plain(template.experienceName || template.name || "资料模板"),selectionPolicy:"LATEST_PUBLISHED",requiresRevalidation:true}: null,
    requirements:spec.requirements ? [plain(spec.requirements)] : [],references:spec.attachments.map(()=>({kind:"SOURCE_ORIGINAL",name:"参考原件",mustReselect:true})),
  };
  exportJson(result,"本次任务配置草案.json");
}
export function exportJson(value: unknown, name: string) {
  if (!session.value) throw new Error("请先登录");
  const blob = new Blob([JSON.stringify(value,null,2)],{type:"application/json;charset=utf-8"});
  if (blob.size>256*1024) throw new Error("草案超过 256 KiB，请精简后导出");
  saveBlob(blob,name);
}

