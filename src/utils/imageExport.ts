import type { ImageSaveErrorCode } from "../types";

const imageSaveErrorCodes: readonly ImageSaveErrorCode[] = [
  "imageSaveUnavailable", "imageSaveBusy", "imageSaveFailed", "imageSourceMissing",
];

function isImageSaveErrorCode(value: unknown): value is ImageSaveErrorCode {
  return typeof value === "string" && (imageSaveErrorCodes as readonly string[]).includes(value);
}

export function parseImageSaveErrorCode(value: unknown): ImageSaveErrorCode | null {
  if (isImageSaveErrorCode(value)) {
    return value;
  }
  if (value instanceof Error) {
    return parseImageSaveErrorCode(value.message);
  }
  if (typeof value === "object" && value !== null && "code" in value) {
    return parseImageSaveErrorCode((value as { code: unknown }).code);
  }
  return null;
}

export type ImageSaveFailureNotice = "imageSaveFailed" | "imageSourceMissing";

// 查看器通知只区分「资源缺失」与「保存失败」。并发拒绝说明对话框已经打开，不是用户可见的失败，
// 返回 null 不提示。
export function getImageSaveFailureNotice(error: unknown): ImageSaveFailureNotice | null {
  const code = parseImageSaveErrorCode(error) ?? "imageSaveFailed";
  if (code === "imageSaveBusy") {
    return null;
  }
  return code === "imageSourceMissing" ? "imageSourceMissing" : "imageSaveFailed";
}
