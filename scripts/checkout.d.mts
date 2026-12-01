// Types for checkout.mjs, so TypeScript (the desktop tests) can import it.

export declare const APP_NAME: "agentpov";
export declare const MAIN_DESKTOP_PORT: 4001;
export declare const MAIN_LANDING_PORT: 4000;

export interface Checkout {
  /** The worktree's name (from its branch), or null in the main checkout. */
  worktree: string | null;
  /** The checked-out branch; null when detached. */
  branch: string | null;
  desktopPort: number;
  landingPort: number;
  /** `agentpov (dev)` or `agentpov (<worktree>)`. */
  appName: string;
  /** The userData folder's name under ~/Library/Application Support. */
  dataDirName: string;
  /** That folder's absolute path. */
  dataDir: string;
}

export declare function sanitizeName(value: string): string;
export declare function nameOfBranch(branch: string): string;
export declare function worktreeName(branch: string | null, folder: string): string;
export declare function portOffset(name: string): number;
export declare function desktopPortOf(worktree: string | null): number;
export declare function landingPortOf(worktree: string | null): number;
export declare function describeCheckout(facts: {
  linked: boolean;
  branch: string | null;
  folder: string;
  home?: string;
}): Checkout;
export declare function checkoutInfo(dir?: string, home?: string): Checkout & { root: string };
