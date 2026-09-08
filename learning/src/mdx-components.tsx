import type { MDXComponents } from "mdx/types";

import {
  ActivityIntro,
  ActivityLegend,
} from "@learning/components/learning/activity-intro";
import { GlossaryTerm } from "@learning/components/learning/glossary-explorer";
import { LessonLab } from "@learning/components/learning/lesson-lab";
import {
  OverflowPre,
  OverflowTable,
} from "@learning/components/learning/overflow-content";
import {
  PracticeChecklist,
  PracticeReveal,
} from "@learning/components/learning/practice-tools";

export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    a: ({ href = "", children, ...props }) => (
      <a
        href={href}
        className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
        target={href.startsWith("http") ? "_blank" : undefined}
        rel={href.startsWith("http") ? "noreferrer" : undefined}
        {...props}
      >
        {children}
      </a>
    ),
    pre: OverflowPre,
    table: OverflowTable,
    ActivityIntro,
    ActivityLegend,
    GlossaryTerm,
    LessonLab,
    PracticeChecklist,
    PracticeReveal,
    ...components,
  };
}
