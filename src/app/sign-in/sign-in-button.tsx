"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

import styles from "./landing.module.css";

export function SignInButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      size="lg"
      disabled={pending}
      aria-busy={pending}
      aria-label={pending ? "Google 로그인 중…" : "Google로 로그인"}
      className={styles.signInButton}
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className={styles.submitSpinner} />
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
          <path fill="currentColor" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-1.99 3.01v2.5h3.22c1.88-1.73 2.99-4.28 2.99-7.34ZM12 22c2.7 0 4.96-.9 6.61-2.43l-3.22-2.5c-.89.6-2.03.96-3.39.96-2.6 0-4.8-1.76-5.59-4.12H3.09v2.58A10 10 0 0 0 12 22ZM6.41 13.91A6 6 0 0 1 6.1 12c0-.66.11-1.3.31-1.91V7.51H3.09A10 10 0 0 0 2 12c0 1.61.39 3.14 1.09 4.49l3.32-2.58ZM12 5.97c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.91 5.51l3.32 2.58C7.2 7.73 9.4 5.97 12 5.97Z" />
        </svg>
      )}
      <span role="status">{pending ? "Google 로그인 중…" : "Google로 로그인"}</span>
      {!pending && <ArrowRight aria-hidden="true" className={styles.submitArrow} />}
    </Button>
  );
}
