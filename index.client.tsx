import type { PluginClientContext } from "@getpaseo/plugin/client";
import { AttachSecretButton, AttachSecretForm, type AttachmentActionContribution } from "./client/attach";
import { SecretRequestCard } from "./client/request-card";
import { SECRET_REQUEST_KIND, SecretRequestRowSchema } from "./shared/secrets";

export default function contribute(client: PluginClientContext) {
  const { addAttachmentAction } = client as PluginClientContext & {
    addAttachmentAction?: (contribution: AttachmentActionContribution) => () => void;
  };
  if (addAttachmentAction) {
    addAttachmentAction({ id: "attach-secret", title: "Attach secret", icon: "KeyRound", Component: AttachSecretForm });
  } else {
    client.addComposerItem({ id: "attach-secret", Component: AttachSecretButton });
  }
  client.addTimelineRenderer({ kind: SECRET_REQUEST_KIND, version: 1, schema: SecretRequestRowSchema, Component: SecretRequestCard });
  return () => {};
}
