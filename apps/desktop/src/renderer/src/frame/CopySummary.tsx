import { useEffect, useState } from "react";

/**
 * Copying a screen's summary to the clipboard: whether it just worked, and
 * the error when it did not. Both reset whenever `resetKey` changes (a new
 * context on screen).
 */
export function useCopySummary(resetKey: unknown) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  useEffect(() => {
    setCopied(false);
    setCopyError(null);
  }, [resetKey]);
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setCopyError(null); }
    catch { setCopyError("Could not copy to the clipboard."); }
  }
  return { copied, copyError, copy };
}

/** The small "Copy summary" control, in the same family as the refresh button. */
export function CopySummaryButton({ copied, onCopy }: { copied: boolean; onCopy: () => void }) {
  return (
    <button
      className="border-om-border bg-om-bg text-om-text h-6 rounded-[4px] border px-2 text-[11px] disabled:opacity-50"
      type="button"
      onClick={onCopy}
    >
      {copied ? "Copied" : "Copy summary"}
    </button>
  );
}

/** Why the copy failed, under the controls. */
export function CopyError({ message }: { message: string | null }) {
  return message ? <p role="alert" className="text-om-deny text-xs">{message}</p> : null;
}
