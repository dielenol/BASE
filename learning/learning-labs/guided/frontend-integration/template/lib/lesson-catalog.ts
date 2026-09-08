import { lessonMetadata } from "./frontend-contract";
const loaders = {
  http: () => import("../content/http.mdx"),
  html: () => import("../content/html.mdx"),
};
export async function getCatalogLesson(slug: string) {
  const metadata = lessonMetadata.find((item) => item.id === slug);
  if (!metadata) return null;
  const { default: Content } = await loaders[metadata.id]();
  return { ...metadata, Content };
}
