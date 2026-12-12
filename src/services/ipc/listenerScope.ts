import type { UnlistenFn } from "@tauri-apps/api/event";

// A WebView can dispose an effect before Tauri returns the unlisten function.
export function createListenerScope() {
  let active = true;
  const cleanups: UnlistenFn[] = [];

  function subscribe<Args extends unknown[]>(
    listen: (handler: (...args: Args) => void) => Promise<UnlistenFn>,
    handler: (...args: Args) => void,
  ) {
    void listen((...args) => {
      if (active) handler(...args);
    }).then((unsubscribe) => {
      if (active) cleanups.push(unsubscribe);
      else unsubscribe();
    }).catch(() => {
      if (active) console.error("windowListenerRegistrationFailed");
    });
  }

  function dispose() {
    active = false;
    for (const unsubscribe of cleanups.splice(0)) unsubscribe();
  }

  return { subscribe, dispose, isActive: () => active };
}
