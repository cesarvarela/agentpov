/**
 * The screen frame every provider's context screen sits in: the scrolled
 * pane, the header (title line, intro, chips), the panel column, copy-summary
 * and the footers. Where screens draw a part differently the frame takes the
 * differing markup as children, so each screen keeps its own look.
 */
export { CopyError, CopySummaryButton, useCopySummary } from "./CopySummary";
export {
  CoverageNotes,
  FileTitleButton,
  FolderTitle,
  NoTargetState,
  ScreenBody,
  ScreenHeader,
  ScreenIntro,
  ScreenScroll,
  TitleLine,
  TitleMeta,
} from "./ScreenFrame";
export { FileScreen, FolderScreen, ScreenFooter, TargetViews } from "./TargetScreens";
