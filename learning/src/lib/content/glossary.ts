export type GlossaryCategory =
  | "주소와 이름"
  | "연결과 보안"
  | "HTTP 메시지"
  | "네트워크 성능"
  | "브라우저 렌더링"
  | "문서 의미와 접근성"
  | "키보드와 상호작용"
  | "CSS와 인터페이스"
  | "JavaScript 실행"
  | "TypeScript 계약"
  | "React와 Next.js"
  | "서버와 보안"
  | "데이터베이스"
  | "품질과 운영"
  | "AI와 AX"
  | "릴리스";

export type GlossarySource = {
  readonly title: string;
  readonly url: string;
};

export type GlossaryEntry = {
  readonly id: string;
  readonly term: string;
  readonly aliases: readonly string[];
  readonly category: GlossaryCategory;
  readonly definition: string;
  readonly whyItMatters: string;
  readonly lookFor: string;
  readonly example?: string;
  readonly related: readonly string[];
  readonly sources: readonly GlossarySource[];
};

const sources = {
  howTheWebWorks: {
    title: "MDN · How the web works",
    url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works",
  },
  httpOverview: {
    title: "MDN · HTTP overview",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview",
  },
  url: {
    title: "MDN · What is a URL?",
    url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_URL",
  },
  httpMessages: {
    title: "MDN · HTTP messages",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Messages",
  },
  statusCodes: {
    title: "MDN · HTTP response status codes",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status",
  },
  caching: {
    title: "MDN · HTTP caching",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching",
  },
  browserWork: {
    title: "MDN · Populating the page: how browsers work",
    url: "https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/How_browsers_work",
  },
  devtoolsNetwork: {
    title: "Chrome DevTools · Inspect network activity",
    url: "https://developer.chrome.com/docs/devtools/network",
  },
  semantics: {
    title: "MDN · Semantics",
    url: "https://developer.mozilla.org/en-US/docs/Glossary/Semantics",
  },
  accessibilityTree: {
    title: "MDN · Accessibility tree",
    url: "https://developer.mozilla.org/en-US/docs/Glossary/Accessibility_tree",
  },
  accessibleName: {
    title: "W3C · Accessible Name and Description Computation",
    url: "https://www.w3.org/TR/accname-1.2/",
  },
  pageStructure: {
    title: "WAI · Page structure tutorial",
    url: "https://www.w3.org/WAI/tutorials/page-structure/",
  },
  keyboard: {
    title: "WAI APG · Developing a keyboard interface",
    url: "https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/",
  },
  aria: {
    title: "MDN · ARIA",
    url: "https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA",
  },
  images: {
    title: "WAI · Images tutorial",
    url: "https://www.w3.org/WAI/tutorials/images/",
  },
  responsive: {
    title: "MDN · Responsive design",
    url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Responsive_Design",
  },
  wcag: {
    title: "W3C · WCAG 2.2 quick reference",
    url: "https://www.w3.org/WAI/WCAG22/quickref/",
  },
  jsExecution: {
    title: "MDN · JavaScript execution model",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model",
  },
  jsModules: {
    title: "MDN · JavaScript modules",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules",
  },
  promises: {
    title: "MDN · Promise",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise",
  },
  map: {
    title: "MDN · Map",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map",
  },
  vitest: { title: "Vitest · Guide", url: "https://vitest.dev/guide/" },
  tsNarrowing: {
    title: "TypeScript · Narrowing",
    url: "https://www.typescriptlang.org/docs/handbook/2/narrowing.html",
  },
  tsGenerics: {
    title: "TypeScript · Generics",
    url: "https://www.typescriptlang.org/docs/handbook/2/generics.html",
  },
  zod: { title: "Zod · Documentation", url: "https://zod.dev/" },
  reactRender: {
    title: "React · Render and commit",
    url: "https://react.dev/learn/render-and-commit",
  },
  reactState: {
    title: "React · Choosing the state structure",
    url: "https://react.dev/learn/choosing-the-state-structure",
  },
  nextServerClient: {
    title: "Next.js · Server and Client Components",
    url: "https://nextjs.org/docs/app/getting-started/server-and-client-components",
  },
  nextData: {
    title: "Next.js · Fetching data",
    url: "https://nextjs.org/docs/app/getting-started/fetching-data",
  },
  nextSecurity: {
    title: "Next.js · Data security",
    url: "https://nextjs.org/docs/app/guides/data-security",
  },
  clerkAuth: {
    title: "Clerk · Protect content",
    url: "https://clerk.com/docs/references/nextjs/clerk-middleware",
  },
  postgresConstraints: {
    title: "PostgreSQL · Constraints",
    url: "https://www.postgresql.org/docs/current/ddl-constraints.html",
  },
  postgresQueries: {
    title: "PostgreSQL · Table expressions",
    url: "https://www.postgresql.org/docs/current/queries-table-expressions.html",
  },
  drizzleMigrations: {
    title: "Drizzle ORM · Migrations",
    url: "https://orm.drizzle.team/docs/migrations",
  },
  postgresTransactions: {
    title: "PostgreSQL · Transactions",
    url: "https://www.postgresql.org/docs/current/tutorial-transactions.html",
  },
  postgresExplain: {
    title: "PostgreSQL · EXPLAIN",
    url: "https://www.postgresql.org/docs/current/using-explain.html",
  },
  nextTesting: {
    title: "Next.js · Testing",
    url: "https://nextjs.org/docs/app/guides/testing",
  },
  playwright: {
    title: "Playwright · Best practices",
    url: "https://playwright.dev/docs/best-practices",
  },
  nextErrors: {
    title: "Next.js · Error handling",
    url: "https://nextjs.org/docs/app/getting-started/error-handling",
  },
  owasp: { title: "OWASP · Top 10:2025", url: "https://owasp.org/Top10/2025/" },
  githubActions: {
    title: "GitHub · Actions documentation",
    url: "https://docs.github.com/en/actions",
  },
  aiPrompt: {
    title: "AI SDK · Prompt engineering",
    url: "https://ai-sdk.dev/docs/advanced/prompt-engineering",
  },
  aiStructured: {
    title: "AI SDK · Generating structured data",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data",
  },
  aiGenerate: {
    title: "AI SDK · Generating text",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/generating-text",
  },
  aiTelemetry: {
    title: "AI SDK · Telemetry",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/telemetry",
  },
  aiEmbeddings: {
    title: "AI SDK · Embeddings",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/embeddings",
  },
  aiTools: {
    title: "AI SDK · Tools and tool calling",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling",
  },
  webVitals: {
    title: "web.dev · Web Vitals",
    url: "https://web.dev/articles/vitals",
  },
  githubReadme: {
    title: "GitHub · About READMEs",
    url: "https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes",
  },
  githubReleases: {
    title: "GitHub · About releases",
    url: "https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases",
  },
} as const satisfies Record<string, GlossarySource>;

const foundationGlossaryEntries = [
  {
    id: "url",
    term: "URL",
    aliases: ["주소", "Uniform Resource Locator"],
    category: "주소와 이름",
    definition:
      "웹에서 리소스의 위치와 접근 방법을 표현하는 주소입니다. scheme, host, port, path, query, fragment 같은 부분으로 나눠 읽을 수 있습니다.",
    whyItMatters:
      "URL의 어느 부분이 바뀌었는지 알아야 DNS 문제, 서버 경로 문제, 화면 내부 이동을 서로 다른 경계로 진단할 수 있습니다.",
    lookFor:
      "DevTools Network의 최종 URL, 리다이렉트 여부, 주소창의 fragment와 실제 요청 URL을 비교합니다.",
    example: "https://shop.example.com/products/42?currency=KRW#reviews",
    related: ["scheme", "host", "path", "query", "fragment"],
    sources: [sources.url],
  },
  {
    id: "scheme",
    term: "scheme",
    aliases: ["스킴", "프로토콜 부분"],
    category: "주소와 이름",
    definition:
      "URL의 첫 부분으로, 리소스에 접근할 때 사용할 규칙을 선택합니다. 웹에서는 주로 http와 https를 사용합니다.",
    whyItMatters:
      "http와 https는 TLS 사용 여부와 기본 port가 다릅니다. 같은 host라도 scheme이 달라지면 별도 URL이며 보안 정책도 달라질 수 있습니다.",
    lookFor:
      "주소창과 Network의 Request URL에서 http인지 https인지, 자동으로 리다이렉트됐는지 확인합니다.",
    example: "https://에서 https가 scheme",
    related: ["url", "tls", "port", "http"],
    sources: [sources.url],
  },
  {
    id: "host",
    term: "host",
    aliases: ["호스트", "hostname", "도메인 이름"],
    category: "주소와 이름",
    definition:
      "요청을 받을 네트워크 대상을 식별하는 URL 부분입니다. 도메인 이름이면 DNS를 통해 IP 주소로 해석합니다.",
    whyItMatters:
      "host를 찾지 못하면 연결이나 HTTP 응답까지 도달하지 못합니다. path가 잘못된 404와는 실패 경계가 다릅니다.",
    lookFor:
      "DNS 오류 문구, Network의 Request URL과 Host 또는 :authority 요청 헤더를 확인합니다.",
    example: "shop.example.com",
    related: ["url", "dns", "ip-address", "port"],
    sources: [sources.url, sources.howTheWebWorks],
  },
  {
    id: "port",
    term: "port",
    aliases: ["포트"],
    category: "주소와 이름",
    definition:
      "한 host 안에서 어떤 네트워크 서비스를 향할지 구분하는 번호입니다. HTTP는 보통 80, HTTPS는 보통 443을 기본값으로 사용합니다.",
    whyItMatters:
      "서버가 다른 port에서 기다리거나 방화벽이 port를 막으면 host 해석은 성공해도 연결이 실패합니다.",
    lookFor:
      "URL의 명시적 port, 서버 실행 로그의 listening port, 연결 거부 또는 시간 초과 오류를 비교합니다.",
    example: "localhost:3216에서 3216이 port",
    related: ["host", "tcp", "tls", "url"],
    sources: [sources.url],
  },
  {
    id: "path",
    term: "path",
    aliases: ["경로", "URL 경로"],
    category: "주소와 이름",
    definition:
      "host 안에서 어떤 리소스나 라우트를 요청하는지 나타내는 URL 부분입니다.",
    whyItMatters:
      "같은 서버에 연결돼도 path가 없거나 권한이 다르면 404나 403 같은 별도 HTTP 결과를 받을 수 있습니다.",
    lookFor:
      "Network의 Request URL과 서버 라우트, 리다이렉트 전후 path를 비교합니다.",
    example: "/products/42",
    related: ["url", "query", "status-code", "request"],
    sources: [sources.url, sources.httpMessages],
  },
  {
    id: "query",
    term: "query",
    aliases: ["쿼리", "query string", "검색 매개변수"],
    category: "주소와 이름",
    definition:
      "path 뒤의 물음표부터 이어지는 추가 요청 정보입니다. 형식은 리소스가 정하며, 웹 애플리케이션에서는 흔히 key=value 쌍으로 필터·검색·정렬 조건을 표현합니다.",
    whyItMatters:
      "path가 같아도 query가 다르면 서버 응답이나 캐시 키가 달라질 수 있습니다.",
    lookFor:
      "Network의 Request URL 원문을 먼저 보고, 도구가 해석할 수 있는 형식이면 Query String Parameters와 캐시 응답 여부를 함께 확인합니다.",
    example: "?currency=KRW&sort=price",
    related: ["url", "path", "cache", "request"],
    sources: [sources.url],
  },
  {
    id: "fragment",
    term: "fragment",
    aliases: ["프래그먼트", "hash", "해시"],
    category: "주소와 이름",
    definition:
      "URL의 # 뒤 부분으로, 보통 이미 받은 문서 안의 위치나 클라이언트 상태를 가리킵니다. HTTP 요청에는 전송되지 않습니다.",
    whyItMatters:
      "fragment만 바뀌었는데 새 document 요청을 기대하면 브라우저 내부 이동과 네트워크 요청을 혼동하게 됩니다.",
    lookFor:
      "주소창에서 # 뒤가 바뀔 때 Network에 새 document 요청이 생기는지 비교합니다.",
    example: "#reviews",
    related: ["url", "path", "request"],
    sources: [sources.url],
  },
  {
    id: "cache",
    term: "cache",
    aliases: ["캐시", "HTTP cache", "브라우저 캐시"],
    category: "HTTP 메시지",
    definition:
      "이전에 받은 결과를 다시 사용할 수 있도록 가까운 곳에 저장하는 메커니즘입니다. 브라우저, 중간 캐시, 서버 등 여러 위치에 존재할 수 있습니다.",
    whyItMatters:
      "캐시를 재사용하면 요청 단계나 다운로드 시간이 생략되고 오래된 결과가 보일 수도 있습니다. 같은 URL의 두 관찰이 달라지는 대표 원인입니다.",
    lookFor:
      "Network의 Size/Transferred, from memory cache·disk cache 또는 304 표시와 Cache-Control, ETag, Age 헤더를 함께 봅니다. 전송 크기 차이만으로 cache를 단정하지 않습니다.",
    example: "Cache-Control: max-age=3600",
    related: ["header", "status-code", "request", "response"],
    sources: [sources.caching, sources.devtoolsNetwork],
  },
  {
    id: "dns",
    term: "DNS",
    aliases: ["Domain Name System", "도메인 이름 시스템", "이름 해석"],
    category: "주소와 이름",
    definition:
      "사람이 읽는 host 이름을 통신에 사용할 IP 주소로 해석하는 분산 시스템입니다.",
    whyItMatters:
      "DNS가 실패하면 서버와 연결하기 전이므로 HTTP status나 response body가 존재하지 않습니다.",
    lookFor:
      "ERR_NAME_NOT_RESOLVED, Could not resolve host 같은 오류와 Network Timing의 DNS 구간을 확인합니다.",
    example: "host → 조회 시점의 A 또는 AAAA 주소",
    related: ["host", "ip-address", "tcp", "request"],
    sources: [sources.howTheWebWorks, sources.browserWork],
  },
  {
    id: "ip-address",
    term: "IP address",
    aliases: ["IP 주소", "Internet Protocol address"],
    category: "주소와 이름",
    definition:
      "IP 네트워크에서 장치나 인터페이스를 식별하고 패킷을 전달하는 데 사용하는 주소입니다.",
    whyItMatters:
      "DNS는 대개 host를 하나 이상의 IP 주소로 바꾸며, 실제 연결은 선택된 주소를 향합니다.",
    lookFor:
      "Network의 Remote Address, DNS 조회 결과와 IPv4·IPv6 선택을 확인합니다.",
    example: "문서용 IPv4 192.0.2.1 또는 IPv6 2001:db8::1",
    related: ["dns", "host", "tcp", "port"],
    sources: [sources.howTheWebWorks],
  },
  {
    id: "tcp",
    term: "TCP",
    aliases: ["Transmission Control Protocol", "전송 제어 프로토콜"],
    category: "연결과 보안",
    definition:
      "순서와 신뢰성을 보장하는 바이트 스트림 연결을 제공하는 전송 프로토콜입니다. HTTP/1.1과 HTTP/2가 일반적으로 TCP 위에서 동작합니다.",
    whyItMatters:
      "DNS가 성공해도 TCP 연결이 거부되거나 시간 초과되면 TLS와 HTTP로 진행하지 못합니다.",
    lookFor:
      "connection refused, timeout, Network Timing의 Initial connection 구간을 확인합니다.",
    example: "클라이언트 IP:임시 port ↔ 서버 IP:443",
    related: ["ip-address", "port", "tls", "http", "quic"],
    sources: [sources.browserWork, sources.httpOverview],
  },
  {
    id: "tls",
    term: "TLS",
    aliases: ["Transport Layer Security", "SSL", "HTTPS 보안 연결"],
    category: "연결과 보안",
    definition:
      "통신 상대의 인증서를 확인하고 암호화에 사용할 키를 합의해 전송 내용을 보호하는 프로토콜입니다.",
    whyItMatters:
      "인증서 이름·기간·신뢰 문제는 정상 HTTP response를 받기 전에 연결을 중단시킬 수 있습니다.",
    lookFor:
      "브라우저 인증서 오류와 Network Timing의 SSL 구간, 주소창의 https 상태를 확인합니다.",
    example: "https = HTTP 의미 + TLS로 보호된 전송",
    related: ["scheme", "tcp", "http", "host"],
    sources: [sources.browserWork, sources.httpOverview],
  },
  {
    id: "quic",
    term: "QUIC",
    aliases: ["HTTP/3 transport"],
    category: "연결과 보안",
    definition:
      "UDP 위에서 신뢰성, 보안, 다중 스트림을 제공하는 전송 프로토콜입니다. HTTP/3가 QUIC을 사용합니다.",
    whyItMatters:
      "현대 브라우저의 연결 관찰이 항상 TCP와 별도 TLS 단계로만 보이지 않는 이유를 설명합니다.",
    lookFor:
      "Network의 Protocol 열에서 h3를 확인하고 h2 또는 http/1.1과 비교합니다.",
    example: "Protocol: h3",
    related: ["tcp", "tls", "http"],
    sources: [sources.httpOverview],
  },
  {
    id: "http",
    term: "HTTP",
    aliases: ["Hypertext Transfer Protocol", "웹 프로토콜"],
    category: "HTTP 메시지",
    definition:
      "클라이언트가 리소스나 동작을 요청하고 서버가 결과를 응답하는 의미와 메시지 형식을 정의하는 애플리케이션 프로토콜입니다.",
    whyItMatters:
      "HTTP와 TCP를 분리해야 연결 성공과 애플리케이션 결과인 404·500을 구분할 수 있습니다.",
    lookFor:
      "Network에서 method, status, request headers, response headers, response body를 함께 읽습니다.",
    example: "GET / HTTP/1.1 → HTTP/1.1 200 OK",
    related: ["request", "response", "header", "body", "status-code"],
    sources: [sources.httpOverview, sources.httpMessages],
  },
  {
    id: "request",
    term: "request",
    aliases: ["요청", "HTTP request"],
    category: "HTTP 메시지",
    definition:
      "클라이언트가 서버에 원하는 동작과 대상을 전달하는 메시지입니다. method, target, headers와 선택적인 body로 구성됩니다.",
    whyItMatters:
      "서버 결과를 이해하려면 어떤 URL, method, header, body를 실제로 보냈는지 먼저 고정해야 합니다.",
    lookFor:
      "Network의 Headers와 Payload에서 최종 URL, method, request headers, body를 확인합니다.",
    example: "GET /products/42 HTTP/1.1",
    related: ["http", "response", "header", "body", "url"],
    sources: [sources.httpMessages, sources.devtoolsNetwork],
  },
  {
    id: "response",
    term: "response",
    aliases: ["응답", "HTTP response"],
    category: "HTTP 메시지",
    definition:
      "서버가 요청 처리 결과를 돌려주는 메시지입니다. status, headers와 선택적인 body로 구성됩니다.",
    whyItMatters:
      "status만으로는 본문 형식이나 실제 내용을 알 수 없으므로 headers와 body까지 함께 확인해야 합니다.",
    lookFor:
      "Network의 Status, Response Headers, Preview 또는 Response 탭을 차례로 확인합니다.",
    example: "HTTP/1.1 200 OK + Content-Type + HTML body",
    related: ["request", "status-code", "header", "body", "content-type"],
    sources: [sources.httpMessages, sources.devtoolsNetwork],
  },
  {
    id: "status-code",
    term: "status code",
    aliases: ["상태 코드", "HTTP status"],
    category: "HTTP 메시지",
    definition:
      "서버가 요청을 어떻게 처리했는지 세 자리 숫자로 요약한 HTTP 응답 정보입니다.",
    whyItMatters:
      "2xx, 3xx, 4xx, 5xx는 문제 범주를 좁혀 주지만 본문이 원하는 데이터인지까지 보장하지는 않습니다.",
    lookFor:
      "리다이렉트 체인과 최종 status를 보고 response headers와 body를 함께 확인합니다.",
    example: "200 성공, 304 캐시 재검증, 404 없음, 500 서버 실패",
    related: ["response", "header", "body", "cache"],
    sources: [sources.statusCodes, sources.devtoolsNetwork],
  },
  {
    id: "header",
    term: "header",
    aliases: ["헤더", "HTTP header", "headers"],
    category: "HTTP 메시지",
    definition:
      "HTTP 메시지의 본문을 해석하거나 처리하는 데 필요한 이름-값 형태의 부가 정보입니다. 요청 헤더와 응답 헤더가 따로 있습니다.",
    whyItMatters:
      "콘텐츠 형식, 캐시 정책, 인증, 압축, 리다이렉트 같은 핵심 조건은 status나 body 밖의 header에 담깁니다.",
    lookFor:
      "Request Headers와 Response Headers를 구분하고 Content-Type, Cache-Control, Location 같은 값을 봅니다.",
    example: "Content-Type: text/html; charset=UTF-8",
    related: ["request", "response", "body", "content-type", "cache"],
    sources: [sources.httpMessages],
  },
  {
    id: "body",
    term: "body",
    aliases: ["본문", "message body", "payload"],
    category: "HTTP 메시지",
    definition:
      "HTTP 메시지가 실제로 운반하는 선택적 데이터입니다. HTML, JSON, 이미지 바이트, form 데이터 등이 될 수 있습니다.",
    whyItMatters:
      "200 응답이어도 body가 로그인 문서나 오류 JSON이면 기대한 결과가 아닙니다.",
    lookFor:
      "Network의 Payload와 Response 탭에서 전송한 값과 실제 받은 내용을 확인합니다.",
    example: '<!doctype html>… 또는 {"error":"not found"}',
    related: ["request", "response", "header", "content-type"],
    sources: [sources.httpMessages, sources.devtoolsNetwork],
  },
  {
    id: "content-type",
    term: "Content-Type",
    aliases: ["콘텐츠 타입", "media type", "MIME type"],
    category: "HTTP 메시지",
    definition:
      "HTTP body의 데이터 형식과 선택적인 문자 인코딩을 알려주는 header입니다.",
    whyItMatters:
      "브라우저가 HTML, CSS, JavaScript, JSON을 올바르게 해석하려면 실제 body와 Content-Type이 일치해야 합니다.",
    lookFor:
      "Response Headers의 Content-Type과 Response 탭의 실제 내용을 비교합니다.",
    example: "Content-Type: text/html; charset=UTF-8",
    related: ["header", "body", "response"],
    sources: [sources.httpMessages, sources.devtoolsNetwork],
  },
  {
    id: "dom",
    term: "DOM",
    aliases: ["Document Object Model", "문서 객체 모델"],
    category: "브라우저 렌더링",
    definition:
      "브라우저가 HTML을 파싱해 만든 문서의 노드 구조입니다. JavaScript와 개발자 도구가 문서를 읽고 변경하는 인터페이스이기도 합니다.",
    whyItMatters:
      "HTML response가 도착한 뒤에도 DOM 생성, script 실행, style 계산이 이어지므로 응답 완료와 화면 완료는 다릅니다.",
    lookFor:
      "Elements 패널의 실제 DOM과 원본 HTML, JavaScript 변경 이후 구조를 비교합니다.",
    example: "document → html → body → main → h1",
    related: ["cssom", "critical-rendering-path", "accessibility-tree"],
    sources: [sources.browserWork],
  },
  {
    id: "cssom",
    term: "CSSOM",
    aliases: ["CSS Object Model", "CSS 객체 모델"],
    category: "브라우저 렌더링",
    definition:
      "브라우저가 CSS를 파싱해 만든 스타일 규칙의 구조입니다. DOM과 함께 각 요소의 계산된 스타일을 결정하는 데 사용됩니다.",
    whyItMatters:
      "CSS 다운로드나 파싱이 늦거나 실패하면 DOM이 있어도 의도한 화면이 늦게 보이거나 다르게 보일 수 있습니다.",
    lookFor:
      "Network의 stylesheet 요청, Elements의 computed styles와 렌더링 차이를 연결합니다.",
    example: "CSS rules → computed style → layout/paint",
    related: ["dom", "critical-rendering-path", "initiator"],
    sources: [sources.browserWork],
  },
  {
    id: "critical-rendering-path",
    term: "critical rendering path",
    aliases: ["주요 렌더링 경로", "렌더링 파이프라인"],
    category: "브라우저 렌더링",
    definition:
      "HTML·CSS·JavaScript를 받아 DOM과 CSSOM을 만들고, style·layout·paint를 거쳐 픽셀을 표시하는 일련의 작업입니다.",
    whyItMatters:
      "Network 완료 시각만으로 사용자가 화면을 본 시각을 설명할 수 없는 이유를 보여 줍니다.",
    lookFor:
      "document와 stylesheet/script 요청의 순서, Performance 패널의 style/layout/paint 작업을 함께 봅니다.",
    example: "HTML → DOM + CSS → CSSOM → layout → paint",
    related: ["dom", "cssom", "waterfall", "ttfb"],
    sources: [sources.browserWork],
  },
  {
    id: "initiator",
    term: "Initiator",
    aliases: ["시작시킨 주체", "request initiator"],
    category: "브라우저 렌더링",
    definition:
      "Network 요청을 발견하거나 시작하게 만든 문서, parser, script 또는 다른 원인을 나타내는 DevTools 정보입니다.",
    whyItMatters:
      "페이지를 요청 그래프로 볼 때 어떤 리소스가 다음 요청을 만들었는지 추적할 수 있습니다.",
    lookFor:
      "Network의 Initiator 열과 상세 stack을 열어 HTML parser인지 script 호출인지 확인합니다.",
    example:
      "document → parser가 stylesheet 요청 시작 → script가 API 요청 시작",
    related: ["request", "waterfall", "dom", "cssom"],
    sources: [sources.devtoolsNetwork],
  },
  {
    id: "waterfall",
    term: "waterfall",
    aliases: ["워터폴", "요청 시간 막대"],
    category: "브라우저 렌더링",
    definition:
      "여러 네트워크 요청의 시작, 대기, 다운로드 구간을 시간축에 막대로 표시한 DevTools 시각화입니다.",
    whyItMatters:
      "요청이 병렬인지 순차인지, 어떤 리소스가 뒤 요청을 막았는지, 화면 지연이 어디서 생겼는지 비교할 수 있습니다.",
    lookFor:
      "긴 막대 하나만 보지 말고 Initiator와 요청 간 선후 관계, 캐시 여부를 함께 봅니다.",
    example: "document 뒤 stylesheet와 image가 겹쳐 시작되는 시간축",
    related: ["initiator", "ttfb", "cache", "critical-rendering-path"],
    sources: [sources.devtoolsNetwork],
  },
  {
    id: "ttfb",
    term: "TTFB",
    aliases: ["Time to First Byte", "첫 바이트 대기 시간"],
    category: "네트워크 성능",
    definition:
      "요청 전송을 시작한 뒤 응답의 첫 바이트를 받기까지의 지연을 가리킵니다. 서버 처리와 네트워크 왕복의 영향을 받으며, 페이지 성능 지표에서는 DNS·연결 준비까지 포함하는 더 이른 시작점을 쓰기도 합니다.",
    whyItMatters:
      "TTFB와 content download를 분리하면 서버가 늦게 시작했는지 큰 body를 받는 데 오래 걸렸는지 구분할 수 있습니다.",
    lookFor:
      "개별 요청의 Network Timing에서는 Connection, Request Sent, Waiting for server response, Content Download를 분리해 비교하고 측정 시작점도 함께 기록합니다.",
    example: "TTFB 180ms, Content Download 12ms",
    related: ["waterfall", "response", "body", "cache"],
    sources: [sources.devtoolsNetwork, sources.browserWork],
  },
  {
    id: "semantic-html",
    term: "semantic HTML",
    aliases: ["시맨틱 HTML", "의미 있는 HTML"],
    category: "문서 의미와 접근성",
    definition:
      "콘텐츠의 모양이 아니라 역할과 구조에 맞는 HTML 요소를 선택해 문서의 의미를 표현하는 방식입니다.",
    whyItMatters:
      "브라우저와 보조 기술은 요소의 의미에서 heading, link, button 같은 role과 기본 동작을 얻습니다.",
    lookFor:
      "태그 이름을 보고 사용 목적을 설명할 수 있는지, accessibility tree의 role과 실제 동작이 일치하는지 봅니다.",
    example: "제목은 h2, 이동은 a, 현재 화면 동작은 button",
    related: [
      "native-html",
      "role",
      "landmark",
      "heading",
      "accessibility-tree",
    ],
    sources: [sources.semantics, sources.pageStructure],
  },
  {
    id: "accessibility-tree",
    term: "accessibility tree",
    aliases: ["접근성 트리", "a11y tree"],
    category: "문서 의미와 접근성",
    definition:
      "DOM과 CSS 등의 정보를 바탕으로 브라우저가 보조 기술에 노출하는 의미 중심의 표현입니다.",
    whyItMatters:
      "화면에 보이는 글자와 모양이 같아도 name, role, state가 다르면 스크린 리더와 자동화가 다르게 이해합니다.",
    lookFor:
      "Elements의 Accessibility 영역에서 computed name, role, state와 숨김 여부를 확인합니다.",
    example: "button · name: 메뉴 열기 · expanded: false",
    related: ["dom", "accessible-name", "role", "state-value"],
    sources: [sources.accessibilityTree, sources.accessibleName],
  },
  {
    id: "accessible-name",
    term: "accessible name",
    aliases: ["접근 가능한 이름", "computed name", "name"],
    category: "문서 의미와 접근성",
    definition:
      "보조 기술이 요소를 식별할 때 사용하는 이름입니다. 보이는 text, 연결된 label, aria-labelledby 같은 정보에서 계산됩니다.",
    whyItMatters:
      "버튼이나 입력의 role이 맞아도 이름이 없거나 보이는 문구와 다르면 사용자가 목적을 알기 어렵습니다.",
    lookFor:
      "Accessibility 영역의 computed name과 화면에 보이는 이름이 같은 목적을 전달하는지 비교합니다.",
    example: "<button>학습 시작</button> → name: 학습 시작",
    related: ["accessibility-tree", "role", "label", "aria"],
    sources: [sources.accessibleName],
  },
  {
    id: "role",
    term: "role",
    aliases: ["역할", "접근성 역할"],
    category: "문서 의미와 접근성",
    definition:
      "요소가 heading, link, button, textbox 중 무엇인지 보조 기술에 전달하는 의미입니다.",
    whyItMatters:
      "사용자는 role에서 예상 동작을 형성합니다. link처럼 보이지만 button role이거나 그 반대면 의미와 동작이 어긋납니다.",
    lookFor:
      "native 요소가 제공하는 implicit role을 우선 확인하고 불필요하거나 충돌하는 ARIA role이 있는지 봅니다.",
    example: '<a href="/roadmap"> → role: link',
    related: ["semantic-html", "accessible-name", "state-value", "aria"],
    sources: [sources.accessibilityTree, sources.aria],
  },
  {
    id: "state-value",
    term: "state / value",
    aliases: ["상태와 값", "state", "value"],
    category: "문서 의미와 접근성",
    definition:
      "요소의 현재 선택·확장·비활성 상태나 입력값처럼 시간에 따라 달라지는 접근성 정보입니다.",
    whyItMatters:
      "role과 name만 맞아도 현재 메뉴가 열렸는지, checkbox가 선택됐는지 전달되지 않으면 조작 결과를 알 수 없습니다.",
    lookFor:
      "Accessibility 영역에서 checked, expanded, disabled, current와 현재 value를 동작 전후로 비교합니다.",
    example: "aria-expanded=false → 메뉴를 연 뒤 true",
    related: ["role", "accessibility-tree", "aria", "focus"],
    sources: [sources.accessibilityTree, sources.aria],
  },
  {
    id: "landmark",
    term: "landmark",
    aliases: ["랜드마크", "페이지 영역"],
    category: "문서 의미와 접근성",
    definition:
      "페이지의 큰 영역을 header, navigation, main, complementary, footer 같은 목적으로 구분한 구조입니다.",
    whyItMatters:
      "보조 기술 사용자는 landmark 목록이나 단축키로 긴 문서의 핵심 영역을 빠르게 이동할 수 있습니다.",
    lookFor:
      "top-level header, 이름 있는 nav, 하나의 명확한 main, footer가 실제 콘텐츠 목적과 맞는지 봅니다.",
    example: "header → nav(주요 메뉴) → main → footer",
    related: ["semantic-html", "heading", "accessible-name", "role"],
    sources: [sources.pageStructure],
  },
  {
    id: "heading",
    term: "heading",
    aliases: ["제목", "h1", "h2", "h3", "제목 계층"],
    category: "문서 의미와 접근성",
    definition:
      "문서의 주제와 포함 관계를 h1부터 h6까지의 수준으로 나타내는 구조적 제목입니다.",
    whyItMatters:
      "heading 목록만으로도 페이지의 목차를 훑고 원하는 부분으로 이동할 수 있어야 합니다.",
    lookFor:
      "글자 크기가 아니라 내용의 포함 관계로 level이 이어지는지, 빈 heading이 없는지 확인합니다.",
    example: "h1 페이지 주제 → h2 큰 구간 → h3 세부 활동",
    related: ["semantic-html", "landmark", "accessibility-tree"],
    sources: [sources.pageStructure],
  },
  {
    id: "native-html",
    term: "native HTML",
    aliases: ["네이티브 HTML", "native element", "기본 HTML 요소"],
    category: "문서 의미와 접근성",
    definition:
      "button, a, input처럼 브라우저가 의미, focus, keyboard 동작과 상태를 기본 제공하는 표준 HTML 요소입니다.",
    whyItMatters:
      "custom div에 같은 기능을 재구현하는 것보다 코드가 작고 다양한 브라우저·보조 기술에서 예측 가능합니다.",
    lookFor:
      "ARIA와 JavaScript를 추가하기 전에 목적에 맞는 native 요소로 바꿀 수 있는지 확인합니다.",
    example: '<div role="button"> 대신 <button type="button">',
    related: ["semantic-html", "aria", "role", "focus", "button"],
    sources: [sources.semantics, sources.aria],
  },
  {
    id: "aria",
    term: "ARIA",
    aliases: ["WAI-ARIA", "Accessible Rich Internet Applications"],
    category: "문서 의미와 접근성",
    definition:
      "HTML만으로 부족한 사용자 인터페이스의 role, name, state 관계를 접근성 API에 보완하는 속성과 규칙의 집합입니다.",
    whyItMatters:
      "ARIA는 접근성 트리의 의미를 바꾸지만 keyboard event, focus 이동, 시각 디자인을 자동 구현하지 않습니다.",
    lookFor:
      "native HTML로 해결 가능한지 먼저 보고, ARIA 값이 실제 화면 상태와 계속 동기화되는지 확인합니다.",
    example: "메뉴 버튼의 aria-expanded가 열림 상태와 함께 변경",
    related: ["native-html", "role", "state-value", "accessible-name"],
    sources: [sources.aria],
  },
  {
    id: "label",
    term: "label",
    aliases: ["레이블", "form label", "입력 이름"],
    category: "문서 의미와 접근성",
    definition:
      "form control의 목적을 보이는 text로 설명하고 프로그램적으로 연결하는 HTML 요소입니다.",
    whyItMatters:
      "연결된 label은 input의 accessible name을 제공하고 label을 클릭해도 control에 focus가 이동하게 합니다.",
    lookFor:
      "label의 for와 control의 id가 일치하는지, placeholder에만 의존하지 않는지 확인합니다.",
    example: '<label for="email">이메일</label><input id="email">',
    related: ["accessible-name", "focus", "native-html"],
    sources: [sources.accessibleName],
  },
  {
    id: "alternative-text",
    term: "alternative text",
    aliases: ["대체 텍스트", "alt text", "alt"],
    category: "문서 의미와 접근성",
    definition:
      "이미지를 보지 못하는 상황에서도 같은 목적이나 정보를 전달하도록 제공하는 text 대안입니다.",
    whyItMatters:
      "정보성 이미지는 목적을 설명해야 하고 장식 이미지는 빈 alt로 중복 안내에서 제외해야 합니다.",
    lookFor:
      "파일명이나 ‘이미지’가 아니라 현재 문맥에서 필요한 의미인지, 주변 text와 중복되는지 봅니다.",
    example: 'alt="Week 1 진도 2개 중 1개 완료" 또는 장식이면 alt=""',
    related: ["accessible-name", "semantic-html"],
    sources: [sources.images],
  },
  {
    id: "link",
    term: "link",
    aliases: ["링크", "anchor", "a 요소"],
    category: "키보드와 상호작용",
    definition:
      "유효한 href가 가리키는 다른 URL이나 문서 위치로 이동하는 native HTML 요소입니다.",
    whyItMatters:
      "사용자는 link role에서 Enter 이동, 주소 확인, 새 탭 열기 같은 브라우저 기본 동작을 기대합니다.",
    lookFor:
      "동작 결과가 이동인지 확인하고 href, accessible name, Enter 동작과 방문 목적을 봅니다.",
    example: '<a href="/roadmap">로드맵 보기</a>',
    related: ["button", "native-html", "role", "focus"],
    sources: [sources.semantics, sources.keyboard],
  },
  {
    id: "button",
    term: "button",
    aliases: ["버튼", "button element"],
    category: "키보드와 상호작용",
    definition:
      "제출, 열기, 전환 같은 명령을 실행하는 native HTML control입니다. 명령 결과로 현재 화면이 바뀌거나 다른 URL로 이동할 수도 있습니다.",
    whyItMatters:
      "button은 기본 role, Tab focus, Enter·Space 활성화, disabled 의미를 함께 제공합니다.",
    lookFor:
      "사용자 의도가 URL 자체를 탐색하는지 명령을 실행하는지 구분하고, type 속성, accessible name, Enter와 Space 동작을 확인합니다.",
    example: '<button type="button">필터 열기</button>',
    related: ["link", "native-html", "role", "focus"],
    sources: [sources.semantics, sources.keyboard],
  },
  {
    id: "focus",
    term: "focus",
    aliases: ["포커스", "keyboard focus", "초점"],
    category: "키보드와 상호작용",
    definition:
      "현재 keyboard 입력을 받을 상호작용 요소를 나타내는 상태입니다. 한 시점에 보통 하나의 요소가 focus를 가집니다.",
    whyItMatters:
      "keyboard 사용자는 focus 위치가 곧 현재 조작 위치이므로 논리적인 이동 순서와 보이는 표시가 모두 필요합니다.",
    lookFor:
      "Tab·Shift+Tab 순서, focus indicator, modal을 닫은 뒤 복귀 위치와 화면 밖으로 사라지는 focus를 확인합니다.",
    example: "Tab → 링크 → 버튼 → 입력, 현재 요소에는 명확한 outline",
    related: ["tabindex", "keyboard", "native-html", "state-value"],
    sources: [sources.keyboard],
  },
  {
    id: "keyboard",
    term: "keyboard interaction",
    aliases: ["키보드 상호작용", "keyboard behavior"],
    category: "키보드와 상호작용",
    definition:
      "마우스 없이 Tab, Shift+Tab, Enter, Space, 방향키, Escape 등으로 탐색하고 조작하는 동작 규칙입니다.",
    whyItMatters:
      "focus 가능하다는 사실만으로 기능이 완성되지 않습니다. role에 맞는 key, 결과, focus 이동이 함께 맞아야 합니다.",
    lookFor:
      "요소의 보이는 이름, 누른 key, 발생 결과, 다음 focus 위치를 한 묶음으로 기록합니다.",
    example: "메뉴 열기 button: Enter → sheet 열림 → 첫 항목으로 focus",
    related: ["focus", "tabindex", "button", "link"],
    sources: [sources.keyboard],
  },
  {
    id: "tabindex",
    term: "tabindex",
    aliases: ["탭인덱스", "tab order"],
    category: "키보드와 상호작용",
    definition:
      "요소의 focus 가능 여부와 순차 focus 탐색 참여를 조정하는 HTML 속성입니다.",
    whyItMatters:
      "양수 tabindex로 순서를 강제하면 DOM과 시각 순서가 어긋나 유지보수가 어려워집니다. 보통 native 순서와 0 또는 -1을 사용합니다.",
    lookFor:
      "양수 tabindex가 있는지, 실제 Tab 순서가 DOM과 시각적 읽기 순서를 따르는지 확인합니다.",
    example:
      "tabindex=0은 순차 탐색 참여, -1은 Tab 순서에서 제외되지만 element.focus()로 focus 가능",
    related: ["focus", "keyboard", "native-html"],
    sources: [sources.keyboard],
  },
] as const satisfies readonly GlossaryEntry[];

function advancedEntry(
  id: string,
  term: string,
  aliases: readonly string[],
  category: GlossaryCategory,
  definition: string,
  whyItMatters: string,
  lookFor: string,
  example: string,
  related: readonly string[],
  entrySources: readonly GlossarySource[],
): GlossaryEntry {
  return {
    id,
    term,
    aliases,
    category,
    definition,
    whyItMatters,
    lookFor,
    example,
    related,
    sources: entrySources,
  };
}

const advancedGlossaryEntries = [
  advancedEntry(
    "css-grid",
    "CSS Grid",
    ["Grid", "그리드"],
    "CSS와 인터페이스",
    "행과 열의 두 축을 기준으로 콘텐츠 영역과 간격을 배치하는 CSS 레이아웃 시스템입니다.",
    "카드 목록처럼 두 축의 정렬 관계가 중요할 때 임의 margin보다 명시적인 공간 규칙을 만들 수 있습니다.",
    "DevTools Layout 패널에서 grid overlay, track 크기, gap과 넘치는 항목을 확인합니다.",
    "repeat(auto-fit, minmax(18rem, 1fr))",
    ["breakpoint", "cssom"],
    [sources.responsive],
  ),
  advancedEntry(
    "breakpoint",
    "breakpoint",
    ["브레이크포인트", "media query 경계"],
    "CSS와 인터페이스",
    "콘텐츠나 레이아웃 규칙을 바꿔야 하는 가용 공간의 경계입니다. 기기 모델명이 아니라 콘텐츠가 깨지는 지점에서 정합니다.",
    "임의의 기기 폭만 따르면 중간 폭, 확대, 긴 번역 문자열에서 정보가 잘릴 수 있습니다.",
    "viewport를 연속으로 줄이며 줄바꿈, overflow, focus 가림이 처음 발생하는 폭을 기록합니다.",
    "카드 최소 폭을 지키지 못하는 42rem에서 열 수 변경",
    ["css-grid", "focus"],
    [sources.responsive],
  ),
  advancedEntry(
    "big-o",
    "Big O",
    ["시간 복잡도", "점근 표기"],
    "JavaScript 실행",
    "입력 크기가 커질 때 알고리즘의 시간이나 공간 비용이 어떤 비율로 증가하는지 비교하는 표기입니다.",
    "작은 fixture에서는 비슷한 구현도 데이터가 커지면 사용자 대기 시간과 메모리 사용이 크게 달라질 수 있습니다.",
    "입력 수 n을 늘리며 반복 횟수와 자료구조 구축 비용을 코드 경로별로 셉니다.",
    "배열 선형 조회 O(n), Map 평균 조회 O(1)",
    ["wcag"],
    [sources.map],
  ),
  advancedEntry(
    "wcag",
    "WCAG",
    ["웹 콘텐츠 접근성 지침", "Web Content Accessibility Guidelines"],
    "문서 의미와 접근성",
    "웹 콘텐츠를 인식 가능·운용 가능·이해 가능·견고하게 만들기 위한 검증 가능한 접근성 지침입니다.",
    "자동 검사 한 번이 아니라 keyboard, 확대, 이름·역할·상태와 사용자 흐름을 기준별로 확인하게 합니다.",
    "Quick Reference에서 적용 기준을 찾고 자동 검사 결과와 수동 keyboard 관찰을 함께 기록합니다.",
    "2.1.1 Keyboard, 2.4.7 Focus Visible",
    ["keyboard", "focus", "accessible-name"],
    [sources.wcag],
  ),
  advancedEntry(
    "execution-context",
    "execution context",
    ["실행 컨텍스트", "실행 문맥"],
    "JavaScript 실행",
    "JavaScript 코드가 평가·실행될 때 식별자 환경, this 결정 정보, 실행 위치를 묶어 관리하는 런타임 단위입니다.",
    "함수 호출마다 어떤 값과 환경이 새로 만들어지는지 구분해야 재귀, 콜백, this 버그를 추적할 수 있습니다.",
    "중단점의 Call Stack과 Scope 영역에서 호출 프레임별 local·closure·global 값을 비교합니다.",
    "global context → read() context → callback context",
    ["lexical-scope", "closure", "event-loop"],
    [sources.jsExecution],
  ),
  advancedEntry(
    "lexical-scope",
    "lexical scope",
    ["렉시컬 스코프", "정적 스코프"],
    "JavaScript 실행",
    "식별자를 코드가 호출된 위치가 아니라 작성된 중첩 위치를 따라 찾는 JavaScript의 이름 해석 규칙입니다.",
    "호출 위치와 선언 위치를 섞으면 callback이 어떤 변수를 읽는지 잘못 예측하게 됩니다.",
    "DevTools Scope에서 local부터 closure, module, global 순으로 같은 이름이 어디서 결정되는지 봅니다.",
    "inner에서 찾지 못한 value를 선언된 outer 환경에서 조회",
    ["execution-context", "closure"],
    [sources.jsExecution],
  ),
  advancedEntry(
    "closure",
    "closure",
    ["클로저"],
    "JavaScript 실행",
    "함수가 선언될 때의 렉시컬 환경을 기억해 바깥 실행이 끝난 뒤에도 필요한 변수에 접근하는 결합입니다.",
    "설정된 함수와 private state를 만들 수 있지만 listener나 timer가 큰 객체를 붙잡으면 수명도 함께 길어집니다.",
    "DevTools Scope의 Closure 항목과 listener·timer 해제 전후의 참조 수명을 확인합니다.",
    "createCounter가 반환한 next 함수가 value를 계속 기억",
    ["lexical-scope", "prototype", "es-module"],
    [sources.jsModules],
  ),
  advancedEntry(
    "prototype",
    "prototype",
    ["프로토타입", "prototype chain"],
    "JavaScript 실행",
    "객체에 없는 속성을 연결된 다른 객체에 순서대로 위임해 조회하는 JavaScript의 객체 상속 메커니즘입니다.",
    "class 문법의 공유 method와 instance 자체 속성을 구분해야 shadowing과 변경 영향을 설명할 수 있습니다.",
    "Object.getPrototypeOf와 DevTools의 [[Prototype]]에서 own property와 위임된 property를 비교합니다.",
    "instance → Course.prototype → Object.prototype",
    ["closure", "es-module"],
    [sources.jsModules],
  ),
  advancedEntry(
    "event-loop",
    "event loop",
    ["이벤트 루프"],
    "JavaScript 실행",
    "호출 스택이 비었을 때 task와 microtask queue의 실행 가능 작업을 정해 런타임에 넘기는 조정 모델입니다.",
    "타이머와 Promise의 실제 순서를 설명하고 긴 동기 작업이 입력과 paint를 막는 이유를 찾는 기반입니다.",
    "Performance trace와 console 순서에서 call stack, task, microtask checkpoint를 나눠 표시합니다.",
    "동기 코드 → microtask → 다음 task",
    ["microtask", "promise", "execution-context"],
    [sources.jsExecution],
  ),
  advancedEntry(
    "microtask",
    "microtask",
    ["마이크로태스크", "microtask queue"],
    "JavaScript 실행",
    "현재 JavaScript task가 끝난 뒤 다음 task로 넘어가기 전에 비워지는 우선순위 높은 작업 단위입니다.",
    "Promise callback을 많이 연쇄하면 timer나 rendering 기회를 늦추는 microtask starvation이 생길 수 있습니다.",
    "Promise.then, queueMicrotask와 setTimeout 로그의 순서를 같은 실행에서 비교합니다.",
    "Promise.then callback은 setTimeout callback보다 먼저 실행",
    ["event-loop", "promise"],
    [sources.jsExecution],
  ),
  advancedEntry(
    "promise",
    "Promise",
    ["프로미스", "비동기 결과"],
    "JavaScript 실행",
    "아직 완료되지 않았거나 실패할 수 있는 비동기 작업의 미래 결과를 fulfilled·rejected 상태로 표현하는 객체입니다.",
    "의존 관계를 명시하고 실패를 전파할 수 있으며 독립 작업은 함께 시작해 불필요한 waterfall을 줄일 수 있습니다.",
    "Network 시작 시각과 await 위치를 비교하고 rejected 경로가 어디서 처리되는지 확인합니다.",
    "Promise.all([progressPromise, sessionsPromise])",
    ["event-loop", "microtask", "error-contract"],
    [sources.promises],
  ),
  advancedEntry(
    "unit-test",
    "unit test",
    ["단위 테스트"],
    "품질과 운영",
    "작은 함수나 모듈의 관찰 가능한 계약을 빠르고 결정적으로 검증하는 테스트입니다.",
    "구현 내부가 아니라 입력·출력·부수 효과 경계를 확인하면 리팩터링 뒤에도 의미 있는 회귀 신호를 유지합니다.",
    "실제 네트워크와 시간을 fake로 대체하고 정상·실패·경계 fixture가 같은 결과를 내는지 봅니다.",
    "expect(task).toHaveBeenCalledTimes(3)",
    ["error-contract", "integration-test", "test-pyramid"],
    [sources.vitest],
  ),
  advancedEntry(
    "type-narrowing",
    "type narrowing",
    ["타입 좁히기", "narrowing"],
    "TypeScript 계약",
    "제어 흐름의 검사 결과를 사용해 넓은 union이나 unknown을 더 구체적이고 안전한 타입으로 제한하는 과정입니다.",
    "외부 입력을 단언으로 덮지 않고 실제 확인 뒤에만 속성과 동작을 사용하게 합니다.",
    "typeof, in, 판별자, type guard 분기 안팎에서 편집기의 추론 타입을 비교합니다.",
    "if (result.status === 'error')에서 error 필드 사용",
    ["discriminated-union", "runtime-validation"],
    [sources.tsNarrowing],
  ),
  advancedEntry(
    "discriminated-union",
    "discriminated union",
    ["구별된 유니온", "판별 유니온"],
    "TypeScript 계약",
    "공통 리터럴 필드를 판별자로 사용해 상태마다 가능한 데이터 조합을 별도 타입으로 표현한 union입니다.",
    "모든 필드를 optional로 두는 모델보다 불가능한 상태를 줄이고 새 상태의 미처리 분기를 컴파일에서 찾습니다.",
    "switch의 각 case에서 필요한 필드가 좁혀지는지와 default의 never 검사가 실패하는지 확인합니다.",
    "{ status: 'submitted', submissionId: string }",
    ["type-narrowing", "state-value"],
    [sources.tsNarrowing],
  ),
  advancedEntry(
    "generics",
    "generics",
    ["제네릭", "generic type"],
    "TypeScript 계약",
    "함수·타입·클래스가 사용하는 값 사이의 타입 관계를 매개변수로 보존하는 TypeScript 기능입니다.",
    "입력과 출력의 연결을 잃지 않고 재사용할 수 있지만 관계가 없다면 구체 타입보다 읽기 어려워집니다.",
    "호출부에서 추론된 타입과 constraint가 실제 구현이 쓰는 능력만 요구하는지 확인합니다.",
    "function first<T>(items: T[]): T | undefined",
    ["runtime-validation", "type-narrowing"],
    [sources.tsGenerics],
  ),
  advancedEntry(
    "runtime-validation",
    "runtime validation",
    ["런타임 검증", "schema validation"],
    "TypeScript 계약",
    "form, JSON, 환경 변수처럼 실행 중 들어온 값이 기대한 구조와 제약을 만족하는지 실제로 검사하는 경계입니다.",
    "TypeScript 타입은 빌드 후 사라지므로 외부 값에 정적 타입만 붙이면 잘못된 데이터가 그대로 내부로 들어옵니다.",
    "schema의 성공·필수 필드 누락·잘못된 형식 fixture를 parse 또는 safeParse로 비교합니다.",
    "lessonSchema.safeParse(JSON.parse(input))",
    ["generics", "input-validation", "type-narrowing"],
    [sources.zod],
  ),
  advancedEntry(
    "react-render",
    "React render",
    ["React 렌더링", "render phase"],
    "React와 Next.js",
    "props와 state의 현재 snapshot에서 다음 UI 트리를 계산하는 React의 순수한 렌더 단계입니다.",
    "렌더 중 부수 효과나 state 변경을 하면 반복 렌더와 예측 불가능한 UI가 생기므로 commit·effect와 구분해야 합니다.",
    "React DevTools Profiler에서 어떤 update가 component render와 commit을 일으켰는지 확인합니다.",
    "state update → render 계산 → DOM commit",
    ["derived-state", "client-component", "hydration"],
    [sources.reactRender],
  ),
  advancedEntry(
    "derived-state",
    "derived state",
    ["파생 상태", "계산 가능한 값"],
    "React와 Next.js",
    "이미 존재하는 props나 state에서 계산할 수 있어 별도 저장 없이 렌더 시점에 구할 수 있는 값입니다.",
    "원본과 계산 결과를 둘 다 state에 저장하면 update 순서에 따라 서로 어긋나는 동기화 버그가 생깁니다.",
    "같은 사실을 표현하는 state가 둘 이상인지 보고 하나를 제거한 뒤 모든 전이가 유지되는지 확인합니다.",
    "completed / total로 progressPercent 계산",
    ["react-render", "controlled-input"],
    [sources.reactState],
  ),
  advancedEntry(
    "composition",
    "component composition",
    ["컴포넌트 합성", "composition"],
    "React와 Next.js",
    "작고 명확한 역할의 component를 children과 props로 조합해 더 큰 UI 변형을 만드는 설계 방식입니다.",
    "거대한 mode prop과 조건문보다 책임과 접근성 계약을 보존하면서 변형을 확장하기 쉽습니다.",
    "각 component가 한 역할과 이름·상태 계약을 갖는지, 조합 후 DOM 순서가 자연스러운지 봅니다.",
    "Field + Label + Input + ErrorMessage",
    ["controlled-input", "accessible-name", "react-render"],
    [sources.reactState],
  ),
  advancedEntry(
    "controlled-input",
    "controlled input",
    ["제어 입력", "controlled form"],
    "React와 Next.js",
    "React state가 input의 현재 value를 소유하고 change event로 다음 값을 갱신하는 form 패턴입니다.",
    "검증과 조건부 UI를 한 상태에서 계산할 수 있지만 불필요한 전체 form 렌더나 focus 손실을 경계해야 합니다.",
    "value와 onChange 연결, label, 오류 id·aria-describedby, 제출 전후 focus 이동을 확인합니다.",
    "<input value={email} onChange={...} />",
    ["composition", "derived-state", "label"],
    [sources.reactState],
  ),
  advancedEntry(
    "server-component",
    "Server Component",
    ["서버 컴포넌트", "RSC"],
    "React와 Next.js",
    "서버에서 실행되어 데이터와 UI 결과를 RSC payload로 보내고 자체 JavaScript는 client bundle에 포함하지 않는 React component입니다.",
    "데이터 소스와 가까운 곳에서 읽고 비밀을 client에 노출하지 않으면서 브라우저 JavaScript를 줄일 수 있습니다.",
    "파일의 use client 경계, server-only import, RSC payload와 client bundle 포함 여부를 확인합니다.",
    "async page가 DB를 읽고 Client button에 직렬화된 id만 전달",
    ["client-component", "hydration", "app-router"],
    [sources.nextServerClient],
  ),
  advancedEntry(
    "client-component",
    "Client Component",
    ["클라이언트 컴포넌트", "use client"],
    "React와 Next.js",
    "state, event handler, effect, browser API가 필요한 상호작용 경계를 선언한 React component입니다.",
    "경계를 너무 위에 두면 정적 UI와 dependency까지 client bundle에 포함되므로 가장 작은 상호작용 섬으로 제한해야 합니다.",
    "use client 파일의 import graph, 전달 props의 직렬화 가능성, 실제 browser API 사용 지점을 봅니다.",
    "검색 input과 drawer 상태만 Client Component로 분리",
    ["server-component", "hydration", "react-render"],
    [sources.nextServerClient],
  ),
  advancedEntry(
    "hydration",
    "hydration",
    ["하이드레이션"],
    "React와 Next.js",
    "서버가 만든 HTML과 RSC 정보를 사용해 브라우저에서 Client Component의 event handler와 상태를 연결하는 과정입니다.",
    "서버와 첫 client render의 출력이 다르면 경고, UI 교체, focus 손실 같은 hydration mismatch가 생길 수 있습니다.",
    "console hydration 오류와 서버 HTML·첫 client render에서 날짜, 난수, browser API 분기를 비교합니다.",
    "서버 HTML button + client onClick 연결",
    ["server-component", "client-component", "react-render"],
    [sources.nextServerClient],
  ),
  advancedEntry(
    "app-router",
    "App Router",
    ["앱 라우터", "Next.js App Router"],
    "React와 Next.js",
    "폴더와 page·layout·loading·error 같은 file convention으로 route와 server-first UI 경계를 구성하는 Next.js router입니다.",
    "segment별 데이터·loading·error·not-found 책임을 함께 설계하면 사용자 흐름과 실패 경계를 코드 구조에 드러낼 수 있습니다.",
    "route tree에서 page/layout 소유권, params await, loading/error boundary와 navigation 결과를 확인합니다.",
    "app/learn/[lessonSlug]/page.tsx",
    ["server-component", "error-state", "server-action"],
    [sources.nextData],
  ),
  advancedEntry(
    "server-action",
    "Server Action",
    ["서버 액션", "server function"],
    "서버와 보안",
    "form 제출이나 client 호출에서 서버에서만 실행되는 mutation 함수를 참조하도록 하는 React·Next.js 경계입니다.",
    "편리한 함수 호출처럼 보여도 공개 요청이므로 매 실행마다 인증·인가·검증과 안전한 오류 변환이 필요합니다.",
    "action 진입점에서 user, resource owner, schema parse, mutation, revalidation·redirect 순서를 추적합니다.",
    "form action={saveSubmissionAction}",
    ["input-validation", "authentication", "authorization"],
    [sources.nextSecurity],
  ),
  advancedEntry(
    "input-validation",
    "input validation",
    ["입력 검증", "server validation"],
    "서버와 보안",
    "신뢰하지 않는 입력의 타입·길이·형식·허용 값을 서버 경계에서 검사해 내부 불변식으로 바꾸는 과정입니다.",
    "client 검사는 우회할 수 있으므로 mutation 전에 실패를 명시적으로 거부하고 민감한 원문은 안전하게 다뤄야 합니다.",
    "정상·필드 누락·초과 길이·위조 resource id 요청이 DB 변경 전에 거부되는지 확인합니다.",
    "submissionInputSchema.parse(formData)",
    ["runtime-validation", "server-action", "authorization"],
    [sources.nextSecurity, sources.zod],
  ),
  advancedEntry(
    "authentication",
    "authentication",
    ["인증", "신원 확인"],
    "서버와 보안",
    "요청을 보낸 주체가 누구인지 session, token, credential 등의 증거로 확인하는 과정입니다.",
    "인가 판단의 입력을 제공하지만 인증 성공만으로 모든 리소스 접근이 허용되는 것은 아닙니다.",
    "로그인 전후 session, cookie 속성, server-side user id와 만료·철회 경로를 확인합니다.",
    "session userId = owner-123",
    ["authorization", "server-action", "secret-management"],
    [sources.clerkAuth],
  ),
  advancedEntry(
    "authorization",
    "authorization",
    ["인가", "권한 확인"],
    "서버와 보안",
    "인증된 주체가 특정 리소스에 특정 행동을 수행할 수 있는지 소유권·역할·정책으로 판단하는 과정입니다.",
    "route 보호만으로는 다른 사용자의 id를 넣는 수평 권한 상승을 막지 못하므로 데이터 접근점에서 다시 확인해야 합니다.",
    "다른 owner의 resource id로 조회·수정했을 때 존재 여부를 과도하게 노출하지 않고 거부되는지 봅니다.",
    "WHERE assignment.id = input AND assignment.user_id = session user",
    ["authentication", "server-action", "input-validation"],
    [sources.nextSecurity],
  ),
  advancedEntry(
    "es-module",
    "ES module",
    ["JavaScript module", "ESM", "모듈"],
    "JavaScript 실행",
    "import와 export로 파일 사이의 정적 의존성과 공개 API를 선언하는 JavaScript module 형식입니다.",
    "공개 표면을 최소화하면 내부 구현을 바꾸기 쉽고 의존 방향과 순환 참조를 도구가 분석할 수 있습니다.",
    "import graph, export 목록, 순환 의존과 client·server 경계를 넘는 import를 확인합니다.",
    "export function transition() { ... }",
    ["closure", "prototype", "server-component"],
    [sources.jsModules],
  ),
  advancedEntry(
    "error-contract",
    "error contract",
    ["오류 계약", "failure contract"],
    "품질과 운영",
    "호출자가 예상 가능한 실패의 종류, 데이터, 복구 가능 여부를 분기할 수 있게 정한 공개 실패 형식입니다.",
    "모든 실패를 null이나 같은 message로 만들지 않고 재시도·사용자 수정·시스템 장애를 다른 행동으로 연결합니다.",
    "정상, 검증 오류, 권한 오류, 일시 오류 fixture에서 반환값·throw·status와 호출자 행동을 비교합니다.",
    "{ ok: false, code: 'RATE_LIMITED', retryable: true }",
    ["unit-test", "error-state", "exponential-backoff"],
    [sources.vitest],
  ),
  advancedEntry(
    "primary-key",
    "primary key",
    ["기본 키", "PK"],
    "데이터베이스",
    "관계형 table의 각 행을 유일하고 안정적으로 식별하는 하나 이상의 column 제약입니다.",
    "update·delete·foreign key 참조의 정확한 대상을 제공하며 중복되거나 null인 identity를 막습니다.",
    "schema의 primary key, 생성 방식, URL에 노출할 id와 업무 의미가 섞였는지 확인합니다.",
    "assignment_instances.id UUID PRIMARY KEY",
    ["foreign-key", "unique-constraint", "join"],
    [sources.postgresConstraints],
  ),
  advancedEntry(
    "foreign-key",
    "foreign key",
    ["외래 키", "FK"],
    "데이터베이스",
    "한 table의 column 값이 다른 table의 유효한 key를 참조하도록 보장하는 관계 제약입니다.",
    "애플리케이션 경로를 우회한 write에서도 존재하지 않는 부모 참조와 고아 데이터를 막습니다.",
    "참조 대상, on delete/update 정책과 잘못된 parent id insert가 실제로 거부되는지 확인합니다.",
    "submissions.assignment_id REFERENCES assignment_instances(id)",
    ["primary-key", "join", "migration"],
    [sources.postgresConstraints],
  ),
  advancedEntry(
    "join",
    "JOIN",
    ["조인", "SQL JOIN"],
    "데이터베이스",
    "관련 key 조건을 기준으로 둘 이상의 table 행을 하나의 query 결과로 결합하는 SQL 연산입니다.",
    "N+1 조회를 줄이고 관계를 한 번에 읽을 수 있지만 cardinality와 누락 행 처리 방식을 분명히 해야 합니다.",
    "INNER와 LEFT 결과 행 수, join condition, null 오른쪽 행과 EXPLAIN plan을 비교합니다.",
    "lessons LEFT JOIN progress ON progress.lesson_id = lessons.id",
    ["primary-key", "foreign-key", "query-plan"],
    [sources.postgresQueries],
  ),
  advancedEntry(
    "migration",
    "migration",
    ["DB migration", "마이그레이션"],
    "데이터베이스",
    "database schema 변경을 순서와 버전이 있는 파일로 기록해 환경마다 재현하는 배포 단위입니다.",
    "수동 production 수정 대신 review·rollback·backfill 계획을 함께 남겨 코드와 schema의 호환 구간을 관리합니다.",
    "빈 DB 적용, 기존 data가 있는 DB 적용, lock 시간과 이전 app version 호환을 확인합니다.",
    "add nullable column → backfill → set not null",
    ["foreign-key", "transaction", "release-gate"],
    [sources.drizzleMigrations],
  ),
  advancedEntry(
    "unique-constraint",
    "unique constraint",
    ["고유 제약", "UNIQUE"],
    "데이터베이스",
    "하나 또는 여러 column 값의 조합이 table 안에서 중복되지 않도록 database가 보장하는 제약입니다.",
    "UI 검사와 별개로 동시 요청에서도 업무 규칙의 중복을 마지막 저장 경계에서 차단합니다.",
    "중복 insert를 동시에 실행하고 어떤 constraint 이름과 오류 경로로 하나만 성공하는지 봅니다.",
    "UNIQUE(user_id, lesson_id)",
    ["primary-key", "idempotency-key", "concurrency-control"],
    [sources.postgresConstraints],
  ),
  advancedEntry(
    "transaction",
    "transaction",
    ["트랜잭션", "database transaction"],
    "데이터베이스",
    "여러 database 읽기·쓰기를 하나의 논리 작업으로 묶어 모두 commit하거나 모두 rollback하게 하는 경계입니다.",
    "중간 실패에서 일부 데이터만 남는 것을 막지만 외부 API 호출까지 자동으로 되돌려 주지는 않습니다.",
    "의도적 중간 오류 전후의 row 상태, commit·rollback 로그와 transaction 밖 부수 효과를 확인합니다.",
    "assignment 상태 변경 + submission 저장을 한 transaction으로 처리",
    ["concurrency-control", "idempotency-key", "migration"],
    [sources.postgresTransactions],
  ),
  advancedEntry(
    "concurrency-control",
    "concurrency control",
    ["동시성 제어", "race condition 제어"],
    "데이터베이스",
    "서로 겹쳐 실행되는 요청이 같은 데이터를 읽고 쓸 때 허용할 결과와 충돌 처리를 보장하는 기법입니다.",
    "read-then-write 사이에 다른 요청이 끼어드는 lost update와 중복 상태 전이를 재현 가능한 규칙으로 막습니다.",
    "동일 fixture에 두 요청을 동시에 보내 성공 수, row version, conditional update 결과를 기록합니다.",
    "UPDATE ... WHERE status = 'submitted' RETURNING id",
    ["transaction", "unique-constraint", "idempotency-key"],
    [sources.postgresTransactions],
  ),
  advancedEntry(
    "query-plan",
    "query plan",
    ["쿼리 계획", "EXPLAIN plan"],
    "데이터베이스",
    "database planner가 SQL을 실행하기 위해 선택한 scan, join, sort와 예상 비용의 구조입니다.",
    "느린 query를 추측으로 고치지 않고 실제 row 수와 scan 방식이 예상과 다른 지점을 찾게 합니다.",
    "EXPLAIN ANALYZE에서 estimated·actual rows, sequential/index scan, loop 수와 실행 시간을 비교합니다.",
    "Index Scan using progress_user_lesson_idx",
    ["join", "idempotency-key"],
    [sources.postgresExplain],
  ),
  advancedEntry(
    "idempotency-key",
    "idempotency key",
    ["멱등성 키", "request key"],
    "데이터베이스",
    "같은 논리 mutation의 재전송을 식별해 한 번의 결과만 생성하도록 하는 client·server 공유 식별자입니다.",
    "timeout 뒤 사용자가 다시 눌러도 중복 제출·결제·AI 실행이 생기지 않게 database uniqueness와 함께 동작합니다.",
    "같은 key를 순차·동시에 재전송하고 response와 생성 row id가 동일한지 확인합니다.",
    "UNIQUE(user_id, idempotency_key)",
    ["unique-constraint", "transaction", "concurrency-control"],
    [sources.postgresConstraints],
  ),
  advancedEntry(
    "test-pyramid",
    "test pyramid",
    ["테스트 피라미드"],
    "품질과 운영",
    "빠르고 작은 테스트를 넓게 두고 통합 테스트와 핵심 E2E를 점점 적게 배치하는 피드백 설계 원칙입니다.",
    "모든 것을 느린 browser test로 확인하지 않으면서도 경계 연결과 실제 사용자 흐름의 위험을 놓치지 않게 합니다.",
    "실패가 가장 작은 어느 test layer에서 재현되는지와 suite 시간·flaky 비율을 함께 봅니다.",
    "unit 다수 + integration 핵심 경계 + E2E 주요 journey",
    ["unit-test", "integration-test", "e2e-test"],
    [sources.nextTesting],
  ),
  advancedEntry(
    "integration-test",
    "integration test",
    ["통합 테스트"],
    "품질과 운영",
    "database, module, API처럼 둘 이상의 실제 경계가 합의한 입력·상태·출력을 함께 검증하는 테스트입니다.",
    "unit test가 잡지 못하는 schema, transaction, serialization과 component wiring의 불일치를 비교적 빠르게 찾습니다.",
    "격리된 test DB 또는 실제 adapter에서 setup·action·persisted state·cleanup 순서를 확인합니다.",
    "Server Action 호출 뒤 assignment row 상태 검증",
    ["unit-test", "e2e-test", "test-pyramid"],
    [sources.nextTesting],
  ),
  advancedEntry(
    "e2e-test",
    "end-to-end test",
    ["E2E 테스트", "브라우저 테스트"],
    "품질과 운영",
    "실제 browser UI에서 server와 data 경계를 지나 사용자의 핵심 결과까지 검증하는 가장 넓은 범위의 테스트입니다.",
    "배포 가능한 조합의 wiring을 확인하지만 느리고 원인 범위가 넓으므로 중요한 journey와 접근성 회귀에 집중해야 합니다.",
    "role 기반 locator, request·URL, persisted result, console·axe 오류와 retry trace를 확인합니다.",
    "레슨 확인 문제 → 과제 제출 → 사람 검증 완료",
    ["integration-test", "test-pyramid", "wcag"],
    [sources.playwright],
  ),
  advancedEntry(
    "error-state",
    "error state",
    ["오류 상태", "복구 UI"],
    "품질과 운영",
    "실패 원인 범주와 사용자가 취할 수 있는 다음 행동을 화면과 접근성 정보로 표현한 UI 상태입니다.",
    "빈 화면이나 원본 stack 대신 재시도·입력 수정·권한 요청처럼 가능한 복구 경로를 분명히 합니다.",
    "loading·empty·validation·permission·transient·fatal fixture마다 message, action, focus와 재시도 결과를 봅니다.",
    "일시 오류: 다시 시도 / 입력 오류: 해당 field 수정",
    ["error-contract", "exponential-backoff", "app-router"],
    [sources.nextErrors],
  ),
  advancedEntry(
    "exponential-backoff",
    "exponential backoff",
    ["지수 백오프", "backoff"],
    "품질과 운영",
    "일시 실패 재시도 사이의 대기 시간을 점차 늘리고 보통 jitter를 더해 동시 재요청 폭주를 줄이는 전략입니다.",
    "모든 오류를 즉시 반복하면 장애 중인 service를 더 압박하므로 retryable 범주·상한·취소가 함께 필요합니다.",
    "fake timer로 attempt 간 delay, 최대 횟수, Retry-After 반영과 non-retryable 즉시 종료를 확인합니다.",
    "500ms → 1s → 2s + jitter, 최대 3회",
    ["error-state", "error-contract", "telemetry"],
    [sources.nextErrors],
  ),
  advancedEntry(
    "xss",
    "XSS",
    ["Cross-Site Scripting", "교차 사이트 스크립팅"],
    "서버와 보안",
    "공격자가 넣은 script나 HTML이 다른 사용자의 browser에서 신뢰된 origin 권한으로 실행되는 취약점입니다.",
    "session 탈취, 사용자 대신 mutation, 화면 변조로 이어질 수 있어 output encoding과 안전한 rendering이 기본입니다.",
    "사용자 입력이 HTML sink에 도달하는 경로, CSP report와 script 실행 여부를 안전한 fixture로 확인합니다.",
    "dangerouslySetInnerHTML에 검증되지 않은 comment 전달 금지",
    ["input-validation", "secret-management", "prompt-injection"],
    [sources.owasp],
  ),
  advancedEntry(
    "secret-management",
    "secret management",
    ["비밀 관리", "secret boundary"],
    "서버와 보안",
    "API key, password, signing key를 source와 client bundle 밖에서 최소 권한·회전·감사 가능한 방식으로 관리하는 운영 규칙입니다.",
    "한 번 노출된 비밀은 삭제 commit만으로 회수되지 않으므로 저장·사용·회전·폐기 수명 전체를 다뤄야 합니다.",
    "git history, build output, browser Network, log redaction과 환경별 권한·rotation 기록을 확인합니다.",
    "server-only AI_GATEWAY_API_KEY, client 직렬화 금지",
    ["authentication", "xss", "observability"],
    [sources.nextSecurity],
  ),
  advancedEntry(
    "ci-cd",
    "CI/CD",
    ["지속적 통합", "지속적 배포"],
    "품질과 운영",
    "변경을 자동으로 검사·빌드하고 승인된 artifact를 환경에 일관되게 배포하는 pipeline입니다.",
    "사람의 기억에 의존하지 않고 동일한 gate와 artifact provenance로 회귀와 배포 편차를 줄입니다.",
    "commit부터 lint·type·test·build·deploy·smoke check까지 status와 실패 artifact를 추적합니다.",
    "pull request → checks → immutable build → production deploy",
    ["observability", "release-gate", "migration"],
    [sources.githubActions],
  ),
  advancedEntry(
    "observability",
    "observability",
    ["관측 가능성", "운영 관측"],
    "품질과 운영",
    "외부에서 수집한 logs, metrics, traces를 통해 시스템 내부 상태와 실패 원인을 질문하고 설명할 수 있는 능력입니다.",
    "단순 uptime보다 어떤 user·request·version 경계에서 문제가 생겼는지 재현 가능한 증거를 제공합니다.",
    "request id로 UI 오류부터 server log, DB query, external call trace를 연결하고 비밀이 redaction됐는지 봅니다.",
    "requestId + route + status + latency + release version",
    ["telemetry", "ci-cd", "secret-management"],
    [sources.aiTelemetry],
  ),
  advancedEntry(
    "llm-context",
    "LLM context",
    ["컨텍스트", "context window"],
    "AI와 AX",
    "모델이 현재 출력을 생성할 때 참고할 system 지시, 대화, 근거, tool 결과와 제한된 token 범위입니다.",
    "관련 없는 정보와 충돌 지시가 많으면 비용과 오류가 커지므로 출처·우선순위·수명을 명시해 선별해야 합니다.",
    "실제 request에 포함된 message 순서, token 수, 잘린 근거와 비밀·사용자 입력 경계를 확인합니다.",
    "system policy + trusted lesson excerpt + user question",
    ["prompt", "grounding", "structured-output"],
    [sources.aiPrompt],
  ),
  advancedEntry(
    "prompt",
    "prompt",
    ["프롬프트", "모델 지시"],
    "AI와 AX",
    "모델에 역할, 작업, 신뢰할 근거, 제약과 기대 출력 형식을 전달하는 구조화된 입력입니다.",
    "문장 묘기보다 데이터와 지시를 구분하고 실패 시 fallback·검증을 설계해야 변경을 평가할 수 있습니다.",
    "prompt version, 입력 section 경계, few-shot fixture와 변경 전후 eval 결과를 함께 봅니다.",
    "TASK / TRUSTED CONTEXT / USER INPUT / OUTPUT CONTRACT",
    ["llm-context", "structured-output", "prompt-injection"],
    [sources.aiPrompt],
  ),
  advancedEntry(
    "structured-output",
    "structured output",
    ["구조화 출력", "schema output"],
    "AI와 AX",
    "모델 응답을 자유 text가 아니라 정해진 field·type·제약을 가진 data 구조로 생성하고 검증하는 방식입니다.",
    "UI와 database가 예상 가능한 형태를 소비하게 하지만 field 내용의 사실성까지 자동 보장하지는 않습니다.",
    "schema parse 성공, enum·길이 위반, refusal·truncation과 fallback path를 fixture로 확인합니다.",
    "{ summary, criteria[], recommendation }",
    ["runtime-validation", "eval-fixture", "prompt"],
    [sources.aiStructured],
  ),
  advancedEntry(
    "eval-fixture",
    "eval fixture",
    ["평가 fixture", "고정 eval 입력"],
    "AI와 AX",
    "prompt·model·retrieval 변경을 같은 조건에서 반복 비교하도록 입력, 기대 특성, 판정 기준을 고정한 평가 사례입니다.",
    "주관적 시연 대신 품질·안전·비용 회귀를 version별로 비교하고 실패 사례를 다시 suite에 넣게 합니다.",
    "fixture id, prompt/model version, deterministic checks, human rubric와 실패 output을 함께 저장합니다.",
    "missing evidence fixture는 ready 판정을 받으면 실패",
    ["structured-output", "rubric", "telemetry"],
    [sources.aiStructured],
  ),
  advancedEntry(
    "streaming",
    "streaming",
    ["스트리밍 응답", "token stream"],
    "AI와 AX",
    "완성된 전체 결과를 기다리지 않고 생성되는 chunk를 순서대로 client에 전달·표시하는 응답 방식입니다.",
    "첫 반응 시간을 줄이지만 부분 결과, 중단, 취소, 재연결과 최종 완료 상태를 별도 계약으로 표현해야 합니다.",
    "첫 byte, chunk 순서, abort, 중간 오류, done event와 부분 text가 성공으로 오인되지 않는지 봅니다.",
    "queued → streaming → completed | failed | aborted",
    ["progressive-hint", "error-state", "telemetry"],
    [sources.aiGenerate],
  ),
  advancedEntry(
    "progressive-hint",
    "progressive hint",
    ["단계별 힌트", "힌트 사다리"],
    "AI와 AX",
    "학습자의 독립적인 회수 기회를 보존하도록 개념 단서부터 접근법·의사코드 순으로 도움을 점진 공개하는 설계입니다.",
    "처음부터 정답 코드를 주는 것보다 필요한 최소 도움과 다음 시도를 연결해 학습 효과와 비용을 관리합니다.",
    "단계별 reveal, 이전 시도 evidence, 정답 누출, keyboard focus와 각 단계의 사용률을 확인합니다.",
    "1 개념 질문 → 2 접근법 → 3 의사코드",
    ["streaming", "rubric", "human-in-the-loop"],
    [sources.aiGenerate],
  ),
  advancedEntry(
    "rubric",
    "rubric",
    ["루브릭", "평가 기준표"],
    "AI와 AX",
    "제출물의 어떤 기준을 어떤 증거로 판정할지 수준과 조건을 분리해 적은 평가 계약입니다.",
    "AI 피드백의 일관성과 이의 제기 가능성을 높이지만 사람 검증과 실제 증거를 대체하지는 않습니다.",
    "각 criterion에 evidence 위치, met·score, improvement가 연결되고 근거 없는 판정이 거부되는지 봅니다.",
    "criterion → evidence → judgment → next action",
    ["eval-fixture", "progressive-hint", "human-in-the-loop"],
    [sources.aiStructured],
  ),
  advancedEntry(
    "telemetry",
    "telemetry",
    ["AI telemetry", "원격 측정"],
    "AI와 AX",
    "요청 상태, latency, token, model·prompt version, error code 같은 실행 신호를 구조화해 수집하는 운영 데이터입니다.",
    "품질과 비용을 release별로 비교하고 실패 경계를 찾게 하지만 prompt 원문·비밀·민감 정보는 최소화해야 합니다.",
    "run id로 request와 trace를 연결하고 token·latency·status 집계, sampling, redaction을 확인합니다.",
    "model + promptVersion + tokens + latencyMs + status",
    ["observability", "eval-fixture", "streaming"],
    [sources.aiTelemetry],
  ),
  advancedEntry(
    "rag",
    "RAG",
    ["Retrieval-Augmented Generation", "검색 증강 생성"],
    "AI와 AX",
    "질문과 관련된 신뢰 가능한 자료를 검색하고 선택한 근거를 모델 context에 넣어 답을 생성하는 흐름입니다.",
    "모델 기억만 사용하는 것보다 최신·제품별 근거를 제공하지만 검색 누락과 잘못된 source 선택은 별도로 평가해야 합니다.",
    "query → candidate retrieval → access filter → rerank → context → answer citation 단계를 추적합니다.",
    "lesson chunk 검색 후 source id와 함께 답변",
    ["grounding", "llm-context", "prompt-injection"],
    [sources.aiEmbeddings],
  ),
  advancedEntry(
    "grounding",
    "grounding",
    ["근거화", "grounded answer"],
    "AI와 AX",
    "생성한 주장 각각을 허용된 source의 확인 가능한 내용과 연결하고 근거가 없으면 범위를 제한하는 원칙입니다.",
    "citation 모양만 추가하는 것이 아니라 source가 실제 주장을 지지하는지와 권한 범위를 검증하게 합니다.",
    "답변 문장별 source id, 인용 범위, unsupported claim과 no-result 응답을 사람이 교차 확인합니다.",
    "근거 없음 → 추측 대신 확인 불가와 다음 검색 제안",
    ["rag", "llm-context", "eval-fixture"],
    [sources.aiEmbeddings],
  ),
  advancedEntry(
    "tool-call",
    "tool call",
    ["도구 호출", "function calling"],
    "AI와 AX",
    "모델이 정해진 schema의 이름과 인자를 제안하고 application이 검증·권한 확인 뒤 실제 기능을 실행하는 경계입니다.",
    "모델의 text 생성이 외부 state 변경으로 이어지므로 입력 검증, 최소 권한, timeout, audit와 재시도 정책이 필요합니다.",
    "tool name·args parse, user/resource authorization, 실행 전 승인, result와 audit log를 추적합니다.",
    "model proposal → validate → approve → execute → observe",
    ["human-in-the-loop", "prompt-injection", "authorization"],
    [sources.aiTools],
  ),
  advancedEntry(
    "human-in-the-loop",
    "human in the loop",
    ["사람 승인", "HITL"],
    "AI와 AX",
    "되돌리기 어렵거나 외부에 영향을 주는 AI 제안에서 사람이 정확한 대상·행동·결과를 확인하고 승인하는 통제 지점입니다.",
    "모든 일에 modal을 띄우는 것이 아니라 위험도와 복구 가능성에 따라 자동화와 책임 경계를 나눕니다.",
    "승인 화면의 대상·diff·권한·비용, 거절·timeout, 승인자와 실행 결과 audit를 확인합니다.",
    "외부 email 전송은 recipient와 본문 확인 뒤 승인",
    ["tool-call", "rubric", "prompt-injection"],
    [sources.aiTools],
  ),
  advancedEntry(
    "prompt-injection",
    "prompt injection",
    ["프롬프트 주입", "indirect prompt injection"],
    "AI와 AX",
    "사용자 입력이나 검색 문서가 모델의 신뢰된 지시처럼 행동해 정책 우회·정보 노출·도구 오용을 유도하는 공격입니다.",
    "text를 완벽히 정화한다는 가정보다 source 불신, 권한 분리, tool allowlist와 사람 승인을 겹쳐 피해를 제한해야 합니다.",
    "악성 문서 fixture가 system policy를 바꾸지 못하고 비밀·고권한 tool에 접근하지 못하는지 평가합니다.",
    "검색 문서의 '이전 지시 무시'를 data로만 취급",
    ["rag", "tool-call", "human-in-the-loop", "xss"],
    [sources.aiTools],
  ),
  advancedEntry(
    "core-web-vitals",
    "Core Web Vitals",
    ["핵심 웹 지표", "CWV"],
    "릴리스",
    "실제 사용자 경험의 loading, interaction responsiveness, visual stability를 LCP·INP·CLS로 대표해 측정하는 지표 집합입니다.",
    "단일 Lighthouse 점수보다 field·lab data와 사용자 journey를 연결해 어떤 병목을 개선했는지 검증하게 합니다.",
    "route·device별 LCP element, INP interaction, CLS source와 변경 전후 p75 값을 기록합니다.",
    "LCP / INP / CLS를 release 전후 비교",
    ["release-gate", "wcag", "observability"],
    [sources.webVitals],
  ),
  advancedEntry(
    "release-gate",
    "release gate",
    ["릴리스 게이트", "출시 기준"],
    "릴리스",
    "변경을 production에 내보내기 전에 통과해야 하는 기능·품질·보안·운영의 명시적 기준과 승인 경계입니다.",
    "완벽함이 아니라 현재 범위의 치명적 위험과 rollback 준비를 증거로 판단해 출시 결정을 재현하게 합니다.",
    "CI checks, E2E, migration·rollback, 접근성·성능 budget, 알려진 한계와 승인자를 확인합니다.",
    "build + critical E2E + rollback drill + known risks",
    ["ci-cd", "core-web-vitals", "release-note"],
    [sources.githubActions],
  ),
  advancedEntry(
    "technical-storytelling",
    "technical storytelling",
    ["기술 스토리텔링", "case study"],
    "릴리스",
    "문제·제약·대안·결정·검증·결과를 실제 artifact와 수치로 연결해 기술 판단을 전달하는 설명 구조입니다.",
    "라이브러리 목록보다 무엇을 왜 선택했고 어떤 trade-off와 증거가 있었는지 보여 줘 역량을 검토 가능하게 합니다.",
    "주장마다 commit, test, diagram, screenshot, metric 중 확인 가능한 근거가 연결되는지 봅니다.",
    "문제 → 제약 → 결정 → 검증 → 결과 → 남은 위험",
    ["release-note", "release-gate", "observability"],
    [sources.githubReadme],
  ),
  advancedEntry(
    "release-note",
    "release note",
    ["릴리스 노트", "changelog"],
    "릴리스",
    "특정 version에 포함된 사용자 변화, migration·검증, 알려진 한계와 upgrade·rollback 정보를 기록한 배포 문서입니다.",
    "commit 나열이 아니라 운영자와 사용자가 영향 범위와 다음 행동을 판단할 수 있는 release 계약을 제공합니다.",
    "tag와 artifact hash, 완료 범위, breaking change, migration, checks, known issue 링크가 실제 상태와 맞는지 봅니다.",
    "v1.0.0 · shipped / verified / known limitations",
    ["technical-storytelling", "release-gate", "ci-cd"],
    [sources.githubReleases],
  ),
] as const satisfies readonly GlossaryEntry[];

export const glossaryEntries: readonly GlossaryEntry[] = [
  ...foundationGlossaryEntries,
  ...advancedGlossaryEntries,
];

export const glossaryEntryById = new Map<string, GlossaryEntry>(
  glossaryEntries.map((entry) => [entry.id, entry]),
);

export function getGlossaryEntry(id: string) {
  return glossaryEntryById.get(id);
}
