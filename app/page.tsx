"use client";

import { FormEvent, useState } from "react";

import type { Book, SearchResponse } from "@/lib/ebook-types";
import {
  BOOK_SEARCH_TYPES,
  LIBRARY_REGION_OPTIONS,
  type BookSearchType,
  type LibraryRegionSelection,
} from "@/lib/search-options";

function shouldDisplayBook(book: Book): boolean {
  return book.libraries.length > 0;
}

function getSearchTypeLabel(searchType: BookSearchType): string {
  return (
    BOOK_SEARCH_TYPES.find((option) => option.value === searchType)?.label ??
    "전자책"
  );
}

function getRegionLabel(regionCode: LibraryRegionSelection): string {
  return (
    LIBRARY_REGION_OPTIONS.find((option) => option.value === regionCode)
      ?.label ?? "전국"
  );
}

export default function Home() {
  const [queryInput, setQueryInput] = useState("");
  const [searchType, setSearchType] = useState<BookSearchType>("ebook");
  const [regionCode, setRegionCode] =
    useState<LibraryRegionSelection>("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<SearchResponse | null>(null);

  const trimmedInput = queryInput.trim();
  const displayBooks = result?.books.filter(shouldDisplayBook) ?? [];

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmed = queryInput.trim();
    if (trimmed.length === 0) {
      setNotice("책 제목을 입력한 뒤 검색해 주세요.");
      setResult(null);
      setErrorMessage(null);
      return;
    }

    setNotice(null);
    setErrorMessage(null);
    setIsLoading(true);

    const params = new URLSearchParams({
      keyword: trimmed,
      type: searchType,
      region: regionCode,
    });

    try {
      const response = await fetch(`/api/ebooks/search?${params.toString()}`);

      if (!response.ok) {
        setResult(null);
        let message =
          "검색 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";
        try {
          const errorBody = (await response.json()) as {
            message?: string;
            detail?: string;
          };
          if (errorBody.message) {
            message = errorBody.detail
              ? `${errorBody.message} (${errorBody.detail})`
              : errorBody.message;
          }
        } catch {
          // keep default message
        }
        setErrorMessage(message);
        return;
      }

      const data = (await response.json()) as SearchResponse;
      setResult(data);
    } catch {
      setResult(null);
      setErrorMessage(
        "네트워크 오류가 발생했습니다. 연결 상태를 확인해 주세요.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-6 py-12 text-slate-900">
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10">
        <section className="rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            도서 소장 도서관 검색
          </h1>
          <p className="mt-4 text-sm leading-6 text-slate-600 sm:text-base">
            도서명을 입력하고 자료 유형과 지역을 선택하면 국립중앙도서관 ISBN
            서지정보를 기준으로 소장 도서관 목록을 조회합니다.
          </p>

          <form onSubmit={handleSearch} className="mt-8 grid gap-5">
            <div className="grid gap-3 md:grid-cols-[1fr_220px]">
              <label htmlFor="book-title" className="sr-only">
                책 제목
              </label>
              <input
                id="book-title"
                name="bookTitle"
                type="text"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder="예: 불편한 편의점"
                className="h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="submit"
                disabled={isLoading}
                className="h-12 rounded-lg bg-blue-600 px-6 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400"
              >
                {isLoading
                  ? "검색 중..."
                  : trimmedInput.length > 0
                    ? `${trimmedInput} 검색`
                    : "검색"}
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-[1fr_220px]">
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-slate-800">
                  자료 유형
                </legend>
                <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1">
                  {BOOK_SEARCH_TYPES.map((option) => (
                    <label
                      key={option.value}
                      className={`flex h-10 cursor-pointer items-center justify-center rounded-md px-3 text-sm font-medium transition ${
                        searchType === option.value
                          ? "bg-white text-blue-700 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <input
                        type="radio"
                        name="searchType"
                        value={option.value}
                        checked={searchType === option.value}
                        onChange={() => setSearchType(option.value)}
                        className="sr-only"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="region"
                  className="mb-2 block text-sm font-semibold text-slate-800"
                >
                  지역
                </label>
                <select
                  id="region"
                  name="region"
                  value={regionCode}
                  onChange={(event) =>
                    setRegionCode(event.target.value as LibraryRegionSelection)
                  }
                  className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  {LIBRARY_REGION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>

          {notice && <p className="mt-4 text-sm text-amber-700">{notice}</p>}
          {errorMessage && (
            <p className="mt-4 text-sm text-red-700">{errorMessage}</p>
          )}
        </section>

        {result && (
          <section aria-live="polite">
            <h2 className="text-xl font-semibold text-slate-900">
              &quot;{result.keyword}&quot; 검색 결과
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {getRegionLabel(result.regionCode)} 지역의{" "}
              {getSearchTypeLabel(result.searchType)} 서지 {result.totalCount}건
              중 소장 도서관이 확인된 {displayBooks.length}건 표시
            </p>

            {displayBooks.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">
                선택한 조건에서 소장 도서관이 확인된 결과가 없습니다.
              </p>
            ) : (
              <div className="mt-4 grid gap-4">
                {displayBooks.map((book) => (
                  <article
                    key={`${book.isbn}-${book.title}`}
                    className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex gap-4">
                      {book.titleUrl ? (
                        <img
                          src={book.titleUrl}
                          alt={`${book.title} 표지`}
                          className="h-28 w-20 shrink-0 rounded-md border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                          표지 없음
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg font-semibold text-slate-900">
                          {book.title}
                        </h3>
                        <p className="mt-2 text-sm text-slate-700">
                          저자: {book.author || "-"}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          출판사: {book.publisher || "-"}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          ISBN: {book.isbn || "-"}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          전자책 여부: {book.ebookYn || "-"}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          발행 형태: {book.form || "-"}
                        </p>
                      </div>
                    </div>

                    <h4 className="mt-4 text-sm font-semibold text-slate-900">
                      소장 도서관 ({book.libraries.length}곳)
                    </h4>
                    <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                      {book.libraries.map((library) => (
                        <li
                          key={`${book.isbn}-${library.libCode}`}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                        >
                          {library.homepage ? (
                            <a
                              href={library.homepage}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-medium text-blue-700 hover:underline"
                            >
                              {library.name}
                            </a>
                          ) : (
                            <span className="text-sm font-medium text-slate-900">
                              {library.name}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
