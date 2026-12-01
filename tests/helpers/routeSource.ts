import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** Read real registrations without starting Redis, Steam or scheduled jobs. */
export function routeSource(method: string, path: string) {
  const directory = new URL('../../server/routes/', import.meta.url);
  const files = [new URL('../../server.ts', import.meta.url),
    ...(existsSync(directory) ? readdirSync(directory).filter(name => name.endsWith('.ts')).map(name => new URL(name, directory)) : [])];
  const matches: string[] = [];
  for (const file of files) {
    const ast = ts.createSourceFile(fileURLToPath(file), readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
        const call = node.expression;
        if (ts.isPropertyAccessExpression(call.expression) && call.expression.expression.getText(ast) === 'app'
          && call.expression.name.text === method && call.arguments[0] && ts.isStringLiteral(call.arguments[0])
          && call.arguments[0].text === path) matches.push(node.getText(ast));
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  if (matches.length !== 1) throw new Error(`Expected one ${method} ${path} registration, got ${matches.length}`);
  return matches[0];
}
