export type AppMode = 'free' | 'problem';

export type DiagnosticKind = 'syntax' | 'runtime' | 'warning';

export interface CodeDiagnostic {
  line: number;
  col: number;
  kind: DiagnosticKind;
  title: string;
  message: string;
}

export interface ProblemExample {
  input: string;
  output: string;
}

export interface TestCase {
  supplemental?: boolean;
  args: unknown[];
  expected: unknown;
}

export interface Problem {
  id: string;
  number: number;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  category: string;
  description: string;
  examples: ProblemExample[];
  entryPoint: string;
  judgeType?: 'function' | 'class_design' | 'cycle_list' | 'intersection_list' | 'random_list';
  inputTypes?: string[];
  outputType?: string;
  compareMode?: 'exact' | 'unordered' | 'unordered_nested' | 'float' | 'one_of' | 'balanced_bst';
  inPlaceArgIndex?: number;
  starterCode: string;
  testCases: TestCase[];
}

export interface ProblemPack {
  packId: string;
  packName: string;
  version: string;
  description: string;
  problems: Problem[];
}

export interface TestCaseResult {
  index: number;
  passed: boolean;
  inputDisplay: string;
  expectedDisplay: string;
  actualDisplay: string;
  stdout: string;
  error?: string;
  errorLine?: number;
}

export interface ExecutionResult {
  ok: boolean;
  mode: 'run' | 'compare';
  diagnostics: CodeDiagnostic[];
  stdout: string;
  stderr: string;
  testResults?: TestCaseResult[];
  summary?: {
    passed: number;
    total: number;
    allPassed: boolean;
  };
  durationMs: number;
  timedOut?: boolean;
  stopped?: boolean;
}

export interface SaveFileRequest {
  code: string;
  format: 'py' | 'md';
  defaultName: string;
  existingPath?: string | null;
  problem?: Problem | null;
  lastResult?: ExecutionResult | null;
}

export interface SaveFileResponse {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

export interface OpenFileResponse {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
  code?: string;
  problemId?: string | null;
  format?: 'py' | 'md';
  error?: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type CodeStyleMode = 'acm' | 'class';
export type ViewStyleMode = 'standard' | 'zen' | 'vscode';

export interface ReferenceSolution {
  approach: string;
  timeComplexity: string;
  spaceComplexity: string;
  code: string;
}

export interface FreeDraft {
  id: string;
  title: string;
  code: string;
}
export interface SavedCase {
  name: string;
  input: string;
}
export interface Mistake {
  at: number;
  code: string;
  style: CodeStyleMode;
  reason: string;
  input?: string;
  expected?: string;
  actual?: string;
}
export interface PracticeRecord {
  history?: { at: number; passed: boolean; assisted: boolean; style: CodeStyleMode }[];
  attempts: number;
  passes: number;
  lastAt: number;
  firstPassedAt?: number;
  lastPassed: boolean;
  level: number;
  dueAt: number;
  mistakes: Mistake[];
  lastTimedSeconds?: number;
}

export interface WorkspaceState {
  freeDrafts?: FreeDraft[];
  activeFreeId?: string;
  inputs?: Record<string, string>;
  savedCases?: Record<string, SavedCase[]>;
  practice?: Record<string, PracticeRecord>;
  freeCode?: string;
  problemCodes?: Record<string, string>;
  acCodes?: Record<string, string>;
  mySolutions?: Record<string, string>;
  reviewNotes?: Record<string, string>;
  solvedIds?: string[];
  starredIds?: string[];
  solveRound?: number;
  lastMode?: AppMode;
  lastCategory?: string;
  lastProblemId?: string;
  wordWrap?: boolean;
  fontSize?: number;
  theme?: ThemePreference;
  codeStyle?: CodeStyleMode;
  viewStyle?: ViewStyleMode;
  lastStealthStyle?: 'zen' | 'vscode';
  windowOpacity?: number;
  dimOnBlur?: boolean;
}

export interface ReviewSyncConfig {
  exportDir: string | null;
  autoExport: boolean;
  autoGitPush: boolean;
}

export interface ReviewExportResponse {
  ok: boolean;
  filePath?: string;
  pushed?: boolean;
  message?: string;
  error?: string;
}

export interface FeishuSyncConfig {
  docToken: string;
  docUrl: string;
  autoSync: boolean;
  onlyTouched: boolean;
  larkCliPath: string;
}

export interface FeishuSyncResponse {
  ok: boolean;
  docToken?: string;
  docUrl?: string;
  syncedCount?: number;
  message?: string;
  error?: string;
}

export interface LeetCodeConfig {
  site: 'cn' | 'com';
  sessionCookie: string;
  hasSession?: boolean;
  csrfToken?: string;
}

export interface LeetCodeSyncResponse {
  ok: boolean;
  username?: string;
  incomplete?: boolean;
  syncedCount?: number;
  solutions?: Record<string, string>;
  solvedIds?: string[];
  error?: string;
}

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  hasKey?: boolean;
  model: string;
}

export type AiAction =
  'diagnose' | 'solution' | 'hint' | 'steps' | 'pseudocode' | 'summarize_style' | 'mnemonic';

export interface CodeQuote {
  code: string;
  startLine: number;
  endLine: number;
}

export interface AiQuestion {
  action: 'ask';
  question: string;
  quote?: CodeQuote;
  history: { question: string; answer: string }[];
}

export interface AiAnalyzeRequest {
  action: AiAction;
  code: string;
  problem?: Problem | null;
  diagnostics?: CodeDiagnostic[];
  testResults?: TestCaseResult[];
  styleProfile: string;
  codeStyle?: CodeStyleMode;
}

export interface AiDiagnoseIssue {
  line?: number | null;
  type: string;
  detail: string;
}

export interface AiDiagnoseStructured {
  verdict: string;
  issues: AiDiagnoseIssue[];
  timeComplexity: string;
  spaceComplexity: string;
  suggestions: string[];
  codeSnippet?: string | null;
}

export interface AiSolutionStructured {
  approach: string;
  timeComplexity: string;
  spaceComplexity: string;
  code: string;
}

export interface AiAnalyzeResponse {
  ok: boolean;
  action?: AiAction | 'ask';
  content?: string;
  diagnoseData?: AiDiagnoseStructured | null;
  solutionData?: AiSolutionStructured | null;
  extractedCode?: string | null;
  updatedStyleProfile?: string | null;
  sampleCount?: number;
  error?: string;
}
