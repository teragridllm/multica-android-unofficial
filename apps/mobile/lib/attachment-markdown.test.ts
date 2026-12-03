import { describe, expect, it } from "vitest";
import type { Attachment } from "@multica/core/types";
import { contentReferencesAttachment } from "@multica/core/types";
import {
  appendAttachmentMarkdown,
  attachmentMarkdown,
  attachmentMarkdownLink,
  escapeMarkdownLabel,
  removeAttachmentMarkdown,
} from "./attachment-markdown";

function att(over: Partial<Attachment> = {}): Attachment {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    workspace_id: "ws-1",
    issue_id: null,
    comment_id: null,
    chat_session_id: null,
    chat_message_id: null,
    uploader_type: "member",
    uploader_id: "user-1",
    filename: "chart.png",
    url: "https://cdn.example/chart.png",
    download_url: "https://signed.example/chart.png?sig=x",
    markdown_url: "https://public.example/api/attachments/att-1/download",
    content_type: "image/png",
    size_bytes: 123,
    created_at: "2026-12-03T00:00:00Z",
    ...over,
  };
}

describe("attachmentMarkdownLink", () => {
  it("prefers the durable markdown_url", () => {
    expect(attachmentMarkdownLink(att())).toBe(
      "https://public.example/api/attachments/att-1/download",
    );
  });

  it("falls back to the stable download path when markdown_url is missing", () => {
    expect(attachmentMarkdownLink(att({ markdown_url: "" }))).toBe(
      "/api/attachments/11111111-1111-4111-8111-111111111111/download",
    );
  });

  it("falls back to the raw url for legacy responses without an id", () => {
    expect(
      attachmentMarkdownLink(att({ id: "", markdown_url: "" })),
    ).toBe("https://cdn.example/chart.png");
  });
});

describe("attachmentMarkdown", () => {
  it("renders images inline", () => {
    expect(attachmentMarkdown(att())).toBe(
      "![chart.png](https://public.example/api/attachments/att-1/download)",
    );
  });

  it("renders non-images as file cards", () => {
    expect(
      attachmentMarkdown(
        att({ filename: "report.pdf", content_type: "application/pdf" }),
      ),
    ).toBe(
      "!file[report.pdf](https://public.example/api/attachments/att-1/download)",
    );
  });

  it("escapes labels that would break the markdown link", () => {
    expect(escapeMarkdownLabel("photo[1] (final).png")).toBe(
      "photo\\[1\\] \\(final\\).png",
    );
    expect(
      attachmentMarkdown(
        att({ filename: "photo[1].png", content_type: "image/png" }),
      ),
    ).toBe(
      "![photo\\[1\\].png](https://public.example/api/attachments/att-1/download)",
    );
  });

  it("produces a body reference the submit-time filter recognises", () => {
    const a = att();
    expect(contentReferencesAttachment(attachmentMarkdown(a), a)).toBe(true);
  });

  it("also satisfies the filter when only the stable path is available", () => {
    const a = att({ markdown_url: "" });
    expect(contentReferencesAttachment(attachmentMarkdown(a), a)).toBe(true);
  });
});

describe("appendAttachmentMarkdown", () => {
  it("returns the block for an empty body", () => {
    expect(appendAttachmentMarkdown("", "![x](y)")).toBe("![x](y)");
  });

  it("separates the block from existing text with one blank line", () => {
    expect(appendAttachmentMarkdown("hello\n\n", "![x](y)")).toBe(
      "hello\n\n![x](y)",
    );
  });
});

describe("removeAttachmentMarkdown", () => {
  it("removes the block and collapses the separator", () => {
    expect(
      removeAttachmentMarkdown("before\n\n![x](y)\n\nafter", "![x](y)"),
    ).toBe("before\n\nafter");
  });

  it("removes a trailing block without leaving trailing blank lines", () => {
    expect(removeAttachmentMarkdown("hello\n\n![x](y)", "![x](y)")).toBe(
      "hello",
    );
  });

  it("removes the only block", () => {
    expect(removeAttachmentMarkdown("![x](y)", "![x](y)")).toBe("");
  });

  it("is a no-op when the user already deleted the block", () => {
    expect(removeAttachmentMarkdown("hello", "![x](y)")).toBe("hello");
  });
});
