"use client";
export default function ErrorPage({
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  return (
    <main>
      <h1>진도를 불러오지 못했습니다</h1>
      <p>학습 기록을 지우지 말고 연결 상태를 확인하세요.</p>
      <button onClick={retry ?? reset}>같은 요청 다시 시도</button>
      <a href="/learn/http">오류 주입 없이 복구</a>
    </main>
  );
}
