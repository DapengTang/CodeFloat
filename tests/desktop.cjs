// Run against the built app with a disposable profile. No real accounts or network.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
if (process.versions.electron) {
  const { app, globalShortcut, dialog } = require('electron');
  const profile = process.env.CODEFLOAT_TEST_PROFILE;
  assert(profile && fs.existsSync(profile));
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  globalShortcut.register = () => true;
  dialog.showMessageBoxSync = () => 1; // Discard only the synthetic profile on test shutdown.
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: path.join(profile, 'study.cfbackup') });
  dialog.showOpenDialog = async () => ({
    canceled: false,
    filePaths: [path.join(profile, 'study.cfbackup')],
  });
  globalThis.chatRequests = [];
  globalThis.fetch = async (_url, req) => {
    const { messages } = JSON.parse(req.body);
    const text = messages[0].content;
    if (text.includes('回答用户当前的问题')) {
      globalThis.chatRequests.push(messages);
      const n = globalThis.chatRequests.length;
      if (messages.at(-1).content.startsWith('延迟')) await delay(500);
      if (messages.at(-1).content.startsWith('失败')) return new Response('mock failure', { status: 503 });
      const answer = '模拟回复' + n;
      return new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }));
    }
    const content = text.includes('只给一句')
      ? '模拟思路'
      : text.includes('列出 2')
        ? '模拟步骤'
        : text.includes('中文伪代码')
          ? '模拟伪代码'
          : JSON.stringify({ code: 'print(42)', approach: '模拟答案' });
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  };
  require('../dist-electron/main.js');
} else {
  run().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

async function run() {
  const { _electron } = require('playwright-core');
  const profile = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'codefloat-test-'));
  fs.writeFileSync(path.join(profile, 'state.json'), JSON.stringify({ defaultSaveDir: profile }));
  fs.writeFileSync(
    path.join(profile, 'ai-config.json'),
    JSON.stringify({ baseUrl: 'http://localhost:11434/v1', model: 'mock' })
  );
  fs.writeFileSync(path.join(profile, 'workspace.json'), JSON.stringify({ freeCode: 'print(10)' }));
  const start = performance.now();
  let desktop;
  try {
    desktop = await _electron.launch({
      executablePath: require('electron'),
      args: [__filename, '--user-data-dir=' + profile],
      env: {
        ...process.env,
        CODEFLOAT_TEST_PROFILE: profile,
        VITE_DEV_SERVER_URL: require('node:url').pathToFileURL(path.resolve('dist/index.html')).href,
      },
      timeout: 15000,
    });
    const page = await desktop.firstWindow();
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.locator('.cm-content').waitFor();
    console.log('Time to editor incl. test driver (ms)', Math.round(performance.now() - start));
    assert.equal(await desktop.evaluate(({ app }) => app.getPath('userData')), profile);
    if (process.argv.includes('--metrics')) {
      const metrics = async () => {
        await desktop.evaluate(({ app }) => app.getAppMetrics());
        await delay(1800);
        return desktop.evaluate(({ app }) =>
          app.getAppMetrics().reduce(
            (sum, p) => ({
              rssMiB: sum.rssMiB + p.memory.workingSetSize / 1024,
              cpu: sum.cpu + p.cpu.percentCPUUsage,
            }),
            { rssMiB: 0, cpu: 0 }
          )
        );
      };
      console.log('visible', await metrics());
      await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
      console.log('hidden', await metrics());
      const t = performance.now();
      await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));
      console.log('show to next frame (ms)', Math.round(performance.now() - t));
    } else {
      await exercise(page, desktop, profile);
    }
    assert.deepEqual(errors, []);
  } finally {
    try {
      await desktop?.close();
    } finally {
      fs.rmSync(profile, { recursive: true, force: true });
    }
  }
}

async function exercise(page, desktop, profile) {
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const text = (label) => page.getByText(label, { exact: true }).first().waitFor();
  const editor = page.locator('.cm-content');
  const code = async () => (await editor.locator('.cm-line').allTextContents()).join('\n');
  const edit = async (source) => {
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.insertText(source);
    await delay(65);
    assert.equal(await code(), source);
  };
  const waitCode = async (expected) => {
    await page.waitForFunction(
      (value) =>
        Array.from(document.querySelectorAll('.cm-line'), (n) => n.textContent).join('\n') === value,
      expected
    );
  };
  const shortcut = (key) => page.keyboard.press('ControlOrMeta+' + key);
  assert.equal(await code(), 'print(10)');
  await click('运行');
  await text('10');
  await shortcut('s');
  await delay(150);
  await page.getByTitle('新建草稿 (⌘N)').click();
  await edit('print(20)');
  await shortcut('s');
  await delay(150);
  assert.deepEqual(
    fs
      .readdirSync(profile)
      .filter((n) => n.endsWith('.py'))
      .map((n) => fs.readFileSync(path.join(profile, n), 'utf8'))
      .sort(),
    ['print(10)', 'print(20)']
  );
  await edit('print(30)');
  await shortcut('s');
  await delay(150);
  assert.deepEqual(
    fs
      .readdirSync(profile)
      .filter((n) => n.endsWith('.py'))
      .map((n) => fs.readFileSync(path.join(profile, n), 'utf8'))
      .sort(),
    ['print(10)', 'print(30)']
  );
  await page.locator('textarea').first().fill('two');
  await click('保存用例');
  await page.getByLabel('用例名称').fill('输入二');
  await click('保存');
  await page.locator('textarea').first().fill('three');
  await click('保存用例');
  await page.getByLabel('用例名称').fill('输入三');
  await click('保存');
  await click('输入二');
  assert.equal(await page.locator('textarea').first().inputValue(), 'two');
  await click('草稿 1');
  await waitCode('print(10)');
  assert.equal(await page.locator('textarea').first().inputValue(), '');
  await click('草稿 2');
  await waitCode('print(30)');
  assert.equal(await page.locator('textarea').first().inputValue(), 'two');
  console.log('OK legacy workspace, tabs, bound save, numbered save, personal cases');
  await edit('while True: pass');
  await click('运行');
  await click('停止');
  await text('已停止运行');
  await edit('print(input())');
  await click('运行');
  await page.locator('pre').filter({ hasText: 'two' }).first().waitFor();
  console.log('OK stop and restart');
  const longCode = Array.from({ length: 150 }, (_, i) => 'a = ' + i).join('\n');
  await editor.click();
  await shortcut('a');
  await page.keyboard.insertText(longCode);
  await page.waitForTimeout(120);
  const scroller = page.locator('.cm-scroller');
  await scroller.evaluate((node) => node.scrollTo(0, 800));
  await page.waitForTimeout(120);
  const scroll = await scroller.evaluate((node) => node.scrollTop);
  const cursor = await page.locator('footer').innerText();
  assert(scroll > 100);
  await click('草稿 1');
  await click('草稿 2');
  await page.waitForTimeout(220);
  assert(Math.abs(scroll - (await scroller.evaluate((node) => node.scrollTop))) < 10);
  assert.equal(await page.locator('footer').innerText(), cursor);
  await edit('print(input())');
  console.log('OK cursor and scroll restoration');
  await click('草稿 1');
  const source = 'PRIVATE_TOP = 1\nvalue = input()\nprint(value)\nPRIVATE_BOTTOM = 2';
  await edit(source);
  await shortcut('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await shortcut('l');
  const field = page.getByLabel('向 AI 提问');
  await field.waitFor();
  assert(await field.evaluate((el) => document.activeElement === el));
  const selected = page.getByRole('button', { name: '第 2–3 行', exact: true });
  assert.equal(await selected.getAttribute('aria-pressed'), 'true');
  await click('预览');
  const preview = await page.locator('.cf-question-box pre').textContent();
  assert(preview.includes('value = input()') && !preview.includes('PRIVATE'));
  const lastRequest = () => desktop.evaluate(() => globalThis.chatRequests.at(-1));
  await field.fill('这两行做了什么？');
  await field.press('Shift+Enter');
  await page.keyboard.insertText('只解释这两行。');
  await field.press('Enter');
  await text('模拟回复1');
  let messages = await lastRequest();
  assert.equal(messages.length, 2);
  assert.equal(
    messages[1].content,
    '这两行做了什么？\n只解释这两行。\n\n引用的 Python 代码（原行号）\n2 | value = input()\n3 | print(value)'
  );
  assert(!JSON.stringify(messages).includes('PRIVATE'));
  assert.equal(await code(), source);
  await field.fill('还有别的写法吗？');
  await click('发送问题');
  await text('模拟回复2');
  messages = await lastRequest();
  assert.deepEqual(
    messages.map((m) => m.role),
    ['system', 'user', 'assistant', 'user']
  );
  assert.equal(messages[2].content, '模拟回复1');
  await click('接续前 2 轮');
  await field.fill('重新解释');
  await field.press('Enter');
  await text('模拟回复3');
  assert.equal((await lastRequest()).length, 2);
  await click('不带历史');
  await click('附上全文');
  await field.fill('请核对全篇');
  await field.press('Enter');
  await text('模拟回复4');
  assert((await lastRequest())[1].content.includes('4 | PRIVATE_BOTTOM = 2'));
  await click('不附代码');
  await field.fill('延迟返回');
  await field.press('Enter');
  await page.getByText('正在回答…').waitFor();
  await click('草稿 2');
  await click('AI 分析');
  await delay(600);
  assert.equal(await page.getByRole('log').count(), 0);
  assert.equal((await lastRequest())[1].content, '延迟返回');
  assert.equal((await lastRequest()).length, 2);
  await field.fill('另一份草稿');
  await field.press('Enter');
  await text('模拟回复6');
  assert.equal((await lastRequest()).length, 2);
  await click('草稿 1');
  await text('模拟回复5');
  assert.equal(await page.getByText('另一份草稿', { exact: true }).count(), 0);
  await click('清空对话');
  await field.fill('失败时保留问题');
  await field.press('Enter');
  await page.getByRole('alert').filter({ hasText: '503' }).waitFor();
  assert.equal(await field.inputValue(), '失败时保留问题');
  await field.fill('延迟清空');
  await field.press('Enter');
  await click('清空对话');
  await delay(600);
  assert.equal(await page.getByRole('log').count(), 0);
  await click('草稿 2');
  await text('模拟回复6');
  await click('输出');
  console.log('OK selected lines, preview, chat history, exact payload, isolated drafts, retry and clear');
  async function assertHorizontal() {
    const left = await page.locator('#practice-side').boundingBox();
    const right = await page.locator('#editor').boundingBox();
    assert(left && right && left.x + left.width <= right.x);
    assert.equal(left.y, right.y);
    assert.equal(left.height, right.height);
    assert((await editor.boundingBox()).height >= right.height - 40);
    assert(await page.locator('.cf-side-tabs').evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await click('题单');
  await text('题面');
  await assertHorizontal();
  assert.equal(await page.getByText('示例 1', { exact: true }).count(), 1);
  const divider = page.locator('.cf-panel-handle-v');
  const before = await divider.boundingBox();
  await page.mouse.move(before.x + 2, before.y + 120);
  await page.mouse.down();
  await page.mouse.move(before.x + 60, before.y + 120, { steps: 6 });
  await page.mouse.up();
  await delay(100);
  assert((await divider.boundingBox()).x > before.x + 25);
  await assertHorizontal();
  await click('题解');
  await text('离线参考题解');
  await assertHorizontal();
  await click('题面');
  async function geometry() {
    const bounds = await desktop.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getBounds()
    );
    const editorBox = await page.locator('.cm-editor').boundingBox();
    return {
      x: bounds.x + editorBox.x,
      y: bounds.y + editorBox.y,
      width: editorBox.width,
      height: editorBox.height,
      right: bounds.x + bounds.width,
    };
  }
  async function checkCollapse(autoOpen = false) {
    const expanded = await geometry();
    async function assertAligned() {
      const box = await geometry();
      assert.equal(box.right, expanded.right);
      assert.equal(box.height, expanded.height);
      assert.equal(box.y, expanded.y);
      // BrowserWindow uses integer logical pixels; panel percentages can be fractional.
      assert(Math.abs(box.width - expanded.width) <= 0.5, JSON.stringify({ expanded, box }));
      assert(Math.abs(box.x - expanded.x) <= 0.5);
    }
    await page.getByTitle('收起左栏').click();
    await page.locator('#practice-side').waitFor({ state: 'detached' });
    await delay(200);
    await assertAligned();
    if (autoOpen) await click('运行');
    else await page.getByTitle('展开左栏').click();
    await delay(250);
    await assertHorizontal();
    await assertAligned();
    console.log('OK fixed editor bounds', expanded);
  }
  await checkCollapse();
  await checkCollapse(true);
  await edit('while True: pass');
  await click('判题');
  await shortcut('.');
  await text('已停止运行');
  await edit('def twoSum(nums,target): return []');
  await click('判题');
  await page.getByText('0/5', { exact: true }).first().waitFor();
  await click('训练与复习');
  await click('错题本 1');
  await page.getByRole('dialog').getByText('两数之和', { exact: true }).first().click();
  await page.getByRole('dialog').locator('pre').filter({ hasText: 'return []' }).waitFor();
  await click('本题计时');
  await page.getByTitle('暂停计时').click();
  await page.getByTitle('继续计时').click();
  const solution =
    'def twoSum(nums,target): return next([i,j] for i,x in enumerate(nums) for j in range(i) if x+nums[j]==target)';
  await edit(solution);
  await click('判题');
  await page.getByText('5/5', { exact: true }).first().waitFor();
  await click('训练与复习');
  await click('统计');
  await page.getByRole('dialog').getByText('两数之和', { exact: true }).first().click();
  await page
    .getByText(/尝试 2 次/)
    .first()
    .waitFor();
  await click('熟练');
  await page.keyboard.press('Escape');
  console.log('OK review, saved failure, timed practice, first pass and grading');
  await editor.click();
  await shortcut('End');
  await page.keyboard.press('End');
  await delay(600);
  await page.keyboard.insertText(' # saved');
  await delay(100);
  await page.getByTitle('下一题 (⌘])').click();
  await page.getByTitle('上一题 (⌘[)').click();
  await waitCode(solution + ' # saved');
  await page.evaluate(() => document.querySelector('.cm-content').focus());
  await shortcut('z');
  await waitCode(solution);
  console.log('OK per-problem undo');
  await click('AI 分析');
  for (const [label, answer] of [
    ['思路提示', '模拟思路'],
    ['关键步骤', '模拟步骤'],
    ['伪代码', '模拟伪代码'],
    ['完整答案', '模拟答案'],
  ]) {
    await click(label);
    await text(answer);
    assert.equal(await code(), solution);
  }
  await click('填入编辑器');
  await waitCode('print(42)\n');
  await click('撤回填入');
  await waitCode(solution);
  console.log('OK progressive hints (mock model), explicit code application');
  await page.locator('.cm-content').focus();
  await shortcut('a');
  await click('询问选中代码');
  await field.fill('只看这行函数');
  await field.press('Enter');
  await text('模拟回复9');
  const request = await lastRequest();
  assert.equal(request.length, 2);
  assert(request[1].content.endsWith('1 | ' + solution));
  assert(!JSON.stringify(request).includes('两数之和'));
  await page.getByTitle('下一题 (⌘])').click();
  await click('AI 分析');
  assert.equal(await page.getByRole('log').count(), 0);
  await page.getByTitle('上一题 (⌘[)').click();
  await text('模拟回复9');
  console.log('OK editor Ask button, per-problem history and no extra problem information');
  await click('输出');
  await click('ACM');
  await page.waitForFunction(() => document.querySelector('.cm-content').textContent.includes('def main'));
  await edit('print(input())');
  await click('运行');
  await page.locator('pre').filter({ hasText: '2 7 11 15' }).first().waitFor();
  await click('力扣函数');
  await waitCode(solution);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 730));
  await delay(300);
  await waitCode(solution);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(440, 540));
  await delay(300);
  await assertHorizontal();
  await checkCollapse();
  await click('训练与复习');
  await click('随机计时');
  await page.getByTitle('暂停计时').waitFor();
  await click('自由');
  await waitCode('print(input())');
  await edit('print(1234)');
  await page.reload();
  await editor.waitFor();
  await waitCode('print(1234)');
  await click('输入三');
  assert.equal(await page.locator('textarea').first().inputValue(), 'three');
  const ws = await page.evaluate(() => window.codefloat.loadWorkspace());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(profile, 'workspace.json'), 'utf8')), {
    freeCode: 'print(10)',
  });
  assert.equal(ws.practice['1'].history.length, 2);
  assert(!JSON.stringify(ws).includes('另一份草稿'));
  assert(!JSON.stringify(ws).includes('模拟回复'));
  assert.equal(ws.practice['1'].attempts, 2);
  assert.equal(ws.practice['1'].passes, 1);
  assert(ws.practice['1'].firstPassedAt);
  assert.equal(ws.practice['1'].mistakes.length, 1);
  assert.equal(ws.practice['1'].level, 1);
  console.log('OK ACM, resize, random training, immediate reload and persistence');
  await shortcut(',');
  await click('AI 与同步');
  await page.locator('input[type=password]').first().waitFor();
  await page.keyboard.press('Escape');
  await shortcut('n');
  await click('草稿 3');
  await shortcut('Shift+r');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await click('草稿 2');
  await waitCode('print(1234)');
  await delay(750);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(990, 740));
  assert.equal(await page.getByRole('button', { name: '面经题库' }).count(), 0);
  assert.equal(await page.evaluate(() => typeof window.codefloat.listInterviews), 'undefined');
  await shortcut('Shift+m');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await click('题单');
  await page.getByText('1/100', { exact: true }).first().waitFor();
  const settings = async () => {
    await shortcut(',');
    await click('题单与文件');
  };
  await settings();
  await click('导出学习备份');
  await text('已导出学习备份');
  const backup = path.join(profile, 'study.cfbackup');
  const bytes = fs.readFileSync(backup, 'utf8');
  const info = JSON.parse(bytes);
  assert(!('interviews' in info.data));
  assert.equal(info.data.workspace.practice['1'].passes, 1);
  assert(!bytes.includes('localhost:11434'));
  assert(!bytes.includes('模拟回复'));
  await page.keyboard.press('Escape');
  await click('自由');
  await edit('print(777)');
  await settings();
  fs.writeFileSync(backup, bytes.replace('print(1234)', 'print(9876)'));
  await click('恢复备份');
  await page.getByText(/校验失败/).waitFor();
  assert.equal(await code(), 'print(777)');
  fs.writeFileSync(backup, bytes);
  await click('恢复备份');
  await click('取消恢复');
  assert.equal(await code(), 'print(777)');
  await click('恢复备份');
  await click('确认替换并恢复');
  await page.getByText('1/100', { exact: true }).first().waitFor();
  await click('自由');
  await waitCode('print(1234)');
  await edit('print(999)');
  await page.reload();
  await waitCode('print(999)');
  assert.equal(fs.readFileSync(backup, 'utf8'), bytes);
  console.log('OK backup export, corrupted data rejection, cancellation, restore and reload');
}
