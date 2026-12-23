import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";

/** Only web links leave the app; `file:` and custom schemes could launch things. */
export function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export interface OpenAsTextDeps {
  platform: NodeJS.Platform;
  /** Runs a program with arguments, no shell. */
  run: (command: string, args: string[]) => Promise<void>;
  /** Shows the file in the system's file manager. */
  reveal: (path: string) => void;
}

/**
 * Opens a project file as text, never by its default handler: that would run
 * an executable script in Terminal. macOS has "open in the default text
 * editor"; elsewhere the file is only revealed. Returns an error message, or
 * `""` when it worked.
 */
export async function openAsText(path: string, deps: OpenAsTextDeps): Promise<string> {
  try {
    if (!isAbsolute(path) || !(await stat(path)).isFile()) return `${path} is not a file`;
    if (deps.platform === "darwin") await deps.run("/usr/bin/open", ["-t", path]);
    else deps.reveal(path);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function runProgram(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error) => (error ? reject(error) : resolve()));
  });
}
