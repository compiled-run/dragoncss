// Minimal types for the css-tree 3.2.1 API parity uses: the authored renderer finds class tokens, and env-run.ts substitutes
// titlebar-area values (the package ships none).
declare module 'css-tree' {
  export type CssNode = { readonly type: string; readonly loc?: { readonly start: { readonly offset: number }; readonly end: { readonly offset: number } } | null } & { readonly [key: string]: unknown };
  export interface ListItem<T> {
    readonly data: T;
  }
  export interface List<T> {
    readonly first: T | null;
    createItem(data: T): ListItem<T>;
    replace(oldItem: ListItem<T>, newItem: ListItem<T>): void;
  }
  export function parse(text: string, options?: { positions?: boolean; parseValue?: boolean; parseCustomProperty?: boolean; onParseError?: (error: { message: string }) => void }): CssNode;
  export function generate(node: CssNode): string;
  export function walk(ast: CssNode, options: ((node: CssNode) => void) | { readonly visit: string; enter(node: CssNode, item: ListItem<CssNode> | null, list: List<CssNode> | null): void }): void;
}
