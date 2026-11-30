import type { DeliverableDefinition, JsonValue, TaskAttachment, TaskSpec } from "../core/task-center";
import type { CatalogItem, ConfigSchema, EditableSpec, Field, Preferences, ProductReference } from "./contracts";

export const coreQuick = ["PRACTICE", "VARIANT", "GRADING", "ERROR_COLLECTION"];
export const subjects = [{ value: "MATH", label: "数学" }, { value: "SCIENCE", label: "科学" }];
export const grades = "一二三四五六七八九".split("").map((n, i) => ({ value: `G${i + 1}`, label: n + "年级" }));
export const terms = [{ value: "FIRST", label: "上学期" }, { value: "SECOND", label: "下学期" }];
export const labels: Record<string, string> = {
  subject: "学科", grade: "年级", term: "学期", textbookVersion: "教材版本",
  exerciseTypeCode: "用途分类", exerciseCount: "练习次数", questionsPerExercise: "每次实际小题数",
  targetPageCount: "目标页数", difficulty: "难度", purpose: "用途", cycleLabel: "练习标题", startDate: "开始日期",
  originalCount: "每道母题保留原题", variantCount: "每道母题同类变式", extensionCount: "每道母题提升拓展",
  grouping: "组册方式", gradingMode: "核对方式", scoringRule: "评分细则", answerSource: "参考答案",
  feedbackMode: "批改形式", evidenceReport: "分析报告", referenceBasis: "参考依据", cleaning: "题面整理",
  subjectScope: "内容范围", originalAnnotation: "原卷标记", outlineId: "教材大纲 ID", knowledgePointIds: "考点 ID",
};
const valueLabels: Record<string, string> = {
  MATH: "数学", SCIENCE: "科学", FIRST: "上学期", SECOND: "下学期", RENJIAO: "人教版", ZHEJIAO: "浙教版",
  ACTUAL_QUESTION_TYPE: "按实际题型", SOURCE_ORDER: "按原题顺序", KNOWLEDGE_POINT: "按考点",
  REMOVE_HANDWRITING_KEEP_FULL_QUESTION: "去手写，保留完整题面", KEEP_RESPONSE_FOR_REVIEW: "保留作答作讲评参考",
  VISIBLE_EVIDENCE: "解释有证据的错处", MARK_ONLY: "仅圈注错处", PROVIDED: "使用本次提供的材料",
  STANDARD: "标准", NONE: "不使用", BASIC: "基础巩固", SAME: "保持难度", ADVANCED: "稍作提升",
  FOCUSED: "专项巩固", DAILY: "每日练习", CLASSROOM: "课堂练习", BY_SEQUENCE: "按次序", BY_DATE: "按日期",
  INDEPENDENT_CHECK: "独立验算", FINAL_ANSWER: "按最终答案核对", RUBRIC: "按评分细则核对",
  BY_QUESTION_TYPE: "按题型", USER_ORDER: "按指定顺序", BY_KNOWLEDGE_POINT: "按考点", INLINE: "原位红字", SEPARATE: "独立红字",
};
export function labelValue(v: JsonValue) {
  return v === null ? "不限" : valueLabels[String(v)] ?? grades.find(g => g.value === v)?.label ?? String(v);
}
const omittedTaskFields = new Set(["subject", "textbookVersion", "outlineId"]);
function promptParameters(parameters: EditableSpec["parameters"]): EditableSpec["parameters"] {
  return Object.fromEntries(Object.entries(parameters).filter(([key]) => !omittedTaskFields.has(key)));
}
export function schemaFields(schema?: ConfigSchema): (Field & { key: string })[] {
  const source = schema?.fields ?? schema?.parameters?.properties ?? {};
  const required = new Set(schema?.parameters?.required);
  const fields = Array.isArray(source)
    ? source.flatMap(field => field.key || field.name ? [{ ...field, key: (field.key ?? field.name)! }] : [])
    : Object.entries(source).map(([key, field]) => ({ ...field, key, required: field.required ?? required.has(key) }));
  return fields.filter(field => !omittedTaskFields.has(field.key));
}
export function blankPreferences(): Preferences {
  return {
    subjects: [], primarySubject: null, scopesBySubject: {}, outputDefaults: { includeTeacherVersion: true },
    recognitionPreferences: { scope: "ALL_COMPATIBLE", confirmation: "MANUAL_CONFIRM" },
    quickTypeCount: 5, typeOrder: [], frequentTypes: [...coreQuick], typeDefaults: {}, namedPresets: [],
  };
}
export function newSpec(item: CatalogItem, schema: ConfigSchema, prefs: Preferences, requirements: string, attachments: TaskAttachment[], reference?: ProductReference | null): EditableSpec {
  const params: Record<string, JsonValue> = {};
  for (const f of schemaFields(schema)) if ((f.defaultValue ?? f.default) !== undefined) params[f.key] = (f.defaultValue ?? f.default)!;
  const subject = prefs.primarySubject && (!item.subjects?.length || item.subjects.includes(prefs.primarySubject)) ? prefs.primarySubject : item.subjects?.[0] ?? "MATH";
  if (item.taskType !== "ADHOC") {
    const scope = prefs.scopesBySubject[subject];
    if (scope?.grade) params.grade = scope.grade;
    if (scope?.term) params.term = scope.term;
  }
  params.exerciseTypeCode ??= schema.defaultExerciseTypeCode ?? (item.taskType === "INTAKE" ? "NONE" : "STANDARD");
  const defaults = prefs.typeDefaults[item.taskType];
  Object.assign(params, defaults?.parameters);
  const version = schema.configSchemaVersion ?? item.configSchemaVersion;
  const defaultAnswer = item.taskType === "VARIANT" ? "SEPARATE" : prefs.outputDefaults.includeTeacherVersion ? "INLINE" : "NONE";
  const answer = item.taskType === "ERROR_COLLECTION" || defaults?.answerMode === "STUDENT_ONLY"
    ? "NONE" : defaults?.answerMode ?? defaultAnswer;
  return {
    type: item.taskType === "ADHOC" ? "adhoc" : "skill", taskType: item.taskType,
    skillRef: item.taskType === "ADHOC" ? null : { skillId: item.skillId, skillVersion: item.skillVersion },
    title: "", requirements, parameters: promptParameters(params), taskTemplateRef: null, layoutVersionId: null,
    attachments, deliverables: deliverablesFor(item.taskType, answer, params.analysisReport !== "NONE"),
    ...(version ? { configSchemaVersion: version } : {}),
    materialTemplateSelection: defaults?.materialTemplateSelection ?? null, ...(reference ? { referenceProduct: reference } : {}),
  };
}
const doc = (key: string, role: string, format = "PDF", answerFor?: string): DeliverableDefinition =>
  ({ key, kind: "DOCUMENT", role, format, ...(answerFor ? { answerFor } : {}) });
export function deliverablesFor(type: string, answer = "INLINE", report = true): DeliverableDefinition[] {
  const paired = ["PRACTICE", "VARIANT", "KNOWLEDGE"].includes(type);
  if (type === "ERROR_COLLECTION") return [
    doc("student", "STUDENT"), doc("student-html", "STUDENT", "HTML"),
    ...(answer !== "NONE" ? [doc(answer === "SEPARATE" ? "answers" : "teacher", "TEACHER", "PDF", "student")] : []),
    ...(report ? [doc("report", "REPORT")] : []),
  ];
  if (paired) return [doc("student", "STUDENT"), ...(answer !== "NONE" ? [
    doc(answer === "SEPARATE" ? "answers" : "teacher",
      type === "VARIANT" && answer === "SEPARATE" ? "ANSWER" : "TEACHER", "PDF", "student"),
  ] : [])];
  if (type === "GRADING") return [doc("marked", "MAIN"), doc("report", "REPORT")];
  if (type === "COURSEWARE") return [doc("main", "COURSEWARE", "HTML")];
  if (type === "INTAKE") return [{ key: "receipt", kind: "STRUCTURED", role: "RECEIPT", format: "JSON" }];
  return [doc("main", "MAIN")];
}
export function editable(old: TaskSpec): EditableSpec {
  const s = old as EditableSpec & { materialTemplateRef?: { templateId?: string; experienceId?: string }; materialTemplateSnapshot?: unknown; referenceProductSnapshot?: unknown; productionCapabilityRef?: unknown };
  const { materialTemplateRef, materialTemplateSnapshot, referenceProductSnapshot, productionCapabilityRef, ...value } = JSON.parse(JSON.stringify(s)) as typeof s;
  void materialTemplateSnapshot; void referenceProductSnapshot; void productionCapabilityRef;
  const templateId = materialTemplateRef?.templateId ?? materialTemplateRef?.experienceId;
  return { ...value, layoutVersionId: null, materialTemplateSelection: value.materialTemplateSelection ?? (templateId ? { templateId, policy: "LATEST_PUBLISHED" } : null) };
}
export function productionSpec(value: EditableSpec): EditableSpec {
  const { approvedVariantSelection, ...spec } = value;
  void approvedVariantSelection;
  return { ...spec, parameters: promptParameters(value.parameters) };
}
export function validate(spec: EditableSpec, schema?: ConfigSchema) {
  if ((!spec.requirements.trim() && !spec.attachments.length && !spec.referenceProduct) || spec.requirements.length > 4000)
    return "请填写 1～4000 字的制作要求，或加入本次参考资料";
  if (spec.title.length > 80) return "名称最多 80 字";
  for (const f of schemaFields(schema)) {
    const v = spec.parameters[f.key];
    const min = f.minimum ?? f.min, max = f.maximum ?? f.max;
    if (f.required && (v === undefined || v === null || v === "")) return `请填写${f.label ?? labels[f.key] ?? f.key}`;
    if (typeof v === "number" && (!Number.isSafeInteger(v) || (min !== undefined && v < min) || (max !== undefined && v > max)))
      return `${f.label ?? labels[f.key] ?? f.key}超出允许范围`;
  }
  const p = spec.parameters;
  if (spec.taskType === "PRACTICE") {
    if (Number(p.exerciseCount) * Number(p.questionsPerExercise) > 500) return "练习总题数不得超过 500 道";
    if (p.cycleLabel === "BY_DATE" && !p.startDate) return "按日期安排时请选择开始日期";
  }
  if (spec.taskType === "VARIANT") {
    const counts = [p.originalCount, p.variantCount, p.extensionCount];
    const sum = counts.reduce<number>((total, n) => total + Number(n), 0);
    if (counts.some(n => typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 20) || sum < 1 || sum > 50)
      return "三类题量各为 0～20，合计 1～50 道";
  }
  return "";
}

