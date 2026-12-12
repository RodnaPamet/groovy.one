export interface TreeViewNode {
    id: string;
    children?: readonly TreeViewNode[];
    hasChildren?: boolean;
}
