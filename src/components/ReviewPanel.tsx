import { useMemo, useState } from 'react';
import { ChevronRight, Shuffle, X } from 'lucide-react';
import type { Problem, PracticeRecord, CodeStyleMode } from '../types';
import type { useReview } from '../hooks/useReview';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/SegmentedControl';
import { TimerControls } from './StatusBar';

interface Props {
  review: ReturnType<typeof useReview>;
  problems: Problem[];
  pool: Problem[];
  current: Problem | null;
  records: Record<string, PracticeRecord>;
  codeStyle: CodeStyleMode;
  onChoose: (problem: Problem, style?: CodeStyleMode) => void;
}
const date = (time?: number) =>
  time
    ? new Date(time).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '尚无记录';
const day = (time: number) =>
  new Date(time).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });

export default function ReviewPanel({
  review,
  problems,
  pool,
  current,
  records,
  codeStyle,
  onChoose,
}: Props) {
  const [tab, setTab] = useState<'plan' | 'mistakes' | 'stats'>('plan');
  const [minutes, setMinutes] = useState('30');
  const [style, setStyle] = useState(codeStyle);
  const [expanded, setExpanded] = useState('');
  const [query, setQuery] = useState('');
  const now = Date.now();
  const [report, setReport] = useState<'all' | 'repeat' | 'ai'>('all');
  const recent = useMemo(() => {
    const byTopic = new Map<string, { total: number; wrong: number }>();
    for (const p of problems) {
      for (const h of records[p.id]?.history ?? []) {
        if (h.at < Date.now() - 30 * 86400000) continue;
        const stats = byTopic.get(p.category) ?? { total: 0, wrong: 0 };
        stats.total++;
        if (!h.passed) stats.wrong++;
        byTopic.set(p.category, stats);
      }
    }
    return [...byTopic.entries()].sort((a, b) => b[1].wrong / b[1].total - a[1].wrong / a[1].total);
  }, [records, problems]);
  const tracked = useMemo(() => problems.filter((p) => records[p.id]), [problems, records]);
  const due = tracked.filter((p) => records[p.id].dueAt <= now);
  const mistakes = tracked.filter((p) => records[p.id].mistakes.length);
  const list = (tab === 'plan' ? [...tracked] : tab === 'mistakes' ? mistakes : [...problems])
    .filter((p) => {
      const history = records[p.id]?.history ?? [];
      if (
        tab === 'stats' &&
        report === 'repeat' &&
        (history.length < 3 || history.some((h) => h.passed && !h.assisted))
      )
        return false;
      if (tab === 'stats' && report === 'ai' && !history.some((h) => h.passed && h.assisted)) return false;
      return [p.number, p.title, p.category]
        .join(' ')
        .includes(query.trim());
    })
    .sort((a, b) =>
      tab === 'plan'
        ? records[a.id].dueAt - records[b.id].dueAt
        : (records[b.id]?.lastAt ?? 0) - (records[a.id]?.lastAt ?? 0)
    );
  function start(p: Problem) {
    review.setTimer({ id: p.id, start: Date.now(), elapsed: 0, limit: Number(minutes) * 60 });
    onChoose(p, p.judgeType === 'class_design' ? 'class' : style);
  }
  const options = pool.filter((p) => style === 'class' || p.judgeType !== 'class_design');
  const timed = problems.find((p) => p.id === review.timer?.id);
  const close = () => review.setReviewOpen(false);
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-[46px] backdrop-blur-sm"
      onClick={close}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="训练与复习"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100vh-60px)] w-full max-w-[590px] flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-2 px-4 pt-3">
          <h2 className="text-sm font-semibold">训练与复习</h2>
          <span className="flex-1 text-xs text-[var(--text-muted)]">
            已练 {tracked.length} 题 · 判题 {tracked.reduce((n, p) => n + records[p.id].attempts, 0)} 次
          </span>
          <Button autoFocus variant="ghost" size="icon-sm" title="关闭训练与复习" onClick={close}>
            <X size={15} />
          </Button>
        </header>
        <div className="mx-4 my-3 flex shrink-0 flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-elevated)] p-2.5">
          {review.timer && timed ? (
            <>
              <button className="max-w-52 truncate text-xs font-medium" onClick={() => onChoose(timed)}>
                #{timed.number} {timed.title}
              </button>
              <TimerControls review={review} />
              <Button className="ml-auto" size="xs" variant="ghost" onClick={() => review.setTimer(null)}>
                结束计时
              </Button>
            </>
          ) : (
            <>
              <SegmentedControl
                size="xs"
                value={style}
                onChange={setStyle}
                options={[
                  { value: 'class', label: '力扣' },
                  { value: 'acm', label: 'ACM' },
                ]}
              />
              <SegmentedControl
                size="xs"
                value={minutes}
                onChange={setMinutes}
                options={['15', '30', '45'].map((m) => ({ value: m, label: m + ' 分' }))}
              />
              <div className="ml-auto flex gap-1">
                {current && (
                  <Button
                    variant="subtle"
                    size="xs"
                    disabled={style === 'acm' && current.judgeType === 'class_design'}
                    onClick={() => start(current)}
                  >
                    本题计时
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="xs"
                  disabled={!options.length}
                  title={'从筛选结果中抽取，共 ' + options.length + ' 题'}
                  onClick={() => start(options[Math.floor(Math.random() * options.length)])}
                >
                  <Shuffle size={12} />
                  随机计时
                </Button>
              </div>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 px-4">
          <SegmentedControl
            size="xs"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'plan', label: '复习计划 ' + due.length },
              { value: 'mistakes', label: '错题本 ' + mistakes.length },
              { value: 'stats', label: '统计' },
            ]}
          />
          <input
            className="h-7 w-36 min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 text-xs"
            placeholder="题号 / 题名 / 模块"
            aria-label="搜索复习记录"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {tab === 'stats' && (
          <div className="mx-4 mt-2 flex shrink-0 flex-col gap-2">
            <SegmentedControl
              size="xs"
              value={report}
              onChange={setReport}
              options={[
                { value: 'all', label: '全部' },
                { value: 'repeat', label: '≥3 次未独立通过' },
                { value: 'ai', label: '用过 AI 后通过' },
              ]}
            />
            {!!recent.length && (
              <div className="flex flex-wrap items-center gap-1 text-xs">
                近 30 天错误率
                {recent.slice(0, 3).map(([category, r]) => (
                  <Button
                    key={category}
                    size="xs"
                    variant="subtle"
                    onClick={() => setQuery(query === category ? '' : category)}
                  >
                    {category} {Math.round((100 * r.wrong) / r.total)}%（{r.wrong}/{r.total}）
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <p className="shrink-0 px-4 py-2 text-[11px] text-[var(--text-muted)]">
          {tab === 'plan'
            ? '数字表示已到期题数。间隔为 1、3、7、14、30 天，答错或点「再练」后次日复习。'
            : tab === 'mistakes'
              ? '每题保留最近 3 份不同的错误代码。展开查看失败用例和当时的代码。'
              : '从 v1.1 起记录。独立通过指本次判题前，当前会话自上次判题以来该草稿没有收到应用内 AI 的解答。'}
        </p>
        <div className="min-h-0 overflow-y-auto border-t border-[var(--border-subtle)] px-4 pb-3">
          {!list.length && (
            <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
              {query
                ? '没有匹配记录'
                : tab === 'plan'
                  ? '完成一次判题后，这里会显示复习日期。'
                  : tab === 'stats'
                    ? '暂无符合条件的记录'
                    : '还没有错题记录。'}
            </div>
          )}
          {list.map((p) => {
            const r = records[p.id];
            const open = expanded === p.id;
            return (
              <article key={p.id} className="border-b border-[var(--border-subtle)] py-2">
                <div className="flex items-center gap-2">
                  <button
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                    onClick={() => setExpanded(open ? '' : p.id)}
                  >
                    <ChevronRight size={13} className={open ? 'rotate-90' : ''} />
                    <span className="cf-mono text-[var(--text-muted)]">#{p.number}</span>
                    <span className="truncate font-medium">{p.title}</span>
                  </button>
                  {r && (
                    <span
                      className={
                        'text-xs ' +
                        (r.dueAt <= now ? 'text-[var(--amber)]' : 'text-[var(--text-secondary)]')
                      }
                    >
                      {tab === 'stats'
                        ? r.passes + '/' + r.attempts + ' 次通过'
                        : tab === 'mistakes'
                          ? r.lastPassed
                            ? '已订正'
                            : '待订正'
                          : r.dueAt <= now
                            ? '已到期'
                            : day(r.dueAt) + ' 复习'}
                    </span>
                  )}
                  <Button variant="ghost" size="xs" onClick={() => onChoose(p)}>
                    {r ? '练习' : '开始'}
                    <ChevronRight size={12} />
                  </Button>
                </div>
                {open &&
                  (r ? (
                    <div className="mt-2 space-y-2 rounded-lg bg-[var(--bg-chrome)] p-3 text-xs text-[var(--text-secondary)]">
                      <p>
                        尝试 {r.attempts} 次 · 通过 {r.passes} 次 · 最近练习 {date(r.lastAt)}
                      </p>
                      <p>
                        首次通过 {date(r.firstPassedAt)}
                        {r.lastTimedSeconds !== undefined
                          ? ' · 上次计时判题 ' + r.lastTimedSeconds + ' 秒'
                          : ''}
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="mr-auto">下次复习 {day(r.dueAt)}</span>
                        <Button size="xs" variant="subtle" onClick={() => review.grade(p.id, false)}>
                          再练
                        </Button>
                        <Button size="xs" variant="success" onClick={() => review.grade(p.id, true)}>
                          熟练
                        </Button>
                      </div>
                      {r.mistakes.map((m, i) => (
                        <details key={m.at} open={tab === 'mistakes' && i === 0}>
                          <summary className="cursor-pointer break-words text-[var(--amber)]">
                            {date(m.at)} · {m.style === 'acm' ? 'ACM' : '力扣'} · {m.reason}
                          </summary>
                          {m.input !== undefined && (
                            <pre className="my-2 whitespace-pre-wrap break-all">
                              {'输入 ' + m.input + '\n预期 ' + m.expected + '\n实际 ' + m.actual}
                            </pre>
                          )}
                          <pre className="cf-mono my-2 max-h-48 overflow-auto rounded border border-[var(--border-subtle)] px-2 py-1.5">
                            {m.code}
                          </pre>
                          <Button size="xs" variant="subtle" onClick={() => onChoose(p, m.style)}>
                            回到同模式草稿
                          </Button>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <p className="p-2 text-xs text-[var(--text-secondary)]">
                      {p.category} · 暂无本地判题记录
                    </p>
                  ))}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
