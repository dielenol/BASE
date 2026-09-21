"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCatalogService } from "../lib/catalog-service";
import { SearchController } from "../lib/search-controller";

export function CatalogSearch() {
  const [{ controller, service }] = useState(() => {
    const service = createCatalogService();
    return { service, controller: new SearchController(service.search) };
  });
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  useEffect(() => {
    void controller.search("");
    return () => controller.cancel();
  }, [controller]);

  const status = state.status === "loading"
    ? "조회 중"
    : state.status === "error"
      ? "조회 실패"
      : state.status === "ready"
        ? state.items.length > 0 ? `${state.items.length}개 결과` : "검색 결과 없음"
        : "검색 준비";

  return (
    <section aria-label="학습 카탈로그">
      <Label htmlFor="catalog-query">수업 검색</Label>
      <Input
        id="catalog-query"
        type="search"
        value={state.query}
        onChange={(event) => { void controller.search(event.target.value); }}
        aria-describedby="search-help"
      />
      <p id="search-help">제목을 입력하세요. 모든 자료는 연습용 가상 데이터입니다.</p>
      <p role="status" aria-live="polite">{status}</p>
      {state.status === "error" && (
        <div>
          <p role="alert">{state.error}</p>
          <Button onClick={() => { void controller.retry(); }}>다시 시도</Button>
        </div>
      )}
      <ul aria-label="검색 결과" aria-busy={state.status === "loading"}>
        {state.items.map((item) => (
          <li key={item.id}>
            <strong>{item.title}</strong><span>{item.minutes}분</span>
          </li>
        ))}
      </ul>
      <aside aria-label="연습 시나리오">
        <p>빠르게 R → React를 입력하면 보고된 문제를 관찰할 수 있습니다.</p>
        <Button
          variant="outline"
          disabled={state.status === "loading"}
          onClick={() => {
            service.failNextRequest();
            void controller.retry();
          }}
        >현재 검색 1회 실패</Button>
      </aside>
    </section>
  );
}
