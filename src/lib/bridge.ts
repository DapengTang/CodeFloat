import type {
  AiAnalyzeRequest,
  AiAnalyzeResponse,
  AiConfig,
  AiQuestion,
  ExecutionResult,
  FeishuSyncConfig,
  FeishuSyncResponse,
  LeetCodeConfig,
  LeetCodeSyncResponse,
  OpenFileResponse,
  Problem,
  ProblemPack,
  ReferenceSolution,
  ReviewExportResponse,
  ReviewSyncConfig,
  SaveFileRequest,
  SaveFileResponse,
  WorkspaceState,
} from '../types';

/**
 * Thin host bridge interface.
 * Keeping all desktop IPC calls isolated here makes a future Electron -> Tauri
 * migration straightforward: only this adapter needs to swap to Tauri `invoke`.
 */
interface CodeFloatHostApi {
  setSidebar(collapsed: boolean, amount: number): Promise<boolean>;
  setAlwaysOnTop(flag: boolean): Promise<boolean>;
  setOpacityConfig(cfg: { opacity: number; dimOnBlur: boolean }): Promise<{
    opacity: number;
    dimOnBlur: boolean;
  }>;
  loadProblems(): Promise<ProblemPack>;
  loadSolutions(): Promise<Record<string, ReferenceSolution>>;
  initializeWorkspace(state: WorkspaceState): Promise<void>;
  exportBackup(state: WorkspaceState): Promise<boolean>;
  previewBackup(): Promise<{ workspace: WorkspaceState } | null>;
  confirmBackup(confirm: boolean): Promise<boolean>;
  loadWorkspace(): Promise<WorkspaceState>;
  saveWorkspace(state: WorkspaceState): Promise<boolean>;
  flushWorkspace(state: WorkspaceState): boolean;
  stopPython(): Promise<boolean>;
  executePython(payload: {
    mode: 'run' | 'compare';
    code: string;
    problem?: Problem | null;
    customArgs?: unknown[] | null;
    stdinText?: string | null;
  }): Promise<ExecutionResult>;
  saveFile(req: SaveFileRequest): Promise<SaveFileResponse>;
  openFile(): Promise<OpenFileResponse>;
  getSaveDir(): Promise<string | null>;
  pickSaveDir(): Promise<{ canceled: boolean; dir: string | null }>;
  clearSaveDir(): Promise<boolean>;
  getAiConfig(): Promise<AiConfig>;
  saveAiConfig(cfg: AiConfig): Promise<boolean>;
  getStyleProfile(): Promise<string>;
  saveStyleProfile(text: string): Promise<boolean>;
  aiAnalyze(req: AiAnalyzeRequest | AiQuestion): Promise<AiAnalyzeResponse>;
  getLeetCodeConfig(): Promise<LeetCodeConfig>;
  saveLeetCodeConfig(cfg: LeetCodeConfig): Promise<boolean>;
  syncLeetCode(): Promise<LeetCodeSyncResponse>;
  getReviewSyncConfig(): Promise<ReviewSyncConfig>;
  saveReviewSyncConfig(cfg: ReviewSyncConfig): Promise<boolean>;
  pickReviewDir(): Promise<{
    canceled: boolean;
    dir: string | null;
    config?: ReviewSyncConfig;
  }>;
  exportReviewPage(payload: {
    input: {
      solvedIds: string[];
      starredIds: string[];
      reviewNotes: Record<string, string>;
      mySolutions: Record<string, string>;
      acCodes: Record<string, string>;
      solveRound?: number;
    };
    config?: ReviewSyncConfig;
  }): Promise<ReviewExportResponse>;
  getFeishuConfig(): Promise<FeishuSyncConfig>;
  saveFeishuConfig(cfg: FeishuSyncConfig): Promise<boolean>;
  createFeishuDoc(): Promise<FeishuSyncResponse>;
  syncFeishuDoc(payload: {
    input: {
      solvedIds: string[];
      starredIds: string[];
      reviewNotes: Record<string, string>;
      mySolutions: Record<string, string>;
      acCodes: Record<string, string>;
      solveRound?: number;
    };
    config?: FeishuSyncConfig;
  }): Promise<FeishuSyncResponse>;
}

declare global {
  interface Window {
    codefloat?: CodeFloatHostApi;
  }
}

function getHost(): CodeFloatHostApi {
  if (!window.codefloat) {
    throw new Error('CodeFloat desktop bridge is not available (run inside Electron).');
  }
  return window.codefloat;
}

export const bridge = {
  setSidebar: (collapsed: boolean, amount: number) => getHost().setSidebar(collapsed, amount),
  setAlwaysOnTop: (flag: boolean) => getHost().setAlwaysOnTop(flag),
  setOpacityConfig: (cfg: { opacity: number; dimOnBlur: boolean }) => getHost().setOpacityConfig(cfg),
  loadProblems: () => getHost().loadProblems(),
  loadSolutions: () => getHost().loadSolutions(),
  initializeWorkspace: (state: WorkspaceState) => getHost().initializeWorkspace(state),
  exportBackup: (state: WorkspaceState) => getHost().exportBackup(state),
  previewBackup: () => getHost().previewBackup(),
  confirmBackup: (confirm: boolean) => getHost().confirmBackup(confirm),
  loadWorkspace: () => getHost().loadWorkspace(),
  saveWorkspace: (state: WorkspaceState) => getHost().saveWorkspace(state),
  flushWorkspace: (state: WorkspaceState) => getHost().flushWorkspace(state),
  stopPython: () => getHost().stopPython(),
  executePython: (payload: {
    mode: 'run' | 'compare';
    code: string;
    problem?: Problem | null;
    customArgs?: unknown[] | null;
    stdinText?: string | null;
  }) => getHost().executePython(payload),
  saveFile: (req: SaveFileRequest) => getHost().saveFile(req),
  openFile: () => getHost().openFile(),
  getSaveDir: () => getHost().getSaveDir(),
  pickSaveDir: () => getHost().pickSaveDir(),
  clearSaveDir: () => getHost().clearSaveDir(),
  getAiConfig: () => getHost().getAiConfig(),
  saveAiConfig: (cfg: AiConfig) => getHost().saveAiConfig(cfg),
  getStyleProfile: () => getHost().getStyleProfile(),
  saveStyleProfile: (text: string) => getHost().saveStyleProfile(text),
  aiAnalyze: (req: AiAnalyzeRequest | AiQuestion) => getHost().aiAnalyze(req),
  getLeetCodeConfig: () => getHost().getLeetCodeConfig(),
  saveLeetCodeConfig: (cfg: LeetCodeConfig) => getHost().saveLeetCodeConfig(cfg),
  syncLeetCode: () => getHost().syncLeetCode(),
  getReviewSyncConfig: () => getHost().getReviewSyncConfig(),
  saveReviewSyncConfig: (cfg: ReviewSyncConfig) => getHost().saveReviewSyncConfig(cfg),
  pickReviewDir: () => getHost().pickReviewDir(),
  exportReviewPage: (payload: {
    input: {
      solvedIds: string[];
      starredIds: string[];
      reviewNotes: Record<string, string>;
      mySolutions: Record<string, string>;
      acCodes: Record<string, string>;
      solveRound?: number;
    };
    config?: ReviewSyncConfig;
  }) => getHost().exportReviewPage(payload),
  getFeishuConfig: () => getHost().getFeishuConfig(),
  saveFeishuConfig: (cfg: FeishuSyncConfig) => getHost().saveFeishuConfig(cfg),
  createFeishuDoc: () => getHost().createFeishuDoc(),
  syncFeishuDoc: (payload: {
    input: {
      solvedIds: string[];
      starredIds: string[];
      reviewNotes: Record<string, string>;
      mySolutions: Record<string, string>;
      acCodes: Record<string, string>;
      solveRound?: number;
    };
    config?: FeishuSyncConfig;
  }) => getHost().syncFeishuDoc(payload),
};
