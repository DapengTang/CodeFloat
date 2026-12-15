import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

type State = Record<string, unknown>;
interface Snapshot {
  workspace: State;
  style: string | null;
}
const maps = ['practice', 'problemCodes', 'acCodes', 'mySolutions', 'reviewNotes', 'savedCases', 'inputs'];
const fields = [
  'activeFreeId',
  'solveRound',
  'lastMode',
  'lastCategory',
  'lastProblemId',
  'wordWrap',
  'fontSize',
  'theme',
  'codeStyle',
  'viewStyle',
  'lastStealthStyle',
  'windowOpacity',
  'dimOnBlur',
  'freeDrafts',
  'solvedIds',
  'starredIds',
  ...maps,
];
const checksum = (payload: string) => createHash('sha256').update(payload).digest('hex');

// v1.1.0 also stored private local-* entries. Keep them on disk only.
function activeSettings(state: State) {
  for (const key of ['solvedIds', 'starredIds']) {
    if (Array.isArray(state[key])) state[key] = state[key].filter((id) => !String(id).startsWith('local-'));
  }
  if (String(state.lastProblemId).startsWith('local-')) {
    state.lastProblemId = '';
    state.lastCategory = 'ALL';
  }
  return state;
}

function learningFields(value: unknown): State {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('工作区格式无效');
  const input = value as State;
  if (
    !Array.isArray(input.freeDrafts) ||
    !input.freeDrafts.length ||
    fields.some((key) => !Object.hasOwn(input, key))
  )
    throw new Error('工作区缺少必要数据');
  const active = activeSettings(Object.fromEntries(fields.map((key) => [key, input[key]])));
  for (const area of maps) {
    const data = active[area];
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('学习数据格式无效');
    active[area] = Object.fromEntries(Object.entries(data).filter(([id]) => !id.startsWith('local-')));
  }
  return active;
}

function legacyText(dir: string, name: string) {
  try {
    return fs.readFileSync(path.join(dir, name), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

export class LearningStore {
  private db: DatabaseSync;
  constructor(private dir: string) {
    const file = path.join(dir, 'learning.sqlite');
    this.db = new DatabaseSync(file);
    try {
      if (process.platform !== 'win32') fs.chmodSync(file, 0o600);
      const v = this.db.prepare('PRAGMA user_version').get()!.user_version;
      if (v !== 0 && v !== 1) throw new Error('请使用更新版本的 CodeFloat');
      this.db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON;');
      if (!v)
        this.db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE meta (name TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE records (area TEXT, id TEXT, value TEXT NOT NULL, PRIMARY KEY(area,id));
        CREATE TABLE attempts (problem_id TEXT, seq INTEGER, at INTEGER, passed INTEGER, assisted INTEGER,
          style TEXT, PRIMARY KEY(problem_id,seq));
        CREATE INDEX attempts_date ON attempts(at);
        PRAGMA user_version=1;
        COMMIT;
      `);
    } catch (e) {
      this.db.close();
      throw e;
    }
  }
  close() {
    this.db.close();
  }
  private transaction(fn: () => void) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private get(key: string) {
    return this.db.prepare('SELECT value FROM meta WHERE name=?').get(key)?.value as string | undefined;
  }
  private put(key: string, value: string) {
    this.db
      .prepare(
        'INSERT INTO meta VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE value<>excluded.value'
      )
      .run(key, value);
  }
  profile() {
    return this.get('style') ?? (this.get('ready') ? null : legacyText(this.dir, 'style-profile.md'));
  }
  saveProfile(value: string) {
    this.put('style', value);
  }
  load(): State {
    if (!this.get('ready')) {
      const raw = legacyText(this.dir, 'workspace.json');
      return raw === null ? {} : JSON.parse(raw);
    }
    const state = JSON.parse(this.get('settings')!) as State;
    for (const area of maps) state[area] = Object.create(null);
    for (const row of this.db.prepare("SELECT * FROM records WHERE id NOT GLOB 'local-*'").all()) {
      (state[String(row.area)] as State)[String(row.id)] = JSON.parse(String(row.value));
    }
    for (const row of this.db
      .prepare("SELECT * FROM attempts WHERE problem_id NOT GLOB 'local-*' ORDER BY problem_id, seq")
      .all()) {
      const r = (state.practice as Record<string, { history?: unknown[] }>)[String(row.problem_id)];
      (r.history ??= []).push({
        at: row.at,
        passed: !!row.passed,
        assisted: !!row.assisted,
        style: row.style,
      });
    }
    return activeSettings(state);
  }
  // Only import legacy files after the renderer has validated and normalized them.
  initialize(state: unknown) {
    if (this.get('ready')) return;
    const style = this.profile();
    this.transaction(() => {
      if (this.get('ready')) return;
      this.writeState(state);
      if (style !== null) this.saveProfile(style);
    });
  }
  save(state: unknown) {
    if (!this.get('ready')) throw new Error('工作区尚未初始化');
    this.transaction(() => this.writeState(state));
  }
  private writeState(state: unknown) {
    const values = learningFields(state);
    const upsert = this.db.prepare(
      'INSERT INTO records VALUES(?,?,?) ON CONFLICT(area,id) DO UPDATE SET value=excluded.value WHERE value<>excluded.value'
    );
    const remove = this.db.prepare('DELETE FROM records WHERE area=? AND id=?');
    const keys = this.db.prepare("SELECT id FROM records WHERE area=? AND id NOT GLOB 'local-*'");
    const append = this.db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?,?)');
    const count = this.db.prepare('SELECT count(*) AS n FROM attempts WHERE problem_id=?');
    for (const area of maps) {
      const data = values[area] as State;
      for (const row of keys.all(area)) {
        if (!Object.hasOwn(data, String(row.id))) {
          remove.run(area, row.id);
          if (area === 'practice') this.db.prepare('DELETE FROM attempts WHERE problem_id=?').run(row.id);
        }
      }
      for (const [id, entry] of Object.entries(data)) {
        if (area !== 'practice') {
          upsert.run(area, id, JSON.stringify(entry));
          continue;
        }
        const { history = [], ...record } = entry as {
          history?: { at: number; passed: boolean; assisted: boolean; style: string }[];
        };
        upsert.run(area, id, JSON.stringify(record));
        const start = Number(count.get(id)?.n);
        for (let i = start; i < history.length; i++) {
          const h = history[i];
          append.run(id, i, h.at, Number(h.passed), Number(h.assisted), h.style);
        }
      }
      delete values[area];
    }
    const previous = JSON.parse(this.get('settings') ?? '{}');
    for (const key of ['solvedIds', 'starredIds']) {
      const retained = (previous[key] ?? []).filter((id: string) => id.startsWith('local-'));
      values[key] = [...(values[key] as string[]), ...retained];
    }
    this.put('settings', JSON.stringify(values));
    this.put('ready', '1');
  }
  exportFile(target: string, state: unknown) {
    const snapshot: Snapshot = {
      workspace: learningFields(state),
      style: this.profile(),
    };
    const payload = JSON.stringify(snapshot);
    if (!target.endsWith('.cfbackup')) throw new Error('请使用 .cfbackup 文件名');
    const temp = target + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(
        temp,
        JSON.stringify({
          format: 'CodeFloat',
          version: 2,
          createdAt: Date.now(),
          sha256: checksum(payload),
          data: snapshot,
        }),
        { flag: 'wx', mode: 0o600 }
      );
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  readBackup(file: string): Snapshot {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (
      parsed?.format !== 'CodeFloat' ||
      ![1, 2].includes(parsed.version) ||
      !parsed.data ||
      checksum(JSON.stringify(parsed.data)) !== parsed.sha256
    )
      throw new Error('备份版本不支持或校验失败，当前数据未改变。');
    const { workspace, style } = parsed.data;
    if (style !== null && typeof style !== 'string') throw new Error('备份内容无效');
    return { workspace: learningFields(workspace), style };
  }
  restore(snapshot: Snapshot) {
    this.transaction(() => {
      this.db.exec(
        "DELETE FROM attempts WHERE problem_id NOT GLOB 'local-*'; DELETE FROM records WHERE id NOT GLOB 'local-*'; DELETE FROM meta WHERE name='style';"
      );
      this.writeState(snapshot.workspace);
      if (snapshot.style !== null) this.saveProfile(snapshot.style);
    });
  }
}

let current: LearningStore | undefined;
export function getStore(dir: string) {
  return (current ??= new LearningStore(dir));
}
export function closeStore() {
  current?.close();
  current = undefined;
}
