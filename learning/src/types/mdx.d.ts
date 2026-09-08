declare module "*.mdx" {
  import type { ComponentType } from "react";

  const MDXComponent: ComponentType;
  export const metadata: unknown;
  export const assignment: unknown;
  export const problems: unknown;
  export default MDXComponent;
}
