import { useEffect, useRef, useState } from "react";

import { ui } from "../uiStyles";
import { observeThumbnail } from "../utils/thumbnailVisibility";
import { ImageThumb } from "./ImageThumb";

export function HistoryThumbnail({ alt, imagePath }: { alt: string; imagePath: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (slot.current) return observeThumbnail(slot.current, setVisible);
  }, []);

  return (
    <span className={ui.itemThumbnailSlot} ref={slot}>
      {visible && (
        <ImageThumb key={imagePath} alt={alt} className={ui.itemThumbnail} imagePath={imagePath} />
      )}
    </span>
  );
}
