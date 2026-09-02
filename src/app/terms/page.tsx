import type { Metadata } from "next";

import { PublicDocument } from "@/components/public-site-shell";

export const metadata: Metadata = {
  title: "서비스 약관",
  description: "Life OS 서비스 이용 조건",
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <PublicDocument
      eyebrow="Terms"
      title="서비스 약관"
      summary="Life OS를 사용할 때 적용되는 기본 조건과 Google Calendar 연동 시 유의사항입니다."
      effectiveDate="2026년 9월 2일"
    >
      <section>
        <h2>1. 서비스의 목적</h2>
        <p className="mt-4">
          Life OS는 할 일, 프로젝트, 일정, 시간 블록, 가계 및 지식 정보를 한곳에서 관리하도록 돕는 개인용 서비스입니다.
          제공 기능과 화면은 운영 과정에서 개선되거나 변경될 수 있습니다.
        </p>
      </section>

      <section>
        <h2>2. 계정과 접근</h2>
        <p className="mt-4">
          사용자는 본인이 관리할 권한이 있는 Google 계정으로만 서비스를 이용해야 합니다. Life OS는 운영자가 허용한 계정의
          접근만 승인하며, 계정과 인증 수단을 안전하게 관리할 책임은 사용자에게 있습니다.
        </p>
      </section>

      <section>
        <h2>3. Google Calendar 연동</h2>
        <p className="mt-4">
          사용자가 Life OS에서 일정이나 시간 블록을 만들고 수정하거나 삭제하면 해당 변경이 Google Calendar에 반영될 수 있습니다.
          중요한 일정은 저장 후 Google Calendar에서도 결과를 확인해야 합니다. Google 서비스 자체의 장애나 정책 변경으로 동기화가 지연될 수 있습니다.
        </p>
      </section>

      <section>
        <h2>4. 허용되지 않는 이용</h2>
        <ul className="mt-4">
          <li>타인의 계정이나 데이터에 권한 없이 접근하는 행위</li>
          <li>서비스의 안정성이나 보안을 해치는 행위</li>
          <li>관련 법령 또는 Google 서비스 약관을 위반하는 행위</li>
        </ul>
      </section>

      <section>
        <h2>5. 서비스 제공과 책임</h2>
        <p className="mt-4">
          서비스는 합리적인 범위에서 안정적으로 제공하도록 관리하지만 중단이나 오류가 전혀 없음을 보장하지는 않습니다.
          사용자는 중요한 정보의 별도 사본을 유지해야 하며, 운영자는 고의 또는 중대한 과실이 없는 한 외부 서비스 장애나
          사용자의 오조작으로 발생한 간접 손해에 책임을 지지 않습니다.
        </p>
      </section>

      <section>
        <h2>6. 이용 종료와 문의</h2>
        <p className="mt-4">
          사용자는 Google 계정의 보안 설정에서 Life OS의 접근 권한을 철회해 연동을 중단할 수 있습니다. 데이터 삭제 또는
          약관 관련 문의는 OAuth 동의 화면에 표시된 사용자 지원 이메일로 요청할 수 있습니다.
        </p>
      </section>
    </PublicDocument>
  );
}
