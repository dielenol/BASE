import type { ReactNode } from "react";
import "./style.css";

export const metadata = { title: "Frontend 코드 읽기 실습" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
