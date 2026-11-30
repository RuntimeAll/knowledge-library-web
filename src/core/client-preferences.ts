import {
  newProductFilters,
  updateProductFilter,
  type ProductFilters,
} from "./product-library";
export interface ClientPreferences {
  subject: string | null;
  textbookVersion: string | null;
  grade: string | null;
  term: string | null;
  rowVersion: string;
  updatedAt: number;
}
export type PreferenceInput = Omit<ClientPreferences, "updatedAt">;
export function emptyPreferences(): ClientPreferences {
  return {
    subject: null,
    textbookVersion: null,
    grade: null,
    term: null,
    rowVersion: "0",
    updatedAt: 0,
  };
}
export function preferenceFilters(
  preferences: ClientPreferences,
  current: ProductFilters = newProductFilters(),
) {
  let filters = { ...current };
  for (const key of ["subject", "textbookVersion", "grade", "term"] as const) {
    const value = preferences[key] || "";
    if (filters[key] !== value)
      filters = updateProductFilter(filters, key, value);
  }
  return filters;
}
export function preferenceInput(value: ClientPreferences): PreferenceInput {
  return {
    subject: value.subject || null,
    textbookVersion: value.textbookVersion?.trim() || null,
    grade: value.grade || null,
    term: value.term || null,
    rowVersion: value.rowVersion,
  };
}
