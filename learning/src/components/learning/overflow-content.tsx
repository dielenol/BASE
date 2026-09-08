"use client";

import {
  type ComponentPropsWithoutRef,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

function useHorizontalOverflow<T extends HTMLElement>(
  ref: RefObject<T | null>,
) {
  // Server HTML is keyboard reachable. The layout pass removes the tab stop
  // before paint when the rendered content does not actually overflow.
  const [isOverflowing, setIsOverflowing] = useState(true);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      setIsOverflowing(element.scrollWidth > element.clientWidth + 1);
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) {
      observer.observe(element.firstElementChild);
    }

    return () => observer.disconnect();
  }, [ref]);

  return isOverflowing;
}

export function OverflowPre(props: ComponentPropsWithoutRef<"pre">) {
  const ref = useRef<HTMLPreElement>(null);
  const isOverflowing = useHorizontalOverflow(ref);

  return (
    <pre
      {...props}
      ref={ref}
      role={isOverflowing ? "group" : undefined}
      aria-label={isOverflowing ? "가로로 스크롤 가능한 코드" : undefined}
      tabIndex={isOverflowing ? 0 : undefined}
    />
  );
}

export function OverflowTable({
  children,
  ...props
}: ComponentPropsWithoutRef<"table">) {
  const ref = useRef<HTMLDivElement>(null);
  const isOverflowing = useHorizontalOverflow(ref);

  return (
    <div
      ref={ref}
      className="lesson-table-scroll"
      role={isOverflowing ? "group" : undefined}
      aria-label={isOverflowing ? "가로로 스크롤 가능한 표" : undefined}
      tabIndex={isOverflowing ? 0 : undefined}
    >
      <table {...props}>{children}</table>
    </div>
  );
}
