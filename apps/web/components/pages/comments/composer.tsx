/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { CommentBox } from "@plane/blocks/comment-box";
import type { EditorRefApi } from "@plane/editor";
import { isCommentEmpty } from "@plane/utils";
// components
import { LiteTextEditor } from "@/components/editor/lite-text";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";

type Props = {
  id: string;
  workspaceSlug: string;
  projectId: string;
  placeholder: string;
  submitLabel: string;
  cancelLabel?: string;
  initialValue?: string;
  focusOnMount?: boolean;
  /** resolves once the comment is saved; the composer is cleared afterwards */
  onSubmit: (commentHTML: string) => Promise<void>;
  onCancel?: () => void;
};

const EMPTY_COMMENT = "<p></p>";

const rejectUpload = async (): Promise<string> => {
  throw new Error("Attachments are not supported in page comments");
};

export const PageCommentComposer = observer(function PageCommentComposer(props: Props) {
  const {
    id,
    workspaceSlug,
    projectId,
    placeholder,
    submitLabel,
    cancelLabel,
    initialValue = EMPTY_COMMENT,
    focusOnMount = false,
    onSubmit,
    onCancel,
  } = props;
  // states
  const [commentHTML, setCommentHTML] = useState(initialValue);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditorReady, setIsEditorReady] = useState(false);
  // refs
  const editorRef = useRef<EditorRefApi>(null);
  // store hooks
  const { getWorkspaceBySlug } = useWorkspace();
  // derived values
  const workspaceId = getWorkspaceBySlug(workspaceSlug)?.id ?? "";
  const isEmpty = isCommentEmpty(commentHTML);
  const canSubmit = !isEmpty && isEditorReady && !isSubmitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    try {
      await onSubmit(commentHTML);
      setCommentHTML(EMPTY_COMMENT);
      editorRef.current?.clearEditor();
    } catch (error) {
      // the caller reports the failure; keep the draft so nothing typed is lost
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <CommentBox
        submitLabel={submitLabel}
        onSubmit={() => void handleSubmit()}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
        editor={
          <LiteTextEditor
            editable
            ref={editorRef}
            id={id}
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            initialValue={initialValue}
            placeholder={placeholder}
            autofocus={focusOnMount}
            disabledExtensions={["image"]}
            uploadFile={rejectUpload}
            duplicateFile={rejectUpload}
            handleEditorReady={setIsEditorReady}
            onChange={(_json, html) => setCommentHTML(html)}
            onEnterKeyPress={() => void handleSubmit()}
            isSubmitting={isSubmitting}
            variant="none"
            parentClassName="w-full rounded-none border-0 p-0"
            containerClassName="min-h-min max-h-[200px] overflow-y-auto overscroll-contain"
            displayConfig={{ fontSize: "small-font" }}
          />
        }
      />
      {onCancel && cancelLabel && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" stretch="auto" label={cancelLabel} onClick={onCancel} />
        </div>
      )}
    </div>
  );
});
