// Each WebView shares a single observer across all rows. Keep observing after
// first paint so scrolling away also releases the decoded image and data URL.
const listeners = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

export function observeThumbnail(target: Element, update: (visible: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    update(true);
    return;
  }
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      listeners.get(entry.target)?.(entry.isIntersecting);
    }
  });
  listeners.set(target, update);
  observer.observe(target);

  return () => {
    listeners.delete(target);
    observer?.unobserve(target);
    if (!listeners.size) {
      observer?.disconnect();
      observer = undefined;
    }
  };
}
