import Link from "next/link";
import { ClerkProvider, Show, SignInButton, UserButton } from "@clerk/nextjs";
import type { ReactNode } from "react";
import "./style.css";
export default function Layout({ children }: { children: ReactNode }) {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    process.env.CLERK_SECRET_KEY,
  );
  return (
    <html lang="ko">
      <body>
        {configured ? (
          <ClerkProvider>
            <nav>
              <Link href="/">연습 목록</Link>
              <Show when="signed-out">
                <SignInButton />
              </Show>
              <Show when="signed-in">
                <UserButton />
              </Show>
            </nav>
            {children}
          </ClerkProvider>
        ) : (
          <main>
            <h1>인증 설정 필요</h1>
            <p>
              Week 8 교재의 Clerk 개발 앱 설정을 연습 폴더의 .env.local에
              입력하고 서버를 다시 켜세요. 키 내용을 화면이나 기록에 붙이지
              않습니다.
            </p>
          </main>
        )}
      </body>
    </html>
  );
}
