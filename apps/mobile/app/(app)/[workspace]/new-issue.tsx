/**
 * New issue creation modal — manual only.
 *
 * Layout follows Apple Reminders / Linear iOS / Things 3: one vertical
 * scrolling form (title → description + attachments → property chips), no
 * sticky bottom toolbar. Property chips are part of the form, not pinned
 * above keyboard.
 * MentionSuggestionBar floats above keyboard only when the user is mid-@.
 *
 * Attachments: image / file buttons below the description stream each pick
 * to `/api/upload-file` without issue context (the issue does not exist yet).
 * A completed upload appends a durable markdown reference to the description
 * — the same shape web's editor writes — and the create request binds the
 * ids through `attachment_ids`. Uploads in flight block submit; failed chips
 * stay visible with a retry affordance.
 *
 * Mention pipeline shares `useMentionInput` with `issue/[id]/new-comment.tsx`
 * — both surfaces produce canonical `[@name](mention://type/id)` markdown
 * recognised by util.ParseMentions on the server.
 */
import { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { SubmitIssueButton } from "@/components/issue/submit-issue-button";
import { CreateFormAttributeRow } from "@/components/issue/create-form-attribute-row";
import { MentionSuggestionBar } from "@/components/issue/mention-suggestion-bar";
import { DescriptionField } from "@/components/issue/description-field";
import { IssueAttachmentInput } from "@/components/issue/issue-attachment-input";
import { useAttachmentUploader } from "@/components/editor/use-attachment-uploader";
import { MOBILE_PLACEHOLDER_COLOR } from "@/components/ui/input-tokens";
import { useCreateIssue } from "@/data/mutations/issues";
import { useNewIssueDraftStore } from "@/data/stores/new-issue-draft-store";
import { useMentionInput } from "@/lib/use-mention-input";
import { parseAssigneeParam } from "@/lib/agent-actions";
import { useT } from "@/lib/i18n";
import { READING_WIDTH_STYLE } from "@/components/ui/reading-width";

export default function NewIssueModal() {
  const { t } = useT("issues");
  // `?assignee=agent:<id>` from the agent detail's "New issue".
  const params = useLocalSearchParams<{ assignee?: string }>();
  const [presetAssignee] = useState(() => parseAssigneeParam(params.assignee));
  const [title, setTitle] = useState("");
  const description = useMentionInput();
  // Attribute chips (status / priority / assignee / due date / project)
  // live in `useNewIssueDraftStore` so the new-issue-picker/* formSheet
  // routes can read and write the same values without a parent-child
  // React relationship. The store is reset on mount + on unmount so
  // re-opening the new-issue modal starts clean. A preset assignee is
  // applied in the same write as the mount reset (`start`), never before it.
  const status = useNewIssueDraftStore((s) => s.status);
  const priority = useNewIssueDraftStore((s) => s.priority);
  const assignee = useNewIssueDraftStore((s) => s.assignee);
  const dueDate = useNewIssueDraftStore((s) => s.dueDate);
  const project = useNewIssueDraftStore((s) => s.project);
  const resetDraft = useNewIssueDraftStore((s) => s.reset);
  const startDraft = useNewIssueDraftStore((s) => s.start);

  useEffect(() => {
    startDraft(presetAssignee ? { assignee: presetAssignee } : undefined);
    return () => {
      resetDraft();
    };
  }, [startDraft, resetDraft, presetAssignee]);

  const createIssue = useCreateIssue();
  const isSubmitting = createIssue.isPending;

  // Attachments are uploaded before the issue exists; the create request
  // binds the completed, still-referenced ids through `attachment_ids`.
  const uploader = useAttachmentUploader({
    setBody: description.setText,
    enabled: !isSubmitting,
  });

  const canSubmit =
    !isSubmitting && !uploader.uploading && title.trim().length > 0;

  const onSubmit = useCallback(async () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0 || uploader.uploading) return;
    const finalDescription = description.serialize().trim();
    // Match web: bind only completed uploads whose durable reference still
    // exists in the body. Deleting a link in the description is how a user
    // un-attaches a file, even if the chip is still visible.
    const attachmentIds = uploader.completedIds(finalDescription);
    try {
      await createIssue.mutateAsync({
        title: trimmedTitle,
        description: finalDescription || undefined,
        status,
        priority,
        ...(attachmentIds.length > 0 ? { attachment_ids: attachmentIds } : {}),
        ...(assignee
          ? { assignee_type: assignee.type, assignee_id: assignee.id }
          : {}),
        ...(dueDate ? { due_date: dueDate } : {}),
        ...(project ? { project_id: project.id } : {}),
      });
      router.back();
    } catch (err) {
      Alert.alert(
        t("errors.create_failed"),
        err instanceof Error ? err.message : t("common:states.error"),
      );
    }
  }, [
    title,
    description,
    status,
    priority,
    assignee,
    dueDate,
    project,
    uploader.uploading,
    uploader.completedIds,
    createIssue,
    t,
  ]);

  const headerRight = useCallback(
    () => (
      <SubmitIssueButton
        disabled={!canSubmit}
        loading={isSubmitting}
        onPress={onSubmit}
      />
    ),
    [canSubmit, isSubmitting, onSubmit],
  );

  return (
    <>
      <Stack.Screen options={{ headerRight }} />
      {/* RN's KeyboardAvoidingView had no behavior on Android, and under
          edge-to-edge (targetSdk 36) adjustResize does nothing: the
          @-suggestion bar sat behind the keyboard. The
          keyboard-controller one with "padding" lifts it on both
          platforms, like chat-screen.tsx. */}
      <View className="flex-1 bg-background">
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <ScrollView
            className="flex-1"
            contentContainerClassName="px-4 pt-4 pb-6 gap-4"
            contentContainerStyle={READING_WIDTH_STYLE}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={t("new.title_placeholder")}
              placeholderTextColor={MOBILE_PLACEHOLDER_COLOR}
              className="text-2xl font-semibold text-foreground py-2"
              autoFocus
              returnKeyType="next"
              editable={!isSubmitting}
            />
            <DescriptionField
              description={description}
              disabled={isSubmitting}
            />
            <IssueAttachmentInput
              uploader={uploader}
              disabled={isSubmitting}
            />
            <CreateFormAttributeRow />
          </ScrollView>

          {/* Mention suggestions float above the keyboard only when the user
              types `@`. Self-hides via `if (!visible) return null` so it
              doesn't take space at rest. */}
          <MentionSuggestionBar {...description.suggestionBar} />
        </KeyboardAvoidingView>
      </View>
    </>
  );
}
