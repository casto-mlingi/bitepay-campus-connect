import { useEffect, useRef } from "react";

/** Runs `fn` now and then every `ms` while the tab is visible; stops when hidden and catches up when it returns. */
export function useVisibleInterval(fn: () => void | Promise<unknown>, ms: number, active = true, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const run = () => { void Promise.resolve(ref.current()).catch(() => {}); };
    const startTimer = () => { if (!timer) timer = setInterval(run, ms); };
    const stopTimer = () => { if (timer) { clearInterval(timer); timer = undefined; } };
    const onVis = () => { if (document.visibilityState === "visible") { run(); startTimer(); } else stopTimer(); };
    if (document.visibilityState === "visible") { run(); startTimer(); }
    document.addEventListener("visibilitychange", onVis);
    return () => { stopTimer(); document.removeEventListener("visibilitychange", onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, active, ...deps]);
}
