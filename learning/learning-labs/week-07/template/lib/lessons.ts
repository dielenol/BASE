const loaders = {
  http: () => import("../content/http.mdx"),
};
export async function getLesson(slug: string) {
  if (!Object.hasOwn(loaders, slug)) return null;
  const lessonModule = await loaders[slug as keyof typeof loaders]();
  return { id: slug, title: "HTTP 요청", Content: lessonModule.default };
}
