import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@agentpov/ui";

import type { RemoteInfo } from "../../../shared/ipc";
import { errorMessage } from "../lib/errors";
import { compactPath, displayPath } from "../lib/paths";
import {
  crumbsFor,
  filterDirs,
  inputFor,
  joinPath,
  parentPath,
  splitBrowseInput,
} from "../lib/remoteBrowse";
import { ChevronLeftIcon, ChevronRightIcon, FolderIcon, ServerIcon } from "./Icons";
import { inputClass, Modal } from "./Modal";

interface RemoteFolderStepProps {
  info: RemoteInfo;
  /** Remembered folder on this host, absolute; it starts highlighted. */
  initialPath: string | null;
  onBack: () => void;
  onClose: () => void;
  onOpen: (path: string) => Promise<void>;
}

type Listing =
  | { dir: string; state: "loading" }
  | { dir: string; state: "ready"; names: string[] }
  | { dir: string; state: "error"; message: string };

/** Pauses before listing, so typing a path doesn't list every folder on the way. */
const LIST_DELAY_MS = 120;

/**
 * Second step of opening a remote folder: browse the host's folders. The path
 * field drives the list: its last segment filters the folder before it.
 */
export function RemoteFolderStep({
  info,
  initialPath,
  onBack,
  onClose,
  onOpen,
}: RemoteFolderStepProps) {
  const api = window.agentpov;
  const { host, homeDir } = info;
  const [input, setInput] = useState(() =>
    initialPath ? displayPath(initialPath, null, homeDir) : "~/",
  );
  const parsed = splitBrowseInput(input, homeDir);
  const dir = parsed?.dir ?? null;
  const query = parsed?.query ?? "";
  // -1 means no row picked: Enter opens the folder being listed.
  const [selected, setSelected] = useState(() => (initialPath ? 0 : -1));
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const cache = useRef(new Map<string, string[]>());
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!api || dir === null) return;
    const cached = cache.current.get(dir);
    if (cached) {
      setListing({ dir, state: "ready", names: cached });
      return;
    }
    setListing({ dir, state: "loading" });
    let current = true;
    const timer = setTimeout(() => {
      api.listRemoteDirs(host, dir).then(
        (names) => {
          cache.current.set(dir, names);
          if (current) setListing({ dir, state: "ready", names });
        },
        (cause) => {
          if (current) setListing({ dir, state: "error", message: errorMessage(cause) });
        },
      );
    }, LIST_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, host, dir]);

  const names = listing?.dir === dir && listing.state === "ready" ? listing.names : null;
  const items = useMemo(() => (names ? filterDirs(names, query) : []), [names, query]);
  const highlighted = selected >= 0 ? items[selected] : undefined;

  // What Open and Enter open: the highlighted folder, else the typed path.
  const target =
    dir === null
      ? null
      : highlighted !== undefined
        ? joinPath(dir, highlighted)
        : query
          ? joinPath(dir, query)
          : dir;

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selected, items]);

  const edit = (value: string) => {
    setInput(value);
    setError(null);
    setSelected(splitBrowseInput(value, homeDir)?.query ? 0 : -1);
  };

  const enter = (path: string) => {
    edit(inputFor(path, homeDir));
    inputRef.current?.focus();
  };

  const open = async () => {
    if (opening) return;
    if (target === null) {
      setError("Use an absolute path or one starting with ~/");
      return;
    }
    setOpening(true);
    setError(null);
    try {
      await onOpen(target);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setOpening(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelected((index) => Math.min(index + 1, items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelected((index) => Math.max(index - 1, query ? 0 : -1));
    } else if (event.key === "Tab" && !event.shiftKey && dir !== null && highlighted !== undefined) {
      event.preventDefault();
      enter(joinPath(dir, highlighted));
    } else if (event.key === "Enter") {
      event.preventDefault();
      void open();
    }
  };

  const crumbs = dir === null ? [] : crumbsFor(dir, homeDir);
  // The footer names the folder Open will open; long paths keep their last segments.
  const targetLabel = target === null ? null : compactPath(target, homeDir, 3);

  let body: React.ReactNode;
  if (dir === null) {
    body = <Notice>Type a path starting with / or ~/</Notice>;
  } else if (listing?.dir === dir && listing.state === "error") {
    body = <Notice tone="deny">{listing.message}</Notice>;
  } else if (!names) {
    body = <Notice>Listing {displayPath(dir, null, homeDir)}…</Notice>;
  } else if (items.length === 0) {
    body = <Notice>{query ? `No folders matching "${query}"` : "No folders here"}</Notice>;
  } else {
    body = (
      <ul ref={listRef} className="py-1">
        {items.map((name, index) => (
          <li key={name}>
            <button
              type="button"
              data-selected={index === selected}
              // Like a system Open panel: click selects, double-click goes in.
              // The path field keeps focus so the keys keep working.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setSelected(index)}
              onDoubleClick={() => enter(joinPath(dir, name))}
              className={`flex w-full cursor-pointer items-center gap-2 px-2.5 py-1 text-left transition-colors ${
                index === selected ? "om-prism-row-active" : "hover:bg-om-raised/60"
              }`}
            >
              <FolderIcon className="text-om-muted size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{name}</span>
              <ChevronRightIcon className="text-om-muted size-3 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Modal
      title="Open remote folder"
      onClose={onClose}
      footer={
        <>
          <span
            className="text-om-muted mr-auto min-w-0 flex-1 truncate font-mono text-[11px]"
            title={target ?? undefined}
          >
            {targetLabel}
          </span>
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-20 shrink-0"
            disabled={opening || target === null}
            onClick={() => void open()}
          >
            {opening ? "Opening…" : "Open"}
          </Button>
        </>
      }
    >
      <p className="text-om-muted flex items-center gap-2 text-xs">
        <ServerIcon className="size-3.5 shrink-0" />
        Connected to <span className="text-om-text font-mono">{host}</span>
      </p>
      <input
        ref={inputRef}
        autoFocus
        className={inputClass}
        value={input}
        spellCheck={false}
        aria-label={`Folder on ${host}`}
        placeholder="~/projects/app"
        onChange={(event) => edit(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          aria-label="Up one folder"
          title="Up one folder"
          disabled={dir === null || dir === "/"}
          onClick={() => dir !== null && enter(parentPath(dir))}
          className="text-om-muted hover:text-om-text hover:bg-om-raised/60 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded disabled:cursor-default disabled:opacity-40"
        >
          <ChevronLeftIcon className="size-3" />
        </button>
        <nav className="flex min-w-0 flex-wrap items-center font-mono text-[11px]">
          {crumbs.map((crumb, index) => (
            <span key={crumb.path} className="flex items-center">
              {index > 0 && crumbs[index - 1]?.label !== "/" ? (
                <span className="text-om-muted px-0.5">/</span>
              ) : null}
              <button
                type="button"
                title={crumb.path}
                onClick={() => enter(crumb.path)}
                className={`cursor-pointer rounded px-0.5 hover:underline ${
                  index === crumbs.length - 1 ? "text-om-text" : "text-om-muted hover:text-om-text"
                }`}
              >
                {crumb.label}
              </button>
            </span>
          ))}
        </nav>
      </div>
      <div className="border-om-border h-[240px] overflow-y-auto rounded-md border">{body}</div>
      <p className="text-om-muted text-[11px]">
        Click selects, double-click or Tab goes in, Enter opens. Type to filter.
      </p>
      {error ? (
        <p className="text-om-deny whitespace-pre-wrap font-mono text-[11px]">{error}</p>
      ) : null}
    </Modal>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "deny" }) {
  return (
    <p
      className={`px-2.5 py-2 text-xs ${
        tone === "deny" ? "text-om-deny whitespace-pre-wrap font-mono text-[11px]" : "text-om-muted"
      }`}
    >
      {children}
    </p>
  );
}
