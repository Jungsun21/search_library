# 프로젝트 개발/동작 흐름 정리

이 문서는 현재 Next.js 프론트엔드가 어떤 환경에서 동작하고, 도서 검색 요청이 어떤 파일을 거쳐 처리되는지 추적하기 위한 정리 문서입니다.

## 1. 실행 환경

| 항목 | 내용 | 확인 위치 |
| --- | --- | --- |
| Framework | Next.js 16.2.7, App Router | `package.json` |
| UI | React 19.2.4 | `package.json` |
| 언어 | TypeScript 5 | `package.json`, `tsconfig.json` |
| 스타일 | Tailwind CSS 4 | `package.json`, `app/globals.css`, `postcss.config.mjs` |
| 빌드 | Next.js 16 Turbopack | `npm run build` |
| 라우팅 | `app/` 기반 App Router | `app/page.tsx`, `app/api/ebooks/search/route.ts` |

Next.js 16은 기존 버전과 다른 부분이 있을 수 있으므로, 코드 수정 전에는 로컬 문서 `node_modules/next/dist/docs/`를 우선 확인해야 합니다. 현재 API는 `app/api/.../route.ts` Route Handler 구조를 사용합니다.

## 2. 실행 명령

```powershell
npm run dev
npm run build
npm run start
npm run lint
```

개발 서버 기본 주소는 `http://localhost:3000`입니다.

빌드는 `app/layout.tsx`의 `next/font/google` 때문에 Google Fonts 네트워크 접근이 필요할 수 있습니다.

## 3. 환경 변수

`.env.local`에 아래 값이 필요합니다.

| 변수 | 용도 |
| --- | --- |
| `NL_API_KEY` | 국립중앙도서관 ISBN 서지정보 API 인증 키 |
| `DATA4LIBRARY_API_KEY` | 도서관 정보나루 API 인증 키 |
| `NL_API_TLS_SKIP_VERIFY` | 로컬 SSL 우회 옵션. 운영 환경에서는 `true` 사용 금지 권장 |

환경 변수는 서버 Route Handler에서만 읽습니다. 브라우저로 노출하지 않습니다.

## 4. 주요 파일 구조

| 파일 | 역할 |
| --- | --- |
| `app/page.tsx` | 검색 화면, 필터 UI, 결과 렌더링 |
| `app/api/ebooks/search/route.ts` | 브라우저 요청을 받아 국립중앙도서관/Data4Library API를 호출하는 서버 API |
| `lib/search-options.ts` | 검색 유형과 지역 코드 공통 정의 |
| `lib/ebook-types.ts` | 화면/API 응답 타입 정의 |
| `lib/data4library.ts` | Data4Library 소장 도서관 조회, XML/JSON 파싱, 지역 병합 |
| `lib/nl-fetch.ts` | 국립중앙도서관 API fetch 및 로컬 TLS 우회 처리 |
| `app/layout.tsx` | 루트 레이아웃, 폰트, metadata |
| `app/globals.css` | Tailwind CSS 및 전역 스타일 |

## 5. 전체 검색 플로우

```text
사용자
  -> app/page.tsx
  -> /api/ebooks/search?keyword=...&type=ebook|book&region=all|지역코드
  -> app/api/ebooks/search/route.ts
  -> 국립중앙도서관 SearchApi.do
  -> ISBN 목록 추출
  -> lib/data4library.ts
  -> Data4Library libSrchByBook
  -> 소장 도서관 목록 병합
  -> SearchResponse JSON
  -> app/page.tsx 결과 카드 표시
```

## 6. 화면 플로우

### 6.1 검색 조건 입력

소스: `app/page.tsx`

화면에서 관리하는 상태:

| 상태 | 의미 |
| --- | --- |
| `queryInput` | 사용자가 입력한 도서명 |
| `searchType` | `ebook` 또는 `book` |
| `regionCode` | `all` 또는 Data4Library 지역 코드 |
| `result` | API 응답 |
| `errorMessage` | API/네트워크 오류 메시지 |

검색 유형과 지역 옵션은 `lib/search-options.ts`에서 가져옵니다.

### 6.2 검색 요청

소스: `app/page.tsx`의 `handleSearch`

브라우저는 아래 형식으로 내부 API를 호출합니다.

```text
GET /api/ebooks/search?keyword={도서명}&type={ebook|book}&region={all|지역코드}
```

예시:

```text
/api/ebooks/search?keyword=불편한%20편의점&type=ebook&region=11
```

### 6.3 결과 표시 조건

소스: `app/page.tsx`의 `shouldDisplayBook`

현재 화면은 실제 소장 도서관이 1곳 이상 확인된 책만 표시합니다.

```ts
function shouldDisplayBook(book: Book): boolean {
  return book.libraries.length > 0;
}
```

즉 ISBN으로 소장 도서관이 없거나, 조회 결과가 빈 목록인 도서는 화면에 출력하지 않습니다.

## 7. 서버 API 플로우

### 7.1 요청 파라미터 파싱

소스: `app/api/ebooks/search/route.ts`

받는 파라미터:

| 파라미터 | 기본값 | 허용 값 |
| --- | --- | --- |
| `keyword` | 없음 | 검색할 도서명 |
| `type` | `ebook` | `ebook`, `book` |
| `region` | `all` | `all`, `11`, `21`, `22`, ... |

유효하지 않은 `type`이나 `region`은 `400`으로 응답합니다.

### 7.2 국립중앙도서관 API 호출

소스:

| 파일 | 함수/구간 |
| --- | --- |
| `app/api/ebooks/search/route.ts` | `NL_SEARCH_API_URL`, `URLSearchParams`, `fetchNlSearchApi(...)` |
| `lib/nl-fetch.ts` | `fetchNlSearchApi`, `fetchWithNodeHttps` |

호출 대상:

```text
https://www.nl.go.kr/seoji/SearchApi.do
```

주요 파라미터:

| 파라미터 | 값 |
| --- | --- |
| `cert_key` | `NL_API_KEY` |
| `result_style` | `json` |
| `page_no` | `1` |
| `page_size` | `10` |
| `title` | 사용자가 입력한 도서명 |
| `ebook_yn` | 전자책이면 `Y`, 일반 도서면 `N` |

응답의 `docs`를 `Book` 타입으로 변환합니다. 변환 소스는 `route.ts`의 `mapNlDocToBook`입니다.

국립중앙도서관의 `EA_ISBN` 값은 경우에 따라 10자리/13자리 ISBN 하나가 아니라 여러 ISBN이 붙어 있거나 부가 문자가 섞일 수 있습니다. Data4Library 호출 전 `lib/data4library.ts`의 `getIsbnCandidates`가 10자리 또는 13자리 ISBN 후보를 추출합니다.

### 7.3 Data4Library 소장 도서관 조회

소스:

| 파일 | 함수 |
| --- | --- |
| `app/api/ebooks/search/route.ts` | `attachLibrariesToBooks(...)` 호출 |
| `lib/data4library.ts` | `attachLibrariesToBooks` |
| `lib/data4library.ts` | `fetchLibrariesByIsbn` |
| `lib/data4library.ts` | `fetchLibrariesByIsbnAndRegion` |
| `lib/data4library.ts` | `parseLibSrchByBookJson`, `parseLibSrchByBookXml` |

호출 대상:

```text
http://data4library.kr/api/libSrchByBook
```

주요 파라미터:

| 파라미터 | 값 |
| --- | --- |
| `authKey` | `DATA4LIBRARY_API_KEY` |
| `isbn` | 국립중앙도서관 응답에서 얻은 ISBN |
| `region` | 선택한 지역 코드 |
| `format` | `json` |
| `pageSize` | `50` |

지역 조회 방식:

| 화면 선택 | API 호출 방식 |
| --- | --- |
| 전국 | 17개 광역시도 코드를 순회 호출 |
| 특정 지역 | 선택한 지역 코드 1회 호출 |

전국 조회는 ISBN 1개당 최대 17회 호출되므로 Data4Library 일일 호출 한도를 빨리 소진할 수 있습니다. 특정 지역 필터를 쓰면 호출량을 크게 줄일 수 있습니다.

## 8. 지역 코드

소스: `lib/search-options.ts`

| 코드 | 지역 |
| --- | --- |
| `all` | 전국 |
| `11` | 서울 |
| `21` | 부산 |
| `22` | 대구 |
| `23` | 인천 |
| `24` | 광주 |
| `25` | 대전 |
| `26` | 울산 |
| `29` | 세종 |
| `31` | 경기 |
| `32` | 강원 |
| `33` | 충북 |
| `34` | 충남 |
| `35` | 전북 |
| `36` | 전남 |
| `37` | 경북 |
| `38` | 경남 |
| `39` | 제주 |

## 9. 응답 데이터 구조

소스: `lib/ebook-types.ts`

내부 API 응답은 `SearchResponse` 형태입니다.

```ts
export type SearchResponse = {
  keyword: string;
  searchType: BookSearchType;
  regionCode: LibraryRegionSelection;
  totalCount: number;
  books: Book[];
};
```

각 `Book`에는 Data4Library에서 조회한 `libraries` 배열이 붙습니다.

```ts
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
```

## 10. 오류 처리 흐름

| 상황 | 처리 위치 | 응답/화면 |
| --- | --- | --- |
| `keyword` 없음 | `route.ts` | `400` |
| `type` 값 잘못됨 | `route.ts` | `400` |
| `region` 값 잘못됨 | `route.ts` | `400` |
| `NL_API_KEY` 없음 | `route.ts` | `500` |
| `DATA4LIBRARY_API_KEY` 없음 | `route.ts` | `500` |
| 국립중앙도서관 API 실패 | `route.ts`, `nl-fetch.ts` | `502` |
| Data4Library `outOflimit` | `data4library.ts`, `route.ts` | `429` |
| Data4Library `isbnLengthErr` | `data4library.ts` | 해당 ISBN 후보만 제외하고 계속 진행 |
| Data4Library 전체 조회 실패 | `route.ts` | `502` |
| 클라이언트 네트워크 오류 | `app/page.tsx` | 화면 오류 메시지 |

Data4Library가 아래처럼 응답하면 `Data4LibraryApiError`로 변환합니다.

```json
{
  "response": {
    "errCode": "outOflimit",
    "error": "1일 500건 이상 요청 시 IP 등록이 필요합니다. 등록 된 IP를 확인하시기 바랍니다."
  }
}
```

## 11. Postman 확인 예시

### 11.1 내부 Next API

```text
GET http://localhost:3000/api/ebooks/search?keyword=불편한%20편의점&type=ebook&region=11
```

일반 도서:

```text
GET http://localhost:3000/api/ebooks/search?keyword=불편한%20편의점&type=book&region=11
```

전국 조회:

```text
GET http://localhost:3000/api/ebooks/search?keyword=불편한%20편의점&type=ebook&region=all
```

### 11.2 Data4Library 직접 확인

```text
GET http://data4library.kr/api/libSrchByBook?authKey={{DATA4LIBRARY_API_KEY}}&isbn=9788983921987&region=11&format=json&pageSize=50
```

## 12. 현재 주의점

- `region=all`은 ISBN 1개당 최대 17회 Data4Library 호출을 만들 수 있습니다.
- Data4Library 기본 제한은 낮은 편이라 `outOflimit`이 쉽게 발생할 수 있습니다.
- 운영 환경에서는 `NL_API_TLS_SKIP_VERIFY=true`를 사용하지 않는 것이 좋습니다.
- 현재 `app/page.tsx`는 표지 이미지에 `<img>`를 사용해서 ESLint의 `@next/next/no-img-element` 경고가 남아 있습니다.
- 테스트 파일은 아직 없습니다. 우선순위는 `data4library.ts`의 JSON/XML 파서와 `route.ts`의 파라미터 검증 테스트입니다.
