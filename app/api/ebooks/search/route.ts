import { NextRequest, NextResponse } from "next/server";

import {
  attachLibrariesToBooks,
  getIsbnCandidates,
  isData4LibraryApiError,
} from "@/lib/data4library";
import type {
  Book,
  NlDoc,
  NlSearchApiResponse,
  SearchResponse,
} from "@/lib/ebook-types";
import { fetchNlSearchApi } from "@/lib/nl-fetch";
import {
  isBookSearchType,
  isLibraryRegionSelection,
  type BookSearchType,
  type LibraryRegionCode,
  type LibraryRegionSelection,
} from "@/lib/search-options";

const NL_SEARCH_API_URL = "https://www.nl.go.kr/seoji/SearchApi.do";

function mapNlDocToBook(doc: NlDoc): Book {
  return {
    title: doc.TITLE?.trim() ?? "",
    author: doc.AUTHOR?.trim() ?? "",
    publisher: doc.PUBLISHER?.trim() ?? "",
    isbn: doc.EA_ISBN?.trim() ?? "",
    ebookYn: doc.EBOOK_YN?.trim() ?? "",
    form: doc.FORM?.trim() ?? "",
    titleUrl: doc.TITLE_URL?.trim() ?? "",
    libraries: [],
    librariesLoadFailed: false,
  };
}

function getData4LibraryErrorMessage(errorCode: string): string {
  if (errorCode === "outOflimit") {
    return "도서관 정보나루 API 호출 한도를 초과했습니다. IP 등록 또는 호출량 조정이 필요합니다.";
  }

  return "도서관 정보나루 API에서 소장 도서관 정보를 조회하지 못했습니다.";
}

function parseSearchType(value: string | null): BookSearchType | null {
  if (!value) {
    return "ebook";
  }

  return isBookSearchType(value) ? value : null;
}

function parseRegionSelection(
  value: string | null,
): LibraryRegionSelection | null {
  if (!value) {
    return "all";
  }

  return isLibraryRegionSelection(value) ? value : null;
}

export async function GET(request: NextRequest) {
  const keyword = request.nextUrl.searchParams.get("keyword")?.trim() ?? "";
  const searchType = parseSearchType(
    request.nextUrl.searchParams.get("type")?.trim() ?? null,
  );
  const regionCode = parseRegionSelection(
    request.nextUrl.searchParams.get("region")?.trim() ?? null,
  );

  if (!keyword) {
    return NextResponse.json(
      { message: "keyword query parameter is required." },
      { status: 400 },
    );
  }

  if (!searchType) {
    return NextResponse.json(
      { message: "type query parameter must be 'ebook' or 'book'." },
      { status: 400 },
    );
  }

  if (!regionCode) {
    return NextResponse.json(
      { message: "region query parameter is invalid." },
      { status: 400 },
    );
  }

  const apiKey = process.env.NL_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { message: "NL_API_KEY is not configured." },
      { status: 500 },
    );
  }

  const params = new URLSearchParams({
    cert_key: apiKey,
    result_style: "json",
    page_no: "1",
    page_size: "10",
    title: keyword,
    ebook_yn: searchType === "ebook" ? "Y" : "N",
  });

  let nlData: NlSearchApiResponse;

  try {
    const nlResponse = await fetchNlSearchApi(
      `${NL_SEARCH_API_URL}?${params.toString()}`,
    );

    if (!nlResponse.ok) {
      return NextResponse.json(
        {
          message: `국립중앙도서관 API 응답 오류 (HTTP ${nlResponse.status})`,
        },
        { status: 502 },
      );
    }

    nlData = (await nlResponse.json()) as NlSearchApiResponse;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";

    return NextResponse.json(
      {
        message:
          "국립중앙도서관 API 연결에 실패했습니다. NL_API_KEY와 네트워크/SSL 설정을 확인해 주세요.",
        detail: process.env.NODE_ENV === "development" ? detail : undefined,
      },
      { status: 502 },
    );
  }

  const docs = Array.isArray(nlData.docs) ? nlData.docs : [];
  const booksWithoutLibraries = docs
    .map(mapNlDocToBook)
    .filter((book) => book.title.length > 0);

  const data4LibraryApiKey = process.env.DATA4LIBRARY_API_KEY;
  if (!data4LibraryApiKey) {
    return NextResponse.json(
      { message: "DATA4LIBRARY_API_KEY is not configured." },
      { status: 500 },
    );
  }

  let books: Book[];
  try {
    books = await attachLibrariesToBooks(
      booksWithoutLibraries,
      data4LibraryApiKey,
      regionCode === "all" ? undefined : (regionCode as LibraryRegionCode),
    );
  } catch (error) {
    if (isData4LibraryApiError(error)) {
      return NextResponse.json(
        {
          message: getData4LibraryErrorMessage(error.code),
          detail:
            process.env.NODE_ENV === "development" ? error.message : undefined,
        },
        { status: error.code === "outOflimit" ? 429 : 502 },
      );
    }

    throw error;
  }

  const lookupCandidates = books.filter(
    (book) => getIsbnCandidates(book.isbn).length > 0,
  );
  const allLibraryLookupsFailed =
    lookupCandidates.length > 0 &&
    lookupCandidates.every((book) => book.librariesLoadFailed);

  if (allLibraryLookupsFailed) {
    return NextResponse.json(
      {
        message:
          "도서관 정보나루 API에서 소장 도서관 정보를 불러오지 못했습니다. 네트워크 또는 API 응답 상태를 확인해 주세요.",
      },
      { status: 502 },
    );
  }

  const totalCount = Number.parseInt(nlData.TOTAL_COUNT ?? "0", 10);

  const response: SearchResponse = {
    keyword,
    searchType,
    regionCode,
    totalCount: Number.isNaN(totalCount) ? books.length : totalCount,
    books,
  };

  return NextResponse.json(response);
}
