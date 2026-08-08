/**
 * Render a declarative template into Lexical's serialized editor state.
 *
 * Deliberately limited to nodes that are unconditionally registered in
 * `components/blocks/editor-x/nodes.ts` — heading, paragraph, text, list,
 * quote and horizontal rule. An unregistered node type throws during
 * deserialization and takes the whole editor down with it, so richer
 * constructs (tables, images) are left for the author to insert.
 */

import type { LibraryTemplate, TemplateSection } from "./types";

const TEXT_FORMAT_BOLD = 1;

type Node = Record<string, unknown>;

function text(value: string, format = 0): Node {
  return {
    detail: 0,
    format,
    mode: "normal",
    style: "",
    text: value,
    type: "text",
    version: 1,
  };
}

function paragraph(children: Node[]): Node {
  return {
    children,
    direction: "ltr",
    format: "",
    indent: 0,
    type: "paragraph",
    version: 1,
    textFormat: 0,
    textStyle: "",
  };
}

function heading(value: string, tag: "h1" | "h2" | "h3"): Node {
  return {
    children: [text(value)],
    direction: "ltr",
    format: "",
    indent: 0,
    type: "heading",
    version: 1,
    tag,
  };
}

function quote(value: string): Node {
  return {
    children: [text(value)],
    direction: "ltr",
    format: "",
    indent: 0,
    type: "quote",
    version: 1,
  };
}

function listItem(children: Node[], value: number): Node {
  return {
    children,
    direction: "ltr",
    format: "",
    indent: 0,
    type: "listitem",
    version: 1,
    value,
  };
}

function list(items: string[], ordered: boolean): Node {
  return {
    children: items.map((item, i) => listItem([text(item)], i + 1)),
    direction: "ltr",
    format: "",
    indent: 0,
    type: "list",
    version: 1,
    listType: ordered ? "number" : "bullet",
    start: 1,
    tag: ordered ? "ol" : "ul",
  };
}

function horizontalRule(): Node {
  return { type: "horizontalrule", version: 1 };
}

/** A labelled blank the author fills in: **Label:** followed by a rule. */
function fieldLine(label: string): Node {
  return paragraph([
    text(`${label}: `, TEXT_FORMAT_BOLD),
    text("_______________________________"),
  ]);
}

function sectionNodes(section: TemplateSection): Node[] {
  const nodes: Node[] = [heading(section.heading, "h2")];

  if (section.intro) nodes.push(paragraph([text(section.intro)]));
  if (section.fields?.length) nodes.push(...section.fields.map(fieldLine));
  if (section.bullets?.length) nodes.push(list(section.bullets, !!section.numbered));
  if (section.note) nodes.push(quote(section.note));

  return nodes;
}

/**
 * Build the editor state for a library template.
 *
 * The header carries the provenance a reviewer looks for first — which standard
 * the form came from and which clause it answers to — because a lab notebook
 * page with no traceable origin is worth very little at audit.
 */
export function templateToEditorState(template: LibraryTemplate): string {
  const children: Node[] = [heading(template.title, "h1")];

  if (template.description) {
    children.push(paragraph([text(template.description)]));
  }

  if (template.framework) {
    const provenance = template.clause
      ? `${template.framework} — ${template.clause}`
      : template.framework;
    children.push(paragraph([text("Standard: ", TEXT_FORMAT_BOLD), text(provenance)]));
  }

  children.push(
    paragraph([
      text("Document owner: ", TEXT_FORMAT_BOLD),
      text("_______________________  "),
      text("Effective date: ", TEXT_FORMAT_BOLD),
      text("_______________"),
    ]),
  );

  children.push(horizontalRule());

  for (const section of template.sections) {
    children.push(...sectionNodes(section));
  }

  return JSON.stringify({
    root: {
      children,
      direction: "ltr",
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  });
}

/** An empty document — the "blank page" path. */
export function blankEditorState(): string {
  return JSON.stringify({
    root: {
      children: [paragraph([])],
      direction: null,
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  });
}
