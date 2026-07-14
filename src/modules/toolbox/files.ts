export type ToolboxMode = "remove" | "bulk" | "webp" | "convert";

export const TOOLBOX_MAX_FILES = 30;
export const TOOLBOX_MAX_FILE_BYTES = 100 * 1024 * 1024;

const sharedExtensions = new Set(["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"]);
const convertExtensions = new Set([...sharedExtensions, "ico"]);
const imageMimeTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/bmp",
  "image/x-bmp",
  "image/x-ms-bmp",
  "image/tiff",
  "image/x-tiff",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export function validateToolboxFiles(
  files: readonly { name: string; size: number; type?: string }[],
  mode: ToolboxMode,
) {
  if (files.length === 0) return "이미지 파일을 선택해주세요.";
  const maxFiles = mode === "remove" ? 1 : TOOLBOX_MAX_FILES;
  if (files.length > maxFiles) return `한 번에 최대 ${maxFiles}개까지 처리할 수 있습니다.`;
  const extensions = mode === "convert" ? convertExtensions : sharedExtensions;
  for (const file of files) {
    if (file.size <= 0) return `${file.name}: 비어 있는 파일입니다.`;
    if (file.size > TOOLBOX_MAX_FILE_BYTES) return `${file.name}: 100MB를 초과합니다.`;
    const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
    if (!extensions.has(extension) || (file.type && !imageMimeTypes.has(file.type))) {
      return `${file.name}: 지원하지 않는 이미지 형식입니다.`;
    }
  }
  return null;
}

export function toolboxOutputName(
  inputName: string,
  mode: ToolboxMode,
  format: string,
) {
  const stem = inputName.replace(/\.[^.]+$/, "") || "toolbox-result";
  const extension = format === "jpeg" ? "jpg" : format;
  return mode === "remove" || mode === "bulk"
    ? `${stem}-cutout.${extension}`
    : `${stem}.${extension}`;
}

export function contentDispositionFilename(value: string | null, fallback: string) {
  if (!value) return fallback;
  const encoded = value.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return fallback;
    }
  }
  return value.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
}
