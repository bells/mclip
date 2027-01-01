// 文本详情的度量与渲染保护：字符数、行数、UTF-8 字节，以及超大文本的开头片段。
// 本模块不依赖其它模块，保持可在不启动 Tauri 的情况下直接测试。

// 正文 UTF-8 大小超过该值时，详情只渲染开头片段。阈值只保护渲染，与采集上限无关，
// 因此对采集上限引入之前已经存在的大文本记录同样生效。
export const LARGE_TEXT_DETAIL_RENDER_BYTES = 64 * 1024;

const HIGH_SURROGATE_MIN = 0xd800;
const HIGH_SURROGATE_MAX = 0xdbff;
const LOW_SURROGATE_MIN = 0xdc00;
const LOW_SURROGATE_MAX = 0xdfff;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;

export type TextStats = {
  bytes: number;
  codePoints: number;
  lines: number;
};

function isLowSurrogate(unit: number): boolean {
  return unit >= LOW_SURROGATE_MIN && unit <= LOW_SURROGATE_MAX;
}

function utf8BytesOfCodePoint(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

// 字符数按 Unicode code point 计，代理对算一个字符；字节数按 UTF-8 计。
// 行数采用编辑器语义：换行符数量，加上「文本非空且不以换行符结尾」时的 1；
// `\n`、`\r\n`、`\r` 都是一个换行符，空串为 0 行。`\r\n` 的两个单元仍各算一个字符。
export function getTextStats(text: string): TextStats {
  let bytes = 0;
  let codePoints = 0;
  let lines = 0;
  let previousUnit = NaN;

  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    const nextUnit = text.charCodeAt(index + 1);
    codePoints += 1;

    if (unit < 0x80) {
      bytes += 1;
    } else if (unit < 0x800) {
      bytes += 2;
    } else if (
      unit >= HIGH_SURROGATE_MIN &&
      unit <= HIGH_SURROGATE_MAX &&
      isLowSurrogate(nextUnit)
    ) {
      // 低位代理不是独立的 code point，跳过它。
      bytes += 4;
      index += 1;
    } else {
      // BMP 字符；孤立代理与 TextEncoder 一样按 U+FFFD 计 3 字节。
      bytes += 3;
    }

    if (unit === CARRIAGE_RETURN) {
      lines += 1;
    } else if (unit === LINE_FEED && previousUnit !== CARRIAGE_RETURN) {
      lines += 1;
    }
    previousUnit = unit;
  }

  const lastUnit = text.charCodeAt(text.length - 1);
  if (text.length > 0 && lastUnit !== LINE_FEED && lastUnit !== CARRIAGE_RETURN) {
    lines += 1;
  }

  return { bytes, codePoints, lines };
}

// 与图片 caption 共用同一格式：B / KB / MB。
export function formatByteSize(bytes: number): string {
  if (bytes > 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes > 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

// 按 code point 边界截取不超过 maxBytes 的开头片段，不切开代理对或多字节字符。
// 超过阈值即停止，所以对任意大小的文本都最多只扫描约 maxBytes。
export function takeTextPrefixWithinBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let index = 0;

  for (const character of text) {
    bytes += utf8BytesOfCodePoint(character.codePointAt(0) ?? 0);
    if (bytes > maxBytes) break;
    index += character.length;
  }

  return text.slice(0, index);
}
