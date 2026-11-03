/** Reading surfaces keep the global shortcuts in the header, clear of content. */
export function usesHeaderActions(pathname: string) {
  return pathname === "/games/workspaces/arknights"
    || pathname === "/learning/languages"
    || pathname.startsWith("/learning/languages/");
}
