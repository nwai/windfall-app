import * as ts from "typescript";

export function jsxOpeningTagText(source: string, tagName: string): string {
  const file = ts.createSourceFile("source.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const matches: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === tagName) {
      matches.push(node.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (matches.length !== 1) throw new Error(`Expected one JSX opening tag for ${tagName}; found ${matches.length}.`);
  return matches[0];
}
