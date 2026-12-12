import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRpc, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { declineSecret, provideSecret, TYPE_LABELS, type SecretRequestRow } from "../shared/secrets";
import { SecretInput, type Theme } from "./secret-input";

const STATE_TEXT: Record<Exclude<SecretRequestRow["state"], "waiting">, string> = {
  provided: "Provided",
  declined: "Declined",
  expired: "No longer waiting",
};

/** The chat row of a `secret_request` call: a field while the agent waits, then what happened. */
export function SecretRequestCard({ item, agentId, theme }: PluginTimelineItemProps<SecretRequestRow>) {
  const row = item.data;
  const provide = useRpc(provideSecret);
  const decline = useRpc(declineSecret);
  const toast = useToast();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (call: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await call();
        setValue("");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  const submit = useCallback(() => {
    if (!value || busy) return;
    void run(() => provide({ agentId, requestId: row.requestId, value }));
  }, [agentId, busy, provide, row.requestId, run, value]);

  const waiting = row.state === "waiting";
  return (
    <View
      testID="secret-request"
      style={{ gap: 8, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, backgroundColor: theme.colors.surface1 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="KeyRound" size={16} color={waiting ? theme.colors.accent : theme.colors.foregroundMuted} />
        <Text style={{ color: theme.colors.foreground, fontWeight: "600", flex: 1 }}>
          {TYPE_LABELS[row.type]} requested: {row.name}
        </Text>
        {row.state !== "waiting" ? <Text style={{ color: theme.colors.foregroundMuted }}>{STATE_TEXT[row.state]}</Text> : null}
      </View>
      {row.reason ? <Text style={{ color: theme.colors.foregroundMuted }}>{row.reason}</Text> : null}
      {waiting ? (
        <>
          <SecretInput testID="secret-request-input" type={row.type} value={value} onChangeText={setValue} onSubmit={submit} theme={theme} />
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            Goes to the agent's session only, not the chat. Cleared when the agent is archived.
          </Text>
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
            <CardButton theme={theme} label="Decline" disabled={busy} onPress={() => void run(() => decline({ agentId, requestId: row.requestId }))} />
            <CardButton theme={theme} label="Provide" primary disabled={busy || !value} onPress={submit} testID="secret-request-provide" />
          </View>
        </>
      ) : null}
    </View>
  );
}

export function CardButton({
  theme,
  label,
  primary,
  disabled,
  onPress,
  testID,
}: {
  theme: Theme;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress(): void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 6,
        borderWidth: primary ? 0 : 1,
        borderColor: theme.colors.border,
        backgroundColor: primary ? theme.colors.accent : "transparent",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: primary ? theme.colors.accentForeground : theme.colors.foreground, fontWeight: "500" }}>{label}</Text>
    </Pressable>
  );
}
