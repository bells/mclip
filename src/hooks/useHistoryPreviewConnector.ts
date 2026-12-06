import { useEffect, useState } from "react";

import { reportAuxiliaryListenerReady } from "../services/auxiliaryWindows";
import {
  listenToHistoryPreviewConnectorUpdated,
  type PreviewConnectorFrame,
  type PreviewConnectorUpdate,
} from "../services/ipc/events";
import { getPreviewConnectorY } from "../utils/preview";

export type HistoryPreviewConnector = {
  edge: PreviewConnectorFrame["edge"];
  y: number | null;
};

export function useHistoryPreviewConnector(
  windowLabel: "preview" | "preview-detail",
  interactionId: string | null,
): HistoryPreviewConnector | null {
  const [frame, setFrame] = useState<PreviewConnectorFrame | null>(null);
  const [row, setRow] = useState<Extract<PreviewConnectorUpdate, { kind: "row" }> | null>(null);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void listenToHistoryPreviewConnectorUpdated(windowLabel, (update) => {
      if (disposed) return;
      if (update.kind === "frame") setFrame(update.frame);
      else setRow(update);
    }).then((unsubscribe) => {
      if (disposed) unsubscribe();
      else {
        unlisten = unsubscribe;
        reportAuxiliaryListenerReady("connectorUpdated");
      }
    }).catch(() => {
      console.error("监听预览尖角位置失败");
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [windowLabel]);

  if (!frame) return null;
  return {
    edge: frame.edge,
    y: getPreviewConnectorY(
      row?.interactionId === interactionId ? row.centerY : null,
      frame.sourceOffsetY,
      frame.height,
    ),
  };
}
