import { useEffect, useRef, useState } from 'react';
import { FileCode2, Plus, X } from 'lucide-react';
import type { FreeDraft, SavedCase } from '../types';
import { Button } from './ui/Button';

interface TabsProps {
  drafts: FreeDraft[];
  active: string;
  select: (id: string) => void;
  add: () => void;
  remove: (id: string) => void;
  fileName?: string | null;
  rename: (id: string, title: string) => void;
}

export function DraftTabs({ drafts, active, select, add, remove, rename, fileName }: TabsProps) {
  const [edit, setEdit] = useState('');
  const [closing, setClosing] = useState('');
  const current = useRef<HTMLDivElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setEdit('');
    setClosing('');
  }, [active]);
  return (
    <nav aria-label="自由草稿" className="flex h-8 min-w-0 items-center text-xs">
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {drafts.map((d) => (
          <div
            key={d.id}
            ref={d.id === active ? current : null}
            className={
              'flex h-7 shrink-0 items-center gap-1 rounded px-2 ' +
              (active === d.id
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]')
            }
          >
            {closing === d.id ? (
              <>
                <button
                  className="text-[var(--red-text)]"
                  onClick={() => {
                    remove(d.id);
                    setClosing('');
                  }}
                >
                  确认删除
                </button>
                <button onClick={() => setClosing('')}>取消</button>
              </>
            ) : edit === d.id ? (
              <input
                autoFocus
                aria-label="草稿名称"
                className="w-28"
                maxLength={36}
                defaultValue={d.title}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  if (e.target.value.trim()) rename(d.id, e.target.value.trim());
                  setEdit('');
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    e.currentTarget.value = d.title;
                    e.currentTarget.blur();
                  }
                }}
              />
            ) : (
              <>
                <button
                  title={(d.id === active && fileName ? fileName : d.title) + ' · 双击或 F2 重命名'}
                  aria-current={active === d.id}
                  onClick={() => select(d.id)}
                  onDoubleClick={() => setEdit(d.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'F2') setEdit(d.id);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <FileCode2 size={12} className="text-[var(--accent-text)]" />
                  <span className="max-w-32 truncate">{d.title}</span>
                </button>
                {drafts.length > 1 && (
                  <button title={'删除草稿 ' + d.title} onClick={() => setClosing(d.id)}>
                    <X size={12} />
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <Button variant="ghost" size="icon-sm" title="新建草稿 (⌘N)" onClick={add}>
        <Plus size={14} />
      </Button>
    </nav>
  );
}

export function InputCases({
  cases,
  input,
  onPick,
  onChange,
}: {
  cases: SavedCase[];
  input: string;
  onPick: (input: string) => void;
  onChange: (cases: SavedCase[]) => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const save = () => {
    if (!name.trim() || cases.some((c) => c.name === name.trim())) return;
    onChange([...cases, { name: name.trim(), input }]);
    setNaming(false);
  };
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
      {cases.map((c, i) => (
        <span
          key={c.name}
          className={
            'inline-flex items-center gap-1 rounded px-2 py-1 ' +
            (c.input === input
              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'bg-[var(--bg-elevated)]')
          }
        >
          <button title={c.input || '空输入'} className="max-w-32 truncate" onClick={() => onPick(c.input)}>
            {c.name}
          </button>
          <button title={'删除用例 ' + c.name} onClick={() => onChange(cases.filter((_, j) => i !== j))}>
            <X size={12} />
          </button>
        </span>
      ))}
      {naming ? (
        <>
          <input
            aria-label="用例名称"
            autoFocus
            className="w-32 rounded bg-[var(--bg-elevated)] px-2 py-1"
            maxLength={32}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === 'Enter') save();
              if (e.key === 'Escape') setNaming(false);
            }}
          />
          <Button
            variant="primary"
            size="xs"
            disabled={!name.trim() || cases.some((c) => c.name === name.trim())}
            onClick={save}
          >
            保存
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setNaming(false)}>
            取消
          </Button>
        </>
      ) : (
        <Button
          size="xs"
          variant="ghost"
          title="保存当前输入，点击用例名称即可载入。个人用例不计入判题。"
          onClick={() => {
            setName('');
            setNaming(true);
          }}
        >
          <Plus size={12} />
          保存用例
        </Button>
      )}
    </div>
  );
}
