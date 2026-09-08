import type { ReactNode } from "react";
import "./style.css";
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <nav>
          <a href="/dashboard">대시보드</a> ·{" "}
          <a href="/learn/http">HTTP 레슨</a>
        </nav>
        {children}
      </body>
    </html>
  );
}
