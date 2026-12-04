import type { LibraryScan } from '../../../shared/data';

export interface TreeNode {
  path: string;
  name: string;
  /** File extension without the dot (files only). */
  ext: string;
  isFolder: boolean;
  /** -1 for the root, 0 for top-level items. */
  depth: number;
  /** Folders first, then files. */
  children: TreeNode[];
  /** Folders: every nested audio file path in tree order. */
  leaves: string[];
}

export interface Tree {
  root: TreeNode;
  nodes: Map<string, TreeNode>;
  /** Path -> position in the fully expanded tree. */
  order: Map<string, number>;
}

/** Parent folder of a library path ('' = the root). */
export const dirOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf('/'), 0));

export function buildTree(scan: LibraryScan): Tree {
  const nodes = new Map<string, TreeNode>();
  const make = (path: string, isFolder: boolean, depth: number): TreeNode => {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const dot = isFolder ? -1 : name.lastIndexOf('.');
    const node: TreeNode = {
      path,
      name: dot > 0 ? name.slice(0, dot) : name,
      ext: dot > 0 ? name.slice(dot + 1) : '',
      isFolder,
      depth,
      children: [],
      leaves: [],
    };
    nodes.set(path, node);
    return node;
  };
  const root = make('', true, -1);
  const folder = (path: string): TreeNode => {
    const have = nodes.get(path);
    if (have) return have;
    const parent = folder(dirOf(path));
    const node = make(path, true, parent.depth + 1);
    parent.children.push(node);
    return node;
  };
  for (const p of scan.folders) folder(p);
  for (const f of scan.files) {
    const parent = folder(dirOf(f.path));
    parent.children.push(make(f.path, false, parent.depth + 1));
  }

  const order = new Map<string, number>();
  let i = 0;
  const walk = (n: TreeNode): void => {
    for (const c of n.children) {
      order.set(c.path, i++);
      if (c.isFolder) {
        walk(c);
        for (const leaf of c.leaves) n.leaves.push(leaf);
      } else {
        n.leaves.push(c.path);
      }
    }
  };
  walk(root);
  return { root, nodes, order };
}

/** Whether the dragged `paths` may be moved into folder `dest` ('' = root): not into themselves or their subfolders, and not where all of them already are. */
export function canMoveTo(paths: readonly string[], dest: string): boolean {
  return paths.length > 0 && !paths.some((p) => dest === p || dest.startsWith(p + '/')) && !paths.every((p) => dirOf(p) === dest);
}

/** The rows that are visible when only the folders in `expanded` are open. */
export function visibleRows(root: TreeNode, expanded: ReadonlySet<string>): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: TreeNode): void => {
    for (const c of n.children) {
      out.push(c);
      if (c.isFolder && expanded.has(c.path)) walk(c);
    }
  };
  walk(root);
  return out;
}
