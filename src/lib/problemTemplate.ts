import type { CodeStyleMode, Problem } from '../types';

export function formatAcmStdin(problem: Problem): string {
  const firstArgs = problem.testCases[0]?.args;
  if (!Array.isArray(firstArgs)) return '';
  const lines: string[] = [];
  const token = (value: unknown) => value === '' ? '""' : String(value);
  for (const arg of firstArgs) {
    if (!Array.isArray(arg)) {
      lines.push(String(arg));
      continue;
    }
    const nested = Array.isArray(arg[0]) || problem.judgeType === 'random_list'
      || problem.inputTypes?.[0] === 'List[ListNode]';
    if (nested) {
      lines.push(String(arg.length));
      for (const row of arg) {
        lines.push(Array.isArray(row) ? row.map(token).join(' ') : String(row));
      }
    } else {
      lines.push(arg.map(token).join(' '));
    }
  }
  return lines.join('\n');
}

function buildAcmMainBody(
  paramNames: string[],
  firstArgs: unknown[],
  problem: Problem
): string {
  const { entryPoint, inPlaceArgIndex } = problem;
  const call = `${entryPoint}(${paramNames.join(', ')})`;
  const treeResult = problem.outputType === 'TreeNode' || problem.compareMode === 'balanced_bst';
  const callLines = inPlaceArgIndex !== undefined
    ? `    ${call}\n    print(${paramNames[inPlaceArgIndex]})`
    : `    print(${treeResult ? `tree_to_list(${call})` : call})`;

  // Clean sys.stdin.read().split() patterns for common ACM signatures
  if (paramNames.length === 1) {
    const p0 = paramNames[0];
    const v0 = firstArgs[0];
    if (typeof v0 === 'number') {
      return `    data = sys.stdin.read().split()\n    if not data:\n        return\n    ${p0} = int(data[0])\n${callLines}`;
    }
    if (typeof v0 === 'string') {
      return `    ${p0} = sys.stdin.readline().rstrip("\\r\\n")\n${callLines}`;
    }
    if (Array.isArray(v0) && !Array.isArray(v0[0])) {
      const parse = v0.length === 0 || typeof v0[0] === 'number'
        ? `list(map(int, data))`
        : `["" if word == '""' else word for word in data]`;
      return `    data = sys.stdin.read().split()\n    ${p0} = ${parse}\n${callLines}`;
    }
  }

  if (paramNames.length === 2) {
    const [p0, p1] = paramNames;
    const [v0, v1] = firstArgs;
    if (
      Array.isArray(v0) &&
      !(v0.length > 0 && Array.isArray(v0[0])) &&
      typeof v1 === 'number'
    ) {
      const parse0 =
        v0.length === 0 || typeof v0[0] === 'number'
          ? `list(map(int, data[:-1]))`
          : `data[:-1]`;
      return `    data = sys.stdin.read().split()\n    if not data:\n        return\n    ${p0} = ${parse0}\n    ${p1} = int(data[-1])\n${callLines}`;
    }
    if (typeof v0 === 'number' && typeof v1 === 'number') {
      return `    data = sys.stdin.read().split()\n    if len(data) < 2:\n        return\n    ${p0}, ${p1} = int(data[0]), int(data[1])\n${callLines}`;
    }
    if (typeof v0 === 'string' && typeof v1 === 'string') {
      return `    data = sys.stdin.read()
    lines = data.split("\\n")
    if len(lines) == 1 or (len(lines) == 2 and not lines[1] and len(lines[0].split()) == 2):
        lines = data.split()
    ${p0}, ${p1} = [line.strip() for line in lines[:2]]
${callLines}`;
    }
  }

  // General multi-line sys.stdin parser (for 2D matrices, intervals, etc.)
  const parseLines = paramNames.map((name, i) => {
    const val = firstArgs[i];
    if (typeof val === 'number') return `    ${name} = int(next(it))`;
    if (typeof val === 'string') return `    ${name} = next(it).strip()`;
    if (Array.isArray(val)) {
      if (val.length > 0 && Array.isArray(val[0])) {
        const innerNum = typeof val[0][0] === 'number';
        return innerNum
          ? `    _r = int(next(it))\n    ${name} = [list(map(int, next(it).split())) for _ in range(_r)]`
          : `    _r = int(next(it))\n    ${name} = [next(it).split() for _ in range(_r)]`;
      }
      return val.length === 0 || typeof val[0] === 'number'
        ? `    ${name} = list(map(int, next(it).split()))`
        : `    ${name} = next(it).split()`;
    }
    return `    ${name} = next(it).strip()`;
  });
  return `    lines = sys.stdin.read().splitlines()\n    if not lines:\n        return\n    it = iter(lines)\n${parseLines.join('\n')}\n${callLines}`;
}

function buildTreeListMainBody(problem: Problem, paramNames: string[]): string | null {
  const inTypes = problem.inputTypes || [];
  const outType = problem.outputType;
  const entry = problem.entryPoint;
  const inPlace = problem.inPlaceArgIndex;

  const wrapOut = (expr: string) => {
    if (outType === 'ListNode') return `linked_list_to_list(${expr})`;
    if (outType === 'TreeNode') return `tree_to_list(${expr})`;
    return expr;
  };

  const callArgs = paramNames.join(', ');
  const callBlock = outType === 'TreeNodeVal'
    ? `    result = ${entry}(${callArgs})\n    print(result.val if result is not None else None)`
    : inPlace !== undefined
      ? `    ${entry}(${callArgs})\n    print(${wrapOut(paramNames[inPlace] || paramNames[0])})`
      : `    print(${wrapOut(`${entry}(${callArgs})`)})`;

  if (inTypes.length === 1 && inTypes[0] === 'ListNode' && paramNames.length === 1) {
    return `    data = sys.stdin.read().split()\n    ${paramNames[0]} = build_linked_list(list(map(int, data)))\n${callBlock}`;
  }
  if (inTypes.length === 1 && inTypes[0] === 'ListNode' && paramNames.length === 2) {
    return `    data = sys.stdin.read().split()\n    if not data:\n        return\n    ${paramNames[0]} = build_linked_list(list(map(int, data[:-1])))\n    ${paramNames[1]} = int(data[-1])\n${callBlock}`;
  }
  if (inTypes.length === 2 && inTypes[0] === 'ListNode' && inTypes[1] === 'ListNode') {
    return `    lines = sys.stdin.read().splitlines()\n    ${paramNames[0]} = build_linked_list(list(map(int, lines[0].split()))) if len(lines) > 0 and lines[0].strip() else None\n    ${paramNames[1]} = build_linked_list(list(map(int, lines[1].split()))) if len(lines) > 1 and lines[1].strip() else None\n${callBlock}`;
  }
  if (inTypes.length === 1 && inTypes[0] === 'List[ListNode]') {
    return `    lines = sys.stdin.read().split("\\n")\n    k = int(lines[0])\n    ${paramNames[0]} = [build_linked_list(list(map(int, lines[i + 1].split()))) for i in range(k)]\n${callBlock}`;
  }
  if (inTypes.length === 1 && inTypes[0] === 'TreeNode' && paramNames.length === 1) {
    return `    data = sys.stdin.read().split()\n    vals = [None if x == "null" else int(x) for x in data]\n    ${paramNames[0]} = build_tree(vals)\n${callBlock}`;
  }
  if (inTypes.length === 1 && inTypes[0] === 'TreeNode' && paramNames.length === 2) {
    return `    data = sys.stdin.read().split()\n    if not data:\n        return\n    vals = [None if x == "null" else int(x) for x in data[:-1]]\n    ${paramNames[0]} = build_tree(vals)\n    ${paramNames[1]} = int(data[-1])\n${callBlock}`;
  }
  if (
    inTypes.length === 3 &&
    inTypes[0] === 'TreeNode' &&
    inTypes[1] === 'TreeNodeRef' &&
    inTypes[2] === 'TreeNodeRef'
  ) {
    return `    data = sys.stdin.read().split()\n    if len(data) < 3:\n        return\n    vals = [None if x == "null" else int(x) for x in data[:-2]]\n    ${paramNames[0]} = build_tree(vals)\n    ${paramNames[1]} = find_tree_node(${paramNames[0]}, int(data[-2]))\n    ${paramNames[2]} = find_tree_node(${paramNames[0]}, int(data[-1]))\n${callBlock}`;
  }
  return null;
}

function buildSpecialListMainBody(problem: Problem): string | null {
  const entry = problem.entryPoint;
  if (problem.judgeType === 'cycle_list') {
    const output = problem.outputType === 'CycleNodeIndex'
      ? 'print(next((i for i, node in enumerate(nodes) if node is result), -1))'
      : 'print(result)';
    return `    # 第一行是节点值，第二行是环入口下标（-1 表示无环）
    *values, pos = map(int, sys.stdin.read().split())
    nodes = [ListNode(v) for v in values]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    if 0 <= pos < len(nodes):
        nodes[-1].next = nodes[pos]
    result = ${entry}(nodes[0] if nodes else None)
    ${output}`;
  }
  if (problem.judgeType === 'intersection_list') {
    return `    # 前两行是链表值，后两行是各自独有的节点数
    a, b, skip_a, skip_b = sys.stdin.read().splitlines()
    a, b = list(map(int, a.split())), list(map(int, b.split()))
    i, j = int(skip_a), int(skip_b)
    if a[i:] != b[j:]:
        raise ValueError("两条链表的公共后缀必须相同")
    head_a = head_b = build_linked_list(a[i:])
    for value in reversed(a[:i]):
        head_a = ListNode(value, head_a)
    for value in reversed(b[:j]):
        head_b = ListNode(value, head_b)
    result = ${entry}(head_a, head_b)
    print(result.val if result is not None else None)`;
  }
  if (problem.judgeType === 'random_list') {
    return `    # 首行是节点数，之后每行是节点值和随机指针下标（null 表示空）
    lines = iter(sys.stdin.read().splitlines())
    pairs = [next(lines).split() for _ in range(int(next(lines)))]
    nodes = [Node(int(val)) for val, _ in pairs]
    for i, (_, pos) in enumerate(pairs):
        nodes[i].next = nodes[i + 1] if i + 1 < len(nodes) else None
        nodes[i].random = nodes[int(pos)] if pos != "null" else None
    node = ${entry}(nodes[0] if nodes else None)
    result, indices = [], {}
    while node is not None:
        if id(node) in indices:
            raise ValueError("复制结果的 next 指针形成了环")
        indices[id(node)] = len(result)
        result.append(node)
        node = node.next
    print([[n.val, indices[id(n.random)] if n.random is not None else None] for n in result])`;
  }
  return null;
}

const LIST_NODE_HELPER = `class ListNode:
    def __init__(self, val: int = 0, next: Optional["ListNode"] = None):
        self.val = val
        self.next = next

def build_linked_list(vals: List[int]) -> Optional[ListNode]:
    dummy = cur = ListNode(0)
    for v in vals:
        cur.next = ListNode(v)
        cur = cur.next
    return dummy.next

def linked_list_to_list(head: Optional[ListNode]) -> List[int]:
    res = []
    while head:
        res.append(head.val)
        head = head.next
    return res`;

const RAND_NODE_HELPER = `class Node:
    def __init__(self, x: int = 0, next: Optional["Node"] = None, random: Optional["Node"] = None):
        self.val = int(x)
        self.next = next
        self.random = random`;

const TREE_NODE_HELPER = `class TreeNode:
    def __init__(self, val: int = 0, left: Optional["TreeNode"] = None, right: Optional["TreeNode"] = None):
        self.val = val
        self.left = left
        self.right = right

def build_tree(vals: List[Optional[int]]) -> Optional[TreeNode]:
    if not vals or vals[0] is None:
        return None
    root = TreeNode(vals[0])
    q = deque([root])
    i = 1
    while q and i < len(vals):
        node = q.popleft()
        if i < len(vals) and vals[i] is not None:
            node.left = TreeNode(vals[i])
            q.append(node.left)
        i += 1
        if i < len(vals) and vals[i] is not None:
            node.right = TreeNode(vals[i])
            q.append(node.right)
        i += 1
    return root

def tree_to_list(root: Optional[TreeNode]) -> List[Optional[int]]:
    if not root:
        return []
    res, q = [], deque([root])
    while q:
        node = q.popleft()
        if node is None:
            res.append(None)
        else:
            res.append(node.val)
            q.append(node.left)
            q.append(node.right)
    while res and res[-1] is None:
        res.pop()
    return res`;

const FIND_TREE_NODE_HELPER = `def find_tree_node(root: Optional[TreeNode], val: int) -> Optional[TreeNode]:
    if not root or root.val == val:
        return root
    return find_tree_node(root.left, val) or find_tree_node(root.right, val)`;

function buildExplicitImports(body: string, needSys: boolean): string {
  const lines: string[] = [];
  if (needSys) lines.push('import sys');
  if (/\bdeque\b/.test(body)) lines.push('from collections import deque');
  const typings = ['List', 'Optional', 'Dict', 'Set', 'Tuple'].filter((t) =>
    new RegExp(`\\b${t}\\b`).test(body)
  );
  if (typings.length > 0) {
    lines.push(`from typing import ${typings.join(', ')}`);
  }
  return lines.join('\n');
}

export function buildProblemTemplate(problem: Problem, style: CodeStyleMode): string {
  const helpers: string[] = [];
  const rawStarter = problem.starterCode;
  if (/\bListNode\b/.test(rawStarter)) helpers.push(LIST_NODE_HELPER);
  if (/\bNode\b/.test(rawStarter) && !/\b(?:ListNode|TreeNode)\b/.test(rawStarter)) {
    helpers.push(RAND_NODE_HELPER);
  }
  if (/\bTreeNode\b/.test(rawStarter)) {
    helpers.push(TREE_NODE_HELPER);
    if (problem.inputTypes?.includes('TreeNodeRef')) {
      helpers.push(FIND_TREE_NODE_HELPER);
    }
  }

  if (style === 'class' || problem.judgeType === 'class_design') {
    const body = [...helpers, rawStarter.trimEnd()].join('\n\n');
    const imp = buildExplicitImports(body, false);
    return imp ? `${imp}\n\n${body}\n` : `${body}\n`;
  }

  const lines = rawStarter.split('\n');
  if (!lines[0]?.trim().startsWith('class Solution')) {
    const imp = buildExplicitImports(rawStarter, false);
    return imp ? `${imp}\n\n${rawStarter}` : rawStarter;
  }
  const bodyLines = lines
    .slice(1)
    .map((line) => (line.startsWith('    ') ? line.slice(4) : line));
  if (bodyLines[0]) {
    bodyLines[0] = bodyLines[0]
      .replace(/\(\s*self\s*,\s*/, '(')
      .replace(/\(\s*self\s*\)/, '()');
  }
  const fnCode = bodyLines.join('\n').trimEnd();

  const firstArgs = problem.testCases[0]?.args;
  const signature = bodyLines[0]?.match(/\(([^)]*)\)/);
  const paramNames = (signature?.[1] ?? '').split(',').map((p) => p.split(':')[0].trim()).filter(Boolean);
  let mainBody = buildSpecialListMainBody(problem) ?? buildTreeListMainBody(problem, paramNames);
  if (!mainBody && Array.isArray(firstArgs) && paramNames.length === firstArgs.length) {
    mainBody = buildAcmMainBody(paramNames, firstArgs, problem);
  }
  const mainSection = `def main():\n${mainBody ?? '    pass'}\n\nif __name__ == "__main__":\n    main()`;

  const fullBody = [...helpers, fnCode, mainSection].join('\n\n');
  const imp = buildExplicitImports(fullBody, true);
  return `${imp}\n\n${fullBody}\n`;
}

export function draftKeyFor(problem: Problem, style: CodeStyleMode) {
  return problem.id + ':' + (problem.judgeType === 'class_design' ? 'class' : style);
}
