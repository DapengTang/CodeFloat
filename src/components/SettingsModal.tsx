import { bridge } from '../lib/bridge';
import { restoreWorkspace, type Workspace } from '../hooks/useWorkspace';
import React, { useState } from 'react';
import {
  FileCode2,
  FileText,
  FolderOpen,
  ListChecks,
  Palette,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  AiAction,
  AiConfig,
  CodeStyleMode,
  FeishuSyncConfig,
  LeetCodeConfig,
  ThemePreference,
  ViewStyleMode,
} from '../types';
import { cn } from '../lib/cn';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/SegmentedControl';
import { Switch } from './ui/Switch';

export interface AiPreset {
  label: string;
  baseUrl: string;
  model: string;
}

type SettingsTab = 'appearance' | 'practice' | 'integrations';

interface SettingsModalProps {
  onRestored: () => void;
  workspace: Workspace;
  canExport: boolean;
  canRestore: boolean;
  open: boolean;
  onClose: () => void;
  // Files
  onOpenFile: () => void;
  onSavePy: () => void;
  onSaveMd: () => void;
  defaultSaveDir: string | null;
  onPickSaveDir: () => void;
  onClearSaveDir: () => void;
  // Stealth & Appearance
  viewStyle: ViewStyleMode;
  onApplyViewStyle: (style: ViewStyleMode) => void;
  windowOpacity: number;
  onWindowOpacityChange: (val: number) => void;
  dimOnBlur: boolean;
  onDimOnBlurChange: (val: boolean) => void;
  themePref: ThemePreference;
  onThemePrefChange: (val: ThemePreference) => void;
  codeStyle: CodeStyleMode;
  onCodeStyleChange: (val: CodeStyleMode) => void;
  wordWrap: boolean;
  onWordWrapChange: (val: boolean) => void;
  fontSize: number;
  onFontSizeChange: (val: number) => void;
  // Problem filters & rounds
  solveRound: number;
  difficultyFilter: 'ALL' | 'Easy' | 'Medium' | 'Hard';
  onDifficultyFilterChange: (val: 'ALL' | 'Easy' | 'Medium' | 'Hard') => void;
  onlyUnsolved: boolean;
  onOnlyUnsolvedChange: (val: boolean) => void;
  onlyStarred: boolean;
  onOnlyStarredChange: (val: boolean) => void;
  onRedoCurrentProblem: () => void;
  onResetCategoryProgress: () => void;
  onStartNewRound: () => void;
  // Feishu
  feishuConfig: FeishuSyncConfig;
  onFeishuConfigChange: (next: FeishuSyncConfig, persist?: boolean) => void;
  feishuSyncing: boolean;
  feishuSyncMsg: string | null;
  onCreateFeishuDoc: () => void;
  onManualFeishuSync: () => void;
  onCopyText: (text: string) => void;
  batchMnemonic: { running: boolean; done: number; total: number; currentTitle: string } | null;
  onCancelBatchMnemonic: () => void;
  onBatchGenerateMnemonics: () => void;
  aiLoading: AiAction | null;
  // LeetCode
  lcConfig: LeetCodeConfig;
  onLcConfigChange: (next: LeetCodeConfig) => void;
  lcSyncing: boolean;
  lcSyncMsg: string | null;
  onSyncLeetCode: () => void;
  onClearSession: () => void;
  aiConfigMsg: string;
  // AI
  aiPresets: readonly AiPreset[];
  aiConfig: AiConfig;
  onAiConfigChange: (next: AiConfig) => void;
  onSaveAiConfig: () => void;
}

const inputCls =
  'cf-mono h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)]';

const SectionCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
    <div className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">{title}</div>
    {children}
  </div>
);

const SettingRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--text-primary)]">
    <span className="truncate">{label}</span>
    <div className="shrink-0">{children}</div>
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspace,
  canExport,
  canRestore,
  onRestored,
  onOpenFile,
  onSavePy,
  onSaveMd,
  defaultSaveDir,
  onPickSaveDir,
  onClearSaveDir,
  viewStyle,
  onApplyViewStyle,
  windowOpacity,
  onWindowOpacityChange,
  dimOnBlur,
  onDimOnBlurChange,
  themePref,
  onThemePrefChange,
  codeStyle,
  onCodeStyleChange,
  wordWrap,
  onWordWrapChange,
  fontSize,
  onFontSizeChange,
  solveRound,
  difficultyFilter,
  onDifficultyFilterChange,
  onlyUnsolved,
  onOnlyUnsolvedChange,
  onlyStarred,
  onOnlyStarredChange,
  onRedoCurrentProblem,
  onResetCategoryProgress,
  onStartNewRound,
  feishuConfig,
  onFeishuConfigChange,
  feishuSyncing,
  feishuSyncMsg,
  onCreateFeishuDoc,
  onManualFeishuSync,
  onCopyText,
  batchMnemonic,
  onCancelBatchMnemonic,
  onBatchGenerateMnemonics,
  aiLoading,
  lcConfig,
  onLcConfigChange,
  lcSyncing,
  lcSyncMsg,
  onSyncLeetCode,
  onClearSession,
  aiConfigMsg,
  aiPresets,
  aiConfig,
  onAiConfigChange,
  onSaveAiConfig,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-black/45 p-2.5 pt-[44px] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100vh-56px)] w-[376px] max-w-[95vw] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]/85 px-3.5 py-2.5">
          <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">偏好设置</span>
          <Button variant="ghost" size="icon-sm" onClick={onClose} title="关闭 (Esc)">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]/45 px-3 py-2">
          <SegmentedControl
            size="xs"
            className="grid w-full grid-cols-3"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: 'appearance',
                label: (
                  <>
                    <Palette className="h-3 w-3" />
                    <span>外观与隐蔽</span>
                  </>
                ),
              },
              {
                value: 'practice',
                label: (
                  <>
                    <ListChecks className="h-3 w-3" />
                    <span>题单与文件</span>
                  </>
                ),
              },
              {
                value: 'integrations',
                label: (
                  <>
                    <Sparkles className="h-3 w-3" />
                    <span>AI 与同步</span>
                  </>
                ),
              },
            ]}
          />
        </div>

        {/* Tab Body */}
        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3">
          {activeTab === 'appearance' && (
            <>
              <SectionCard title="隐蔽模式与透明度">
                <SettingRow label="视图形态">
                  <SegmentedControl
                    size="xs"
                    value={viewStyle}
                    onChange={(val) => {
                      onApplyViewStyle(val);
                      onClose();
                    }}
                    options={[
                      { value: 'standard', label: '标准' },
                      { value: 'zen', label: '极简' },
                      { value: 'vscode', label: 'VS Code' },
                    ]}
                  />
                </SettingRow>
                <SettingRow label={`窗口透明度 (${Math.round(windowOpacity * 100)}%)`}>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    step={5}
                    value={Math.round(windowOpacity * 100)}
                    onChange={(e) => onWindowOpacityChange(Number(e.target.value) / 100)}
                    className="w-28 cursor-pointer accent-[var(--accent)]"
                  />
                </SettingRow>
                <SettingRow label="失焦自动变淡（切走更隐蔽）">
                  <Switch checked={dimOnBlur} onCheckedChange={onDimOnBlurChange} />
                </SettingRow>
              </SectionCard>

              <SectionCard title="外观与编辑器">
                <SettingRow label="界面主题">
                  <SegmentedControl
                    size="xs"
                    value={themePref}
                    onChange={onThemePrefChange}
                    options={[
                      { value: 'system', label: '跟随系统' },
                      { value: 'light', label: '浅色' },
                      { value: 'dark', label: '深色' },
                    ]}
                  />
                </SettingRow>
                <SettingRow label="代码模板">
                  <SegmentedControl
                    size="xs"
                    value={codeStyle}
                    onChange={onCodeStyleChange}
                    options={[
                      { value: 'acm', label: 'ACM 脚本' },
                      { value: 'class', label: '力扣函数' },
                    ]}
                  />
                </SettingRow>
                <SettingRow label="代码字号">
                  <SegmentedControl
                    size="xs"
                    value={fontSize}
                    onChange={onFontSizeChange}
                    options={[
                      { value: 12, label: '12px' },
                      { value: 13.5, label: '13.5px' },
                      { value: 15, label: '15px' },
                    ]}
                  />
                </SettingRow>
                <SettingRow label="自动换行（适配小窗口）">
                  <Switch checked={wordWrap} onCheckedChange={onWordWrapChange} />
                </SettingRow>
              </SectionCard>
            </>
          )}

          {activeTab === 'practice' && (
            <>
              <SectionCard title={`题单筛选与二刷重置（第 ${solveRound} 轮）`}>
                <SettingRow label="难度">
                  <SegmentedControl
                    size="xs"
                    value={difficultyFilter}
                    onChange={onDifficultyFilterChange}
                    options={[
                      { value: 'ALL', label: '全部' },
                      { value: 'Easy', label: '简单' },
                      { value: 'Medium', label: '中等' },
                      { value: 'Hard', label: '困难' },
                    ]}
                  />
                </SettingRow>
                <SettingRow label="只看未完成题目">
                  <Switch checked={onlyUnsolved} onCheckedChange={onOnlyUnsolvedChange} />
                </SettingRow>
                <SettingRow label="只看 ⭐ 标星复习题">
                  <Switch checked={onlyStarred} onCheckedChange={onOnlyStarredChange} />
                </SettingRow>
                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => {
                      onRedoCurrentProblem();
                      onClose();
                    }}
                  >
                    重刷当前题
                  </Button>
                  <Button variant="subtle" size="xs" onClick={onResetCategoryProgress}>
                    重置本模块
                  </Button>
                  <Button variant="subtle" size="xs" onClick={onStartNewRound}>
                    开启新一轮
                  </Button>
                </div>
              </SectionCard>

              <SectionCard title="学习数据与备份">
                <BackupControls
                  onRestored={onRestored}
                  workspace={workspace}
                  canExport={canExport}
                  canRestore={canRestore}
                />
              </SectionCard>
              <SectionCard title="文件与默认保存目录">
                <div className="grid grid-cols-3 gap-1.5">
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => {
                      onClose();
                      onOpenFile();
                    }}
                  >
                    <FolderOpen className="h-3 w-3" />
                    打开
                  </Button>
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => {
                      onClose();
                      onSavePy();
                    }}
                  >
                    <FileCode2 className="h-3 w-3" />
                    保存 .py
                  </Button>
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => {
                      onClose();
                      onSaveMd();
                    }}
                  >
                    <FileText className="h-3 w-3" />
                    保存 .md
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/70 px-2.5 py-1.5">
                  <span
                    className="min-w-0 flex-1 truncate text-[11px] text-[var(--text-secondary)]"
                    title={defaultSaveDir || '未设定默认目录，保存时将弹出路径选择框'}
                  >
                    {defaultSaveDir || '默认目录：未设定（每次弹窗）'}
                  </span>
                  <Button variant="ghost" size="xs" onClick={onPickSaveDir}>
                    选择
                  </Button>
                  {defaultSaveDir && (
                    <Button variant="ghost" size="icon-sm" onClick={onClearSaveDir} title="清除默认目录">
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </SectionCard>
            </>
          )}

          {activeTab === 'integrations' && (
            <>
              <SectionCard title="AI 模型配置 · 凭据由系统加密">
                <div className="flex flex-wrap gap-1">
                  {aiPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        onAiConfigChange({
                          ...aiConfig,
                          apiKey: '',
                          hasKey: aiConfig.hasKey && aiConfig.baseUrl === preset.baseUrl,
                          baseUrl: preset.baseUrl,
                          model: preset.model,
                        })
                      }
                      className={cn(
                        'cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                        aiConfig.baseUrl === preset.baseUrl
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent-border)]'
                          : 'bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  className={inputCls}
                  value={aiConfig.baseUrl}
                  onChange={(e) =>
                    onAiConfigChange({ ...aiConfig, baseUrl: e.target.value, apiKey: '', hasKey: false })
                  }
                  placeholder="Base URL (如 https://api.deepseek.com/v1)"
                />
                <input
                  className={inputCls}
                  type="password"
                  value={aiConfig.apiKey}
                  onChange={(e) => onAiConfigChange({ ...aiConfig, apiKey: e.target.value })}
                  placeholder={
                    aiConfig.hasKey ? '已加密保存，留空沿用原密钥' : 'API Key（本地 Ollama 可留空）'
                  }
                />
                <div className="flex gap-1.5">
                  <input
                    className={inputCls}
                    value={aiConfig.model}
                    onChange={(e) => onAiConfigChange({ ...aiConfig, model: e.target.value })}
                    placeholder="模型名称 (如 deepseek-chat)"
                  />
                  <Button
                    variant="primary"
                    size="xs"
                    className="h-7 shrink-0 px-3"
                    onClick={onSaveAiConfig}
                  >
                    保存
                  </Button>
                </div>
                {aiConfig.hasKey && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => onAiConfigChange({ ...aiConfig, apiKey: '', hasKey: false })}
                  >
                    移除密钥（点击保存生效）
                  </Button>
                )}
                {aiConfigMsg && (
                  <div role="status" className="text-xs text-[var(--text-secondary)]">
                    {aiConfigMsg}
                  </div>
                )}
              </SectionCard>

              <SectionCard title="飞书云文档同步">
                <p className="text-xs text-[var(--text-secondary)]">
                  同步会替换目标文档内容，请使用专用复习文档。错题代码和自定义输入仅保存在本机。
                </p>
                <div className="flex gap-1.5">
                  <input
                    className={inputCls}
                    value={feishuConfig.docToken}
                    onChange={(e) => onFeishuConfigChange({ ...feishuConfig, docToken: e.target.value })}
                    placeholder="飞书文档 Token（或点右侧新建）"
                  />
                  <Button
                    variant="subtle"
                    size="xs"
                    className="h-7 shrink-0"
                    disabled={feishuSyncing}
                    onClick={onCreateFeishuDoc}
                  >
                    新建文档
                  </Button>
                </div>
                <SettingRow label="刷题 / 标星 / 改口诀后自动同步">
                  <Switch
                    checked={feishuConfig.autoSync}
                    onCheckedChange={(v) => onFeishuConfigChange({ ...feishuConfig, autoSync: v }, true)}
                  />
                </SettingRow>
                <SettingRow label="仅同步已刷 / 标星 / 有口诀题目">
                  <Switch
                    checked={feishuConfig.onlyTouched}
                    onCheckedChange={(v) => onFeishuConfigChange({ ...feishuConfig, onlyTouched: v }, true)}
                  />
                </SettingRow>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  {feishuConfig.docUrl ? (
                    <Button variant="ghost" size="xs" onClick={() => onCopyText(feishuConfig.docUrl)}>
                      复制文档链接
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    {batchMnemonic?.running ? (
                      <Button variant="subtle" size="xs" onClick={onCancelBatchMnemonic}>
                        停止 ({batchMnemonic.done}/{batchMnemonic.total})
                      </Button>
                    ) : (
                      <Button
                        variant="subtle"
                        size="xs"
                        disabled={aiLoading !== null}
                        onClick={onBatchGenerateMnemonics}
                      >
                        <Sparkles className="h-3 w-3" />
                        批量口诀
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={feishuSyncing}
                      onClick={onManualFeishuSync}
                    >
                      <UploadCloud className="h-3 w-3" />
                      {feishuSyncing ? '同步中...' : '立即同步'}
                    </Button>
                  </div>
                </div>
                {batchMnemonic?.running && (
                  <div className="text-[11px] text-[var(--accent-text)]">
                    正在提炼 {batchMnemonic.currentTitle}（{batchMnemonic.done}/{batchMnemonic.total}）...
                  </div>
                )}
                {feishuSyncMsg && (
                  <div className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {feishuSyncMsg}
                  </div>
                )}
              </SectionCard>

              <SectionCard title="同步力扣 AC 记录">
                <SettingRow label="站点">
                  <SegmentedControl
                    size="xs"
                    value={lcConfig.site}
                    onChange={(site) => onLcConfigChange({ site, sessionCookie: '' })}
                    options={[
                      { value: 'cn', label: '力扣中国 (.cn)' },
                      { value: 'com', label: '国际站 (.com)' },
                    ]}
                  />
                </SettingRow>
                <input
                  className={inputCls}
                  type="password"
                  value={lcConfig.sessionCookie}
                  onChange={(e) => onLcConfigChange({ ...lcConfig, sessionCookie: e.target.value })}
                  placeholder={
                    lcConfig.hasSession ? '已加密保存，可直接同步' : '粘贴浏览器中的 LEETCODE_SESSION'
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lcConfig.hasSession ? (
                      <button disabled={lcSyncing} onClick={onClearSession}>
                        清除本机凭据
                      </button>
                    ) : (
                      'Cookie 由系统加密保存'
                    )}
                  </span>
                  <Button variant="primary" size="xs" disabled={lcSyncing} onClick={onSyncLeetCode}>
                    {lcSyncing ? '同步中...' : '同步答案'}
                  </Button>
                </div>
                {lcSyncMsg && (
                  <div className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {lcSyncMsg}
                  </div>
                )}
              </SectionCard>
            </>
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="flex shrink-0 items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)]/80 px-3 py-2 text-[10.5px] text-[var(--text-muted)]">
          <span>⌘K 搜题</span>
          <span>⌘N 草稿</span>
          <span>⌘⇧R 训练</span>
          <span>⌘\ 隐蔽</span>
          <span>⌘. 停止</span>
          <span>⌘↵ 运行</span>
        </div>
      </div>
    </div>
  );
};

function BackupControls({
  workspace,
  canExport,
  canRestore,
  onRestored,
}: Pick<SettingsModalProps, 'onRestored' | 'workspace' | 'canExport' | 'canRestore'>) {
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState('');
  React.useEffect(
    () => () => {
      void bridge.confirmBackup(false).catch(() => {});
    },
    []
  );
  const [busy, setBusy] = useState(false);
  async function perform(action: 'export' | 'preview' | 'cancel' | 'restore') {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'export') {
        if (await bridge.exportBackup(workspace)) setMessage('已导出学习备份');
      } else if (action === 'preview') {
        const data = await bridge.previewBackup();
        if (!data) return;
        const state = restoreWorkspace(data.workspace, null);
        setPreview(
          state.freeDrafts.length + ' 份自由草稿、' + Object.keys(state.practice).length + ' 道练习记录'
        );
      } else {
        const restored = await bridge.confirmBackup(action === 'restore');
        if (restored) {
          onRestored();
          return;
        }
        if (action === 'restore') throw new Error('请重新选择备份文件');
        setPreview('');
      }
    } catch (e) {
      setMessage('操作失败，原数据已保留。' + String(e));
      setPreview('');
      void bridge.confirmBackup(false).catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        SQLite
        本地存储。备份含草稿、用例、学习记录、笔记和编码偏好，不含密钥、Cookie、对话或外部文件。请妥善保管未加密的备份。
      </p>
      {preview ? (
        <>
          <p className="text-xs leading-5 text-[var(--amber)]">
            备份中有 {preview}。恢复将替换当前学习数据并重新载入工作区，建议先导出当前数据。
          </p>
          <div className="flex gap-2">
            <Button size="xs" variant="subtle" disabled={busy} onClick={() => perform('cancel')}>
              取消恢复
            </Button>
            <Button
              size="xs"
              variant="danger"
              disabled={busy || !canRestore}
              onClick={() => perform('restore')}
            >
              确认替换并恢复
            </Button>
          </div>
        </>
      ) : (
        <div className="flex gap-2">
          <Button
            size="xs"
            variant="subtle"
            disabled={busy || !canExport}
            onClick={() => perform('export')}
          >
            导出学习备份
          </Button>
          <Button
            size="xs"
            variant="subtle"
            disabled={busy || !canRestore}
            onClick={() => perform('preview')}
          >
            恢复备份
          </Button>
        </div>
      )}
      {!canRestore && <p className="text-xs">请等运行、AI 或同步任务完成后再恢复。</p>}
      {message && (
        <p role="status" className="break-words text-xs text-[var(--text-secondary)]">
          {message}
        </p>
      )}
    </>
  );
}
