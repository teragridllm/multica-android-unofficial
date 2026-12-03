/**
 * Attachment chips + image/file buttons for the issue description form.
 *
 * Shared by the new-issue and edit-issue screens so both offer the same
 * upload interaction. The owning screen supplies `useAttachmentUploader`; this
 * component only renders upload state and forwards the user actions.
 */
import { View } from "react-native";
import { IconButton } from "@/components/ui/icon-button";
import { Text } from "@/components/ui/text";
import { ComposerAttachmentRow, type MentionChip } from "@/components/issue/composer-attachment-row";
import type { AttachmentUploader } from "@/components/editor/use-attachment-uploader";
import { useT } from "@/lib/i18n";

const NO_MENTIONS: MentionChip[] = [];

export function IssueAttachmentInput({
  uploader,
  disabled,
}: {
  uploader: AttachmentUploader;
  disabled?: boolean;
}) {
  const { t } = useT("issues");
  const { t: tEditor } = useT("editor");

  return (
    <View className="gap-2">
      {uploader.attachments.length > 0 ? (
        <ComposerAttachmentRow
          mentions={NO_MENTIONS}
          attachments={uploader.attachments}
          onRemoveMention={() => {}}
          onRemoveAttachment={uploader.remove}
          onRetryAttachment={uploader.retry}
        />
      ) : null}
      <View className="flex-row items-center gap-1">
        <Text className="text-xs text-muted-foreground mr-1">
          {t("attachments.title")}
        </Text>
        <IconButton
          name="image-outline"
          iconSize={20}
          onPress={uploader.pickImage}
          disabled={disabled}
          accessibilityLabel={tEditor("a11y.attach_image")}
          className="h-10 w-10"
        />
        <IconButton
          name="attach-outline"
          iconSize={20}
          onPress={uploader.pickFile}
          disabled={disabled}
          accessibilityLabel={tEditor("a11y.attach_file")}
          className="h-10 w-10"
        />
      </View>
    </View>
  );
}
