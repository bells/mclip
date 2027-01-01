import type { HistoryListItem, TextQuickActionSettings } from "../types";

const GROUP_PREVIEW_BASE_HEIGHT = 48;
const GROUP_PREVIEW_TEXT_ROW_HEIGHT = 28;
const GROUP_PREVIEW_IMAGE_ROW_HEIGHT = 64;
const PREVIEW_HEIGHT_CHANGE_TOLERANCE = 1;
const ITEM_PREVIEW_BASE_HEIGHT = 62;
const ITEM_PREVIEW_META_HEIGHT = 94;
// 文本详情比其它类型多出字符数、行数、大小三行元信息。
const ITEM_PREVIEW_TEXT_STATS_HEIGHT = 65;
const ITEM_PREVIEW_BODY_MIN_HEIGHT = 48;
const ITEM_PREVIEW_BODY_MAX_HEIGHT = 120;
const ITEM_PREVIEW_TEXT_CHARS_PER_LINE = 32;
const ITEM_PREVIEW_TEXT_LINE_HEIGHT = 21;
const ITEM_PREVIEW_CONTENT_ANCHOR_OFFSET = 46;
const GROUP_PREVIEW_ANCHOR_OFFSET = 14;
const PREVIEW_CONNECTOR_EDGE_INSET = 26;

export function getGroupPreviewHeight(items: HistoryListItem[]) {
  return items.reduce(
    (height, item) =>
      height +
      (item.kind === "image"
        ? GROUP_PREVIEW_IMAGE_ROW_HEIGHT
        : GROUP_PREVIEW_TEXT_ROW_HEIGHT),
    GROUP_PREVIEW_BASE_HEIGHT,
  );
}

export function getGroupPreviewNaturalHeight(
  headerHeight: number,
  listScrollHeight: number,
  borderHeight = 0,
) {
  return normalizeMeasuredPreviewHeight(
    headerHeight + listScrollHeight + borderHeight,
  );
}

export function normalizeMeasuredPreviewHeight(height: number) {
  if (!Number.isFinite(height) || height <= 0) {
    return null;
  }

  return Math.ceil(height);
}

export function shouldApplyMeasuredPreviewHeight(
  currentHeight: number | null,
  nextHeight: number,
) {
  return (
    currentHeight === null ||
    Math.abs(currentHeight - nextHeight) > PREVIEW_HEIGHT_CHANGE_TOLERANCE
  );
}

export function getItemPreviewHeight(
  item: HistoryListItem,
  actions: TextQuickActionSettings = { json: true, base64: true, urlComponent: true },
) {
  const bodyHeight = (() => {
    if (item.kind === "image") {
      return ITEM_PREVIEW_BODY_MAX_HEIGHT;
    }

    if (item.kind === "files") {
      return Math.min(
        ITEM_PREVIEW_BODY_MAX_HEIGHT,
        Math.max(ITEM_PREVIEW_BODY_MIN_HEIGHT, item.filePaths.length * 34),
      );
    }

    const lineCount = item.text.split("\n").reduce((total, line) =>
      total + Math.max(1, Math.ceil(line.length / ITEM_PREVIEW_TEXT_CHARS_PER_LINE)), 0);
    return Math.min(
      ITEM_PREVIEW_BODY_MAX_HEIGHT,
      Math.max(ITEM_PREVIEW_BODY_MIN_HEIGHT, lineCount * ITEM_PREVIEW_TEXT_LINE_HEIGHT),
    );
  })();

  const actionRows = item.kind === "text" ? Object.values(actions).filter(Boolean).length : 0;
  const actionsHeight = actionRows ? 30 + actionRows * 34 : 0;
  const statsHeight = item.kind === "text" ? ITEM_PREVIEW_TEXT_STATS_HEIGHT : 0;
  return ITEM_PREVIEW_BASE_HEIGHT + bodyHeight + ITEM_PREVIEW_META_HEIGHT + actionsHeight + statsHeight;
}

export function getItemPreviewNaturalHeight(
  headerHeight: number,
  contentHeight: number,
  footerHeight: number,
  chromeHeight: number,
) {
  return normalizeMeasuredPreviewHeight(
    headerHeight + Math.min(contentHeight, 360) + footerHeight + chromeHeight,
  );
}

export function getItemPreviewAnchorTop(rowTop: number) {
  // Align the detail content region with the hovered history row, not the
  // whole detail panel title.
  return rowTop - ITEM_PREVIEW_CONTENT_ANCHOR_OFFSET;
}

export function getGroupPreviewAnchorTop(rowTop: number) {
  // Leave enough straight edge below the top corner for the group-row tip.
  return rowTop - GROUP_PREVIEW_ANCHOR_OFFSET;
}

export function getVisibleRowCenter(
  row: Pick<DOMRect, "top" | "height">,
  visibleTop: number,
  visibleBottom: number,
) {
  const centerY = row.top + row.height / 2;
  return row.height > 0 && centerY >= visibleTop && centerY < visibleBottom
    ? centerY
    : null;
}

export function getPreviewConnectorY(
  centerY: number | null,
  sourceOffsetY: number,
  previewHeight: number,
) {
  if (centerY === null) return null;
  const y = centerY + sourceOffsetY;
  return y >= PREVIEW_CONNECTOR_EDGE_INSET &&
    y <= previewHeight - PREVIEW_CONNECTOR_EDGE_INSET
    ? y
    : null;
}

export function observePreviewRowCenter(
  row: HTMLElement,
  onChange: (centerY: number | null) => void,
) {
  const scrollRegion = row.closest("[data-preview-source-scroll]");
  let lastCenter: number | null | undefined;
  let frame: number | undefined;

  function measure() {
    frame = undefined;
    const bounds = scrollRegion?.getBoundingClientRect();
    const centerY = row.isConnected
      ? getVisibleRowCenter(
          row.getBoundingClientRect(),
          Math.max(0, bounds?.top ?? 0),
          Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight),
        )
      : null;
    if (centerY !== lastCenter) {
      lastCenter = centerY;
      onChange(centerY);
    }
  }

  const schedule = () => {
    frame ??= window.requestAnimationFrame(measure);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(row);
  if (scrollRegion) observer.observe(scrollRegion);
  document.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule);
  measure();

  return () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
  };
}
