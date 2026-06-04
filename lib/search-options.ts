export const BOOK_SEARCH_TYPES = [
  { value: "ebook", label: "전자책" },
  { value: "book", label: "일반 도서" },
] as const;

export type BookSearchType = (typeof BOOK_SEARCH_TYPES)[number]["value"];

export const DATA4LIBRARY_REGIONS = [
  { code: "11", name: "서울" },
  { code: "21", name: "부산" },
  { code: "22", name: "대구" },
  { code: "23", name: "인천" },
  { code: "24", name: "광주" },
  { code: "25", name: "대전" },
  { code: "26", name: "울산" },
  { code: "29", name: "세종" },
  { code: "31", name: "경기" },
  { code: "32", name: "강원" },
  { code: "33", name: "충북" },
  { code: "34", name: "충남" },
  { code: "35", name: "전북" },
  { code: "36", name: "전남" },
  { code: "37", name: "경북" },
  { code: "38", name: "경남" },
  { code: "39", name: "제주" },
] as const;

export type LibraryRegionCode = (typeof DATA4LIBRARY_REGIONS)[number]["code"];
export type LibraryRegionSelection = "all" | LibraryRegionCode;

export const DATA4LIBRARY_REGION_CODES = DATA4LIBRARY_REGIONS.map(
  ({ code }) => code,
);

export const LIBRARY_REGION_OPTIONS = [
  { value: "all", label: "전국" },
  ...DATA4LIBRARY_REGIONS.map(({ code, name }) => ({
    value: code,
    label: name,
  })),
] as const;

export const DATA4LIBRARY_REGION_NAMES: Record<LibraryRegionCode, string> =
  Object.fromEntries(
    DATA4LIBRARY_REGIONS.map(({ code, name }) => [code, name]),
  ) as Record<LibraryRegionCode, string>;

export function isBookSearchType(value: string): value is BookSearchType {
  return BOOK_SEARCH_TYPES.some((option) => option.value === value);
}

export function isLibraryRegionCode(value: string): value is LibraryRegionCode {
  return DATA4LIBRARY_REGIONS.some((region) => region.code === value);
}

export function isLibraryRegionSelection(
  value: string,
): value is LibraryRegionSelection {
  return value === "all" || isLibraryRegionCode(value);
}
