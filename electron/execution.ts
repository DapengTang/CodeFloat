import { spawn } from 'child_process';
import { ipcMain } from 'electron';

type Request = { mode: 'run' | 'compare'; code: string };
const TIMEOUT = 5000;

// One independent interpreter per run. A window may only stop its own job.
export function registerExecution(runner: string) {
  const jobs = new Map<number, () => void>();
  ipcMain.handle('python:stop', ({ sender }) => {
    const stop = jobs.get(sender.id);
    stop?.();
    return !!stop;
  });
  ipcMain.handle('python:execute', ({ sender }, payload: Request) => {
    const id = sender.id;
    if (jobs.has(id)) throw new Error('已有代码正在执行');
    const mode = payload.mode === 'compare' ? 'compare' : 'run';
    const start = Date.now();
    const python = process.platform === 'win32' ? 'python' : 'python3';
    return new Promise((resolve) => {
      const child = spawn(python, [runner], { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let done = false;
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        fail('执行超时', '运行超过 5 秒，已自动终止。', true);
      }, TIMEOUT);
      function finish(value: unknown) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        sender.removeListener('destroyed', stop);
        jobs.delete(id);
        resolve(value);
      }
      function fail(title: string, message: string, timedOut = false) {
        finish({
          mode,
          ok: false,
          stdout: '',
          stderr: message,
          timedOut,
          durationMs: Date.now() - start,
          diagnostics: [{ line: 1, col: 1, kind: 'runtime', title, message }],
        });
      }
      function stop() {
        if (done) return;
        child.kill('SIGKILL');
        finish({
          mode,
          ok: false,
          stopped: true,
          stdout: '',
          stderr: '已停止运行',
          diagnostics: [],
          durationMs: Date.now() - start,
        });
      }
      jobs.set(id, stop);
      sender.once('destroyed', stop);
      child.stdout.setEncoding('utf8').on('data', (chunk) => {
        stdout += chunk;
      });
      child.stderr.setEncoding('utf8').on('data', (chunk) => {
        stderr += chunk;
      });
      child.on('error', (err) => fail('Python 环境异常', '无法启动 ' + python + '，' + err.message));
      child.on('close', () => {
        if (done) return;
        try {
          const result = JSON.parse(stdout);
          if (!Array.isArray(result?.diagnostics)) throw new Error();
          finish(result);
        } catch {
          fail('引擎输出解析失败', (stderr || stdout || 'Python 进程异常退出').slice(0, 1024));
        }
      });
      child.stdin.on('error', (err) => {
        stderr += err.message;
      });
      child.stdin.end(JSON.stringify(payload));
    });
  });
}
