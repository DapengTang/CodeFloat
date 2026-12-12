interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
}

export function computeLineDiff(
  before: string,
  after: string
): {
  lines: DiffLine[];
  added: number;
  removed: number;
} {
  const a = before.replace(/\r\n/g, '\n').split('\n');
  const b = after.replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;
  // Large patches use a linear comparison instead of an unbounded LCS table.
  if (m * n > 500_000 || m + n > 8000) {
    if (m === n) {
      const lines: DiffLine[] = [];
      let changed = 0;
      for (let i = 0; i < m; i++) {
        if (a[i] === b[i]) lines.push({ kind: 'same', text: a[i] });
        else {
          lines.push({ kind: 'del', text: a[i] }, { kind: 'add', text: b[i] });
          changed++;
        }
      }
      return { lines, added: changed, removed: changed };
    }
    let prefix = 0;
    let tail = 0;
    while (prefix < Math.min(m, n) && a[prefix] === b[prefix]) prefix++;
    while (tail < Math.min(m, n) - prefix && a[m - tail - 1] === b[n - tail - 1]) tail++;
    const group = (items: string[], kind: DiffLine['kind']) => items.map((text) => ({ text, kind }));
    return {
      lines: [
        ...group(a.slice(0, prefix), 'same'),
        ...group(a.slice(prefix, m - tail), 'del'),
        ...group(b.slice(prefix, n - tail), 'add'),
        ...group(a.slice(m - tail), 'same'),
      ],
      removed: m - prefix - tail,
      added: n - prefix - tail,
    };
  }
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'del', text: a[i] });
      removed++;
      i++;
    } else {
      lines.push({ kind: 'add', text: b[j] });
      added++;
      j++;
    }
  }
  while (i < m) {
    lines.push({ kind: 'del', text: a[i++] });
    removed++;
  }
  while (j < n) {
    lines.push({ kind: 'add', text: b[j++] });
    added++;
  }
  return { lines, added, removed };
}
