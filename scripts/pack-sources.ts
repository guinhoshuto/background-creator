// Which code draws a composition (issue #53). The props hash of a finished pack file says nothing of the code that drew
// it: on 2026-12-29 two packs had their artwork simplified after a render, and every old file still matched the plan.
// render:pack records, per file, a hash of the composition's module and of everything it imports inside the repo, and
// compares it before it keeps or copies a finished file (staleFiles and fileSource, pack-plan.ts).
// The hash covers what the modules say, not how: comments, line breaks and spaces between tokens do not enter it. It is
// per module, so a change in a shared one reaches every composition that imports it, whether its drawing changes or not.
// It does not see package versions, src/catalog.tsx itself, nor files read at run time (staticFile, public/).
// No side effects on import.
import {createHash} from 'node:crypto';
import {readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/** The hash of the sources that draw a composition, by its id. */
export type SourcesHash = (composition: string) => string;

const CATALOG = 'src/catalog.tsx';
/** The catalog's registries: each property is a composition id, and the names in its value are what draws it. */
const REGISTRIES = ['backgroundCatalog', 'overlayCatalog'];
const RESOLVED_AS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

/** One import or re-export of a repo module. `names`: exported name here to name there; null for all of them (`*`). */
type Edge = {specifier: string; names: ReadonlyMap<string, string> | null};
/** `barrel`: the module only passes other modules' names on, so it draws nothing and only the asked names are followed. */
type Module = {hash: string; edges: Edge[]; barrel: boolean};

const parse = (file: string) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** The names an import binds here, by local name; types are erased from the bundle, so they never count. */
const importedNames = (clause: ts.ImportClause): Edge['names'] => {
  const names = new Map<string, string>();
  if (clause.isTypeOnly) return names;
  if (clause.name) names.set(clause.name.text, 'default');
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) return null;
  for (const element of bindings?.elements ?? []) if (!element.isTypeOnly) names.set(element.name.text, (element.propertyName ?? element.name).text);
  return names;
};

const exportedNames = (statement: ts.ExportDeclaration): Edge['names'] => {
  if (statement.isTypeOnly) return new Map();
  if (!statement.exportClause || ts.isNamespaceExport(statement.exportClause)) return null;
  return new Map(statement.exportClause.elements.filter((element) => !element.isTypeOnly)
    .map((element) => [element.name.text, (element.propertyName ?? element.name).text]));
};

/** The edge of an import or export statement; undefined for a package, for types alone and for any other statement. */
const edgeOf = (statement: ts.Statement): Edge | undefined => {
  if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return undefined;
  const target = statement.moduleSpecifier;
  if (!target || !ts.isStringLiteral(target) || !target.text.startsWith('.')) return undefined;
  const names = ts.isExportDeclaration(statement) ? exportedNames(statement)
    // `import './x'` binds nothing and runs the module.
    : statement.importClause ? importedNames(statement.importClause) : null;
  return names?.size === 0 ? undefined : {specifier: target.text, names};
};

const readModule = (file: string): Module => {
  const hash = createHash('sha256');
  if (file.endsWith('.json')) return {hash: hash.update(readFileSync(file)).digest('hex'), edges: [], barrel: false};
  const source = parse(file);
  const edges = source.statements.map(edgeOf).filter((edge) => edge !== undefined);
  const walk = (node: ts.Node) => {
    // The parser hangs JSDoc on the statement it documents.
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [target] = node.arguments;
      if (target && ts.isStringLiteral(target) && target.text.startsWith('.')) edges.push({specifier: target.text, names: null});
    }
    const children = node.getChildren(source);
    if (children.length === 0) hash.update(`${node.getText(source)}\0`);
    else children.forEach(walk);
  };
  walk(source);
  const barrel = source.statements.length > 0
    && source.statements.every((statement) => ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined);
  return {hash: hash.digest('hex'), edges, barrel};
};

const isFile = (file: string) => statSync(file, {throwIfNoEntry: false})?.isFile() === true;

const resolveFrom = (from: string, specifier: string) => {
  const base = path.resolve(path.dirname(from), specifier);
  const found = RESOLVED_AS.map((suffix) => base + suffix).find(isFile);
  if (found === undefined) throw new Error(`${from} imports "${specifier}", which is not there.`);
  return found;
};

/** What a barrel passes on through `edge` when `wanted` is asked of it: null for everything, an empty list for nothing. */
const passedOn = (edge: Edge, wanted: readonly string[] | null) => {
  if (edge.names === null) return wanted;
  if (wanted === null) return [...edge.names.values()];
  return wanted.flatMap((name) => edge.names!.get(name) ?? []);
};

/** The imports behind each composition id: the names its value in the catalog's registries uses. */
const catalogEntries = (catalog: string) => {
  const source = parse(catalog);
  const bindings = new Map<string, {specifier: string; name: string | null}>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const edge = edgeOf(statement);
    if (edge?.names === null) throw new Error(`${CATALOG} imports "${edge.specifier}" whole: import the names it uses.`);
    for (const [local, name] of edge?.names ?? []) bindings.set(local, {specifier: edge!.specifier, name});
  }
  const entries = new Map<string, {specifier: string; name: string | null}[]>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const {name, initializer} of statement.declarationList.declarations) {
      if (!ts.isIdentifier(name) || !REGISTRIES.includes(name.text) || !initializer) continue;
      let value: ts.Expression = initializer;
      while (ts.isSatisfiesExpression(value) || ts.isAsExpression(value)) value = value.expression;
      if (!ts.isObjectLiteralExpression(value)) continue;
      for (const property of value.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const used = new Set<string>();
        const walk = (node: ts.Node) => {
          if (ts.isIdentifier(node) && bindings.has(node.text)) used.add(node.text);
          node.forEachChild(walk);
        };
        walk(property.initializer);
        entries.set(property.name.getText(source), [...used].map((local) => bindings.get(local)!));
      }
    }
  }
  return entries;
};

/**
 * The repo files that draw each of `compositions`, sorted, with the hash of each: the modules its catalog entry names
 * and what they import, types and barrels left out. Read all at once, so the answer stays the code of one moment.
 */
export const readSources = (root: string, compositions: Iterable<string>): Map<string, Map<string, string>> => {
  const catalog = path.join(root, CATALOG);
  const entries = catalogEntries(catalog);
  const modules = new Map<string, Module>();
  const moduleAt = (file: string) => {
    const known = modules.get(file) ?? readModule(file);
    modules.set(file, known);
    return known;
  };
  const sources = new Map<string, Map<string, string>>();
  for (const composition of new Set(compositions)) {
    const found = new Map<string, string>();
    const asked = new Set<string>();
    const visit = (file: string, wanted: readonly string[] | null) => {
      const module = moduleAt(file);
      const key = module.barrel ? `${file}\0${wanted?.join() ?? '*'}` : file;
      if (asked.has(key)) return;
      asked.add(key);
      if (!module.barrel) found.set(path.relative(root, file), module.hash);
      for (const edge of module.edges) {
        const names = module.barrel ? passedOn(edge, wanted) : edge.names && [...edge.names.values()];
        if (names === null || names.length > 0) visit(resolveFrom(file, edge.specifier), names);
      }
    };
    for (const {specifier, name} of entries.get(composition) ?? []) visit(resolveFrom(catalog, specifier), name === null ? null : [name]);
    if (found.size === 0) throw new Error(`${CATALOG} does not say which module draws ${composition}, so its sources have no hash.`);
    sources.set(composition, new Map([...found].sort(([a], [b]) => (a < b ? -1 : 1))));
  }
  return sources;
};

/** The sources hash of each of `compositions` as the checkout has them now; asking for another one throws. */
export const openSources = (root: string, compositions: Iterable<string>): SourcesHash => {
  const hashes = new Map([...readSources(root, compositions)].map(([composition, files]) => {
    const hash = createHash('sha256');
    for (const [file, content] of files) hash.update(`${file}\0${content}\n`);
    return [composition, hash.digest('hex')];
  }));
  return (composition) => {
    const hash = hashes.get(composition);
    if (hash === undefined) throw new Error(`The sources of ${composition} were not read.`);
    return hash;
  };
};
