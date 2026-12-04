export function RefreshButton({ loading, onRefresh }: { loading: boolean; onRefresh: () => void }) {
  return <button type="button" disabled={loading} onClick={onRefresh}
    className="border-om-border bg-om-bg text-om-text h-6 rounded-[4px] border px-2 text-[11px] disabled:opacity-50">
    {loading ? "Refreshing…" : "Refresh"}
  </button>;
}
