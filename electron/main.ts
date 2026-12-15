import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Tray,
  screen,
} from 'electron';
import { registerExecution } from './execution';
import { closeStore, getStore, LearningStore } from './learningStore';
import * as fs from 'fs';
import * as path from 'path';
import { loadAiConfig, loadStyleProfile, runAiAnalyze, saveAiConfig, saveStyleProfile } from './aiService';
import { loadLeetCodeConfig, saveLeetCodeConfig, syncLeetCodeHot100 } from './leetcodeSync';
import { exportAndSyncReviewPage, loadReviewSyncConfig, saveReviewSyncConfig } from './reviewExport';
import {
  createFeishuReviewDoc,
  loadFeishuSyncConfig,
  saveFeishuSyncConfig,
  syncToFeishuDoc,
} from './feishuSync';

const isDev = !app.isPackaged;
const PROJECT_ROOT = path.resolve(__dirname, '..');
const RESOURCE_ROOT = app.isPackaged ? process.resourcesPath : PROJECT_ROOT;
const PYTHON_RUNNER = path.join(RESOURCE_ROOT, 'python', 'runner.py');
const HOT100_PATH = path.join(RESOURCE_ROOT, 'data', 'hot100.json');
const HOT100_SOLUTIONS_PATH = path.join(RESOURCE_ROOT, 'data', 'solutions_hot100.json');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let lastSaveDir: string | null = null;
let defaultSaveDir: string | null = null;
let activeOpacity = 1.0;
let dimOnBlurEnabled = false;

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'state.json');
}

function store() {
  return getStore(app.getPath('userData'));
}

function getHistoryFilePath(): string {
  return path.join(app.getPath('userData'), 'history.jsonl');
}

function loadSavedState(): void {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.lastSaveDir === 'string' && fs.existsSync(parsed.lastSaveDir)) {
      lastSaveDir = parsed.lastSaveDir;
    }
    if (typeof parsed.defaultSaveDir === 'string' && fs.existsSync(parsed.defaultSaveDir)) {
      defaultSaveDir = parsed.defaultSaveDir;
    }
  } catch {
    // Ignore missing state on first launch
  }
}

function persistState(): void {
  try {
    fs.writeFileSync(getStateFilePath(), JSON.stringify({ lastSaveDir, defaultSaveDir }, null, 2), 'utf-8');
  } catch {
    // Ignore write failures
  }
}

function appendHistoryRecord(record: Record<string, unknown>): void {
  try {
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...record,
    });
    fs.appendFileSync(getHistoryFilePath(), line + '\n', 'utf-8');
  } catch {
    // Non-fatal
  }
}

function createWindow(): void {
  const area = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: Math.min(1120, Math.floor(area.width * 0.94)),
    height: Math.min(740, Math.floor(area.height * 0.92)),
    minWidth: 440,
    minHeight: 460,
    title: 'CodeFloat',
    icon: path.join(RESOURCE_ROOT, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 12, y: 12 } : undefined,
    backgroundColor: '#0d0e11',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (isDev && process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(PROJECT_ROOT, 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  mainWindow.on('blur', () => {
    if (mainWindow && dimOnBlurEnabled) {
      mainWindow.setOpacity(Math.max(0.35, Math.min(activeOpacity, 0.55)));
    }
  });

  mainWindow.on('focus', () => {
    if (mainWindow) {
      mainWindow.setOpacity(activeOpacity);
    }
  });

  mainWindow.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(mainWindow!, {
      type: 'warning',
      message: '工作区还有未保存的修改',
      detail: '自动保存未完成。可以返回另存代码，或放弃本次未保存的修改。',
      buttons: ['返回编辑', '放弃修改并继续'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function formatSavedContent(req: {
  code: string;
  format: 'py' | 'md';
  problem?: { id: string; number: number; title: string; difficulty: string; description: string } | null;
  lastResult?: { summary?: { passed: number; total: number; allPassed: boolean } } | null;
}): string {
  const { code, format, problem, lastResult } = req;
  if (format === 'py') {
    const headerLines: string[] = [];
    if (problem) {
      headerLines.push(`# codefloat-problem: ${problem.id}`);
      headerLines.push(`# #${problem.number} ${problem.title} (${problem.difficulty})`);
      headerLines.push('');
    }
    const trimmed = code.replace(/^# codefloat-problem:.*\n(?:# #.*\n)?\n?/m, '');
    return headerLines.join('\n') + trimmed;
  }

  // Markdown format
  const parts: string[] = [];
  if (problem) {
    parts.push(`<!-- codefloat-problem: ${problem.id} -->`);
    parts.push(`# #${problem.number} ${problem.title} (${problem.difficulty})`);
    parts.push('');
    parts.push('## 题目描述');
    parts.push(problem.description);
    parts.push('');
  } else {
    parts.push('# Python 代码片段');
    parts.push('');
  }

  parts.push('## 代码实现');
  parts.push('```python');
  parts.push(code.trimEnd());
  parts.push('```');
  parts.push('');

  if (lastResult?.summary) {
    const { passed, total, allPassed } = lastResult.summary;
    parts.push('## 测试结果');
    parts.push(`- 状态：${allPassed ? '全部通过' : '未全部通过'} (${passed}/${total})`);
    parts.push('');
  }

  return parts.join('\n');
}

function extractFromOpenedFile(
  filePath: string,
  raw: string
): {
  code: string;
  problemId: string | null;
  format: 'py' | 'md';
} {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.md') {
    const idMatch = raw.match(/<!--\s*codefloat-problem:\s*([^\s]+)\s*-->/);
    const codeMatch = raw.match(/```(?:python|py)?\r?\n([\s\S]*?)```/);
    return {
      code: codeMatch ? codeMatch[1] : raw,
      problemId: idMatch ? idMatch[1] : null,
      format: 'md',
    };
  }

  const idMatch = raw.match(/^#\s*codefloat-problem:\s*([^\s]+)/m);
  return {
    code: raw,
    problemId: idMatch ? idMatch[1] : null,
    format: 'py',
  };
}

function registerIpcHandlers(): void {
  // The left edge moves by the measured sidebar + separator width in logical pixels.
  const hiddenWidths = new WeakMap<BrowserWindow, number>();
  ipcMain.handle('window:sidebar', ({ sender }, collapsed: boolean, amount: number) => {
    const win = BrowserWindow.fromWebContents(sender);
    if (!win || win !== mainWindow || win.isFullScreen() || win.isMaximized()) return false;
    const bounds = win.getBounds();
    const hidden = hiddenWidths.get(win);
    if (collapsed === (hidden !== undefined)) return true;
    if (collapsed && (!Number.isFinite(amount) || amount < 1)) return false;
    const area = screen.getDisplayMatching(bounds).workArea;
    const width = collapsed
      ? Math.max(238, bounds.width - Math.round(amount))
      : Math.min(area.width, Math.max(440, bounds.width + (hidden ?? 0)));
    const x = Math.max(area.x, bounds.x + bounds.width - width);
    if (collapsed) win.setMinimumSize(238, 460);
    win.setBounds({ ...bounds, width, x }, false);
    if (collapsed) {
      hiddenWidths.set(win, bounds.width - win.getBounds().width);
    } else {
      hiddenWidths.delete(win);
      win.setMinimumSize(440, 460);
    }
    return true;
  });

  ipcMain.handle('window:setAlwaysOnTop', (_event, flag: boolean) => {
    if (mainWindow) {
      mainWindow.setAlwaysOnTop(Boolean(flag), 'floating');
      return mainWindow.isAlwaysOnTop();
    }
    return false;
  });

  ipcMain.handle('window:setOpacityConfig', (_event, cfg: { opacity: number; dimOnBlur: boolean }) => {
    activeOpacity = Math.max(0.35, Math.min(1.0, Number(cfg.opacity) || 1.0));
    dimOnBlurEnabled = Boolean(cfg.dimOnBlur);
    if (mainWindow) {
      if (!mainWindow.isFocused() && dimOnBlurEnabled) {
        mainWindow.setOpacity(Math.max(0.35, Math.min(activeOpacity, 0.55)));
      } else {
        mainWindow.setOpacity(activeOpacity);
      }
    }
    return { opacity: activeOpacity, dimOnBlur: dimOnBlurEnabled };
  });

  ipcMain.handle('problems:load', () => {
    const raw = fs.readFileSync(HOT100_PATH, 'utf-8');
    return JSON.parse(raw);
  });

  ipcMain.handle('problems:loadSolutions', () => {
    try {
      const raw = fs.readFileSync(HOT100_SOLUTIONS_PATH, 'utf-8');
      return JSON.parse(raw);
    } catch {
      return {};
    }
  });

  let restoring = false;
  let pending: ReturnType<LearningStore['readBackup']> | undefined;
  ipcMain.handle('workspace:load', () => {
    restoring = false;
    pending = undefined;
    return store().load();
  });
  ipcMain.handle('workspace:init', (_event, state) => store().initialize(state));
  function saveWorkspace(state: unknown) {
    // During reload, a pending debounce or beforeunload must not revert the restore.
    if (restoring) return true;
    try {
      store().save(state);
      return true;
    } catch {
      return false;
    }
  }
  ipcMain.handle('workspace:save', (_event, state: unknown) => saveWorkspace(state));
  ipcMain.on('workspace:flush', (event, state: unknown) => {
    event.returnValue = saveWorkspace(state);
  });

  const filters = [{ name: 'CodeFloat 学习备份', extensions: ['cfbackup'] }];
  ipcMain.handle('workspace:export', async (_event, state) => {
    const choice = await dialog.showSaveDialog(mainWindow!, {
      title: '导出学习数据',
      filters,
      defaultPath: path.join(
        app.getPath('documents'),
        'CodeFloat-' + new Date().toISOString().slice(0, 10) + '.cfbackup'
      ),
    });
    if (choice.canceled || !choice.filePath) return false;
    store().exportFile(choice.filePath, state);
    return true;
  });
  ipcMain.handle('workspace:preview', async () => {
    pending = undefined;
    const choice = await dialog.showOpenDialog(mainWindow!, {
      title: '选择要恢复的备份',
      filters,
      properties: ['openFile'],
    });
    if (choice.canceled || !choice.filePaths.length) return null;
    pending = store().readBackup(choice.filePaths[0]);
    return { workspace: pending.workspace };
  });
  ipcMain.handle('workspace:restore', (_event, confirm: boolean) => {
    const data = pending;
    pending = undefined;
    if (!confirm || !data) return false;
    store().restore(data);
    restoring = true;
    return true;
  });

  ipcMain.handle('ai:getConfig', () => {
    const { baseUrl, model, apiKey } = loadAiConfig(app.getPath('userData'));
    return { baseUrl, model, apiKey: '', hasKey: !!apiKey };
  });
  ipcMain.handle('ai:saveConfig', (_event, cfg) => saveAiConfig(app.getPath('userData'), cfg));
  ipcMain.handle('ai:getStyleProfile', () => loadStyleProfile(app.getPath('userData'), RESOURCE_ROOT));
  ipcMain.handle('ai:saveStyleProfile', (_event, text: string) =>
    saveStyleProfile(app.getPath('userData'), text)
  );
  ipcMain.handle('ai:analyze', (_event, req) => runAiAnalyze(app.getPath('userData'), req));

  ipcMain.handle('leetcode:getConfig', () => {
    const { site, sessionCookie } = loadLeetCodeConfig(app.getPath('userData'));
    return { site, sessionCookie: '', hasSession: !!sessionCookie };
  });
  ipcMain.handle('leetcode:saveConfig', (_event, cfg) => saveLeetCodeConfig(app.getPath('userData'), cfg));
  ipcMain.handle('leetcode:sync', () => syncLeetCodeHot100(app.getPath('userData'), HOT100_PATH));

  ipcMain.handle('review:getConfig', () => loadReviewSyncConfig(app.getPath('userData')));
  ipcMain.handle('review:saveConfig', (_event, cfg) => saveReviewSyncConfig(app.getPath('userData'), cfg));
  ipcMain.handle('review:pickDir', async () => {
    const cur = loadReviewSyncConfig(app.getPath('userData'));
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: '选择手机复习卡片导出目录（如 GitHub Pages 仓库目录）',
      defaultPath: cur.exportDir || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true, dir: cur.exportDir };
    }
    const nextCfg = { ...cur, exportDir: res.filePaths[0], autoExport: true };
    saveReviewSyncConfig(app.getPath('userData'), nextCfg);
    return { canceled: false, dir: res.filePaths[0], config: nextCfg };
  });
  ipcMain.handle('review:export', (_event, payload) =>
    exportAndSyncReviewPage(
      app.getPath('userData'),
      HOT100_PATH,
      HOT100_SOLUTIONS_PATH,
      payload.input,
      payload.config
    )
  );

  ipcMain.handle('feishu:getConfig', () => loadFeishuSyncConfig(app.getPath('userData')));
  ipcMain.handle('feishu:saveConfig', (_event, cfg) => saveFeishuSyncConfig(app.getPath('userData'), cfg));
  ipcMain.handle('feishu:createDoc', () => createFeishuReviewDoc(app.getPath('userData')));
  ipcMain.handle('feishu:sync', (_event, payload) =>
    syncToFeishuDoc(
      app.getPath('userData'),
      HOT100_PATH,
      HOT100_SOLUTIONS_PATH,
      payload.input,
      payload.config
    )
  );

  registerExecution(PYTHON_RUNNER);

  ipcMain.handle('file:getSaveDir', () => defaultSaveDir);

  ipcMain.handle('file:pickSaveDir', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: '选择默认代码保存目录',
      defaultPath: defaultSaveDir || lastSaveDir || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true, dir: defaultSaveDir };
    }
    defaultSaveDir = res.filePaths[0];
    lastSaveDir = defaultSaveDir;
    persistState();
    return { canceled: false, dir: defaultSaveDir };
  });

  ipcMain.handle('file:clearSaveDir', () => {
    defaultSaveDir = null;
    persistState();
    return true;
  });

  ipcMain.handle('file:save', async (_event, req) => {
    try {
      const content = formatSavedContent(req);
      let targetPath: string | undefined = req.existingPath || undefined;
      let created = false;
      if (!targetPath) {
        const ext = req.format === 'md' ? 'md' : 'py';
        if (defaultSaveDir && fs.existsSync(defaultSaveDir)) {
          // Reserve new names atomically. Explicit Save on a bound file may replace it.
          const name = path.basename(req.defaultName);
          for (let index = 1; ; index++) {
            const suffix = index === 1 ? '' : '_' + index;
            targetPath = path.join(defaultSaveDir, name + suffix + '.' + ext);
            try {
              fs.writeFileSync(targetPath, content, { encoding: 'utf8', flag: 'wx' });
              created = true;
              break;
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
            }
          }
        } else {
          const defaultPath = path.join(
            lastSaveDir || app.getPath('documents'),
            `${req.defaultName}.${ext}`
          );
          const res = await dialog.showSaveDialog(mainWindow!, {
            title: ext === 'md' ? '保存为 Markdown 文档' : '保存为 Python 文件',
            defaultPath,
            filters:
              ext === 'md'
                ? [{ name: 'Markdown', extensions: ['md'] }]
                : [{ name: 'Python', extensions: ['py'] }],
          });
          if (res.canceled || !res.filePath) {
            return { canceled: true };
          }
          targetPath = res.filePath;
        }
      }

      if (!created) fs.writeFileSync(targetPath, content, 'utf8');
      lastSaveDir = path.dirname(targetPath);
      persistState();

      // Persist lightweight archive entry for V2 AI style-preference analysis
      appendHistoryRecord({
        filePath: targetPath,
        format: req.format,
        problemId: req.problem?.id ?? null,
        problemTitle: req.problem?.title ?? null,
        passed: req.lastResult?.summary?.allPassed ?? null,
      });

      return {
        canceled: false,
        filePath: targetPath,
        fileName: path.basename(targetPath),
      };
    } catch (err) {
      return {
        canceled: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('file:open', async () => {
    try {
      const res = await dialog.showOpenDialog(mainWindow!, {
        title: '打开已有 .py 或 .md 文件',
        defaultPath: lastSaveDir || app.getPath('documents'),
        properties: ['openFile'],
        filters: [
          { name: 'Python / Markdown', extensions: ['py', 'md'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true };
      }
      const filePath = res.filePaths[0];
      const raw = fs.readFileSync(filePath, 'utf-8');
      lastSaveDir = path.dirname(filePath);
      persistState();

      const extracted = extractFromOpenedFile(filePath, raw);
      return {
        canceled: false,
        filePath,
        fileName: path.basename(filePath),
        ...extracted,
      };
    } catch (err) {
      return {
        canceled: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
}

function toggleWindowVisibility(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function setupTray(): void {
  const iconFile = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray-win.png';
  const iconPath = path.join(RESOURCE_ROOT, 'assets', iconFile);
  const icon = nativeImage.createFromPath(iconPath);
  if (process.platform === 'darwin') {
    icon.setTemplateImage(true);
  }
  tray = new Tray(icon);
  const shortcutLabel = process.platform === 'darwin' ? '⌥⇧C' : 'Alt+Shift+C';
  tray.setToolTip(`CodeFloat (${shortcutLabel} 呼出/隐藏)`);
  const menu = Menu.buildFromTemplate([
    {
      label: `显示 / 隐藏窗口 (${shortcutLabel})`,
      click: () => toggleWindowVisibility(),
    },
    {
      label: '切换窗口置顶',
      click: () => {
        if (mainWindow) {
          mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop(), 'floating');
        }
      },
    },
    { type: 'separator' },
    { label: '退出 CodeFloat', role: 'quit' },
  ]);
  tray.setContextMenu(menu);
}

app.whenReady().then(() => {
  loadSavedState();
  registerIpcHandlers();
  createWindow();
  setupTray();

  try {
    globalShortcut.register('Alt+Shift+C', () => {
      toggleWindowVisibility();
    });
  } catch {
    // Non-fatal if shortcut is already taken
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  closeStore();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
