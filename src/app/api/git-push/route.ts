import { NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { rebuildArchiveIndexes } from '@/lib/archives.server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';

const execFileAsync = promisify(execFile);

function runGit(args: string[], cwd: string) {
  return execFileAsync('git', args, {
    cwd,
    windowsHide: true,
    maxBuffer: 1024 * 1024 * 10,
  });
}

async function getCurrentBranch(cwd: string): Promise<string> {
  const { stdout } = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
  const branch = stdout.trim();
  return branch && branch !== 'HEAD' ? branch : 'main';
}

async function stageAndCommitAdminFiles(cwd: string): Promise<boolean> {
  await runGit(
    [
      'add',
      '--',
      'public/data',
      'src/config/category-config.json',
      'src/config/announcements.json',
    ],
    cwd
  );
  const { stdout: statusOut } = await runGit(
    ['diff', '--cached', '--name-only'],
    cwd
  );
  if (!statusOut.trim()) return false;

  const stamp = new Date().toLocaleString('ja-JP', { hour12: false });
  await runGit(['commit', '-m', `管理画面から更新 (${stamp})`], cwd);
  return true;
}

async function syncWithRemoteAndRebuild(
  cwd: string,
  branch: string,
  canAmendHead: boolean
): Promise<boolean> {
  await runGit(['fetch', 'origin', branch], cwd);

  const { stdout: behindRaw } = await runGit(
    ['rev-list', '--count', `HEAD..origin/${branch}`],
    cwd
  );
  const behindCount = Number.parseInt(behindRaw.trim(), 10) || 0;

  if (behindCount > 0) {
    try {
      await runGit(
        ['rebase', '--autostash', '-X', 'theirs', `origin/${branch}`],
        cwd
      );
    } catch (rebaseErr) {
      await runGit(['rebase', '--abort'], cwd).catch(() => {});
      throw rebaseErr;
    }
  }

  // リモートの最新アーカイブ＋ローカルの変更を統合して index.json / search-index.json を再生成
  rebuildArchiveIndexes();

  await runGit(
    ['add', '--', 'public/data/index.json', 'public/data/search-index.json'],
    cwd
  );
  const { stdout: idxDiff } = await runGit(
    ['diff', '--cached', '--name-only'],
    cwd
  );

  if (idxDiff.trim()) {
    const { stdout: aheadNowRaw } = await runGit(
      ['rev-list', '--count', `origin/${branch}..HEAD`],
      cwd
    );
    const aheadNow = Number.parseInt(aheadNowRaw.trim(), 10) || 0;
    if (canAmendHead && aheadNow > 0) {
      await runGit(['commit', '--amend', '--no-edit'], cwd);
    } else {
      const stamp = new Date().toLocaleString('ja-JP', { hour12: false });
      await runGit(['commit', '-m', `管理画面から更新 (${stamp})`], cwd);
    }
    return true;
  }

  return false;
}

export async function POST(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  const cwd = process.cwd();
  try {
    const branch = await getCurrentBranch(cwd);

    // 1. ローカルの変更（未追跡の新規アーカイブJSON含む）を先にコミットして安全に確保
    let committedNewChanges = await stageAndCommitAdminFiles(cwd);

    // 2. リモート（auto-sync 等）を取り込んで競合を自動解消し、インデックスを再構築
    const rebuiltCommitted = await syncWithRemoteAndRebuild(
      cwd,
      branch,
      committedNewChanges
    );
    committedNewChanges = committedNewChanges || rebuiltCommitted;

    // 3. 未プッシュコミット数をチェック（前回プッシュ失敗の残りも確実にプッシュする）
    const { stdout: aheadRaw } = await runGit(
      ['rev-list', '--count', `origin/${branch}..HEAD`],
      cwd
    );
    const aheadCount = Number.parseInt(aheadRaw.trim(), 10) || 0;

    if (aheadCount === 0) {
      return NextResponse.json({
        ok: true,
        pushed: false,
        message: 'プッシュする新しい変更はありません（すでに最新状態です）。',
      });
    }

    // 4. プッシュ実行（直前の瞬間に auto-sync が割り込んだ場合は1回だけ自動リトライ）
    try {
      await runGit(['push', 'origin', branch], cwd);
    } catch (firstPushErr) {
      const msg =
        (firstPushErr as { stderr?: string; message?: string })?.stderr ||
        (firstPushErr as { message?: string })?.message ||
        '';
      if (
        msg.includes('non-fast-forward') ||
        msg.includes('fetch first') ||
        msg.includes('rejected')
      ) {
        await syncWithRemoteAndRebuild(cwd, branch, true);
        await runGit(['push', 'origin', branch], cwd);
      } else {
        throw firstPushErr;
      }
    }

    return NextResponse.json({
      ok: true,
      pushed: true,
      committedNewChanges,
      commitsPushed: aheadCount,
      message: committedNewChanges
        ? 'GitHubへ更新をプッシュしました！Vercelの反映をお待ちください。'
        : `未プッシュだった ${aheadCount} 件の更新をGitHubへプッシュしました！`,
    });
  } catch (err: unknown) {
    const execErr = err as { message?: string; stderr?: string; stdout?: string };
    const detail = execErr.stderr || execErr.stdout || execErr.message || 'Gitコマンド失敗';
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
