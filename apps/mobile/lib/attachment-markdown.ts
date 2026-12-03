/**
 * Markdown helpers for attachments uploaded into an issue description.
 *
 * The web create-issue form inserts a durable attachment reference into the
 * editor body as soon as an upload settles, then binds only the attachments
 * the body still references (`packages/views/editor/use-coordinated-uploads.ts`).
 * Mobile has a plain markdown TextInput instead of the rich editor, so it
 * appends the same link at the end of the body and removes it again when the
 * user drops the chip.
 *
 * Prefer `markdown_url` because it is the URL the server contracts as safe to
 * persist (absolute, non-expiring). Older servers may omit it; fall back to
 * the stable `/api/attachments/<id>/download` path, then the raw storage URL
 * for responses that only carry `url`.
 */
import type { Attachment } from "@multica/core/types";
import { attachmentDownloadPath } from "@multica/core/types";

export type MarkdownAttachment = Pick<
  Attachment,
  "id" | "filename" | "content_type" | "url" | "markdown_url"
>;

/** The durable URL to embed in editable markdown. Mirrors core `pickMarkdownLink`. */
export function attachmentMarkdownLink(
  attachment: Pick<MarkdownAttachment, "id" | "url" | "markdown_url">,
): string {
  if (attachment.markdown_url) return attachment.markdown_url;
  if (attachment.id) return attachmentDownloadPath(attachment.id);
  return attachment.url;
}

/** Escape the characters that would break a `[label](url)` / `![label](url)`. */
export function escapeMarkdownLabel(label: string): string {
  return label.replace(/([\\[\]()])/g, "\\$1");
}

/**
 * Build the block inserted into the description: images render inline,
 * everything else uses the same `!file[...]` card the web editor writes.
 * Mobile preprocess rewrites that card to a tappable `📎 filename` link.
 */
export function attachmentMarkdown(attachment: MarkdownAttachment): string {
  const label = escapeMarkdownLabel(attachment.filename || "file");
  const link = attachmentMarkdownLink(attachment);
  return attachment.content_type.startsWith("image/")
    ? `![${label}](${link})`
    : `!file[${label}](${link})`;
}

/** Append a markdown block with one blank line of separation. */
export function appendAttachmentMarkdown(body: string, block: string): string {
  if (!block) return body;
  const trimmed = body.replace(/\s+$/, "");
  return trimmed ? `${trimmed}\n\n${block}` : block;
}

/**
 * Remove exactly one attachment block previously appended by
 * `appendAttachmentMarkdown`, collapsing the blank line it introduced. If the
 * user already deleted the block manually this is a no-op.
 */
export function removeAttachmentMarkdown(body: string, block: string): string {
  if (!block) return body;
  const index = body.indexOf(block);
  if (index < 0) return body;
  const before = body.slice(0, index).replace(/\n+$/, "");
  const after = body.slice(index + block.length).replace(/^\n+/, "");
  if (before && after) return `${before}\n\n${after}`;
  return before || after;
}
