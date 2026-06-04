import type {
  BookSearchType,
  LibraryRegionSelection,
} from "@/lib/search-options";

export type Library = {
  libCode: string;
  name: string;
  region: string;
  homepage: string;
};

export type Book = {
  title: string;
  author: string;
  publisher: string;
  isbn: string;
  ebookYn: string;
  form: string;
  titleUrl: string;
  libraries: Library[];
  librariesLoadFailed: boolean;
};

export type SearchResponse = {
  keyword: string;
  searchType: BookSearchType;
  regionCode: LibraryRegionSelection;
  totalCount: number;
  books: Book[];
};

export type NlDoc = {
  TITLE?: string;
  AUTHOR?: string;
  PUBLISHER?: string;
  EA_ISBN?: string;
  EBOOK_YN?: string;
  FORM?: string;
  TITLE_URL?: string;
};

export type NlSearchApiResponse = {
  TOTAL_COUNT?: string;
  PAGE_NO?: string;
  docs?: NlDoc[];
};
