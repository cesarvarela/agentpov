import type { FileDetail, SelectedTarget } from "../hooks/useProject";
import type { SourceTarget } from "../hooks/useSource";

/**
 * What every provider's screen is given, typed on that provider's own
 * context. The registry picks the screen from the context's `agent`.
 */
export interface ScreenProps<C> {
  context: C;
  detail: FileDetail | null;
  /** Project root. */
  folder: string;
  /** Selected tree row; a folder gets the folder view, a file the file view. */
  target: SelectedTarget | null;
  homeDir: string;
  loading: boolean;
  /** Key of the row currently shown in the source pane, if any. */
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}
