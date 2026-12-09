import { useEffect, useState } from "react";

const EVENTS = ["pointermove", "pointerdown", "keydown", "scroll", "focus"] as const;

/** False once there has been no mouse, keyboard or scroll activity for `idleMs`. */
export function useRecentlyActive(idleMs: number): boolean {
  const [active, setActive] = useState(true);
  useEffect(() => {
    let timer: number | undefined;
    const onActivity = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setActive(false), idleMs);
      setActive(true);
    };
    onActivity();
    for (const event of EVENTS) window.addEventListener(event, onActivity, { passive: true, capture: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of EVENTS) window.removeEventListener(event, onActivity, { capture: true });
    };
  }, [idleMs]);
  return active;
}
