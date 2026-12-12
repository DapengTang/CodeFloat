import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Compartment, EditorState, StateEffect, StateField, RangeSetBuilder } from '@codemirror/state';
import {
  EditorView,
  Decoration,
  DecorationSet,
  GutterMarker,
  gutter,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  placeholder,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, historyField, indentWithTab } from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  Completion,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete';
import {
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  indentUnit,
  foldGutter,
  foldKeymap,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import type { CodeDiagnostic, CodeQuote } from '../types';

const PYTHON_STDLIB_MEMBERS: Record<string, Completion[]> = {
  statistics: ['mean', 'median', 'mode', 'stdev', 'variance'].map((label) => ({
    label,
    type: 'function',
    detail: 'statistics',
  })),
  operator: ['itemgetter', 'attrgetter', 'add', 'mul', 'xor'].map((label) => ({
    label,
    type: 'function',
    detail: 'operator',
  })),
  string: ['ascii_letters', 'ascii_lowercase', 'ascii_uppercase', 'digits', 'punctuation'].map((label) => ({
    label,
    type: 'constant',
    detail: 'string',
  })),
  typing: [
    'List',
    'Dict',
    'Tuple',
    'Optional',
    'Set',
    'DefaultDict',
    'Union',
    'Iterable',
    'Callable',
    'Deque',
  ].map((label) => ({ label, type: 'type', detail: 'typing' })),
  stdin: ['read', 'readline', 'readlines'].map((label) => ({ label, type: 'method', detail: '标准输入' })),
  heapq: [
    { label: 'heapify', type: 'function', detail: '(x) 原地建最小堆' },
    { label: 'heappush', type: 'function', detail: '(heap, item) 入堆' },
    { label: 'heappop', type: 'function', detail: '(heap) 弹出最小值' },
    { label: 'heappushpop', type: 'function', detail: '(heap, item) 先推后弹' },
    { label: 'heapreplace', type: 'function', detail: '(heap, item) 先弹后推' },
    { label: 'nlargest', type: 'function', detail: '(n, iterable, key=None)' },
    { label: 'nsmallest', type: 'function', detail: '(n, iterable, key=None)' },
    { label: 'merge', type: 'function', detail: '(*iterables, key=None)' },
  ],
  bisect: [
    { label: 'bisect_left', type: 'function', detail: '(a, x, lo=0, hi=len(a)) 首个 >= x' },
    { label: 'bisect_right', type: 'function', detail: '(a, x, lo=0, hi=len(a)) 首个 > x' },
    { label: 'bisect', type: 'function', detail: '(a, x) 同 bisect_right' },
    { label: 'insort_left', type: 'function', detail: '(a, x) 保持有序插入左侧' },
    { label: 'insort_right', type: 'function', detail: '(a, x) 保持有序插入右侧' },
    { label: 'insort', type: 'function', detail: '(a, x) 有序插入' },
  ],
  collections: [
    { label: 'deque', type: 'class', detail: '(iterable, maxlen=None) 双端队列' },
    { label: 'defaultdict', type: 'class', detail: '(default_factory) 默认字典' },
    { label: 'Counter', type: 'class', detail: '(iterable) 频次统计' },
    { label: 'OrderedDict', type: 'class', detail: '有序字典' },
    { label: 'namedtuple', type: 'function', detail: '(typename, field_names)' },
  ],
  math: [
    { label: 'inf', type: 'constant', detail: '正无穷 float' },
    { label: 'gcd', type: 'function', detail: '(*integers) 最大公约数' },
    { label: 'lcm', type: 'function', detail: '(*integers) 最小公倍数' },
    { label: 'isqrt', type: 'function', detail: '(n) 整数平方根' },
    { label: 'sqrt', type: 'function', detail: '(x) 平方根' },
    { label: 'ceil', type: 'function', detail: '(x) 向上取整' },
    { label: 'floor', type: 'function', detail: '(x) 向下取整' },
    { label: 'comb', type: 'function', detail: '(n, k) 组合数 C(n,k)' },
    { label: 'perm', type: 'function', detail: '(n, k=None) 排列数 P(n,k)' },
    { label: 'factorial', type: 'function', detail: '(n) 阶乘' },
    { label: 'log2', type: 'function', detail: '(x) 以 2 为底对数' },
    { label: 'prod', type: 'function', detail: '(iterable, start=1) 连乘' },
  ],
  itertools: [
    { label: 'accumulate', type: 'function', detail: '(iterable, func=add, initial=None) 前缀和' },
    { label: 'permutations', type: 'function', detail: '(iterable, r=None) 全排列' },
    { label: 'combinations', type: 'function', detail: '(iterable, r) 组合' },
    { label: 'combinations_with_replacement', type: 'function', detail: '(iterable, r) 可重复组合' },
    { label: 'product', type: 'function', detail: '(*iterables, repeat=1) 笛卡尔积' },
    { label: 'groupby', type: 'function', detail: '(iterable, key=None) 连续分组' },
    { label: 'chain', type: 'function', detail: '(*iterables) 串联迭代' },
    { label: 'pairwise', type: 'function', detail: '(iterable) 相邻元素对' },
  ],
  functools: [
    { label: 'cache', type: 'function', detail: '无界记忆化装饰器' },
    { label: 'lru_cache', type: 'function', detail: '(maxsize=None) 记忆化装饰器' },
    { label: 'cmp_to_key', type: 'function', detail: '(mycmp) 比较函数转 key' },
    { label: 'reduce', type: 'function', detail: '(func, iterable, initial)' },
  ],
  sys: [
    { label: 'stdin', type: 'variable', detail: '标准输入流 (.read() / .readline())' },
    { label: 'stdout', type: 'variable', detail: '标准输出流 (.write())' },
    { label: 'setrecursionlimit', type: 'function', detail: '(limit) 设置递归深度上限' },
    { label: 'maxsize', type: 'constant', detail: '平台最大整数' },
  ],
  re: [
    { label: 'findall', type: 'function', detail: '(pattern, string)' },
    { label: 'search', type: 'function', detail: '(pattern, string)' },
    { label: 'match', type: 'function', detail: '(pattern, string)' },
    { label: 'sub', type: 'function', detail: '(pattern, repl, string)' },
    { label: 'split', type: 'function', detail: '(pattern, string)' },
  ],
};

const PYTHON_COMMON_METHODS: Completion[] = [
  { label: 'append', type: 'method', detail: '(x) 尾部追加' },
  { label: 'appendleft', type: 'method', detail: '(x) deque 头部追加' },
  { label: 'pop', type: 'method', detail: '(i=-1) 弹出元素' },
  { label: 'popleft', type: 'method', detail: '() deque 头部弹出' },
  { label: 'extend', type: 'method', detail: '(iterable) 批量追加' },
  { label: 'sort', type: 'method', detail: '(key=None, reverse=False) 原地排序' },
  { label: 'reverse', type: 'method', detail: '() 原地反转' },
  { label: 'copy', type: 'method', detail: '() 浅拷贝' },
  { label: 'clear', type: 'method', detail: '() 清空' },
  { label: 'index', type: 'method', detail: '(x, start, stop)' },
  { label: 'count', type: 'method', detail: '(x) 统计出现次数' },
  { label: 'get', type: 'method', detail: '(key, default=None) 字典安全取值' },
  { label: 'setdefault', type: 'method', detail: '(key, default=None)' },
  { label: 'items', type: 'method', detail: '() 字典键值对' },
  { label: 'keys', type: 'method', detail: '() 字典键视图' },
  { label: 'values', type: 'method', detail: '() 字典值视图' },
  { label: 'update', type: 'method', detail: '(other) 合并更新' },
  { label: 'add', type: 'method', detail: '(elem) set 添加元素' },
  { label: 'discard', type: 'method', detail: '(elem) set 安全删除' },
  { label: 'remove', type: 'method', detail: '(elem) 删除元素' },
  { label: 'most_common', type: 'method', detail: '(n=None) Counter 高频项' },
  { label: 'split', type: 'method', detail: '(sep=None, maxsplit=-1) 切分字符串' },
  { label: 'strip', type: 'method', detail: '(chars=None) 去除首尾空白' },
  { label: 'join', type: 'method', detail: '(iterable) 拼接字符串' },
  { label: 'replace', type: 'method', detail: '(old, new, count=-1)' },
  { label: 'startswith', type: 'method', detail: '(prefix)' },
  { label: 'endswith', type: 'method', detail: '(suffix)' },
  { label: 'isdigit', type: 'method', detail: '() 是否全数字' },
  { label: 'isalpha', type: 'method', detail: '() 是否全字母' },
  { label: 'isalnum', type: 'method', detail: '() 是否字母或数字' },
  { label: 'lower', type: 'method', detail: '() 转小写' },
  { label: 'upper', type: 'method', detail: '() 转大写' },
  { label: 'read', type: 'method', detail: '() 读取全部输入' },
  { label: 'readline', type: 'method', detail: '() 读取一行输入' },
  { label: 'bit_length', type: 'method', detail: '() 二进制位数' },
  { label: 'bit_count', type: 'method', detail: '() 二进制 1 的个数' },
];

const PYTHON_BUILTIN_COMPLETIONS: Completion[] = [
  { label: 'def', type: 'keyword', detail: '定义函数' },
  { label: 'class', type: 'keyword', detail: '定义类' },
  { label: 'return', type: 'keyword' },
  { label: 'elif', type: 'keyword' },
  { label: 'while', type: 'keyword' },
  { label: 'continue', type: 'keyword' },
  { label: 'break', type: 'keyword' },
  { label: 'lambda', type: 'keyword' },
  { label: 'import', type: 'keyword' },
  { label: 'from', type: 'keyword' },
  { label: 'nonlocal', type: 'keyword' },
  { label: 'global', type: 'keyword' },
  { label: 'yield', type: 'keyword' },
  { label: 'True', type: 'keyword' },
  { label: 'False', type: 'keyword' },
  { label: 'None', type: 'keyword' },
  { label: 'print', type: 'function', detail: '输出到控制台' },
  { label: 'len', type: 'function', detail: '长度' },
  { label: 'range', type: 'function', detail: '(start, stop, step)' },
  { label: 'enumerate', type: 'function', detail: '(iterable, start=0) 带下标遍历' },
  { label: 'zip', type: 'function', detail: '(*iterables) 并行遍历' },
  { label: 'sorted', type: 'function', detail: '(iterable, key=None, reverse=False)' },
  { label: 'reversed', type: 'function', detail: '逆序迭代' },
  { label: 'sum', type: 'function', detail: '(iterable, start=0)' },
  { label: 'min', type: 'function' },
  { label: 'max', type: 'function' },
  { label: 'abs', type: 'function' },
  { label: 'divmod', type: 'function', detail: '(a, b) -> (商, 余数)' },
  { label: 'pow', type: 'function', detail: '(base, exp, mod=None)' },
  { label: 'ord', type: 'function', detail: '(c) 字符转 ASCII' },
  { label: 'chr', type: 'function', detail: '(i) ASCII 转字符' },
  { label: 'any', type: 'function', detail: '(iterable) 任一为真' },
  { label: 'all', type: 'function', detail: '(iterable) 全部为真' },
  { label: 'map', type: 'function', detail: '(func, iterable)' },
  { label: 'filter', type: 'function', detail: '(func, iterable)' },
  { label: 'isinstance', type: 'function', detail: '(obj, cls)' },
  { label: 'int', type: 'type' },
  { label: 'float', type: 'type', detail: 'float("inf")' },
  { label: 'bool', type: 'type' },
  { label: 'str', type: 'type' },
  { label: 'list', type: 'type' },
  { label: 'dict', type: 'type' },
  { label: 'set', type: 'type' },
  { label: 'tuple', type: 'type' },
  { label: 'collections', type: 'namespace', detail: 'deque / defaultdict / Counter' },
  { label: 'defaultdict', type: 'class', detail: 'collections' },
  { label: 'Counter', type: 'class', detail: 'collections' },
  { label: 'deque', type: 'class', detail: 'collections' },
  { label: 'heapq', type: 'namespace', detail: '堆队列' },
  { label: 'heappush', type: 'function', detail: 'heapq.heappush(h, x)' },
  { label: 'heappop', type: 'function', detail: 'heapq.heappop(h)' },
  { label: 'heapify', type: 'function', detail: 'heapq.heapify(h)' },
  { label: 'bisect', type: 'namespace', detail: '二分查找' },
  { label: 'bisect_left', type: 'function', detail: 'bisect.bisect_left(a, x)' },
  { label: 'bisect_right', type: 'function', detail: 'bisect.bisect_right(a, x)' },
  { label: 'itertools', type: 'namespace', detail: 'accumulate / permutations / combinations' },
  { label: 'accumulate', type: 'function', detail: 'itertools 前缀和' },
  { label: 'functools', type: 'namespace', detail: 'cache / lru_cache / cmp_to_key' },
  { label: 'lru_cache', type: 'function', detail: 'functools 记忆化' },
  { label: 'cache', type: 'function', detail: 'functools 无界记忆化' },
  { label: 'math', type: 'namespace', detail: 'inf / gcd / isqrt / comb' },
  { label: 'sys', type: 'namespace', detail: 'stdin / setrecursionlimit' },
  { label: 're', type: 'namespace', detail: '正则表达式' },
  { label: 'ListNode', type: 'class', detail: 'val, next' },
  { label: 'TreeNode', type: 'class', detail: 'val, left, right' },
  { label: 'Optional', type: 'type', detail: 'typing' },
  { label: 'List', type: 'type', detail: 'typing' },
  { label: 'Dict', type: 'type', detail: 'typing' },
  { label: 'Tuple', type: 'type', detail: 'typing' },
  { label: 'Set', type: 'type', detail: 'typing' },
  { label: 'Any', type: 'type', detail: 'typing' },
];

/**
 * Custom completion source:
 * 1. Member completion after `.`: module-specific stdlib APIs (heapq., bisect., math., etc.)
 *    or common Python container/string methods.
 * 2. Identifier + stdlib/builtin completion: combines symbols already typed in the current
 *    document with Python builtins and algorithm stdlib symbols.
 */
export function pythonWordAndBuiltinCompletions(context: CompletionContext): CompletionResult | null {
  const tree = syntaxTree(context.state);
  const token = tree.resolveInner(context.pos, -1);
  if (/Comment|String/.test(token.name)) return null;
  const imported = context.matchBefore(/from\s+(\w+)\s+import\s+[\w, ]*$/);
  if (imported) {
    const moduleName = imported.text.split(/\s+/)[1];
    const options = Object.hasOwn(PYTHON_STDLIB_MEMBERS, moduleName)
      ? PYTHON_STDLIB_MEMBERS[moduleName]
      : null;
    if (options)
      return { from: context.matchBefore(/\w*$/)?.from ?? context.pos, options, validFor: /^\w*$/ };
  }
  // Dot-triggered member completion (e.g. `heapq.`, `sys.stdin.`, `nums.ap`)
  const memberMatch = context.matchBefore(/([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/);
  if (memberMatch) {
    const dotIdx = memberMatch.text.lastIndexOf('.');
    const owner = memberMatch.text.slice(0, dotIdx);
    const from = memberMatch.from + dotIdx + 1;
    const prefix = context.state.sliceDoc(0, context.pos);
    let moduleName = owner;
    for (const alias of prefix.matchAll(/^\s*import\s+(\w+)\s+as\s+(\w+)/gm)) {
      if (alias[2] === owner) moduleName = alias[1];
    }
    const stdlibMembers = Object.hasOwn(PYTHON_STDLIB_MEMBERS, moduleName)
      ? PYTHON_STDLIB_MEMBERS[moduleName]
      : null;
    if (stdlibMembers) {
      return {
        from,
        options: stdlibMembers,
        validFor: /^[A-Za-z0-9_]*$/,
      };
    }
    return {
      from,
      options: PYTHON_COMMON_METHODS,
      validFor: /^[A-Za-z0-9_]*$/,
    };
  }

  const word =
    context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/) ??
    (context.explicit ? { from: context.pos, to: context.pos } : null);
  if (!word) return null;
  if (word.from === word.to && !context.explicit) return null;

  const docText = context.state.doc.toString();
  const seen = new Set<string>();
  const docCompletions: Completion[] = [];

  // CodeMirror already parses the document. Ignore comments, strings and attribute names.
  tree.iterate({
    enter(node) {
      if (node.name !== 'VariableName' || (node.from === word.from && node.to === word.to)) return;
      const label = docText.slice(node.from, node.to);
      if (seen.has(label) || label.length < 2) return;
      const parent = node.node.parent;
      const declaration = parent?.name === 'FunctionDefinition' || parent?.name === 'ClassDefinition';
      const signature = declaration
        ? docText.slice(node.to, Math.min(parent.to, node.to + 160)).match(/^\s*\([^)]*\)/)?.[0]
        : '';
      seen.add(label);
      docCompletions.push({
        label,
        type: !declaration ? 'variable' : parent.name === 'ClassDefinition' ? 'class' : 'function',
        detail: signature || (parent?.name === 'ParamList' ? '参数' : '当前文件'),
        boost: declaration ? 9 : 3,
      });
    },
  });
  for (const label of Object.keys(PYTHON_STDLIB_MEMBERS)) {
    if (!seen.has(label) && label !== 'stdin') {
      docCompletions.push({ label, type: 'namespace', detail: '标准库' });
      seen.add(label);
    }
  }

  const combined: Completion[] = [...docCompletions];
  for (const item of PYTHON_BUILTIN_COMPLETIONS) {
    if (!seen.has(item.label)) {
      combined.push(item);
    }
  }

  return {
    from: word.from,
    options: combined,
    validFor: /^[A-Za-z_][A-Za-z0-9_]*$/,
  };
}

// ---------------------------------------------------------------------------
// Line-Level Diagnostic Highlighting & Gutter Markers
// ---------------------------------------------------------------------------

const setDiagnosticsEffect = StateEffect.define<CodeDiagnostic[]>();

class ErrorDotMarker extends GutterMarker {
  readonly kind: CodeDiagnostic['kind'];
  readonly title: string;

  constructor(kind: CodeDiagnostic['kind'], title: string) {
    super();
    this.kind = kind;
    this.title = title;
  }

  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = `cf-gutter-dot cf-gutter-dot-${this.kind}`;
    el.title = this.title;
    return el;
  }
}

const diagnosticLinesField = StateField.define<{
  decorations: DecorationSet;
  items: CodeDiagnostic[];
}>({
  create() {
    return { decorations: Decoration.none, items: [] };
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setDiagnosticsEffect)) {
        const items = effect.value;
        const builder = new RangeSetBuilder<Decoration>();
        // Deduplicate by line, preferring 'syntax' over 'runtime' if both exist
        const byLine = new Map<number, CodeDiagnostic>();
        for (const d of items) {
          const prev = byLine.get(d.line);
          if (!prev || prev.kind === 'warning' || (prev.kind === 'runtime' && d.kind === 'syntax')) {
            byLine.set(d.line, d);
          }
        }
        const sortedLines = Array.from(byLine.keys()).sort((a, b) => a - b);
        for (const lineNum of sortedLines) {
          if (lineNum >= 1 && lineNum <= tr.state.doc.lines) {
            const line = tr.state.doc.line(lineNum);
            const diag = byLine.get(lineNum)!;
            builder.add(
              line.from,
              line.from,
              Decoration.line({
                attributes: {
                  class: diag.kind === 'syntax' ? 'cf-line-error-syntax' : 'cf-line-error-runtime',
                },
              })
            );
          }
        }
        return { decorations: builder.finish(), items };
      }
    }
    if (tr.docChanged && value.items.length > 0) {
      return { decorations: Decoration.none, items: [] };
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
});

const diagnosticGutter = gutter({
  class: 'cf-diagnostic-gutter',
  markers: (view) => {
    const items = view.state.field(diagnosticLinesField).items;
    const builder = new RangeSetBuilder<GutterMarker>();
    const byLine = new Map<number, CodeDiagnostic>();
    for (const d of items) {
      const prev = byLine.get(d.line);
      if (!prev || prev.kind === 'warning' || (prev.kind === 'runtime' && d.kind === 'syntax')) {
        byLine.set(d.line, d);
      }
    }
    const sortedLines = Array.from(byLine.keys()).sort((a, b) => a - b);
    for (const lineNum of sortedLines) {
      if (lineNum >= 1 && lineNum <= view.state.doc.lines) {
        const line = view.state.doc.line(lineNum);
        const diag = byLine.get(lineNum)!;
        builder.add(line.from, line.from, new ErrorDotMarker(diag.kind, `${diag.title}: ${diag.message}`));
      }
    }
    return builder.finish();
  },
  initialSpacer: () => new ErrorDotMarker('syntax', ''),
});

const lightEditorTheme = [
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: '#ffffff',
        color: '#111318',
      },
      '.cm-content': {
        caretColor: '#2563eb',
        padding: '8px 0',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: '#2563eb',
      },
      '.cm-activeLine': {
        backgroundColor: 'rgba(15, 23, 42, 0.03)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'rgba(15, 23, 42, 0.04)',
        color: '#111318',
      },
      '.cm-gutters': {
        backgroundColor: '#ffffff',
        color: '#9ca3af',
        borderRight: '1px solid rgba(15, 23, 42, 0.06)',
        paddingRight: '4px',
      },
    },
    { dark: false }
  ),
];

const darkEditorTheme = [
  oneDark,
  EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: '#121317',
      },
      '.cm-content': {
        padding: '8px 0',
      },
      '.cm-activeLine': {
        backgroundColor: 'rgba(255, 255, 255, 0.035)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'rgba(255, 255, 255, 0.045)',
        color: '#eceef2',
      },
      '.cm-gutters': {
        backgroundColor: '#121317',
        color: '#525866',
        borderRight: '1px solid rgba(255, 255, 255, 0.05)',
        paddingRight: '4px',
      },
    },
    { dark: true }
  ),
];

export type EditorSessions = Map<
  string,
  { state: ReturnType<EditorState['toJSON']>; top: number; left: number }
>;
// CodeMirror ranges are half-open. Selecting up to the next line's start
// must not attach any text (or a line number) from that line.
export function selectedQuote(state: EditorState): CodeQuote | null {
  const { from, to, empty } = state.selection.main;
  if (empty) return null;
  return {
    code: state.sliceDoc(from, to),
    startLine: state.doc.lineAt(from).number,
    endLine: state.doc.lineAt(to - 1).number,
  };
}

interface CodeEditorProps {
  onQuoteChange: (quote: CodeQuote | null) => void;
  onAsk?: () => void;
  draftKey: string;
  sessions: EditorSessions;
  value: string;
  onChange: (nextValue: string) => void;
  diagnostics: CodeDiagnostic[];
  focusLineRequest: { line: number; seq: number } | null;
  wordWrap: boolean;
  fontSize: number;
  resolvedTheme: 'light' | 'dark';
  onCursorChange: (position: { line: number; column: number }) => void;
  onShortcutRun?: () => void;
  onShortcutCompare?: () => void;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  draftKey,
  sessions,
  value,
  onChange,
  diagnostics,
  focusLineRequest,
  wordWrap,
  fontSize,
  resolvedTheme,
  onCursorChange,
  onAsk,
  onQuoteChange,
  onShortcutRun,
  onShortcutCompare,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapCompartmentRef = useRef(new Compartment());
  const fontCompartmentRef = useRef(new Compartment());
  const themeCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onShortcutRun);
  const onAskRef = useRef(onAsk);
  const onCompareRef = useRef(onShortcutCompare);

  onChangeRef.current = onChange;
  onRunRef.current = onShortcutRun;
  onAskRef.current = onAsk;
  onCompareRef.current = onShortcutCompare;

  useLayoutEffect(() => {
    if (!containerRef.current) return;
    const saved = sessions.get(draftKey);
    const restore = saved?.state.doc === value ? saved : undefined;
    sessions.delete(draftKey);
    const runKeymap = keymap.of([
      {
        key: 'Mod-l',
        run: () => {
          if (!onAskRef.current) return false;
          onAskRef.current();
          return true;
        },
      },
      {
        key: 'Mod-Enter',
        run: () => {
          onRunRef.current?.();
          return true;
        },
      },
      {
        key: 'Mod-Shift-Enter',
        run: () => {
          onCompareRef.current?.();
          return true;
        },
      },
    ]);

    const config = {
      extensions: [
        diagnosticGutter,
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        history(),
        indentUnit.of('    '),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        python(),
        themeCompartmentRef.current.of(resolvedTheme === 'light' ? lightEditorTheme : darkEditorTheme),
        autocompletion({
          override: [pythonWordAndBuiltinCompletions],
          activateOnTyping: true,
        }),
        diagnosticLinesField,
        wrapCompartmentRef.current.of(wordWrap ? EditorView.lineWrapping : []),
        fontCompartmentRef.current.of(
          EditorView.theme({
            '&': { fontSize: `${fontSize}px` },
          })
        ),
        placeholder('# 在此输入 Python 代码（支持自动缩进、语法高亮与已有变量补全）...'),
        runKeymap,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.selectionSet || update.docChanged) {
            if (!update.state.selection.main.empty || !update.startState.selection.main.empty) {
              onQuoteChange(selectedQuote(update.state));
            }
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            onCursorChange({ line: line.number, column: head - line.from + 1 });
          }
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '.cm-scroller': {
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, monospace',
            lineHeight: '1.6',
          },
        }),
      ],
    };
    const state = restore
      ? EditorState.fromJSON(restore.state, config, { history: historyField })
      : EditorState.create({ ...config, doc: value });
    onQuoteChange(selectedQuote(state));
    const head = state.selection.main.head;
    const line = state.doc.lineAt(head);
    onCursorChange({ line: line.number, column: head - line.from + 1 });
    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;

    const frame = requestAnimationFrame(() => {
      if (restore) view.scrollDOM.scrollTo(restore.left, restore.top);
    });
    return () => {
      cancelAnimationFrame(frame);
      sessions.set(draftKey, {
        state: view.state.toJSON({ history: historyField }),
        top: view.scrollDOM.scrollTop,
        left: view.scrollDOM.scrollLeft,
      });
      view.destroy();
      viewRef.current = null;
    };
  }, [draftKey, sessions, onQuoteChange]);

  // Reconfigure theme live
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(
        resolvedTheme === 'light' ? lightEditorTheme : darkEditorTheme
      ),
    });
  }, [resolvedTheme]);

  // Reconfigure word wrapping live
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap]);

  // Reconfigure font size live
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: fontCompartmentRef.current.reconfigure(
        EditorView.theme({ '&': { fontSize: `${fontSize}px` } })
      ),
    });
  }, [fontSize]);

  // Sync external value changes (e.g., switching problem or opening file)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        effects: setDiagnosticsEffect.of([]),
      });
    }
  }, [value]);

  // Apply diagnostics highlights only when explicitly provided (after Run/Compare)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setDiagnosticsEffect.of(diagnostics),
    });
  }, [diagnostics]);

  // Jump to line when clicking an error in the bottom panel
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !focusLineRequest) return;
    const targetLine = Math.max(1, Math.min(focusLineRequest.line, view.state.doc.lines));
    const lineInfo = view.state.doc.line(targetLine);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
    view.focus();
  }, [focusLineRequest]);

  return <div ref={containerRef} className="cf-editor-host" />;
};
