import type { Library } from "@/lib/ebook-types";
import {
  DATA4LIBRARY_REGION_CODES,
  DATA4LIBRARY_REGION_NAMES,
  type LibraryRegionCode,
} from "@/lib/search-options";

const DATA4LIBRARY_API_URL = "http://data4library.kr/api/libSrchByBook";

type RawLib = {
  libCode?: string;
  libName?: string;
  address?: string;
  homepage?: string;
};

type JsonLibSrchResponse = {
  response?: {
    errCode?: string;
    error?: string;
    libs?: Array<{ lib?: RawLib } | RawLib> | { lib?: RawLib | RawLib[] };
  };
};

export class Data4LibraryApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message || code);
    this.name = "Data4LibraryApiError";
  }
}

export function isData4LibraryApiError(
  error: unknown,
): error is Data4LibraryApiError {
  return error instanceof Data4LibraryApiError;
}

export function normalizeIsbn(isbn: string): string {
  return isbn.replace(/[^0-9Xx]/g, "");
}

export function getIsbnCandidates(isbn: string): string[] {
  const compact = normalizeIsbn(isbn);

  if (compact.length === 10 || compact.length === 13) {
    return [compact];
  }

  const matches = compact.match(/97[89][0-9]{10}|[0-9]{9}[0-9Xx]/g) ?? [];
  return Array.from(new Set(matches));
}

function isRecoverableLookupError(error: unknown): boolean {
  return (
    isData4LibraryApiError(error) &&
    (error.code === "isbnLengthErr" ||
      error.message.includes("ISBN을 확인해 주시기 바랍니다"))
  );
}

function getTagValue(block: string, tag: string): string {
  const cdataMatch = block.match(
    new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`),
  );
  if (cdataMatch?.[1]) {
    return cdataMatch[1].trim();
  }

  const textMatch = block.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return textMatch?.[1]?.trim() ?? "";
}

function extractRegionFromAddress(address: string): string {
  const match = address.match(
    /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/,
  );
  return match?.[1] ?? "";
}

function mapRawLib(raw: RawLib, fallbackRegion: string): Library | null {
  const libCode = raw.libCode?.trim();
  const name = raw.libName?.trim();

  if (!libCode || !name) {
    return null;
  }

  const address = raw.address?.trim() ?? "";
  const region = extractRegionFromAddress(address) || fallbackRegion;

  return {
    libCode,
    name,
    region,
    homepage: raw.homepage?.trim() ?? "",
  };
}

export function parseLibSrchByBookXml(xml: string, regionCode: string): Library[] {
  if (xml.includes("<errCode>")) {
    const errCode = getTagValue(xml, "errCode");
    if (errCode) {
      throw new Data4LibraryApiError(errCode, getTagValue(xml, "error"));
    }
  }

  const fallbackRegion =
    DATA4LIBRARY_REGION_NAMES[regionCode as LibraryRegionCode] ?? regionCode;
  const libBlocks = xml.match(/<lib>[\s\S]*?<\/lib>/g) ?? [];

  return libBlocks
    .map((block) =>
      mapRawLib(
        {
          libCode: getTagValue(block, "libCode"),
          libName: getTagValue(block, "libName"),
          address: getTagValue(block, "address"),
          homepage: getTagValue(block, "homepage"),
        },
        fallbackRegion,
      ),
    )
    .filter((lib): lib is Library => lib !== null);
}

export function parseLibSrchByBookJson(
  data: JsonLibSrchResponse,
  regionCode: string,
): Library[] {
  const response = data.response;
  if (!response) {
    return [];
  }

  if (response.errCode) {
    throw new Data4LibraryApiError(response.errCode, response.error ?? "");
  }

  const fallbackRegion =
    DATA4LIBRARY_REGION_NAMES[regionCode as LibraryRegionCode] ?? regionCode;
  const libsRaw = response.libs;

  if (!libsRaw) {
    return [];
  }

  const items = Array.isArray(libsRaw) ? libsRaw : [libsRaw];

  return items
    .map((item) => {
      const raw =
        "lib" in item && item.lib
          ? Array.isArray(item.lib)
            ? item.lib[0]
            : item.lib
          : item;
      return mapRawLib(raw as RawLib, fallbackRegion);
    })
    .filter((lib): lib is Library => lib !== null);
}

async function fetchLibrariesByIsbnAndRegion(
  isbn: string,
  authKey: string,
  regionCode: string,
): Promise<Library[] | null> {
  const params = new URLSearchParams({
    authKey,
    isbn,
    region: regionCode,
    format: "json",
    pageSize: "50",
  });

  const response = await fetch(`${DATA4LIBRARY_API_URL}?${params.toString()}`, {
    cache: "no-store",
  });

  const body = await response.text();

  if (!response.ok) {
    return null;
  }

  const trimmed = body.trim();

  if (trimmed.startsWith("<?xml") || trimmed.startsWith("<response")) {
    try {
      return parseLibSrchByBookXml(trimmed, regionCode);
    } catch (error) {
      if (isData4LibraryApiError(error)) {
        throw error;
      }

      return null;
    }
  }

  try {
    const json = JSON.parse(body) as JsonLibSrchResponse;
    return parseLibSrchByBookJson(json, regionCode);
  } catch (error) {
    if (isData4LibraryApiError(error)) {
      throw error;
    }

    return null;
  }
}

export type LibrariesByIsbnResult = {
  libraries: Library[];
  failed: boolean;
};

async function fetchLibrariesByNormalizedIsbn(
  normalizedIsbn: string,
  authKey: string,
  regionCode?: LibraryRegionCode,
): Promise<LibrariesByIsbnResult> {
  if (normalizedIsbn.length !== 10 && normalizedIsbn.length !== 13) {
    return { libraries: [], failed: false };
  }

  const regionCodes = regionCode ? [regionCode] : DATA4LIBRARY_REGION_CODES;
  const regionResults = await Promise.all(
    regionCodes.map((targetRegionCode) =>
      fetchLibrariesByIsbnAndRegion(
        normalizedIsbn,
        authKey,
        targetRegionCode,
      ).catch((error: unknown) => {
        if (isData4LibraryApiError(error)) {
          if (isRecoverableLookupError(error)) {
            return null;
          }

          throw error;
        }

        return null;
      }),
    ),
  );

  const successCount = regionResults.filter((result) => result !== null).length;
  const merged = new Map<string, Library>();

  for (const libraries of regionResults) {
    if (!libraries) {
      continue;
    }

    for (const library of libraries) {
      if (!merged.has(library.libCode)) {
        merged.set(library.libCode, library);
      }
    }
  }

  return {
    libraries: Array.from(merged.values()),
    failed: successCount === 0,
  };
}

export async function fetchLibrariesByIsbn(
  isbn: string,
  authKey: string,
  regionCode?: LibraryRegionCode,
): Promise<LibrariesByIsbnResult> {
  const isbnCandidates = getIsbnCandidates(isbn);

  if (isbnCandidates.length === 0) {
    return { libraries: [], failed: false };
  }

  const merged = new Map<string, Library>();
  let hasSuccessfulLookup = false;

  for (const isbnCandidate of isbnCandidates) {
    let result: LibrariesByIsbnResult;

    try {
      result = await fetchLibrariesByNormalizedIsbn(
        isbnCandidate,
        authKey,
        regionCode,
      );
    } catch (error) {
      if (isRecoverableLookupError(error)) {
        continue;
      }

      throw error;
    }

    if (!result.failed) {
      hasSuccessfulLookup = true;
    }

    for (const library of result.libraries) {
      if (!merged.has(library.libCode)) {
        merged.set(library.libCode, library);
      }
    }
  }

  return {
    libraries: Array.from(merged.values()),
    failed: !hasSuccessfulLookup,
  };
}

export async function attachLibrariesToBooks<
  T extends { isbn: string; libraries: Library[]; librariesLoadFailed: boolean },
>(
  books: T[],
  authKey: string | undefined,
  regionCode?: LibraryRegionCode,
): Promise<T[]> {
  if (!authKey) {
    return books.map((book) => ({
      ...book,
      libraries: [],
      librariesLoadFailed: normalizeIsbn(book.isbn).length >= 10,
    }));
  }

  const cache = new Map<string, Promise<LibrariesByIsbnResult>>();

  return Promise.all(
    books.map(async (book) => {
      const isbnCandidates = getIsbnCandidates(book.isbn);

      if (isbnCandidates.length === 0) {
        return {
          ...book,
          libraries: [],
          librariesLoadFailed: false,
        };
      }

      const isbn = isbnCandidates.join("|");

      if (!cache.has(isbn)) {
        cache.set(isbn, fetchLibrariesByIsbn(book.isbn, authKey, regionCode));
      }

      const cached = await cache.get(isbn)!;

      return {
        ...book,
        libraries: cached.libraries,
        librariesLoadFailed: cached.failed,
      };
    }),
  );
}
