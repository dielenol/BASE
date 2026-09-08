"use client";
export default function ErrorPage({
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <main>
      <h1>목록을 불러오지 못했습니다</h1>
      <button onClick={retry}>같은 요청 다시 시도</button>
      <a href="/dashboard">오류 주입 없이 목록 복구</a>
    </main>
  );
}
