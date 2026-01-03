import { Notebook, NotebookType } from "@/src/types";
import { TreeDataItem } from "@/components/tree-view";
import { IconFolder, IconFileText } from "@tabler/icons-react";

export type ExtendedTreeDataItem = TreeDataItem & {
    type: NotebookType;
};

export function buildNotebookTree(notebooks: Notebook[]): ExtendedTreeDataItem[] {
  const map = new Map<string, ExtendedTreeDataItem>();
  const roots: ExtendedTreeDataItem[] = [];

  // Initialize map
  notebooks.forEach((nb) => {
    const item: ExtendedTreeDataItem = {
      id: nb.id,
      name: nb.title,
      type: nb.type,
      icon: nb.type === "FOLDER" ? IconFolder : IconFileText,
    };
    
    // Only folders can have children
    if (nb.type === "FOLDER") {
        item.children = [];
    }
    
    map.set(nb.id, item);
  });

  // Build hierarchy
  notebooks.forEach((nb) => {
    const item = map.get(nb.id)!;
    if (nb.parentId && map.has(nb.parentId)) {
      const parent = map.get(nb.parentId)!;
      // Safety check: only push if parent is actually a folder
      if (parent.type === "FOLDER" && parent.children) {
        parent.children.push(item);
      } else {
        // If parent isn't a folder, treat as root to avoid losing data
        roots.push(item);
      }
    } else {
      roots.push(item);
    }
  });

  return roots;
}
