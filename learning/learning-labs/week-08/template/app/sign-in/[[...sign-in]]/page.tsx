import { SignIn } from "@clerk/nextjs";
export default function SignInPage() {
  return (
    <main>
      <h1>학습 앱 로그인</h1>
      <SignIn
        routing="path"
        path="/sign-in"
        fallbackRedirectUrl="/learn/http"
      />
    </main>
  );
}
