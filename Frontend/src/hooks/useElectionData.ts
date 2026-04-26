import { useState, useEffect, useCallback, useRef } from 'react';
import {
  API_BASE,
  type Snapshot,
  type Timeline,
  type SystemStatus,
  type RegionSnapshot,
} from '../types/election';

async function apiFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const POLL_INTERVAL_MS = 15_000;

export function useElectionData() {
  const [current, setCurrent]   = useState<Snapshot | null>(null);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [history, setHistory]   = useState<Snapshot[]>([]);
  const [status, setStatus]     = useState<SystemStatus | null>(null);
  const [regions, setRegions]   = useState<Record<string, RegionSnapshot>>({});
  const [abroad, setAbroad]     = useState<RegionSnapshot | null>(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);

  const prevFetchRef = useRef<string | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [snap, timelineSnap, histData, sysData, geoData, overseasData] = await Promise.all([
        apiFetch<Snapshot>('/elections/presidential'),
        apiFetch<Timeline>('/elections/presidential/timeline').catch(() => null),
        apiFetch<{ snapshots: Snapshot[] }>('/elections/presidential/history'),
        apiFetch<SystemStatus>('/status'),
        apiFetch<{ regions: Record<string, RegionSnapshot> }>('/geographic/regions'),
        apiFetch<RegionSnapshot>('/geographic/abroad').catch(() => null),
      ]);
      setCurrent(snap);
      setTimeline(timelineSnap);
      setHistory(histData.snapshots);
      setStatus(sysData);
      setRegions(geoData.regions);
      setAbroad(overseasData);
      prevFetchRef.current = sysData.last_full_fetch;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const sysData = await apiFetch<SystemStatus>('/status');
        setStatus(sysData);
        if (sysData.last_full_fetch && sysData.last_full_fetch !== prevFetchRef.current) {
          prevFetchRef.current = sysData.last_full_fetch;
          const [snap, timelineSnap, histData, geoData, overseasData] = await Promise.all([
            apiFetch<Snapshot>('/elections/presidential'),
            apiFetch<Timeline>('/elections/presidential/timeline').catch(() => null),
            apiFetch<{ snapshots: Snapshot[] }>('/elections/presidential/history'),
            apiFetch<{ regions: Record<string, RegionSnapshot> }>('/geographic/regions'),
            apiFetch<RegionSnapshot>('/geographic/abroad').catch(() => null),
          ]);
          setCurrent(snap);
          setTimeline(timelineSnap);
          setHistory(histData.snapshots);
          setRegions(geoData.regions);
          setAbroad(overseasData);
        }
      } catch {
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  return { current, timeline, history, status, regions, abroad, loading, error, refresh: fetchAll };
}
