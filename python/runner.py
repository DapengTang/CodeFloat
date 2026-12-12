#!/usr/bin/env python3
"""
CodeFloat Python Engine
- Static syntax & undefined-name checking (AST-based, zero external deps)
- Direct code execution (Run mode)
- Problem test-case judge (Compare mode) supporting:
  - Standard functions & Solution methods
  - ListNode, CycleListNode, IntersectionLists, RandomNode (138)
  - TreeNode, TreeNodeRef (236), balanced_bst (108)
  - In-place modification (283, 189, 73, 48, 114, 75, 31)
  - Class design problems (146 LRUCache, 155 MinStack, 208 Trie, 295 MedianFinder)
  - Flexible output comparison (exact, unordered, unordered_nested, float, one_of, balanced_bst)
"""

import ast
import builtins
import collections
import contextlib
import copy
import heapq
import io
import itertools
import json
import math
import sys
import time
import traceback
import typing
from typing import Any, Dict, List, Optional, Set, Tuple


# ---------------------------------------------------------------------------
# Standard Algorithm Helper Data Structures
# ---------------------------------------------------------------------------

class ListNode:
    def __init__(self, val: int = 0, next: Optional["ListNode"] = None):
        self.val = val
        self.next = next

    def __repr__(self) -> str:
        return f"ListNode({self.val})"


class Node:
    """Random linked list node (LC 138)."""

    def __init__(
        self,
        x: int = 0,
        next: Optional["Node"] = None,
        random: Optional["Node"] = None,
    ):
        self.val = int(x)
        self.next = next
        self.random = random

    def __repr__(self) -> str:
        return f"Node({self.val})"


class TreeNode:
    def __init__(
        self,
        val: int = 0,
        left: Optional["TreeNode"] = None,
        right: Optional["TreeNode"] = None,
    ):
        self.val = val
        self.left = left
        self.right = right

    def __repr__(self) -> str:
        return f"TreeNode({self.val})"


def build_linked_list(values: Optional[List[Any]], node_cls=ListNode) -> Optional[Any]:
    if not values:
        return None
    dummy = node_cls(0)
    curr = dummy
    for v in values:
        curr.next = node_cls(v)
        curr = curr.next
    return dummy.next


def build_cycle_list(values: List[Any], pos: int, node_cls=ListNode) -> Tuple[Optional[Any], List[Any]]:
    if not values:
        return None, []
    nodes = [node_cls(v) for v in values]
    for i in range(len(nodes) - 1):
        nodes[i].next = nodes[i + 1]
    if 0 <= pos < len(nodes):
        nodes[-1].next = nodes[pos]
    return nodes[0], nodes


def build_intersection_lists(
    list_a: List[Any], list_b: List[Any], skip_a: int, skip_b: int, node_cls=ListNode
) -> Tuple[Optional[Any], Optional[Any]]:
    common_vals = list_a[skip_a:] if skip_a < len(list_a) else []
    common_head = build_linked_list(common_vals, node_cls=node_cls)

    head_a = build_linked_list(list_a[:skip_a], node_cls=node_cls)
    if head_a is None:
        head_a = common_head
    else:
        curr = head_a
        while curr.next:
            curr = curr.next
        curr.next = common_head

    head_b = build_linked_list(list_b[:skip_b], node_cls=node_cls)
    if head_b is None:
        head_b = common_head
    else:
        curr = head_b
        while curr.next:
            curr = curr.next
        curr.next = common_head

    return head_a, head_b


def build_random_list(pairs: List[List[Optional[int]]], node_cls=Node) -> Optional[Any]:
    if not pairs:
        return None
    nodes = [node_cls(p[0]) for p in pairs]
    for i in range(len(nodes) - 1):
        nodes[i].next = nodes[i + 1]
    for i, p in enumerate(pairs):
        if p[1] is not None and 0 <= p[1] < len(nodes):
            nodes[i].random = nodes[p[1]]
    return nodes[0]


def random_list_to_pairs(head: Optional[Node], originals: Dict[int, Node]) -> Any:
    nodes = []
    indices = {}
    while head is not None:
        if id(head) in originals:
            return "复制结果复用了原链表节点"
        if id(head) in indices:
            return "复制结果的 next 指针形成了环"
        indices[id(head)] = len(nodes)
        nodes.append(head)
        head = head.next
    pairs = []
    for node in nodes:
        if node.random is not None and id(node.random) not in indices:
            return "random 指向了复制链表以外的节点"
        pairs.append([node.val, indices.get(id(node.random))])
    return pairs


def linked_list_to_list(head: Optional[ListNode], max_nodes: int = 10000) -> List[Any]:
    out = []
    seen = set()
    curr = head
    while curr is not None:
        if id(curr) in seen:
            raise ValueError("返回链表中存在环，请检查 next 指针")
        if len(out) >= max_nodes:
            raise ValueError("返回链表超过节点数量上限")
        seen.add(id(curr))
        out.append(curr.val)
        curr = curr.next
    return out


def build_tree(values: Optional[List[Any]], node_cls=TreeNode) -> Optional[Any]:
    if not values or values[0] is None:
        return None
    root = node_cls(values[0])
    q = collections.deque([root])
    i = 1
    while q and i < len(values):
        node = q.popleft()
        if i < len(values) and values[i] is not None:
            node.left = node_cls(values[i])
            q.append(node.left)
        i += 1
        if i < len(values) and values[i] is not None:
            node.right = node_cls(values[i])
            q.append(node.right)
        i += 1
    return root


def find_tree_node(root: Optional[TreeNode], val: Any) -> Optional[TreeNode]:
    if root is None:
        return None
    if root.val == val:
        return root
    return find_tree_node(root.left, val) or find_tree_node(root.right, val)


def tree_to_list(root: Optional[TreeNode]) -> List[Any]:
    if root is None:
        return []
    out: List[Any] = []
    seen = set()
    q = collections.deque([root])
    while q:
        node = q.popleft()
        if node is None:
            out.append(None)
        else:
            if id(node) in seen:
                raise ValueError("返回的树存在环或重复引用了同一节点")
            seen.add(id(node))
            out.append(node.val)
            q.append(node.left)
            q.append(node.right)
    while out and out[-1] is None:
        out.pop()
    return out


def is_valid_balanced_bst(root: Optional[TreeNode], expected_sorted: List[int]) -> bool:
    inorder: List[int] = []

    def check(node: Optional[TreeNode]) -> Tuple[bool, int]:
        if node is None:
            return True, 0
        ok_l, hl = check(node.left)
        inorder.append(node.val)
        ok_r, hr = check(node.right)
        return ok_l and ok_r and abs(hl - hr) <= 1, max(hl, hr) + 1

    ok, _ = check(root)
    return ok and inorder == expected_sorted


# ---------------------------------------------------------------------------
# Static Checker (Syntax + Indentation + Undefined Variables)
# ---------------------------------------------------------------------------

PREDEFINED_NAMES: Set[str] = (
    set(dir(builtins))
    | {
        "__name__",
        "__file__",
        "__doc__",
        "__package__",
    }
)


def _translate_syntax_error(err: SyntaxError) -> Tuple[str, str]:
    msg = err.msg or str(err)
    if isinstance(err, IndentationError):
        return "缩进错误", f"缩进不规范（{msg}），请检查空格/Tab 对齐。"
    if "expected ':'" in msg or "invalid syntax" in msg:
        return "语法错误", f"语法解析失败（{msg}），请检查冒号、括号或关键字拼写。"
    if "EOL while scanning" in msg or "unterminated string" in msg:
        return "字符串未闭合", f"字符串引号未闭合（{msg}）。"
    if "was never closed" in msg or "unexpected EOF" in msg:
        return "括号未闭合", f"括号或代码块未闭合（{msg}）。"
    return "语法错误", f"语法错误：{msg}"


class UndefinedNameChecker(ast.NodeVisitor):
    """Lightweight scope-aware undefined variable detector."""

    def __init__(self, extra_globals: Set[str]):
        self.scopes: List[Set[str]] = [set(PREDEFINED_NAMES) | extra_globals]
        self.diagnostics: List[Dict[str, Any]] = []
        self.reported: Set[Tuple[int, str]] = set()

    def _is_defined(self, name: str) -> bool:
        for scope in reversed(self.scopes):
            if name in scope:
                return True
        return False

    def _define(self, name: str) -> None:
        if name:
            self.scopes[-1].add(name)

    def _define_target(self, target: ast.AST) -> None:
        if isinstance(target, ast.Name):
            self._define(target.id)
        elif isinstance(target, (ast.Tuple, ast.List)):
            for elt in target.elts:
                self._define_target(elt)
        elif isinstance(target, ast.Starred):
            self._define_target(target.value)

    def _predeclare_block(self, body: List[ast.stmt]) -> None:
        for node in body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                self._define(node.name)
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    self._define(alias.asname or alias.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom):
                for alias in node.names:
                    if alias.name == "*":
                        self._define("__WILDCARD_IMPORT__")
                    else:
                        self._define(alias.asname or alias.name)
            elif isinstance(node, ast.Assign):
                for t in node.targets:
                    self._define_target(t)
            elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
                self._define(node.target.id)
            elif isinstance(node, (ast.Global, ast.Nonlocal)):
                for n in node.names:
                    self._define(n)

    def _has_wildcard(self) -> bool:
        return any("__WILDCARD_IMPORT__" in s for s in self.scopes)

    def visit_Module(self, node: ast.Module) -> None:
        self._predeclare_block(node.body)
        for stmt in node.body:
            self.visit(stmt)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._define(node.name)
        for dec in node.decorator_list:
            self.visit(dec)
        for d in node.args.defaults + [x for x in node.args.kw_defaults if x is not None]:
            self.visit(d)
        func_scope: Set[str] = set()
        for arg in (
            list(getattr(node.args, "posonlyargs", []))
            + list(node.args.args)
            + list(node.args.kwonlyargs)
        ):
            func_scope.add(arg.arg)
        if node.args.vararg:
            func_scope.add(node.args.vararg.arg)
        if node.args.kwarg:
            func_scope.add(node.args.kwarg.arg)

        self.scopes.append(func_scope)
        self._predeclare_block(node.body)
        for stmt in node.body:
            self.visit(stmt)
        self.scopes.pop()

    visit_AsyncFunctionDef = visit_FunctionDef

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        self._define(node.name)
        for base in node.bases:
            self.visit(base)
        for dec in node.decorator_list:
            self.visit(dec)
        self.scopes.append(set())
        self._predeclare_block(node.body)
        for stmt in node.body:
            self.visit(stmt)
        self.scopes.pop()

    def visit_Lambda(self, node: ast.Lambda) -> None:
        for d in node.args.defaults + [x for x in node.args.kw_defaults if x is not None]:
            self.visit(d)
        lam_scope: Set[str] = set()
        for arg in (
            list(getattr(node.args, "posonlyargs", []))
            + list(node.args.args)
            + list(node.args.kwonlyargs)
        ):
            lam_scope.add(arg.arg)
        if node.args.vararg:
            lam_scope.add(node.args.vararg.arg)
        if node.args.kwarg:
            lam_scope.add(node.args.kwarg.arg)
        self.scopes.append(lam_scope)
        self.visit(node.body)
        self.scopes.pop()

    def _visit_comprehension(self, generators: List[ast.comprehension], elts: List[ast.AST]) -> None:
        self.scopes.append(set())
        for gen in generators:
            self.visit(gen.iter)
            self._define_target(gen.target)
            for cond in gen.ifs:
                self.visit(cond)
        for elt in elts:
            self.visit(elt)
        self.scopes.pop()

    def visit_ListComp(self, node: ast.ListComp) -> None:
        self._visit_comprehension(node.generators, [node.elt])

    def visit_SetComp(self, node: ast.SetComp) -> None:
        self._visit_comprehension(node.generators, [node.elt])

    def visit_GeneratorExp(self, node: ast.GeneratorExp) -> None:
        self._visit_comprehension(node.generators, [node.elt])

    def visit_DictComp(self, node: ast.DictComp) -> None:
        self._visit_comprehension(node.generators, [node.key, node.value])

    def visit_For(self, node: ast.For) -> None:
        self.visit(node.iter)
        self._define_target(node.target)
        for stmt in node.body:
            self.visit(stmt)
        for stmt in node.orelse:
            self.visit(stmt)

    visit_AsyncFor = visit_For

    def visit_With(self, node: ast.With) -> None:
        for item in node.items:
            self.visit(item.context_expr)
            if item.optional_vars:
                self._define_target(item.optional_vars)
        for stmt in node.body:
            self.visit(stmt)

    visit_AsyncWith = visit_With

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        if node.type:
            self.visit(node.type)
        if node.name:
            self._define(node.name)
        for stmt in node.body:
            self.visit(stmt)

    def visit_Assign(self, node: ast.Assign) -> None:
        self.visit(node.value)
        for t in node.targets:
            if isinstance(t, ast.Subscript):
                self.visit(t.value)
                self.visit(t.slice)
            elif isinstance(t, ast.Attribute):
                self.visit(t.value)
            else:
                self._define_target(t)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        if node.value:
            self.visit(node.value)
        self._define_target(node.target)

    def visit_NamedExpr(self, node: ast.NamedExpr) -> None:
        self.visit(node.value)
        self._define_target(node.target)

    def visit_Name(self, node: ast.Name) -> None:
        if isinstance(node.ctx, ast.Load):
            if not self._has_wildcard() and not self._is_defined(node.id):
                key = (node.lineno, node.id)
                if key not in self.reported:
                    self.reported.add(key)
                    self.diagnostics.append(
                        {
                            "line": node.lineno,
                            "col": node.col_offset + 1,
                            "kind": "warning",
                            "title": "名称可能未定义",
                            "message": f"变量或名称 `{node.id}` 可能尚未定义，请检查拼写或作用域。",
                        }
                    )


def check_static(code: str, problem_mode: bool = False) -> List[Dict[str, Any]]:
    _ = problem_mode
    try:
        tree = ast.parse(code, filename="<user_code>")
        compile(tree, "<user_code>", "exec")
    except SyntaxError as err:
        title, message = _translate_syntax_error(err)
        return [
            {
                "line": err.lineno or 1,
                "col": err.offset or 1,
                "kind": "syntax",
                "title": title,
                "message": message,
            }
        ]

    checker = UndefinedNameChecker(set())
    checker.visit(tree)
    return checker.diagnostics


# ---------------------------------------------------------------------------
# Runtime Execution & Judge Helpers
# ---------------------------------------------------------------------------

class _OutputBuffer(io.StringIO):
    """Bound debug output even when user code repeatedly prints in a loop."""

    LIMIT = 1_000_000

    def write(self, text: str) -> int:
        remaining = self.LIMIT - self.tell()
        if len(text) <= remaining:
            return super().write(text)
        if remaining >= 0:
            super().write(text[:remaining] + "\n[输出过长，已截断]\n")
        return len(text)


def _extract_user_error(exc: BaseException) -> Dict[str, Any]:
    tb_list = traceback.extract_tb(exc.__traceback__)
    line_no = 1
    for frame in reversed(tb_list):
        if frame.filename == "<user_code>":
            line_no = frame.lineno or 1
            break
    exc_type = type(exc).__name__
    exc_msg = str(exc)
    friendly_map = {
        "NameError": "未定义名称",
        "TypeError": "类型错误",
        "IndexError": "下标越界",
        "KeyError": "字典键不存在",
        "ZeroDivisionError": "除以零错误",
        "ValueError": "数值转换/值错误",
        "AttributeError": "属性不存在",
        "RecursionError": "递归深度超限",
        "EOFError": "标准输入行数不足（input() 读到末尾）",
    }
    title = friendly_map.get(exc_type, f"运行错误 ({exc_type})")
    return {
        "line": line_no,
        "col": 1,
        "kind": "runtime",
        "title": title,
        "message": f"{exc_type}: {exc_msg}",
    }


def _build_exec_env(problem_mode: bool, module_name: str = "__main__") -> Dict[str, Any]:
    """Pure standard Python execution environment with zero hidden pre-injections."""
    _ = problem_mode
    return {"__name__": module_name}


def _resolve_callable(env: Dict[str, Any], entry_point: str):
    if "Solution" in env and isinstance(env["Solution"], type):
        inst = env["Solution"]()
        if hasattr(inst, entry_point):
            return getattr(inst, entry_point)
    if entry_point in env and callable(env[entry_point]):
        return env[entry_point]
    return None


def _format_val(val: Any) -> str:
    try:
        return json.dumps(val, ensure_ascii=False)
    except TypeError:
        return repr(val)


def _normalize_for_compare(value: Any, compare_mode: str) -> Any:
    if compare_mode == "unordered" and isinstance(value, list):
        return sorted(value, key=lambda x: json.dumps(x, sort_keys=True, default=str))
    if compare_mode == "unordered_nested" and isinstance(value, list):
        inner = [
            sorted(item, key=lambda x: json.dumps(x, sort_keys=True, default=str))
            if isinstance(item, list)
            else item
            for item in value
        ]
        return sorted(inner, key=lambda x: json.dumps(x, sort_keys=True, default=str))
    return value


def _outputs_match(actual: Any, expected: Any, compare_mode: str) -> bool:
    if compare_mode == "float":
        try:
            return math.isclose(float(actual), float(expected), rel_tol=1e-5, abs_tol=1e-5)
        except (TypeError, ValueError):
            return False
    if compare_mode == "one_of" and isinstance(expected, list):
        return actual in expected
    return _normalize_for_compare(actual, compare_mode) == _normalize_for_compare(
        expected, compare_mode
    )


def _run_single_case(
    env: Dict[str, Any], problem: Dict[str, Any], case: Dict[str, Any]
) -> Tuple[bool, Any, Any, str]:
    """Execute a single test case and return (matched, actual_display_val, expected_val, input_display)."""
    judge_type = problem.get("judgeType", "function")
    compare_mode = problem.get("compareMode", "exact")
    expected = case["expected"]

    if judge_type == "class_design":
        cls_name = problem["entryPoint"]
        cls = env.get(cls_name)
        if not isinstance(cls, type):
            raise RuntimeError(f"未找到类 `{cls_name}`")
        commands = case["args"][0]
        cmd_args = case["args"][1]
        input_display = f"ops={_format_val(commands)}, args={_format_val(cmd_args)}"
        inst = None
        actual_list = []
        for cmd, c_args in zip(commands, cmd_args):
            if cmd == cls_name:
                inst = cls(*c_args)
                actual_list.append(None)
            else:
                res = getattr(inst, cmd)(*c_args)
                if isinstance(res, float):
                    res = round(res, 5)
                actual_list.append(res)
        matched = actual_list == expected
        return matched, actual_list, expected, input_display

    fn = _resolve_callable(env, problem.get("entryPoint", ""))
    if fn is None:
        raise RuntimeError(f"未找到 `Solution.{problem.get('entryPoint')}` 或顶层函数")

    raw_args = copy.deepcopy(case["args"])
    input_display = ", ".join(_format_val(a) for a in case["args"])

    list_node_cls = env.get("ListNode") if isinstance(env.get("ListNode"), type) else ListNode
    tree_node_cls = env.get("TreeNode") if isinstance(env.get("TreeNode"), type) else TreeNode
    rand_node_cls = env.get("Node") if isinstance(env.get("Node"), type) else Node

    if judge_type == "cycle_list":
        vals, pos = raw_args[0], raw_args[1]
        head, nodes = build_cycle_list(vals, pos, node_cls=list_node_cls)
        ret = fn(head)
        if problem.get("outputType") == "CycleNodeIndex":
            if ret is None:
                actual = -1
            else:
                actual = next((i for i, n in enumerate(nodes) if n is ret), -2)
        else:
            actual = ret
        return _outputs_match(actual, expected, compare_mode), actual, expected, input_display

    if judge_type == "intersection_list":
        list_a, list_b, skip_a, skip_b = raw_args[0], raw_args[1], raw_args[2], raw_args[3]
        head_a, head_b = build_intersection_lists(
            list_a, list_b, skip_a, skip_b, node_cls=list_node_cls
        )
        joint = head_a
        for _ in range(skip_a):
            joint = joint.next
        ret = fn(head_a, head_b)
        if ret is not joint:
            return False, "返回对象不是两条链表的首个共有节点", expected, input_display
        actual = ret.val if ret is not None else None
        return _outputs_match(actual, expected, compare_mode), actual, expected, input_display

    if judge_type == "random_list":
        head = build_random_list(raw_args[0], node_cls=rand_node_cls)
        originals = {}
        node = head
        while node is not None:
            originals[id(node)] = node
            node = node.next
        actual = random_list_to_pairs(fn(head), originals)
        return _outputs_match(actual, expected, compare_mode), actual, expected, input_display

    input_types = problem.get("inputTypes") or []
    args = []
    tree_root_ref: Optional[Any] = None
    for idx, val in enumerate(raw_args):
        t = input_types[idx] if idx < len(input_types) else None
        if t == "ListNode":
            args.append(build_linked_list(val, node_cls=list_node_cls))
        elif t == "List[ListNode]":
            args.append([build_linked_list(item, node_cls=list_node_cls) for item in val])
        elif t == "TreeNode":
            root = build_tree(val, node_cls=tree_node_cls)
            tree_root_ref = root
            args.append(root)
        elif t == "TreeNodeRef":
            args.append(find_tree_node(tree_root_ref, val))
        else:
            args.append(val)

    # Resolve the expected node before user code can mutate the input tree.
    ancestor = None
    if problem.get("outputType") == "TreeNodeVal" and expected is not None:
        ancestor = find_tree_node(tree_root_ref, expected)
    ret = fn(*args)
    in_place = problem.get("inPlaceArgIndex")
    output_type = problem.get("outputType")
    raw_out = args[in_place] if in_place is not None else ret

    if compare_mode == "balanced_bst":
        matched = is_valid_balanced_bst(raw_out, expected)
        actual = tree_to_list(raw_out)
        return matched, actual, expected, input_display

    if output_type == "ListNode":
        actual = linked_list_to_list(raw_out)
    elif output_type == "TreeNode":
        actual = tree_to_list(raw_out)
    elif output_type == "TreeNodeVal":
        if expected is not None and raw_out is not ancestor:
            return False, "返回对象不是原树中的最近公共祖先", expected, input_display
        actual = raw_out.val if raw_out is not None else None
    else:
        actual = raw_out

    return _outputs_match(actual, expected, compare_mode), actual, expected, input_display


def run_direct(
    code: str,
    problem: Optional[Dict[str, Any]] = None,
    custom_args: Optional[List[Any]] = None,
    stdin_text: Optional[str] = None,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    problem_mode = problem is not None
    diagnostics = check_static(code, problem_mode=problem_mode)
    if any(d["kind"] == "syntax" for d in diagnostics):
        return {
            "ok": False,
            "mode": "run",
            "diagnostics": diagnostics,
            "stdout": "",
            "stderr": "",
            "durationMs": round((time.perf_counter() - t0) * 1000, 1),
        }

    env = _build_exec_env(problem_mode)
    stdout_buf = _OutputBuffer()
    stderr_buf = _OutputBuffer()
    orig_stdin = sys.stdin

    try:
        if stdin_text is not None:
            sys.stdin = io.StringIO(stdin_text)
        compiled = compile(code, "<user_code>", "exec")
        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            exec(compiled, env, env)

            # A module-level debug print must not suppress the function call.
            if problem and stdin_text is None:
                if custom_args is not None:
                    case = {"args": custom_args, "expected": None}
                    _, actual, _, input_display = _run_single_case(env, problem, case)
                    print(f"[输入] {input_display}")
                    print(f"[输出] {_format_val(actual)}")
                else:
                    cases = problem.get("testCases", [])
                    if cases:
                        _, actual, _, input_display = _run_single_case(env, problem, cases[0])
                        print(f"[示例 1 输入] {input_display}")
                        print(f"[运行结果] {_format_val(actual)}")
    except (Exception, SystemExit) as exc:
        # A script may intentionally stop after printing its answer.
        if not isinstance(exc, SystemExit) or exc.code not in (None, 0):
            err_diag = _extract_user_error(exc)
            diagnostics.append(err_diag)
            if not stderr_buf.tell():
                stderr_buf.write(err_diag["message"])
            return {
                "ok": False,
                "mode": "run",
                "diagnostics": diagnostics,
                "stdout": stdout_buf.getvalue(),
                "stderr": stderr_buf.getvalue(),
                "durationMs": round((time.perf_counter() - t0) * 1000, 1),
            }
    finally:
        sys.stdin = orig_stdin

    return {
        "ok": True,
        "mode": "run",
        "diagnostics": diagnostics,
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "durationMs": round((time.perf_counter() - t0) * 1000, 1),
    }


def run_compare(code: str, problem: Dict[str, Any]) -> Dict[str, Any]:
    t0 = time.perf_counter()
    diagnostics = check_static(code, problem_mode=True)
    if any(d["kind"] == "syntax" for d in diagnostics):
        return {
            "ok": False,
            "mode": "compare",
            "diagnostics": diagnostics,
            "stdout": "",
            "stderr": "",
            "testResults": [],
            "summary": {"passed": 0, "total": len(problem.get("testCases", [])), "allPassed": False},
            "durationMs": round((time.perf_counter() - t0) * 1000, 1),
        }

    env = _build_exec_env(True, module_name="__codefloat_judge__")
    stdout_buf = _OutputBuffer()
    stderr_buf = _OutputBuffer()
    try:
        compiled = compile(code, "<user_code>", "exec")
        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            exec(compiled, env, env)
    except (Exception, SystemExit) as exc:
        err_diag = _extract_user_error(exc)
        diagnostics.append(err_diag)
        return {
            "ok": False,
            "mode": "compare",
            "diagnostics": diagnostics,
            "stdout": stdout_buf.getvalue(),
            "stderr": err_diag["message"],
            "testResults": [],
            "summary": {"passed": 0, "total": len(problem.get("testCases", [])), "allPassed": False},
            "durationMs": round((time.perf_counter() - t0) * 1000, 1),
        }

    cases = problem.get("testCases", [])
    results = []
    passed_count = 0
    seen_runtime_lines: Set[Tuple[int, str]] = set()

    for idx, case in enumerate(cases, start=1):
        case_out = _OutputBuffer()
        input_display = ", ".join(_format_val(a) for a in case["args"])
        expected_display = _format_val(case["expected"])
        try:
            with contextlib.redirect_stdout(case_out), contextlib.redirect_stderr(stderr_buf):
                matched, actual, expected_val, input_display = _run_single_case(env, problem, case)
            expected_display = _format_val(expected_val)
            if problem.get("compareMode") == "balanced_bst":
                expected_display = "高度平衡的二叉搜索树，中序遍历为 " + expected_display
            elif problem.get("compareMode") == "one_of":
                expected_display = " 或 ".join(_format_val(value) for value in expected_val)
            if matched:
                passed_count += 1
            results.append(
                {
                    "index": idx,
                    "passed": matched,
                    "inputDisplay": input_display,
                    "expectedDisplay": expected_display,
                    "actualDisplay": _format_val(actual),
                    "stdout": case_out.getvalue(),
                }
            )
        except (Exception, SystemExit) as exc:
            err_diag = _extract_user_error(exc)
            key = (err_diag["line"], err_diag["message"])
            if key not in seen_runtime_lines:
                seen_runtime_lines.add(key)
                diagnostics.append(err_diag)
            results.append(
                {
                    "index": idx,
                    "passed": False,
                    "inputDisplay": input_display,
                    "expectedDisplay": expected_display,
                    "actualDisplay": f"运行报错 (第 {err_diag['line']} 行)",
                    "stdout": case_out.getvalue(),
                    "error": err_diag["message"],
                    "errorLine": err_diag["line"],
                }
            )

    all_passed = passed_count == len(cases) and len(cases) > 0
    return {
        "ok": all_passed,
        "mode": "compare",
        "diagnostics": diagnostics,
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "testResults": results,
        "summary": {
            "passed": passed_count,
            "total": len(cases),
            "allPassed": all_passed,
        },
        "durationMs": round((time.perf_counter() - t0) * 1000, 1),
    }


def main() -> None:
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError as exc:
        print(json.dumps({"ok": False, "stderr": f"Invalid JSON payload: {exc}"}))
        return

    mode = payload.get("mode", "run")
    code = payload.get("code", "")
    problem = payload.get("problem")
    custom_args = payload.get("customArgs")
    stdin_text = payload.get("stdinText")

    if mode == "compare" and problem:
        result = run_compare(code, problem)
    else:
        result = run_direct(code, problem, custom_args=custom_args, stdin_text=stdin_text)

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
