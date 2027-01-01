import fs from 'node:fs';
import path from 'node:path';

/**
 * 一時ファイルへ書き出してから renameSync で差し替えることで、
 * 書き込み途中の強制終了やクラッシュによる JSON 破損を防止する。
 */
export function writeFileAtomicSync(
  filePath: string,
  content: string,
  encoding: BufferEncoding = 'utf-8'
): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, content, encoding);
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

export function writeJsonAtomicSync(
  filePath: string,
  data: unknown,
  pretty = true
): void {
  const serialized = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  writeFileAtomicSync(filePath, serialized, 'utf-8');
}
