import { safeStorage } from 'electron';
import { randomUUID } from 'crypto';
import * as fs from 'fs';

function requireEncryption() {
  if (
    !safeStorage.isEncryptionAvailable() ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  ) {
    throw new Error('系统密钥存储不可用，未写入凭据。请解锁系统钥匙串后重试。');
  }
}

// Keep endpoint and credentials together to prevent reusing a token on another endpoint.
export function writeConfig(file: string, config: object, containsSecret: boolean) {
  let value: object = config;
  if (containsSecret) {
    requireEncryption();
    value = { encrypted: safeStorage.encryptString(JSON.stringify(config)).toString('base64') };
  }
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return true;
}

export function readConfig<T extends object>(file: string, defaults: T, secretKeys: (keyof T)[]): T {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ...defaults };
    throw new Error('无法读取本机配置，原文件已保留。');
  }
  const legacy = !data?.encrypted;
  if (!legacy) {
    requireEncryption();
    data = JSON.parse(safeStorage.decryptString(Buffer.from(data.encrypted, 'base64')));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('配置格式错误');
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    if (typeof data[key] === 'string') result[key] = data[key].trim() as T[keyof T];
  }
  if (legacy && secretKeys.some((key) => result[key])) writeConfig(file, result, true);
  return result;
}
