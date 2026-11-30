import type {
  ProductDetail,
  ProductFilters,
  ProductFilterOptions,
  ProductLookupPage,
  ProductOutline,
  ProductOption,
  ProductPage,
} from "../../core/product-library";
import { productQuery } from "../../core/product-library";
import { requestData, requestEnvelope, unwrap, type Envelope } from "./http";
const prefix = "/knowledge/product-library";
export function productFilePath(workId: string, memberId: string): string {
  return `${prefix}/${encodeURIComponent(workId)}/files/${encodeURIComponent(memberId)}`;
}
export const productLibraryApi = {
  list: (filters: ProductFilters, pageNum = 1, pageSize = 20) =>
    requestData<ProductPage>(
      `${prefix}/list?${productQuery(filters, pageNum, pageSize)}`,
    ),
  detail: (id: string) =>
    requestData<ProductDetail>(`${prefix}/${encodeURIComponent(id)}`),
  async filterOptions(): Promise<ProductFilterOptions> {
    const [textbooks, library] = await Promise.all([
      requestData<Omit<ProductFilterOptions, "resourceTypes">>(
        "/knowledge/outline/options",
      ),
      requestData<{ resourceTypes: ProductOption[] }>(`${prefix}/options`),
    ]);
    return { ...textbooks, resourceTypes: library.resourceTypes };
  },
  outline: (id: string) =>
    requestData<ProductOutline>(`/knowledge/outline/${encodeURIComponent(id)}`),
  knowledgePoints: (
    filters: ProductFilters,
    parentId = "0",
    keyword = "",
    pageNum = 1,
  ) => {
    const params = {
      parentId,
      keyword,
      subject: filters.subject,
      outlineId: filters.outlineId,
      pageNum: String(pageNum),
      pageSize: "20",
    };
    return requestData<ProductLookupPage>(
      `${prefix}/knowledge-points?${query(params)}`,
    );
  },
  async outlines(
    filters: ProductFilters,
    keyword = "",
    pageNum = 1,
  ): Promise<{ rows: ProductOutline[]; total: number }> {
    const params = {
      pageNum: String(pageNum),
      pageSize: "20",
      title: keyword.trim(),
      catalogKind: "TEXTBOOK",
      subject: filters.subject,
      textbookVersion: filters.textbookVersion,
      grade: filters.grade,
      term: filters.term,
    };
    const body = (await requestEnvelope<never>(
      `/knowledge/outline/list?${query(params)}`,
    )) as Envelope<never> & {
      rows: ProductOutline[];
      total: number;
    };
    unwrap(body);
    return {
      rows: body.rows,
      total: body.total,
    };
  },
};
function query(values: Record<string, string>) {
  return Object.entries(values)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
}
