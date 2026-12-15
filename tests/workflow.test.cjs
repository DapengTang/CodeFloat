const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

// Compile only local sources in memory, without emitting a second test build.
for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = (mod, file) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    mod._compile(outputText, file);
  };
}

const pack = require('../data/hot100.json');
const { restoreWorkspace } = require('../src/hooks/useWorkspace.ts');
const { draftKeyFor, buildProblemTemplate } = require('../src/lib/problemTemplate.ts');
const { computeLineDiff } = require('../src/lib/lineDiff.ts');
const { recordAttempt, planReview, elapsedSeconds } = require('../src/hooks/useReview.ts');
const { pythonWordAndBuiltinCompletions: complete } = require('../src/components/CodeEditor.tsx');
const { CompletionContext } = require('@codemirror/autocomplete');
const { python } = require('@codemirror/lang-python');
const { EditorState } = require('@codemirror/state');

test('old free and problem drafts restore without overwriting new drafts', () => {
  const saved = {
    freeCode: '',
    problemCodes: { 1: 'old', '1:class': 'current', 146: 'class' },
    codeStyle: 'class',
  };
  const ws = restoreWorkspace(saved, pack);
  assert.equal(ws.freeDrafts[0].code, '');
  assert.equal(ws.problemCodes['1:class'], 'current');
  assert.equal(ws.problemCodes['146:class'], 'class');
  assert.equal(saved.problemCodes[1], 'old');
  assert.deepEqual(restoreWorkspace(JSON.parse(JSON.stringify(ws)), pack), ws);
});

test('malformed workspaces fail before an autosave can replace them', () => {
  for (const ws of [
    null,
    [],
    { freeDrafts: [] },
    { problemCodes: { 1: null } },
    { inputs: { x: 123 } },
    { savedCases: { x: [null] } },
    { practice: { x: 42 } },
    { solvedIds: 4 },
  ]) {
    assert.throws(() => restoreWorkspace(ws, pack));
  }
});

test('all problems use separate draft keys except class-design exercises', () => {
  for (const p of pack.problems) {
    assert.equal(draftKeyFor(p, 'class') === draftKeyFor(p, 'acm'), p.judgeType === 'class_design');
    for (const style of ['class', 'acm']) assert(buildProblemTemplate(p, style).includes(p.entryPoint));
  }
});

const now = new Date(2026, 1, 1, 20, 30).getTime();
const wrong = {
  summary: { allPassed: false },
  diagnostics: [],
  testResults: [
    { index: 1, passed: false, inputDisplay: '[1,2]', expectedDisplay: '3', actualDisplay: '2' },
  ],
};
const right = { summary: { allPassed: true }, diagnostics: [] };

test('failed cases deduplicate and retain at most three most recent code snapshots', () => {
  let r;
  for (const source of ['a', 'b', 'c', 'd', 'b']) r = recordAttempt(r, wrong, source, 'acm', now);
  assert.deepEqual(
    r.mistakes.map((m) => m.code),
    ['b', 'd', 'c']
  );
  assert.equal(r.mistakes[0].expected, '3');
  assert.equal(r.attempts, 5);
  assert.equal(r.dueAt, new Date(2026, 1, 2).getTime());
});

test('first pass, due date and reset on subsequent failure', () => {
  const r = recordAttempt(undefined, right, 'a', 'class', now, 18);
  const repeat = recordAttempt(r, right, 'a', 'class', now + 1000);
  assert.equal(repeat.level, 0);
  assert.equal(repeat.firstPassedAt, now);
  const later = recordAttempt(repeat, right, 'b', 'class', repeat.dueAt);
  assert.equal(later.dueAt, planReview(repeat.dueAt, 1));
  assert.equal(later.level, 1);
  const again = recordAttempt(later, wrong, 'c', 'class', later.dueAt);
  assert.equal(again.level, 0);
  assert.equal(again.lastTimedSeconds, 18);
  assert.equal(again.passes, 3);
});

test('countdown tracks elapsed wall time and excludes pauses', () => {
  assert.equal(elapsedSeconds({ start: now, elapsed: 5000 }, now + 7000), 12);
  assert.equal(elapsedSeconds({ start: null, elapsed: 5000 }, now + 7000), 5);
});

test('diff reconstructs both source texts, including long files', () => {
  for (const size of [20, 2000]) {
    const before = Array.from({ length: size }, (_, i) => String(i));
    const after = before.map((v, i) => (i % 9 === 0 ? 'changed' + i : v));
    const { lines, added } = computeLineDiff(before.join('\n'), after.join('\n'));
    assert.equal(added, Math.ceil(size / 9));
    assert.deepEqual(
      lines.filter((x) => x.kind !== 'add').map((x) => x.text),
      before
    );
    assert.deepEqual(
      lines.filter((x) => x.kind !== 'del').map((x) => x.text),
      after
    );
  }
});

test('completion handles aliases, function signatures, imports and comments', () => {
  function options(doc) {
    const state = EditorState.create({ doc, extensions: [python()] });
    return complete(new CompletionContext(state, doc.length, true))?.options ?? [];
  }
  assert(options('import heapq as h\nh.he').some((x) => x.label === 'heappush'));
  assert(options('from collections import de').some((x) => x.label === 'deque'));
  const entries = options('def solve(values):\n    return values\n# ignored_symbol\nso');
  assert(entries.some((x) => x.label === 'solve' && x.detail === '(values)'));
  assert(!entries.some((x) => x.label === 'ignored_symbol'));
  assert.equal(options('# test').length, 0);
});

test('legacy credentials migrate once and fail closed when encryption is unavailable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-credentials-'));
  const electron = require.resolve('electron');
  const original = require.cache[electron];
  let available = true;
  const safeStorage = {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (s) => Buffer.from(s).reverse(),
    decryptString: (buf) => Buffer.from(buf).reverse().toString(),
  };
  require.cache[electron] = { exports: { safeStorage }, loaded: true };
  try {
    const { loadAiConfig, saveAiConfig } = require('../electron/aiService.ts');
    const { loadLeetCodeConfig, saveLeetCodeConfig } = require('../electron/leetcodeSync.ts');
    const config = path.join(dir, 'ai-config.json');
    const ai = { apiKey: 'fake_test_key', baseUrl: 'https://example.invalid', model: 'test' };
    fs.writeFileSync(config, JSON.stringify(ai));
    assert.deepEqual(loadAiConfig(dir), ai);
    const encrypted = fs.readFileSync(config, 'utf8');
    assert(!encrypted.includes(ai.apiKey));
    assert.throws(() =>
      saveAiConfig(dir, { ...ai, apiKey: '', hasKey: true, baseUrl: 'https://other.invalid' })
    );
    const lc = { site: 'cn', sessionCookie: 'dummy', csrfToken: 'dummy2' };
    saveLeetCodeConfig(dir, lc);
    assert(!fs.readFileSync(path.join(dir, 'leetcode-config.json'), 'utf8').includes('dummy'));
    assert.deepEqual(loadLeetCodeConfig(dir), lc);
    available = false;
    assert.throws(() => saveAiConfig(dir, ai));
    assert.equal(fs.readFileSync(config, 'utf8'), encrypted);
    saveAiConfig(dir, { ...ai, apiKey: '' });
    assert.equal(loadAiConfig(dir).apiKey, '');
  } finally {
    if (original) require.cache[electron] = original;
    else delete require.cache[electron];
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('partial LeetCode sync keeps successful submissions and reports missing details', async () => {
  const { syncLeetCodeHot100 } = require('../electron/leetcodeSync.ts');
  const original = global.fetch;
  const responses = [
    { data: { userStatus: { isSignedIn: true, username: 'test' } } },
    {
      data: {
        submissionList: {
          hasNext: false,
          submissions: [
            { id: '101', title: '两数之和', lang: 'python3', statusDisplay: 'Accepted' },
            { id: '102', title: '课程表', lang: 'python3', statusDisplay: 'Accepted' },
          ],
        },
      },
    },
    {
      data: { submissionDetail: { question: { questionFrontendId: '1' }, code: 'def twoSum(a,b): pass' } },
    },
    { errors: [{ message: 'detail unavailable' }] },
  ];
  global.fetch = async () => new Response(JSON.stringify(responses.shift()));
  try {
    const result = await syncLeetCodeHot100('', path.resolve('data/hot100.json'), {
      site: 'cn',
      sessionCookie: 'fake-test-only',
    });
    assert(result.ok && result.incomplete);
    assert.deepEqual(result.solvedIds, ['1']);
    assert.equal(result.syncedCount, 1);
  } finally {
    global.fetch = original;
  }
});

test('Feishu review export keeps local inputs, mistakes and unrelated drafts private', () => {
  const { buildFeishuReviewMarkdown } = require('../electron/feishuSync.ts');
  const input = {
    solvedIds: ['1'],
    starredIds: [],
    mySolutions: {},
    acCodes: { 1: 'my_answer' },
    reviewNotes: { 1: 'note' },
    inputs: { '1:acm': 'never-export' },
    practice: { 1: { mistakes: [{ code: 'never-export' }] } },
    freeDrafts: [{ code: 'never-export' }],
  };
  const result = buildFeishuReviewMarkdown('data/hot100.json', 'data/solutions_hot100.json', input, true);
  assert.equal(result.count, 1);
  assert(result.markdown.includes('my_answer'));
  assert(!result.markdown.includes('never-export'));
});

test('selected code keeps original line numbers and exact partial ranges in either direction', () => {
  const { selectedQuote } = require('../src/components/CodeEditor.tsx');
  const doc = 'outside\n    x = 1\n    y = 2\noutside';
  const from = doc.indexOf('x');
  const to = doc.lastIndexOf('outside');
  for (const [anchor, head] of [
    [from, to],
    [to, from],
  ]) {
    const quote = selectedQuote(EditorState.create({ doc, selection: { anchor, head } }));
    assert.deepEqual(quote, { code: 'x = 1\n    y = 2\n', startLine: 2, endLine: 3 });
  }
  assert.equal(selectedQuote(EditorState.create({ doc })), null);
  assert.deepEqual(
    selectedQuote(EditorState.create({ doc, selection: { anchor: from, head: from + 1 } })),
    { code: 'x', startLine: 2, endLine: 2 }
  );
});

test('only the latest contiguous turns for the same quote can be sent', () => {
  const { matchingHistory } = require('../src/hooks/useAI.ts');
  const quote = { code: 'value = 3', startLine: 3, endLine: 3 };
  const turns = Array.from({ length: 9 }, (_, i) => ({
    question: 'Q' + i,
    answer: 'A' + i,
    quote,
    scope: 'selection',
  }));
  const history = matchingHistory(turns, 'selection', quote);
  assert.equal(history.length, 6);
  assert.deepEqual(history[0], { question: 'Q3', answer: 'A3' });
  assert.deepEqual(matchingHistory(turns, 'file', quote), []);
  assert.deepEqual(matchingHistory(turns, 'selection', { ...quote, code: 'new' }), []);
  assert.deepEqual(matchingHistory(turns, 'none'), []);
  turns[7].scope = 'file';
  assert.deepEqual(matchingHistory(turns, 'selection', quote), [{ question: 'Q8', answer: 'A8' }]);
});

test('free questions exclude preset context and do not force a code-review format', () => {
  const { questionMessages } = require('../electron/aiService.ts');
  const request = {
    action: 'ask',
    question: '解释第 4 行',
    history: [],
    code: 'PRIVATE',
    styleProfile: 'PRIVATE',
    diagnostics: [{ message: 'PRIVATE' }],
    problem: { title: 'PRIVATE' },
  };
  const messages = questionMessages(request);
  assert.equal(messages[1].content, request.question);
  assert(!JSON.stringify(messages).includes('PRIVATE'));
  assert(!messages[0].content.includes('JSON'));
  const quoted = questionMessages({
    ...request,
    quote: { code: '    print(x)\n', startLine: 4, endLine: 4 },
  });
  assert(quoted[1].content.endsWith('4 |     print(x)'));
  assert(!JSON.stringify(quoted).includes('PRIVATE'));
});

const { LearningStore } = require('../electron/learningStore.ts');
function fixtureStore(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codefloat-sqlite-'));
  const db = new LearningStore(dir);
  try {
    fn(db, dir);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
test('SQLite initializes once, preserves legacy files and rejects corrupt JSON before importing', () => {
  fixtureStore((db, dir) => {
    const legacy = path.join(dir, 'workspace.json');
    fs.writeFileSync(legacy, '{broken');
    assert.throws(() => db.load());
    assert.equal(fs.readFileSync(legacy, 'utf8'), '{broken');
    const data = JSON.stringify({
      freeCode: 'print(1)',
      problemCodes: { 1: 'draft' },
      reviewNotes: { 1: 'note' },
    });
    fs.writeFileSync(legacy, data);
    fs.writeFileSync(path.join(dir, 'style-profile.md'), 'profile');
    const ws = restoreWorkspace(db.load(), pack);
    db.initialize(ws);
    assert.equal(db.load().problemCodes['1:acm'], 'draft');
    assert.equal(fs.readFileSync(legacy, 'utf8'), data);
    db.saveProfile('new profile');
    db.save({ ...ws, reviewNotes: { 1: 'new note' } });
    db.initialize(ws);
    assert.equal(db.load().reviewNotes['1'], 'new note');
    assert.equal(db.profile(), 'new profile');
    assert.equal(fs.readFileSync(path.join(dir, 'style-profile.md'), 'utf8'), 'profile');
    assert.equal(fs.readFileSync(legacy, 'utf8'), data);
    const query = require('node:child_process').execFileSync(
      process.platform === 'win32' ? 'python' : 'python3',
      ['-B', 'scripts/review-helper.py', 'query', '两数之和'],
      { encoding: 'utf8', env: { ...process.env, CODEFLOAT_DATA_DIR: dir } }
    );
    assert(query.includes('new note'));
  });
});

test('backup includes personal cases, review history and profile without credentials', () => {
  fixtureStore((db, dir) => {
    const event = recordAttempt(undefined, right, 'foo', 'class', now, 3, true);
    const ws = restoreWorkspace(
      {
        solvedIds: ['1'],
        practice: { 1: event },
        savedCases: { free: [{ name: 'zero', input: '0' }] },
        starredIds: ['1'],
        acCodes: { 1: 'code' },
        reviewNotes: { 1: 'note' },
        mySolutions: { 1: 'solution' },
        apiKey: 'PRIVATE',
      },
      pack
    );
    db.initialize(ws);
    db.saveProfile('personal');
    const backup = path.join(dir, 'copy.cfbackup');
    fs.writeFileSync(path.join(dir, 'leetcode-config.json'), 'PRIVATE');
    db.exportFile(backup, ws);
    assert(!fs.readFileSync(backup, 'utf8').includes('PRIVATE'));
    const original = db.load();
    assert.equal(original.practice['1'].history[0].assisted, true);
    db.save({ ...ws, practice: {}, savedCases: {}, solvedIds: [] });
    db.saveProfile('changed');
    db.restore(db.readBackup(backup));
    assert.deepEqual(db.load(), original);
    assert.equal(db.profile(), 'personal');
    assert.equal(fs.readFileSync(path.join(dir, 'leetcode-config.json'), 'utf8'), 'PRIVATE');
    const copy = db.readBackup(backup);
    delete copy.workspace.freeDrafts;
    assert.throws(() => db.restore(copy), /工作区缺少必要数据/);
    assert.deepEqual(db.load(), original);
    assert.equal(db.profile(), 'personal');
    fs.writeFileSync(backup, fs.readFileSync(backup, 'utf8').replace('personal', 'broken'));
    assert.throws(() => db.readBackup(backup), /校验失败/);
    assert.deepEqual(db.load(), original);
  });
});

test('retired v1.1.0 data stays on disk but is hidden from stats and new exports', () => {
  fixtureStore((db, dir) => {
    const ws = restoreWorkspace({ solvedIds: ['1'], starredIds: ['1'] }, pack);
    db.initialize(ws);
    const sql = new (require('node:sqlite').DatabaseSync)(path.join(dir, 'learning.sqlite'));
    try {
      const id = 'local-sample';
      sql.exec(
        "CREATE TABLE interviews(id TEXT,raw TEXT); INSERT INTO interviews VALUES('local-sample','private'); INSERT INTO attempts VALUES('local-sample',0,10,1,0,'class')"
      );
      sql
        .prepare('INSERT INTO records VALUES(?,?,?)')
        .run('problemCodes', id + ':class', JSON.stringify('private'));
      sql.prepare('INSERT INTO records VALUES(?,?,?)').run('practice', id, '{}');
      const settings = JSON.parse(sql.prepare("SELECT value FROM meta WHERE name='settings'").get().value);
      settings.solvedIds.push(id);
      settings.starredIds.push(id);
      settings.lastProblemId = id;
      settings.lastCategory = 'private';
      sql.prepare("UPDATE meta SET value=? WHERE name='settings'").run(JSON.stringify(settings));
      const visible = db.load();
      assert.deepEqual(visible.solvedIds, ['1']);
      assert.deepEqual(visible.starredIds, ['1']);
      assert(!JSON.stringify(visible).includes(id));
      assert.equal(visible.lastCategory, 'ALL');
      db.save(visible);
      const target = path.join(dir, 'test.cfbackup');
      db.exportFile(target, visible);
      const raw = fs.readFileSync(target, 'utf8');
      assert(!raw.includes('private') && !raw.includes('interviews'));
      const legacy = JSON.parse(raw);
      legacy.version = 1;
      legacy.data.interviews = [{ id, raw: 'private' }];
      legacy.data.workspace.solvedIds.push(id);
      legacy.data.workspace.problemCodes[id + ':class'] = 'private';
      legacy.sha256 = require('node:crypto')
        .createHash('sha256')
        .update(JSON.stringify(legacy.data))
        .digest('hex');
      fs.writeFileSync(target, JSON.stringify(legacy));
      db.restore(db.readBackup(target));
      assert.deepEqual(db.load(), visible);
      assert.equal(sql.prepare('SELECT raw FROM interviews').get().raw, 'private');
      assert.equal(sql.prepare('SELECT count(*) n FROM attempts').get().n, 1);
      assert.equal(sql.prepare('SELECT count(*) n FROM records').get().n, 2);
      assert(
        JSON.parse(
          sql.prepare("SELECT value FROM meta WHERE name='settings'").get().value
        ).solvedIds.includes(id)
      );
    } finally {
      sql.close();
    }
  });
});
