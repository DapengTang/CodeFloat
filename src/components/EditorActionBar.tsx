import React from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  FileCode2,
  FileText,
  FolderOpen,
  ListChecks,
  MoreHorizontal,
  MessageCircleQuestion,
  Play,
  RotateCcw,
  Shuffle,
  Square,
} from 'lucide-react';
import type { AppMode, CodeStyleMode, Problem } from '../types';
import { Button } from './ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/DropdownMenu';
import { SegmentedControl } from './ui/SegmentedControl';

interface EditorActionBarProps {
  draftTabs: React.ReactNode;
  onAskSelection?: () => void;
  mode: AppMode;
  currentProblem: Problem | null;
  codeStyle: CodeStyleMode;
  onCodeStyleChange: (style: CodeStyleMode) => void;
  solved: boolean;
  onToggleSolved: () => void;
  currentFileName: string | null | undefined;
  currentFilePath: string | null | undefined;
  toast: string | null;
  running: boolean;
  onStop: () => void;
  onRunDirect: () => void;
  onCompareAnswer: () => void;
  onCopyMarkdown: () => void;
  onRandomProblem: () => void;
  onResetTemplate: () => void;
  onOpenFile: () => void;
  onSavePy: () => void;
  onSaveMd: () => void;
}

export const EditorActionBar: React.FC<EditorActionBarProps> = ({
  mode,
  draftTabs,
  onAskSelection,
  currentProblem,
  codeStyle,
  onCodeStyleChange,
  solved,
  onToggleSolved,
  currentFileName,
  currentFilePath,
  toast,
  running,
  onStop,
  onRunDirect,
  onCompareAnswer,
  onCopyMarkdown,
  onRandomProblem,
  onResetTemplate,
  onOpenFile,
  onSavePy,
  onSaveMd,
}) => {
  return (
    <div className="cf-actions flex h-[34px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5">
      {/* Left: Code style, AC toggle, filename / toast */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {mode === 'free' ? (
          draftTabs
        ) : currentProblem?.judgeType !== 'class_design' ? (
          <SegmentedControl
            size="xs"
            value={codeStyle}
            onChange={onCodeStyleChange}
            options={[
              { value: 'class', label: '力扣函数' },
              { value: 'acm', label: 'ACM' },
            ]}
          />
        ) : (
          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
            力扣类
          </span>
        )}

        {mode === 'problem' && currentProblem && (
          <button
            type="button"
            onClick={onToggleSolved}
            title={solved ? '点击取消完成标记以便二刷' : '点击手动标记为已完成'}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
              solved
                ? 'bg-[var(--green-bg)] text-[var(--green-text)] hover:brightness-110'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]'
            }`}
          >
            {solved ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
            <span className="cf-solved-label">{solved ? '已完成' : '未完成'}</span>
          </button>
        )}

        {mode === 'problem' && currentFileName && !toast && (
          <span
            className="truncate text-[11.5px] text-[var(--text-muted)]"
            title={currentFilePath || undefined}
          >
            {currentFileName}
          </span>
        )}

        {toast && (
          <span className="truncate text-[11.5px] font-medium text-[var(--green-text)]">{toast}</span>
        )}
      </div>

      {/* Right: Overflow menu + Run + Compare */}
      <div className="flex shrink-0 items-center gap-1.5">
        {onAskSelection && (
          <Button
            variant="active"
            size="xs"
            className="cf-ask-selection"
            onClick={onAskSelection}
            title="询问选中代码 (⌘L)"
            aria-label="询问选中代码"
          >
            <MessageCircleQuestion size={13} />
            <span>问 AI</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" title="更多操作">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onCopyMarkdown}>
              <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              复制 Markdown 代码块
            </DropdownMenuItem>
            {mode === 'problem' && (
              <>
                <DropdownMenuItem onClick={onRandomProblem}>
                  <Shuffle className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  随机抽一题
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onResetTemplate}>
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  重置代码模板
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenFile}>
              <FolderOpen className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              打开本地文件...
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onSavePy}>
              <FileCode2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              保存为 .py
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onSaveMd}>
              <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              保存为 .md
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant={running ? 'danger' : 'success'}
          size="xs"
          aria-label={running ? '停止' : '运行'}
          onClick={running ? onStop : onRunDirect}
          title={running ? '停止运行 (⌘.)' : '直接运行查看最终输出 (⌘↵)'}
        >
          {running ? (
            <Square className="h-3 w-3 fill-current" />
          ) : (
            <Play className="h-3 w-3 fill-current" />
          )}
          <span className="cf-run-label">{running ? '停止' : '运行'}</span>
        </Button>

        {mode === 'problem' && (
          <Button
            variant="primary"
            size="xs"
            aria-label="判题"
            onClick={onCompareAnswer}
            disabled={running}
            title="对照示例答案判题 (⌘⇧↵)"
          >
            <ListChecks className="h-3 w-3" />
            <span className="cf-run-label">判题</span>
          </Button>
        )}
      </div>
    </div>
  );
};
