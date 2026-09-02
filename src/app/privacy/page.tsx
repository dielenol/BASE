import type { Metadata } from "next";

import { PublicDocument } from "@/components/public-site-shell";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "Life OS의 Google 사용자 데이터 및 개인정보 처리 방식",
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <PublicDocument
      eyebrow="Privacy"
      title="개인정보처리방침"
      summary="Life OS가 Google 계정 및 Calendar 데이터를 어떤 목적으로 사용하고 보호하는지 설명합니다."
      effectiveDate="2026년 9월 2일"
    >
      <section>
        <h2>1. 처리하는 정보</h2>
        <ul className="mt-4">
          <li>Google 계정의 식별자, 이메일 주소, 표시 이름, 프로필 이미지</li>
          <li>사용자가 접근 권한을 가진 Google Calendar 목록과 선택 상태</li>
          <li>동기화한 일정의 제목, 설명, 장소, 시작·종료 시각, 참석자, 회의 링크 및 동기화 상태</li>
          <li>Google Calendar 연동을 유지하기 위한 OAuth 액세스 토큰과 갱신 토큰</li>
        </ul>
      </section>

      <section>
        <h2>2. 이용 목적</h2>
        <ul className="mt-4">
          <li>Google 로그인과 허용된 계정 확인</li>
          <li>사용자가 선택한 캘린더와 일정을 Life OS에 표시하고 동기화</li>
          <li>사용자가 요청한 일정 및 시간 블록의 생성, 수정, 삭제를 Google Calendar에 반영</li>
          <li>동기화 실패 복구, 서비스 보안 유지 및 장애 대응</li>
        </ul>
      </section>

      <section>
        <h2>3. Google 사용자 데이터 사용</h2>
        <p className="mt-4">
          Google API에서 받은 정보는 위 기능을 제공하는 목적으로만 사용합니다. 광고에 사용하거나 판매하지 않으며,
          서비스 운영에 꼭 필요한 호스팅·데이터베이스 처리자를 제외한 제3자에게 제공하지 않습니다.
        </p>
        <p className="mt-3">
          Life OS의 Google 사용자 데이터 사용 및 다른 앱으로의 전송은 Google API Services User Data Policy와
          Limited Use 요구사항을 준수합니다. 자세한 기준은{
          " "
          }<a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>에서 확인할 수 있습니다.
        </p>
      </section>

      <section>
        <h2>4. 보관과 보호</h2>
        <p className="mt-4">
          OAuth 토큰은 서버에서 암호화해 저장하고 전송 구간에는 HTTPS를 사용합니다. 일정 데이터와 계정 정보는
          서비스 기능 제공 및 동기화 복구에 필요한 기간 동안 보관합니다. 운영 로그에는 일정 제목, 설명, 금액 또는 메모의 본문을 기록하지 않습니다.
        </p>
      </section>

      <section>
        <h2>5. 권한 철회와 삭제 요청</h2>
        <p className="mt-4">
          사용자는 Google 계정의 보안 설정에서 언제든지 Life OS의 접근 권한을 철회할 수 있습니다. Life OS에 저장된
          계정 및 캘린더 데이터 삭제는 OAuth 동의 화면에 표시된 사용자 지원 이메일로 요청할 수 있으며, 요청자 확인 후 처리합니다.
        </p>
      </section>

      <section>
        <h2>6. 방침 변경</h2>
        <p className="mt-4">
          처리 목적이나 범위가 달라지면 이 페이지의 시행일과 내용을 갱신합니다. 중요한 변경은 서비스 안에서 추가로 안내할 수 있습니다.
        </p>
      </section>
    </PublicDocument>
  );
}
