"use client";

import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { SampleTypeTreeView, type SampleTypeNode } from "./sample-type-tree-view";
import { LabIdBuilder } from "./lab-id-builder";
import { FieldRegistryView } from "./field-registry-view";
import type { LabFieldDefinition, LabIdTemplate } from "@/src/lib/db/schema";

/**
 * The three things a laboratory configures, in the order it has to do them.
 *
 * Sample types first, because fields can be narrowed to one and the ID format
 * uses their abbreviations; the ID format next, because registration is
 * blocked without it; the field registry last, because a lab can start
 * receiving specimens with the built-in patient details alone.
 */
export function LabConfigView({
  orgSlug,
  nodes,
  usage,
  workflows,
  templates,
  nextAccession,
  fields,
}: {
  orgSlug: string;
  nodes: SampleTypeNode[];
  usage: Record<string, { total: number; pending: number }>;
  workflows: { id: string; name: string }[];
  templates: LabIdTemplate[];
  nextAccession: number;
  fields: LabFieldDefinition[];
}) {
  const hasTemplate = templates.some((t) => t.active);
  const activeTypes = nodes.filter((n) => n.sampleType.active).length;

  return (
    <Tabs defaultValue="types" className="space-y-6">
      <TabsList>
        <TabsTrigger value="types" className="gap-1.5">
          Sample types
          {activeTypes > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5">{activeTypes}</Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="ids" className="gap-1.5">
          Lab IDs
          {!hasTemplate && (
            <Badge variant="destructive" className="text-[10px] px-1.5">Not set</Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="fields" className="gap-1.5">
          Fields
          {fields.filter((f) => f.active).length > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5">
              {fields.filter((f) => f.active).length}
            </Badge>
          )}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="types" className="mt-0">
        <SampleTypeTreeView
          orgSlug={orgSlug}
          nodes={nodes}
          usage={usage}
          workflows={workflows}
        />
      </TabsContent>

      <TabsContent value="ids" className="mt-0">
        <LabIdBuilder
          orgSlug={orgSlug}
          templates={templates}
          nextAccession={nextAccession}
          sampleTypes={nodes.map((n) => ({
            id: n.sampleType.id,
            name: n.sampleType.name,
            abbreviation: n.sampleType.abbreviation,
          }))}
        />
      </TabsContent>

      <TabsContent value="fields" className="mt-0">
        <FieldRegistryView
          orgSlug={orgSlug}
          fields={fields}
          sampleTypes={nodes.map((n) => ({ id: n.sampleType.id, name: n.sampleType.name }))}
        />
      </TabsContent>
    </Tabs>
  );
}
