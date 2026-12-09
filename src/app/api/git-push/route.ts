import { NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';

const execFileAsync = promisify(execFile);

function runGit(args: string[], cwd: string) {
  return execFileAsync('git', args, {
    cwd,
    windowsHide: true,
    maxBuffer: 1024 * 1024 * 10,
  });
}

function getGitOperationState(cwd: string): string | null {
  const gitDir = path.join(cwd, '.git');
  if (fs.existsSync(path.join(gitDir, 'rebase-merge')) || fs.existsSync(path.join(gitDir, 'rebase-apply'))) {
    return '現在リベース処理が途中で止まっています。ターミナルで `git rebase --abort`（または競合解決後に `git rebase --continue`）を実行してください。';
  }
  if (fs.existsSync(path.join(gitDir, 'MERGE_HEAD'))) {
    return '現在マージ処理が途中で止まっています。競合ファイルを解決して `git commit` するか、`git merge --abort` で戻してください。';
  }
  return null;
}

export async function POST() {
  const cwd = process.cwd();

  try {
    const opStateError = getGitOperationState(cwd);
    if (opStateError) {
      return NextResponse.json({ error: opStateError }, { status: 409 });
    }

    // 1. まずリモートの最新を取り込む（競合したら途中で止めて案内）
    try {
      await runGit(['pull', '--no-rebase', 'origin', 'main'], cwd);
    } catch (pullErr: unknown) {
      const e = pullErr as { message?: string; stderr?: string; stdout?: string };
      const detail = e.stderr || e.stdout || e.message || '';
      if (detail.includes('CONFLICT') || detail.includes('Automatic merge failed')) {
        return NextResponse.json(
          {
            error:
              'GitHub側の更新と競合が発生しました。VS Codeやターミナルで競合ファイルを解決してコミットしたあと、もう一度「GitHub更新」を押してください。',
          },
          { status: 409 }
        );
      }
      throw pullErr;
    }

    // 2. ローカルの変更をステージングして確認
    await runGit(['add', '-A'], cwd);
    const { stdout: statusOut } = await runGit(['status', '--porcelain'], cwd);

    if (!statusOut.trim()) {
      return NextResponse.json({
        ok: true,
        message: 'プッシュする新しい変更はありません（最新状態です）。',
      });
    }

    // 3. コミットして main へプッシュ
    const stamp = new Date().toLocaleString('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour12: false,
    });
    await runGit(['commit', '-m', `管理画面から更新 (${stamp})`], cwd);
    await runGit(['push', 'origin', 'main'], cwd);

    return NextResponse.json({
      ok: true,
      message: 'GitHubへプッシュしました。',
    });
  } catch (err: unknown) {
    const execErr = err as { message?: string; stderr?: string; stdout?: string };
    const detail = execErr.stderr || execErr.stdout || execErr.message || 'Gitコマンド失敗';
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}