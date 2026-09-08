import Link from "next/link";
export default function Home() {
  return (
    <main>
      <h1>Week 6~10 연습 앱</h1>
      <p>이 앱의 데이터는 별도 연습 DB에 저장합니다.</p>
      <ul>
        <li>
          <Link href="/dashboard">컴포넌트 조합 대시보드</Link>
        </li>
        <li>
          <Link href="/learn/http">정상 HTTP 레슨</Link>
        </li>
        <li>
          <Link href="/learn/http?scenario=slow" prefetch={false}>
            느린 조회 관찰
          </Link>
        </li>
        <li>
          <Link href="/learn/missing" prefetch={false}>
            없는 레슨
          </Link>
        </li>
        <li>
          <Link href="/learn/http?scenario=db-error" prefetch={false}>
            DB 오류 관찰
          </Link>
        </li>
      </ul>
    </main>
  );
}
