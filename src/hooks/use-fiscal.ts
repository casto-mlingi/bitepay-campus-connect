import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fiscalForPos, fiscalJobsFor, queueFiscalReceipt } from "@/lib/fiscal.functions";
import { buildFiscalPayload, defaultConfig, jobIsOpen, type Health, type FiscalMode, type OrderLike } from "@/lib/fiscal";
import type { JobView } from "@/components/fiscal-job";
import { useVisibleInterval } from "@/hooks/use-visible-interval";

export type TillDevice = { id: string; label: string; brand: string; model: string; mode: FiscalMode; health: Health };

const pickKey = (storeId: string) => `bp.fiscal.device.${storeId}`;
const readPick = (storeId: string) => { try { return localStorage.getItem(pickKey(storeId)); } catch { return null; } };

/**
 * The till's side of fiscal machines: which machine this till prints on, and where each sale
 * stands. A store with no machine costs one small call when the till opens and nothing after.
 */
export function useFiscalTill(storeId: string | undefined, allowed: boolean) {
  const forPos = useServerFn(fiscalForPos), jobsFor = useServerFn(fiscalJobsFor), queue = useServerFn(queueFiscalReceipt);
  const [devices, setDevices] = useState<TillDevice[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Record<string, JobView>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const tracked = useRef<string[]>([]);

  useEffect(() => { setPick(storeId ? readPick(storeId) : null); }, [storeId]);

  const loadDevices = useCallback(async () => {
    if (!storeId || !allowed) return;
    try { setDevices((await forPos({ data: { store_id: storeId } })).devices as TillDevice[]); } catch { /* the till keeps working without a machine */ }
  }, [forPos, storeId, allowed]);
  // Looks again every 30 s only while the store has a machine; otherwise once, and when the tab comes back.
  useVisibleInterval(loadDevices, 30_000, devices.length > 0 && allowed, [storeId]);
  useEffect(() => {
    void loadDevices();
    const onVis = () => { if (document.visibilityState === "visible") void loadDevices(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [loadDevices]);

  const device = devices.find((d) => d.id === pick) ?? devices[0] ?? null;
  const choose = (id: string) => { setPick(id); try { if (storeId) localStorage.setItem(pickKey(storeId), id); } catch { /* private mode */ } };

  const refresh = useCallback(async () => {
    if (!storeId || !tracked.current.length) return;
    const { jobs: rows } = await jobsFor({ data: { store_id: storeId, refs: tracked.current } });
    setJobs((p) => ({ ...p, ...Object.fromEntries((rows as JobView[]).map((j) => [j.ref, j])) }));
  }, [jobsFor, storeId]);
  const anyOpen = Object.values(jobs).some((j) => jobIsOpen(j.status));
  useVisibleInterval(refresh, 3000, anyOpen && allowed, [anyOpen]);

  /** Sends a finished sale or credit note to the machine. Safe to press twice: the server queues each sale once. */
  const send = useCallback(async (order: OrderLike) => {
    if (!storeId || !device || device.mode !== "bridge") return;
    const b = buildFiscalPayload(order, defaultConfig());
    if (!b.ok) { setErrors((p) => ({ ...p, [order.id]: b.error })); return; }
    tracked.current = [order.id, ...tracked.current.filter((r) => r !== order.id)].slice(0, 20);
    try {
      const r = await queue({ data: { store_id: storeId, device_id: device.id, payload: b.payload } });
      setJobs((p) => ({ ...p, [order.id]: r.job as unknown as JobView }));
      setErrors((p) => { const n = { ...p }; delete n[order.id]; return n; });
    } catch (e) { setErrors((p) => ({ ...p, [order.id]: e instanceof Error ? e.message : "Could not reach BytePay." })); }
  }, [storeId, device, queue]);

  const track = useCallback((ref: string) => { tracked.current = [ref, ...tracked.current.filter((r) => r !== ref)].slice(0, 20); }, []);
  return { devices, device, choose, jobs, errors, send, refresh, track, reloadDevices: loadDevices };
}
