import { CatalogSearch } from "../components/catalog-search";

export default function Page() {
  return (
    <main>
      <p className="eyebrow">Frontend interview · 개인 연습</p>
      <h1>수업 카탈로그</h1>
      <p>기존 코드를 읽고 검색 오류를 수정하세요.</p>
      <CatalogSearch />
    </main>
  );
}
