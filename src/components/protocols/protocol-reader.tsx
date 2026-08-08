"use client";

import * as React from "react";
import {
  StepDocumentReader,
  type ReaderDocument,
} from "@/src/components/shared/step-document-reader";
import type { ProtocolStep } from "@/src/lib/db/schema";

interface ProtocolTemplateLike {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  steps: unknown;
  updatedAt: Date | string;
  creator?: { name: string | null } | null;
}

/**
 * Read view for a protocol template.
 *
 * Reading and editing are separate routes rather than one editable page: a
 * protocol is consulted far more often than it is changed, and an editor that
 * opens by default invites accidental edits to a controlled document.
 */
export function ProtocolReader({
  template,
  orgSlug,
}: {
  template: ProtocolTemplateLike;
  orgSlug: string;
}) {
  const doc: ReaderDocument = React.useMemo(() => {
    const steps = (Array.isArray(template.steps) ? template.steps : []) as ProtocolStep[];

    return {
      kind: "protocol",
      id: template.id,
      title: template.name,
      description: template.description,
      category: template.category,
      updatedAt: template.updatedAt,
      authorName: template.creator?.name ?? null,
      steps: steps.map((step, index) => ({
        id: step.id ?? `step-${index}`,
        order: step.order ?? index + 1,
        title: step.title || `Step ${index + 1}`,
        instructions: step.instructions,
        duration: step.duration,
        fields: (step.fields ?? []).map((field) => ({
          id: field.id,
          name: field.name,
          type: field.type,
          unit: field.unit,
          options: field.options,
          required: field.required,
        })),
      })),
    };
  }, [template]);

  return (
    <StepDocumentReader
      doc={doc}
      backHref={`/${orgSlug}/protocols`}
      backLabel="Protocols"
      editHref={`/${orgSlug}/protocols/${template.id}/edit`}
    />
  );
}
