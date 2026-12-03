/**
 * Attachment uploader for an issue description form (create / edit).
 *
 * Mobile has a plain markdown input here, not the rich web editor, so the
 * uploader appends the same durable markdown block the web editor writes and
 * keeps a chip row for upload state / removal / retry. Attachments are
 * uploaded without an issue context because bind-to-issue happens later:
 * `attachment_ids` on issue create, or on the description update while
 * editing (`UpdateIssueRequest.attachment_ids`).
 *
 * The ref mirrors the chips so an upload that settles after the user removed
 * the chip can skip both the state write and the markdown insertion.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { contentReferencesAttachment } from "@multica/core/types";
import type { ComposerAttachmentItem } from "@/components/issue/composer-attachment-row";
import { api, MAX_FILE_SIZE } from "@/data/api";
import {
  appendAttachmentMarkdown,
  attachmentMarkdown,
  removeAttachmentMarkdown,
} from "@/lib/attachment-markdown";
import { useT } from "@/lib/i18n";

export type DraftAttachmentItem = ComposerAttachmentItem & {
  /** Markdown block this upload contributed to the description body. */
  markdown?: string;
  /** Durable URL kept beside the chip so submit can re-check the body. */
  markdownUrl?: string;
};

export interface AttachmentUploadContext {
  issueId?: string;
  commentId?: string;
}

export interface AttachmentUploader {
  attachments: DraftAttachmentItem[];
  /** Open the image picker and start uploading the selection. */
  pickImage: () => Promise<void>;
  /** Open the document picker and start uploading the selection. */
  pickFile: () => Promise<void>;
  remove: (localId: string) => void;
  retry: (localId: string) => void;
  /** True while at least one picked file is still uploading. */
  uploading: boolean;
  /** Completed uploads still referenced by `body`, for the write payload. */
  completedIds: (body: string) => string[];
}

function makeLocalId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useAttachmentUploader({
  setBody,
  enabled = true,
  uploadContext,
}: {
  setBody: (updater: (prev: string) => string) => void;
  enabled?: boolean;
  uploadContext?: AttachmentUploadContext;
}): AttachmentUploader {
  const { t } = useT("editor");
  const [attachments, setAttachmentsState] = useState<DraftAttachmentItem[]>([]);
  const attachmentsRef = useRef<DraftAttachmentItem[]>([]);
  const mountedRef = useRef(true);

  const setAttachments = useCallback(
    (
      update:
        | DraftAttachmentItem[]
        | ((prev: DraftAttachmentItem[]) => DraftAttachmentItem[]),
    ) => {
      const next =
        typeof update === "function"
          ? update(attachmentsRef.current)
          : update;
      attachmentsRef.current = next;
      setAttachmentsState(next);
    },
    [],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const startUpload = useCallback(
    async (
      localId: string,
      asset: { uri: string; name: string; type: string },
    ) => {
      try {
        const uploaded = await api.uploadFile(asset, uploadContext);
        if (!mountedRef.current) return;
        if (!attachmentsRef.current.some((a) => a.localId === localId)) return;
        const markdown = attachmentMarkdown(uploaded);
        setAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: "completed",
                  id: uploaded.id,
                  url: uploaded.url,
                  downloadUrl: uploaded.download_url,
                  markdownUrl: uploaded.markdown_url,
                  markdown,
                }
              : item,
          ),
        );
        // Web appends the settled upload to the editor body; do the same here
        // so the file is visible on the issue and editable/deletable later.
        setBody((prev) => appendAttachmentMarkdown(prev, markdown));
      } catch (err) {
        if (!mountedRef.current) return;
        if (!attachmentsRef.current.some((a) => a.localId === localId)) return;
        const message =
          err instanceof Error ? err.message : t("upload.error");
        setAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, status: "failed", error: message }
              : item,
          ),
        );
      }
    },
    [setAttachments, setBody, t, uploadContext],
  );

  const addAsset = useCallback(
    (
      asset: {
        uri: string;
        filename: string;
        mimeType: string;
      },
    ) => {
      const localId = makeLocalId();
      setAttachments((prev) => [
        ...prev,
        {
          localId,
          localUri: asset.uri,
          filename: asset.filename,
          mimeType: asset.mimeType,
          status: "uploading",
        },
      ]);
      return localId;
    },
    [setAttachments],
  );

  const pickImage = useCallback(async () => {
    if (!enabled) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      // SDK 55: `MediaTypeOptions.Images` is supported (deprecation only
      // hits SDK 56+). Matches `useFileAttach` / the chat composer.
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (result.canceled) return;
    const picked = result.assets[0];
    if (!picked) return;
    if (picked.fileSize != null && picked.fileSize > MAX_FILE_SIZE) {
      Alert.alert(
        t("upload.file_too_large_title"),
        t("upload.file_too_large_message"),
      );
      return;
    }
    const filename = picked.fileName ?? `image-${Date.now()}.jpg`;
    const mimeType = picked.mimeType ?? "image/jpeg";
    const localId = addAsset({
      uri: picked.uri,
      filename,
      mimeType,
    });
    await startUpload(localId, {
      uri: picked.uri,
      name: filename,
      type: mimeType,
    });
  }, [addAsset, enabled, startUpload, t]);

  const pickFile = useCallback(async () => {
    if (!enabled) return;
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const picked = result.assets[0];
    if (!picked) return;
    if (picked.size != null && picked.size > MAX_FILE_SIZE) {
      Alert.alert(
        t("upload.file_too_large_title"),
        t("upload.file_too_large_message"),
      );
      return;
    }
    const mimeType = picked.mimeType ?? "application/octet-stream";
    const localId = addAsset({
      uri: picked.uri,
      filename: picked.name,
      mimeType,
    });
    await startUpload(localId, {
      uri: picked.uri,
      name: picked.name,
      type: mimeType,
    });
  }, [addAsset, enabled, startUpload, t]);

  const remove = useCallback(
    (localId: string) => {
      const item = attachmentsRef.current.find((a) => a.localId === localId);
      setAttachments((prev) => prev.filter((a) => a.localId !== localId));
      if (item?.markdown) {
        setBody((prev) => removeAttachmentMarkdown(prev, item.markdown!));
      }
    },
    [setAttachments, setBody],
  );

  const retry = useCallback(
    (localId: string) => {
      const item = attachmentsRef.current.find((a) => a.localId === localId);
      if (!item || item.status !== "failed") return;
      setAttachments((prev) =>
        prev.map((a) =>
          a.localId === localId
            ? { ...a, status: "uploading", error: undefined }
            : a,
        ),
      );
      void startUpload(localId, {
        uri: item.localUri,
        name: item.filename,
        type: item.mimeType,
      });
    },
    [setAttachments, startUpload],
  );

  const completedIds = useCallback(
    (body: string): string[] =>
      attachmentsRef.current
        .filter((a) => a.status === "completed" && a.id)
        .filter((a) =>
          contentReferencesAttachment(body, {
            id: a.id!,
            url: a.url ?? "",
            download_url: a.downloadUrl,
            markdown_url: a.markdownUrl,
          }),
        )
        .map((a) => a.id!),
    [],
  );

  return {
    attachments,
    pickImage,
    pickFile,
    remove,
    retry,
    uploading: attachments.some((a) => a.status === "uploading"),
    completedIds,
  };
}
