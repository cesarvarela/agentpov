/**
 * The small square control a screen header draws (refresh, copy summary, a
 * session picker's buttons and selects), in the layer-badge family.
 */
export const CONTROL_CLASS =
  "border-om-border bg-om-bg text-om-text h-6 rounded-[4px] border px-2 text-[11px] disabled:opacity-50";

export function RefreshButton({ loading, onRefresh }: { loading: boolean; onRefresh: () => void }) {
  return <button type="button" disabled={loading} onClick={onRefresh}
    className={CONTROL_CLASS}>
    {loading ? "Refreshing…" : "Refresh"}
  </button>;
}
