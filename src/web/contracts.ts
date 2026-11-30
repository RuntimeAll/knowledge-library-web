import type { JsonValue, TaskSpec, TaskState } from "../core/task-center";
export type TemplateSelection = { templateId: string; policy: "LATEST_PUBLISHED" };
export type ProductReference = { workId: string; versionId: string };
export interface VariantSelection {
  questionId: string;
  rowVersion: string;
  stemHash: string;
  contentHash: string;
  occurrenceId: string;
}
export type EditableSpec = TaskSpec & {
  configSchemaVersion?: string;
  materialTemplateSelection: TemplateSelection | null;
  referenceProduct?: ProductReference | null;
  approvedVariantSelection?: VariantSelection[];
};
export interface ProductionOutput { key: string; role: string; format: string; answerFor?: string | null }
export interface ExecutionCriteria {
  subject: string;
  parametersMatch: Record<string, string | number | boolean>;
  requiresEmptyTemplate: boolean;
  deliverableKeys: string[];
  deliverablesMatch: ProductionOutput[];
}
export interface CatalogItem {
  skillId: string;
  skillVersion: string;
  taskType: string;
  displayName: string;
  configSchemaVersion?: string;
  core?: boolean;
  subjects?: string[];
  executionReady?: boolean;
  executionCriteria?: ExecutionCriteria[];
  description?: string;
}
export interface Field {
  key?: string;
  name?: string;
  label?: string;
  type?: string | string[];
  control?: string;
  default?: JsonValue;
  defaultValue?: JsonValue;
  enum?: JsonValue[];
  options?: (JsonValue | { value: JsonValue; label: string })[];
  minimum?: number;
  maximum?: number;
  min?: number;
  max?: number;
  maxLength?: number;
  required?: boolean;
  format?: string;
}
export interface ConfigSchema {
  skill?: CatalogItem;
  taskType?: string;
  configSchemaVersion?: string;
  fields?: Field[] | Record<string, Field>;
  parameters?: { properties?: Record<string, Field>; required?: string[] };
  defaultExerciseTypeCode?: string;
  executionReady?: boolean;
}
export interface UploadAsset { assetId?: string; id?: string; sha256: string; status?: string; state?: string; originalName?: string; contentType?: string }
export interface TemplateCandidate {
  id: string;
  experienceId: string;
  name?: string;
  experienceName?: string;
  versionNo?: number;
  materialKind?: string;
  previewAssetId?: string;
  schema?: unknown;
}
export interface Scope { textbookVersion: string | null; grade: string | null; term: string | null }
export interface PersonalDefault {
  configSchemaVersion?: string;
  parameters: Record<string, JsonValue>;
  answerMode?: "STUDENT_ONLY" | "INLINE" | "SEPARATE";
  materialTemplateSelection: TemplateSelection | null;
}
export interface Preferences {
  subjects: string[];
  primarySubject: string | null;
  scopesBySubject: Record<string, Scope>;
  outputDefaults: { includeTeacherVersion: boolean };
  recognitionPreferences: { scope: string; confirmation: "MANUAL_CONFIRM" };
  quickTypeCount: number;
  typeOrder: string[];
  frequentTypes: string[];
  typeDefaults: Record<string, PersonalDefault>;
  namedPresets: { id: string; name: string; taskType: string; configSchemaVersion?: string; config: PersonalDefault }[];
}
export interface PreferenceView { preferences: Preferences; rowVersion: string; updatedAt?: number }
export interface ThreadRow {
  key?: string;
  threadKey?: string;
  rootTaskId?: string;
  activeDraftId?: string;
  draftId?: string;
  taskId?: string;
  currentTaskId?: string;
  latestTaskId?: string;
  displayTitle?: string;
  title?: string;
  state?: TaskState | string;
}
export interface Origin {
  taskId: string;
  submissionId: string;
  revision: number;
  executionId?: string;
  resultId: string;
  resultVersion: number;
  manifestHash: string;
  createdAt: number;
}
export interface OriginPage { rows: Origin[]; total: number; provenanceStatus: string; diagnostic?: string }

