import type {
  FunctionsResponse,
  FunctionTable,
  FunctionTreeNode,
  FunctionTreeResponse,
  FunctionTrees,
} from '@grafana/flamegraph';

type Int64Json = string | number | undefined;

type CallTreeNodeJson = {
  name?: string;
  total?: Int64Json;
  self?: Int64Json;
  children?: CallTreeNodeJson[];
  hasChildren?: boolean;
};

type FunctionTreeJson = {
  callees?: { root?: CallTreeNodeJson };
  callers?: { root?: CallTreeNodeJson };
};

type FunctionTableJson = {
  total?: Int64Json;
  functions?: Array<{ name?: string; total?: Int64Json; self?: Int64Json }>;
};

export function normalizeFunctionTreeResponse(json: any, diff: boolean): FunctionTreeResponse {
  const tree = diff ? json?.functionTree?.left : json?.functionTree;
  if (!tree) {
    throw new Error('Response contains no function tree');
  }
  if (!diff) {
    return { left: normalizeTrees(tree) };
  }
  const right = json.functionTree.right;
  if (!right) {
    throw new Error('Response contains no function tree for the right profile');
  }
  return { left: normalizeTrees(tree), right: normalizeTrees(right) };
}

export function normalizeFunctionsResponse(json: any, diff: boolean): FunctionsResponse {
  const table = diff ? json?.functions?.left : json?.functions;
  if (!table) {
    throw new Error('Response contains no function table');
  }
  if (!diff) {
    return { left: normalizeTable(table) };
  }
  const right = json.functions.right;
  if (!right) {
    throw new Error('Response contains no function table for the right profile');
  }
  return { left: normalizeTable(table), right: normalizeTable(right) };
}

function normalizeTrees(json: FunctionTreeJson): FunctionTrees {
  const trees: FunctionTrees = {};
  if (json.callees) {
    trees.callees = json.callees.root ? normalizeNode(json.callees.root) : null;
  }
  if (json.callers) {
    trees.callers = json.callers.root ? normalizeNode(json.callers.root) : null;
  }
  return trees;
}

function normalizeNode(json: CallTreeNodeJson): FunctionTreeNode {
  return {
    name: json.name ?? '',
    total: toNumber(json.total),
    self: toNumber(json.self),
    children: (json.children ?? []).map(normalizeNode),
    hasChildren: json.hasChildren === true,
  };
}

function normalizeTable(json: FunctionTableJson): FunctionTable {
  return {
    total: toNumber(json.total),
    functions: (json.functions ?? []).map((f) => ({
      name: f.name ?? '',
      self: toNumber(f.self),
      total: toNumber(f.total),
    })),
  };
}

function toNumber(value: Int64Json): number {
  const number = Number(value ?? 0);
  if (!Number.isSafeInteger(number)) {
    throw new Error(`Invalid value in response: ${value}`);
  }
  return number;
}
