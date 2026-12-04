import { WarningIcon } from "../components/Icons";

/** Amber warning lines for whatever the resolver could not make sense of. */
export function Diagnostics({ diagnostics }: { diagnostics: string[] }) {
  if (diagnostics.length === 0) return null;

  return (
    <div className="flex shrink-0 flex-col gap-1 pb-2">
      {diagnostics.map((diagnostic) => (
        <div
          key={diagnostic}
          className="text-om-amber flex items-start gap-1.5 text-[11px]"
        >
          <WarningIcon className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{diagnostic}</span>
        </div>
      ))}
    </div>
  );
}
