import json
import unittest
from pathlib import Path

from runner import run_compare, run_direct


DATA = Path(__file__).resolve().parents[1] / "data"
PROBLEMS = {p["id"]: p for p in json.loads((DATA / "hot100.json").read_text())["problems"]}


class JudgeTests(unittest.TestCase):
    def test_references_and_case_sources(self):
        solutions = json.loads((DATA / "solutions_hot100.json").read_text())
        self.assertEqual(len(PROBLEMS), 100)
        self.assertEqual(set(solutions), set(PROBLEMS))
        for key, problem in PROBLEMS.items():
            with self.subTest(problem=key):
                self.assertGreater(len(problem["testCases"]), len(problem["examples"]))
                for i, case in enumerate(problem["testCases"]):
                    self.assertEqual(case.get("supplemental", False), i >= len(problem["examples"]))
                result = run_compare(solutions[key]["code"], problem)
                self.assertTrue(result["ok"], result)

    def test_reject_shared_nodes_and_external_random_pointer(self):
        for code in [
            "def copyRandomList(head): return head",
            "def copyRandomList(head):\n    import copy\n    out = copy.deepcopy(head)\n"
            "    out.random = head\n    return out",
        ]:
            result = run_compare(code, PROBLEMS["138"])
            self.assertFalse(result["testResults"][0]["passed"])

    def test_equal_value_does_not_establish_node_identity(self):
        for key, code in [
            ("160", "def getIntersectionNode(a, b): return type(a)(8)"),
            ("236", "def lowestCommonAncestor(root, p, q): return type(root)(3)"),
        ]:
            result = run_compare(code, PROBLEMS[key])
            self.assertFalse(result["testResults"][0]["passed"])
            self.assertFalse(result["diagnostics"])

    def test_warning_does_not_fail_correct_code(self):
        code = "def lengthOfLongestSubstring(s): return f(s)\nif True:\n    f = len"
        problem = dict(PROBLEMS["3"], testCases=[{"args": ["abc"], "expected": 3}])
        result = run_compare(code, problem)
        self.assertTrue(result["ok"])
        self.assertEqual(result["diagnostics"][0]["kind"], "warning")
        self.assertEqual(run_direct("return 1")["diagnostics"][0]["kind"], "syntax")

    def test_direct_call_with_debug_print(self):
        result = run_direct('print("debug")\ndef twoSum(a,b): return [0,1]', PROBLEMS["1"])
        self.assertIn("debug", result["stdout"])
        self.assertIn("[0, 1]", result["stdout"])

    def test_counterexamples_reject_shortcuts(self):
        for key, code in [
            ("141", "def hasCycle(head): return bool(head and head.next)"),
            ("207", "def canFinish(n, edges): return len(edges) < n"),
            ("53", "def maxSubArray(nums): return max(0, sum(nums))"),
            ("121", "def maxProfit(prices): return max(prices) - min(prices)"),
        ]:
            with self.subTest(problem=key):
                result = run_compare(code, PROBLEMS[key])
                self.assertFalse(result["ok"])
                self.assertFalse(result["diagnostics"])
                self.assertTrue(any(
                    not test["passed"] and case.get("supplemental")
                    for test, case in zip(result["testResults"], PROBLEMS[key]["testCases"])
                ))

    def test_script_exit_preserves_output_and_errors(self):
        for stop in ["sys.exit()", "sys.exit(0)"]:
            result = run_direct('import sys\nprint(input())\n' + stop, stdin_text="完成")
            self.assertTrue(result["ok"])
            self.assertEqual(result["stdout"], "完成\n")
        result = run_direct("raise SystemExit(2)")
        self.assertFalse(result["ok"])
        self.assertIn("SystemExit", result["diagnostics"][0]["message"])

    def test_exit_cannot_bypass_comparison(self):
        for code in ["raise SystemExit(0)", "def twoSum(a,b): raise SystemExit(0)"]:
            result = run_compare(code, PROBLEMS["1"])
            self.assertFalse(result["ok"])
            self.assertEqual(result["summary"]["passed"], 0)
            self.assertIn("SystemExit", result["diagnostics"][0]["message"])

    def test_detect_cycles_in_return_values(self):
        for key, code in [
            ("226", "def invertTree(root):\n    root.left = root\n    return root"),
            ("206", "def reverseList(head):\n    head.next = head\n    return head"),
        ]:
            problem = dict(PROBLEMS[key], testCases=PROBLEMS[key]["testCases"][:1])
            result = run_compare(code, problem)
            self.assertFalse(result["ok"])
            self.assertIn("环", result["testResults"][0]["error"])

    def test_output_is_bounded_and_case_stderr_is_captured(self):
        result = run_direct('print("x" * 1_500_000)')
        self.assertTrue(result["ok"])
        self.assertLess(len(result["stdout"]), 1_001_000)
        self.assertEqual(result["stdout"].count("已截断"), 1)
        code = 'import sys\ndef twoSum(a,b): print("debug", file=sys.stderr)'
        result = run_compare(code, PROBLEMS["1"])
        self.assertIn("debug", result["stderr"])

    def test_standalone_scripts_handle_empty_input_and_special_nodes(self):
        solutions = json.loads((DATA / "solutions_hot100.json").read_text())
        for key, stdin, output in [
            ("3", "", "0"), ("3", "a b", "3"), ("72", "\nabc", "3"),
            ("23", "1\n", "[]"), ("128", "", "0"),
            ("141", "1 2 1 2\n-1", "False"), ("142", "1 2 3\n1", "1"),
            ("160", "1 3\n2 3\n1\n1", "3"), ("138", "2\n7 null\n8 0", "[[7, None], [8, 0]]"),
            ("236", "1 2 3 4 5\n4\n5", "2"), ("108", "0", "[0]"),
        ]:
            with self.subTest(problem=key, stdin=stdin):
                result = run_direct(solutions[key]["code"], stdin_text=stdin)
                self.assertTrue(result["ok"], result)
                self.assertEqual(result["stdout"].strip(), output)


if __name__ == "__main__":
    unittest.main()
