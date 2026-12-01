import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

export function registrationOrder(entry: string, modules: string[] = []) {
  const files = [entry, ...modules].map(path => ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true));
  const functions = new Map<string, ts.Block>();
  for (const file of files) {
    const visit = (node: ts.Node) => {
      if (ts.isFunctionDeclaration(node) && node.name && node.body) functions.set(node.name.text, node.body);
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  const result: string[] = [];
  const walk = (node: ts.Node, stack: string[] = []) => {
    if (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return;
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const call = node.expression;
      if (ts.isPropertyAccessExpression(call.expression) && ts.isIdentifier(call.expression.expression)
        && call.expression.expression.text === 'app' && ['get', 'post', 'use', 'listen'].includes(call.expression.name.text)) {
        const describe = (argument: ts.Expression) => ts.isStringLiteral(argument) ? argument.text
          : ts.isArrowFunction(argument) || ts.isFunctionExpression(argument) ? `handler:${argument.parameters.length}`
          : ts.isCallExpression(argument) ? argument.expression.getText().replace(/\s/g, '')
          : argument.getText().replace(/\s/g, '');
        result.push([call.expression.name.text, ...call.arguments.map(describe)].join(' '));
        return;
      }
      if (ts.isIdentifier(call.expression)) {
        const name = call.expression.text;
        if (functions.has(name) && !stack.includes(name)) walk(functions.get(name)!, [...stack, name]);
        return;
      }
    }
    ts.forEachChild(node, child => walk(child, stack));
  };
  walk(files[0]);
  return result;
}

export function serverModules(directory = 'server'): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? serverModules(join(directory, entry.name)) : entry.name.endsWith('.ts') ? [join(directory, entry.name)] : []);
}
