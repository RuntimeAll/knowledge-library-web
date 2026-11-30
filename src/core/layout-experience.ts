/** Published knowledge-library layout metadata, not prototype sample identities. */
export interface LayoutExperienceVersion {
  id: string;
  experienceId: string;
  name: string;
  versionNo: number;
  status: string;
  definitionHash?: string;
  changeNote?: string | null;
  assets?: {
    resourceKey: string;
    assetId: string;
    assetRole?: string;
    mimeType?: string;
  }[];
  definition?: {
    html?: string;
    css?: string;
    page?: {
      size?: string;
      orientation?: string;
      marginTopMm?: number;
      marginRightMm?: number;
      marginBottomMm?: number;
      marginLeftMm?: number;
      fontSizePt?: number;
      fontFamily?: string;
      lineHeight?: number;
      columns?: number;
      questionGapMm?: number;
      answerSpaceMm?: number;
    };
    organization?: {
      sectionPageBreak?: boolean;
      dayPageBreak?: boolean;
      repeatHeadingPerSection?: boolean;
      numbering?: string;
    };
  };
}
function escaped(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
/** The published template is shown in a sandbox, without running its scripts or external requests. */
export function layoutPreviewDocument(
  version: LayoutExperienceVersion,
): string {
  const definition = version.definition;
  if (!definition?.html?.trim()) return "";
  const page = definition.page;
  const placeholders = definition.html.replace(
    /\{\{\s*([^{}]+)\s*\}\}/g,
    (_token, key: string) =>
      `<span class="layout-value">〔${escaped(key.trim())}〕</span>`,
  );
  const csp =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'";
  const numeric = (value: number | undefined, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html{background:#eeedf4}body{box-sizing:border-box;background:white;margin:12px auto;min-height:420px;max-width:100%;padding:${numeric(page?.marginTopMm, 12)}mm ${numeric(page?.marginRightMm, 12)}mm ${numeric(page?.marginBottomMm, 12)}mm ${numeric(page?.marginLeftMm, 12)}mm;font-size:${numeric(page?.fontSizePt, 12)}pt;line-height:${numeric(page?.lineHeight, 1.5)};overflow-wrap:anywhere}.layout-value{color:#a19aaa;font-size:12px}${definition.css || ""}</style></head><body>${placeholders}</body></html>`;
}
export function layoutExperienceSummary(
  version: LayoutExperienceVersion,
): string {
  const page = version.definition?.page;
  if (!page) return "此版本未提供可展示的纸张参数";
  const values = [
    page.size,
    page.orientation === "landscape" ? "横向" : "纵向",
  ];
  if (page.columns) values.push(`${page.columns}栏`);
  if (page.answerSpaceMm !== undefined)
    values.push(`作答留白 ${page.answerSpaceMm} mm`);
  return values.filter(Boolean).join(" · ");
}
