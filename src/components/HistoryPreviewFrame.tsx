import type { ComponentPropsWithoutRef } from "react";

import type { HistoryPreviewConnector } from "../hooks/useHistoryPreviewConnector";
import { ui } from "../uiStyles";

type HistoryPreviewFrameProps = ComponentPropsWithoutRef<"div"> & {
  connector: HistoryPreviewConnector | null;
};

export function HistoryPreviewFrame({
  children,
  className = "",
  connector,
  ...props
}: HistoryPreviewFrameProps) {
  return (
    <div
      {...props}
      className={`${ui.previewWindow} mclip-preview-frame ${className}`}
      data-connector-edge={connector?.edge}
    >
      {children}
      {connector?.y != null && (
        <span aria-hidden="true" className="mclip-preview-tip" style={{ top: connector.y }} />
      )}
    </div>
  );
}
