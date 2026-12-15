import { useEffect, useMemo, useRef, useState } from 'react';
import { bridge } from '../lib/bridge';
import type { FeishuSyncConfig, LeetCodeConfig } from '../types';
import type { Workspace, UpdateWorkspace } from './useWorkspace';

export function useSync(
  workspace: Workspace,
  update: UpdateWorkspace,
  ready: boolean,
  showToast: (msg: string) => void
) {
  const { solvedIds, starredIds, acCodes, mySolutions, reviewNotes, solveRound } = workspace;
  // Feishu cloud doc auto-sync state
  const [feishuConfig, setFeishuConfig] = useState<FeishuSyncConfig>({
    docToken: '',
    docUrl: '',
    autoSync: false,
    onlyTouched: true,
    larkCliPath: 'lark-cli',
  });
  const [feishuSyncing, setFeishuSyncing] = useState(false);
  const [feishuSyncMsg, setFeishuSyncMsg] = useState<string | null>(null);
  // LeetCode sync state
  const [lcConfig, setLcConfig] = useState<LeetCodeConfig>({
    site: 'cn',
    sessionCookie: '',
    csrfToken: '',
  });
  const [lcSyncing, setLcSyncing] = useState(false);
  const [lcSyncMsg, setLcSyncMsg] = useState<string | null>(null);

  const handleSyncLeetCode = async () => {
    if (lcSyncing) return;
    if (!lcConfig.sessionCookie.trim() && !lcConfig.hasSession) {
      setLcSyncMsg('请先填写当前站点的 Cookie');
      return;
    }
    setLcSyncing(true);
    setLcSyncMsg(null);
    try {
      if (!(await bridge.saveLeetCodeConfig(lcConfig))) throw new Error('凭据保存失败');
      setLcConfig(await bridge.getLeetCodeConfig());
      const res = await bridge.syncLeetCode();
      if (!res.ok) {
        setLcSyncMsg(res.error || '同步失败');
        return;
      }
      if (res.solutions && Object.keys(res.solutions).length > 0) {
        update('mySolutions', (prev) => ({ ...prev, ...res.solutions }));
        update('acCodes', (prev) => ({ ...res.solutions, ...prev }));
      }
      if (res.solvedIds && res.solvedIds.length > 0) {
        update('solvedIds', (prev) => Array.from(new Set([...prev, ...res.solvedIds!])));
      }
      const msg = `同步成功 (${res.username || '已登录'})：获取 ${res.syncedCount ?? 0} 道 Hot 100 Python 答案，已设为参考答案`;
      setLcSyncMsg(res.incomplete ? '部分请求失败，已合并成功获取的答案，可再次同步。' : msg);
      showToast(`已同步 ${res.syncedCount ?? 0} 道力扣答案`);
    } catch (error) {
      setLcSyncMsg(String(error));
    } finally {
      setLcSyncing(false);
    }
  };

  const handleCreateFeishuDoc = async () => {
    if (feishuSyncing) return;
    setFeishuSyncing(true);
    setFeishuSyncMsg(null);
    try {
      const res = await bridge.createFeishuDoc();
      if (res.ok && res.docToken) {
        const nextCfg: FeishuSyncConfig = {
          ...feishuConfig,
          docToken: res.docToken,
          docUrl: res.docUrl || '',
          autoSync: true,
        };
        setFeishuConfig(nextCfg);
        setFeishuSyncMsg(res.message || '已新建飞书复习文档');
        showToast('已新建飞书复习文档');
      } else {
        setFeishuSyncMsg(res.error || '新建失败');
      }
    } catch (error) {
      setFeishuSyncMsg(String(error));
    } finally {
      setFeishuSyncing(false);
    }
  };

  async function clearSession() {
    try {
      await bridge.saveLeetCodeConfig({ site: lcConfig.site, sessionCookie: '' });
      setLcConfig(await bridge.getLeetCodeConfig());
      setLcSyncMsg('已清除本机登录凭据，保留已下载的答案');
    } catch (error) {
      setLcSyncMsg(String(error));
    }
  }

  const input = useMemo(() => {
    const official = (id: string) => !id.startsWith('local-');
    const select = (data: Record<string, string>) =>
      Object.fromEntries(Object.entries(data).filter(([key]) => official(key)));
    return {
      solvedIds: solvedIds.filter(official),
      starredIds: starredIds.filter(official),
      reviewNotes: select(reviewNotes),
      acCodes: select(acCodes),
      mySolutions: select(mySolutions),
      solveRound,
    };
  }, [solvedIds, starredIds, reviewNotes, acCodes, mySolutions, solveRound]);
  const inputKey = useMemo(() => JSON.stringify(input), [input]);
  const pending = useRef<typeof input | null>(null);
  const syncing = useRef(false);
  const prevInput = useRef<string | null>(null);
  const latestConfig = useRef(feishuConfig);
  useEffect(() => {
    latestConfig.current = feishuConfig;
    pending.current = null;
  }, [feishuConfig]);

  async function changeFeishuConfig(next: FeishuSyncConfig, persist = false) {
    if (next.docToken !== feishuConfig.docToken) next = { ...next, autoSync: false, docUrl: '' };
    if (!persist) {
      setFeishuConfig(next);
      return;
    }
    try {
      if (!(await bridge.saveFeishuConfig(next))) throw new Error('保存飞书配置失败');
      setFeishuConfig(next);
      setFeishuSyncMsg('配置已保存');
    } catch (error) {
      setFeishuConfig({ ...next, autoSync: false });
      setFeishuSyncMsg(String(error));
    }
  }

  // Serialize document overwrites. Keep just the most recent changes made during a sync.
  async function send(snapshot: typeof input, manual: boolean) {
    if (!ready) return setFeishuSyncMsg('工作区未就绪，已暂停同步');
    const config = latestConfig.current;
    if (syncing.current) {
      pending.current = snapshot;
      return;
    }
    syncing.current = true;
    setFeishuSyncing(true);
    setFeishuSyncMsg(null);
    try {
      if (manual && !(await bridge.saveFeishuConfig(config))) throw new Error('保存飞书配置失败');
      const res = await bridge.syncFeishuDoc({ input: snapshot, config });
      if (config !== latestConfig.current) return;
      if (!res.ok) throw new Error(res.error || '同步失败');
      const msg = res.message || '已同步到飞书';
      setFeishuSyncMsg(new Date().toLocaleTimeString() + ' · ' + msg);
      if (manual) showToast(msg);
    } catch (error) {
      setFeishuSyncMsg(String(error));
      showToast('飞书同步失败，可在设置中重试');
    } finally {
      syncing.current = false;
      setFeishuSyncing(false);
      const next = pending.current;
      pending.current = null;
      if (next && latestConfig.current.autoSync) void send(next, false);
    }
  }

  const debounce = useRef<number | undefined>(undefined);
  useEffect(() => {
    // Initial hydration is not a user edit and must never overwrite a cloud document.
    const changed = prevInput.current !== null && inputKey !== prevInput.current;
    prevInput.current = ready ? inputKey : null;
    if (!ready || !changed || !feishuConfig.autoSync || !feishuConfig.docToken) return;
    debounce.current = window.setTimeout(() => void send(input, false), 3000);
    return () => window.clearTimeout(debounce.current);
  }, [inputKey, ready, feishuConfig]);

  const handleManualFeishuSync = () => {
    if (!feishuConfig.docToken.trim()) return setFeishuSyncMsg('请先新建文档或填写文档 Token');
    window.clearTimeout(debounce.current);
    void send(input, true);
  };

  return {
    feishuConfig,
    setFeishuConfig,
    feishuSyncing,
    feishuSyncMsg,
    handleCreateFeishuDoc,
    handleManualFeishuSync,
    changeFeishuConfig,
    lcConfig,
    setLcConfig,
    lcSyncing,
    lcSyncMsg,
    handleSyncLeetCode,
    clearSession,
  };
}
