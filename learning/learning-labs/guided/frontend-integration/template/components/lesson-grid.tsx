"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import type { LessonRow } from "../lib/frontend-contract";
export function Card({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="card">
      <h2>{title}</h2>
      {children}
    </li>
  );
}
export default function LessonGrid({ lessons }: { lessons: LessonRow[] }) {
  const [query, setQuery] = useState("");
  const results = lessons.filter((row) =>
    row.title.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section aria-label="수업 목록">
      <label htmlFor="lesson-search">수업 검색</label>
      <input
        id="lesson-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p role="status">
        {results.length ? `${results.length}개 결과` : "검색 결과 없음"}
      </p>
      <ul className="cards">
        {results.map((lesson) => (
          <Card
            key={lesson.id}
            title={<Link href={`/learn/${lesson.id}`}>{lesson.title}</Link>}
          >
            <p data-testid={`progress-${lesson.id}`}>
              {lesson.status} · {lesson.minutes}분
            </p>
          </Card>
        ))}
      </ul>
    </section>
  );
}
