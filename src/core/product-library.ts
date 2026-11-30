export type ProductFileRole =
  | "MAIN"
  | "ANSWER_INLINE"
  | "ANSWER_ONLY"
  | "SOURCE"
  | "ATTACHMENT";
export interface ProductFile {
  id: string;
  productId: string;
  role: ProductFileRole;
  answerForId: string | null;
  assetId: string;
  fileName: string;
  contentType: string;
  size: number;
  sha256: string;
  pageCount: number | null;
  available: boolean;
}
export interface ProductSummary {
  id: string;
  title: string;
  subject: string | null;
  resourceType: string;
  currentVersionId: string;
  currentVersionNo: number;
  mainProductId: string;
  contentTypes: ProductFileRole[];
  fileCount: number;
  relatedCount: number;
  updatedAt: number;
}
export interface ProductVersion {
  id: string;
  workId: string;
  versionNo: number;
  status: string;
  files: ProductFile[];
  createdAt: number;
  note: string | null;
}
export interface RelatedProduct {
  relationId: string;
  workId: string;
  title: string;
  type: "RELATED" | "DERIVED";
  baseVersionId: string | null;
  currentVersionNo: number;
  direction: "RELATED" | "SOURCE" | "DERIVED";
}
export interface ProductDetail {
  id: string;
  title: string;
  subject: string | null;
  resourceType: string;
  rowVersion: string;
  currentVersion: ProductVersion | null;
  related: RelatedProduct[];
}
export interface ProductPage {
  rows: ProductSummary[];
  total: number;
  pageNum: number;
  pageSize: number;
}
export interface ProductFilters {
  title: string;
  subject: string;
  resourceType: string;
  textbookVersion: string;
  grade: string;
  term: string;
  outlineId: string;
  outlineNodeId: string;
  outlineLabel: string;
  kpId: string;
  kpLabel: string;
  containsRole: string;
}
export interface ProductOption {
  value: string;
  label: string;
  children?: ProductOption[] | null;
}
export interface ProductFilterOptions {
  grades: ProductOption[];
  terms: ProductOption[];
  textbookVersions: ProductOption[];
  resourceTypes: ProductOption[];
}
export type ProductLookupKind = "outline" | "kp" | "type";
export interface ProductPathItem {
  id: string;
  label: string;
}
export interface ProductLookupItem {
  id: string;
  label: string;
  parentId?: string;
  hasChildren?: boolean;
  path?: ProductPathItem[];
  detail?: string;
}
export interface ProductOutline {
  id: string;
  title: string;
  subject: string;
  textbookVersion: string;
  grade: string;
  term: string;
  nodes?: { id: string; parentId: string; title: string; sortOrder: number }[];
}
export interface ProductLookupPage {
  rows: ProductLookupItem[];
  total: number;
  pageNum: number;
  pageSize: number;
}
export const productSubjects: ProductOption[] = [
  { value: "MATH", label: "数学" },
  { value: "SCIENCE", label: "科学" },
];
export const productContentTypes: ProductOption[] = [
  { value: "MAIN", label: "主内容" },
  { value: "ANSWER_INLINE", label: "教师答案" },
  { value: "ANSWER_ONLY", label: "独立答案" },
  { value: "SOURCE", label: "源稿" },
  { value: "ATTACHMENT", label: "附件" },
];
export function newProductFilters(): ProductFilters {
  return {
    title: "",
    subject: "",
    resourceType: "",
    textbookVersion: "",
    grade: "",
    term: "",
    outlineId: "",
    outlineNodeId: "",
    outlineLabel: "",
    kpId: "",
    kpLabel: "",
    containsRole: "",
  };
}
export function updateProductFilter(
  filters: ProductFilters,
  key: keyof ProductFilters,
  value: string,
): ProductFilters {
  const next = { ...filters, [key]: value };
  if (["subject", "textbookVersion", "grade", "term"].includes(key)) {
    Object.assign(next, {
      outlineId: "",
      outlineNodeId: "",
      outlineLabel: "",
      kpId: "",
      kpLabel: "",
    });
  }
  return next;
}
export function productQuery(
  filters: ProductFilters,
  pageNum = 1,
  pageSize = 20,
): string {
  if (
    !Number.isInteger(pageNum) ||
    pageNum < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    throw new Error("成品查询页码或页长无效");
  const fields = [
    "title",
    "subject",
    "resourceType",
    "textbookVersion",
    "grade",
    "term",
    "outlineId",
    "outlineNodeId",
    "kpId",
    "containsRole",
  ] as const;
  return [
    `pageNum=${pageNum}`,
    `pageSize=${pageSize}`,
    ...fields.flatMap((key) => {
      const value = filters[key].trim();
      return value ? [`${key}=${encodeURIComponent(value)}`] : [];
    }),
  ].join("&");
}
export function productLabel(
  value: string | null,
  options: ProductOption[],
  fallback: string,
): string {
  for (const item of options) {
    if (item.value === value) return item.label;
    const child = productLabel(value, item.children || [], "");
    if (child) return child;
  }
  return fallback;
}
export function productTypeRows(
  options: ProductOption[],
  path: ProductPathItem[] = [],
): ProductLookupItem[] {
  return options.map((item) => ({
    id: item.value,
    label: item.label,
    hasChildren: !!item.children?.length,
    path: [...path, { id: item.value, label: item.label }],
  }));
}
export function outlineNodeRows(
  outline: ProductOutline,
  path: ProductPathItem[],
): ProductLookupItem[] {
  const parentId = path.length > 1 ? path[path.length - 1].id : "0";
  const nodes = outline.nodes || [];
  return nodes
    .filter((node) => String(node.parentId || "0") === parentId)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((node) => ({
      id: node.id,
      label: node.title,
      parentId,
      hasChildren: nodes.some((child) => child.parentId === node.id),
      path: [...path, { id: node.id, label: node.title }],
    }));
}
export function productRoleLabel(role: ProductFileRole): string {
  return productLabel(role, productContentTypes, "配套内容");
}
export function outlineDescription(
  outline: ProductOutline,
  options: ProductFilterOptions,
): string {
  const version = outline.textbookVersion || "";
  return [
    version &&
      productLabel(
        version,
        options.textbookVersions,
        /^[A-Z0-9_]+$/.test(version) ? "教材版本待补" : version,
      ),
    outline.grade && productLabel(outline.grade, options.grades, "年级待补"),
    outline.term && productLabel(outline.term, options.terms, "学期待补"),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function relatedProductLabel(item: RelatedProduct): string {
  return item.direction === "SOURCE"
    ? "参考原成品"
    : item.direction === "DERIVED"
      ? "由本份改编"
      : "关联资料";
}
export function productFileKind(
  file: Pick<ProductFile, "contentType" | "fileName">,
): "pdf" | "image" | "video" | "html" | "document" | "other" {
  const type = file.contentType.toLowerCase();
  const ext = file.fileName.split(".").pop()?.toLowerCase();
  if (type === "application/pdf" || ext === "pdf") return "pdf";
  if (
    type.startsWith("image/") ||
    ["png", "jpg", "jpeg", "webp", "gif"].includes(ext || "")
  )
    return "image";
  if (type.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext || ""))
    return "video";
  if (type.includes("html") || ["html", "htm"].includes(ext || ""))
    return "html";
  if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext || ""))
    return "document";
  return "other";
}
export function productFileGroups(files: ProductFile[]) {
  const primary = files.filter((file) => file.role === "MAIN");
  return primary.map((main) => {
    const answers = files.filter(
      (file) =>
        file.answerForId === main.id &&
        ["ANSWER_INLINE", "ANSWER_ONLY"].includes(file.role),
    );
    const representative =
      (!main.available &&
        answers.find(
          (file) => file.role === "ANSWER_INLINE" && file.available,
        )) ||
      main;
    return {
      main,
      representative,
      answers: answers.filter((file) => file.id !== representative.id),
    };
  });
}
