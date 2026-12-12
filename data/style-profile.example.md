# CodeFloat 个人编码偏好档案

## 代码结构（ACM 模式）
- 不写 `class Solution`，直接定义顶层方法函数。
- 入口结构：**定义方法函数 → 定义 `def main():` → `if __name__ == "__main__": main()`**。

## 输入读取
- 优先使用 `import sys`，通过 `data = sys.stdin.read().split()` 读取并处理数据。
- 不在 `main()` 中硬编码示例输入。

## 命名与常用库偏好
- 双指针变量：偏好 `l, r`
- 哈希表变量：偏好 `seen` / `cnt` / `mp`
- 递归 / DFS：偏好嵌套闭包函数 `def dfs(...)`
- 常用标准库：偏好 `collections.defaultdict`、`Counter`、`deque`
