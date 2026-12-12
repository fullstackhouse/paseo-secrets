import { forwardRef } from "react";
import type { TextInput as NativeTextInput } from "react-native";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { PluginHostProps } from "@getpaseo/plugin/client";
import type { SecretType } from "../shared/secrets";

export type Theme = PluginHostProps["theme"];

/**
 * The value field. Password managers fill it: iOS offers 1Password's entry for a password or token field and its
 * one-time code for `otp`. Nothing here keeps the value beyond the owner's React state.
 */
export const SecretInput = forwardRef<
  NativeTextInput,
  { type: SecretType; value: string; onChangeText(value: string): void; onSubmit(): void; theme: Theme; testID?: string }
>(function SecretInput({ type, value, onChangeText, onSubmit, theme, testID }, ref) {
  const otp = type === "otp";
  return (
    <TextInput
      ref={ref}
      testID={testID}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmit}
      placeholder={otp ? "123456" : "Paste or fill from your password manager"}
      placeholderTextColor={theme.colors.foregroundMuted}
      secureTextEntry={!otp}
      textContentType={otp ? "oneTimeCode" : "password"}
      autoComplete={otp ? "one-time-code" : "current-password"}
      keyboardType={otp ? "number-pad" : "default"}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      contextMenuHidden={false}
      returnKeyType="done"
      style={{
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        color: theme.colors.foreground,
        backgroundColor: theme.colors.surface0,
        fontSize: 15,
      }}
    />
  );
});
