import { useEffect, useState } from "react";

import { getCaptureStatus } from "../services/ipc/commands";
import { listenToCaptureStatus } from "../services/ipc/events";
import type { CaptureStatus } from "../types";

export function useCaptureStatus() {
  const [status, setStatus] = useState<CaptureStatus | null>(null);

  useEffect(() => {
    let disposed = false;
    let hasEvent = false;
    let stopListening: (() => void) | undefined;
    void listenToCaptureStatus((nextStatus) => {
      if (!disposed) {
        hasEvent = true;
        setStatus(nextStatus);
      }
    }).then(async (unsubscribe) => {
      if (disposed) {
        unsubscribe();
        return;
      }
      stopListening = unsubscribe;
      const initialStatus = await getCaptureStatus();
      if (!disposed && !hasEvent) {
        setStatus(initialStatus);
      }
    }).catch(() => {
      if (!disposed) {
        console.error("无法读取剪贴板采集状态");
      }
    });

    return () => {
      disposed = true;
      stopListening?.();
    };
  }, []);

  return status;
}
