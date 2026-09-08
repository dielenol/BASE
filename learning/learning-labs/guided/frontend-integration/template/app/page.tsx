import Link from "next/link";
export const metadata = {
  title: "수업 진도 연습",
  description: "React와 Next의 수업 목록·시간 저장 흐름을 연습하는 독립 앱",
};
export default function Home() {
  return (
    <main>
      <h1>수업 진도 연습</h1>
      <p>수업을 읽고 학습 시간을 저장하는 개인 연습 앱입니다.</p>
      <Link href="/dashboard">수업 목록 열기</Link>
    </main>
  );
}
