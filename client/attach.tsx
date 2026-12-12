import { useCallback, useState, type ComponentType } from "react";
import { Pressable, Text, View } from "react-native";
import { useComposer, useRpc, type PluginComposerItemProps, type PluginHostProps } from "@getpaseo/plugin/client";
import { Action, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { attachSecret, SECRET_TYPES, SecretNameSchema, TYPE_LABELS, type SecretType } from "../shared/secrets";
import { CardButton } from "./request-card";
import { SecretInput } from "./secret-input";

/** What Paseo passes an attachment action. Typed here until the npm SDK has `addAttachmentAction`. */
export interface AttachmentActionProps extends PluginHostProps {
  agentId?: string;
  insertText(text: string): void;
  close(): void;
}

export interface AttachmentActionContribution {
  id: string;
  title: string;
  icon: string;
  Component: ComponentType<AttachmentActionProps>;
}

/**
 * The "Attach secret" form. The value goes to the plugin; the message gets only a reference the agent reads it by.
 * Mounted by the composer's attachment menu, open from the start; `close` unmounts it.
 */
export function AttachSecretForm({ theme, agentId, insertText, close }: AttachmentActionProps) {
  const attach = useRpc(attachSecret);
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<SecretType>("password");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const nameError = name && !SecretNameSchema.safeParse(name).success ? "Letters, digits, dot, dash or underscore" : null;
  const ready = Boolean(name && value && !nameError && !busy);

  const submit = useCallback(async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const { text } = await attach({ name, type, value, ...(agentId ? { agentId } : {}) });
      setValue("");
      // The cursor may sit right after a word; a leading space keeps the reference apart from it.
      insertText(` ${text}\n`);
      close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }, [attach, close, insertText, name, ready, toast, type, value]);

  const label = { color: theme.colors.foregroundMuted, fontSize: 12 } as const;
  return (
    <Modal title="Attach a secret" open onOpenChange={(open) => (open ? undefined : close())}>
      <Modal.Content>
        <Text style={{ color: theme.colors.foregroundMuted }}>
          The agent gets the value through a command, never in the chat. It stays in memory on this host until the agent is
          archived or the daemon restarts.
        </Text>
        <View style={{ gap: 4 }}>
          <Text style={label}>Name</Text>
          <TextInput
            testID="secret-attach-name"
            value={name}
            onChangeText={setName}
            placeholder="ha-token"
            placeholderTextColor={theme.colors.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            style={{
              borderWidth: 1,
              borderColor: nameError ? theme.colors.statusDanger : theme.colors.border,
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
              color: theme.colors.foreground,
              backgroundColor: theme.colors.surface0,
              fontSize: 15,
            }}
          />
          {nameError ? <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>{nameError}</Text> : null}
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {SECRET_TYPES.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected: option === type }}
              onPress={() => setType(option)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: option === type ? theme.colors.accent : theme.colors.border,
                backgroundColor: option === type ? theme.colors.surface2 : "transparent",
              }}
            >
              <Text style={{ color: theme.colors.foreground }}>{TYPE_LABELS[option]}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ gap: 4 }}>
          <Text style={label}>{TYPE_LABELS[type]}</Text>
          <SecretInput testID="secret-attach-value" type={type} value={value} onChangeText={setValue} onSubmit={() => void submit()} theme={theme} />
        </View>
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
          <CardButton theme={theme} label="Cancel" onPress={close} />
          <CardButton theme={theme} label="Attach" primary disabled={!ready} onPress={() => void submit()} testID="secret-attach-submit" />
        </View>
      </Modal.Content>
    </Modal>
  );
}

// COMPAT(attachmentActions): apps before fullstackhouse/paseo attachment actions have no attachment-menu entry for
// plugins; they get a key button in the composer instead. Remove after 2027-06-30.
export function AttachSecretButton(props: PluginComposerItemProps) {
  const composer = useComposer();
  const [open, setOpen] = useState(false);
  const insertText = useCallback(
    (text: string) => {
      composer.insertText(`${composer.prompt && !/\s$/.test(composer.prompt) ? "\n" : ""}${text.trimStart()}`);
      void composer.focus().catch(() => {});
    },
    [composer],
  );
  return (
    <>
      <Action title="Attach secret" icon="KeyRound" onPress={() => setOpen(true)} />
      {open ? <AttachSecretForm {...props} insertText={insertText} close={() => setOpen(false)} /> : null}
    </>
  );
}
