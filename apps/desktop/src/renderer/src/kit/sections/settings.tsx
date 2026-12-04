import type { SessionChip, SettingOrigin } from "@agentpov/core";

import { SettingValueRow } from "../entryRows";
import { ChipRow, SettingChip } from "../SettingChip";
import type { RowEnv } from "./env";
import { layerLabel, settingKeyName, settingSource } from "./labels";

/**
 * The session-wide switches that change what the panels below mean, as the
 * provider chose them (`chips`), then the trust chip with the provider's
 * tooltip (`trust`), then the provider's note on the mode.
 */
export function SessionChipRow({
  chips,
  trust,
  note,
  env,
}: {
  chips: readonly SessionChip[];
  /** What "assumed trusted" means here, as the trust chip's tooltip. */
  trust: string;
  /** Why the mode reads the way it does, when there is something to say. */
  note: string | undefined;
  env: RowEnv;
}) {
  return (
    <ChipRow note={note}>
      {chips.map((item) => {
        const key = `session:${item.id}`;
        const target = settingSource(item.setting, key);
        return (
          <SettingChip
            key={item.id}
            label={item.label}
            value={item.value}
            title={env.provenance(item.setting)}
            active={env.activeSourceKey === key}
            onOpen={target ? () => env.onOpenSource(target) : undefined}
          />
        );
      })}
      <SettingChip
        label="trust"
        value="assumed trusted"
        title={trust}
        active={false}
      />
    </ChipRow>
  );
}

/**
 * `<key>  <value>  PROJECT  settings.json`: a non-default setting shown at the
 * top of the panel it changes. Opens the file that set it; inert when nothing
 * did.
 */
export function SettingOriginRow({
  setting,
  value,
  sourceKey,
  env,
}: {
  setting: SettingOrigin;
  value: string;
  /** Key of the row, for the source pane. */
  sourceKey: string;
  env: RowEnv;
}) {
  const target = settingSource(setting, sourceKey);
  return (
    <SettingValueRow
      badge={setting.source ? layerLabel(setting.source.layer) : "default"}
      keyName={settingKeyName(setting.key)}
      value={value}
      note={setting.note ?? (setting.source ? env.rowPath(setting.source.path) : "")}
      noteTitle={env.provenance(setting)}
      title={setting.key}
      active={env.activeSourceKey === sourceKey}
      onOpen={target ? () => env.onOpenSource(target) : undefined}
    />
  );
}
