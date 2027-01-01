import { execFileSync } from 'node:child_process';
import { runAutoSyncCycle } from '../src/lib/autoSyncEngine';

const MAX_BURST_TOTAL_MS = 11 * 60 * 1000;
const MAX_SINGLE_WAIT_MS = 3.5 * 60 * 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function commitAndPushDataNow(cycle: number): void {
  try {
    execFileSync(process.execPath, ['scripts/build-indexes.mjs'], {
      stdio: 'inherit',
    });
    execFileSync('git', ['add', 'public/data/'], { stdio: 'inherit' });
    const staged = execFileSync('git', ['diff', '--staged', '--name-only'], {
      encoding: 'utf-8',
    }).trim();
    if (!staged) {
      return;
    }
    execFileSync(
      'git',
      ['commit', '-m', `chore(auto-sync): fast publish cycle ${cycle}`],
      { stdio: 'inherit' }
    );
    execFileSync('git', ['pull', '--rebase', '-X', 'theirs', 'origin', 'main'], {
      stdio: 'inherit',
    });
    execFileSync('git', ['push'], { stdio: 'inherit' });
    console.log(`[auto-sync cycle ${cycle}] 即時プッシュ完了！`);
  } catch (err) {
    console.warn(
      `[auto-sync cycle ${cycle}] 即時プッシュをスキップ（最終ステップで再試行）:`,
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isDailySweep = args.includes('--daily-sweep');
  const isManualCli = args.includes('--manual');
  const enableBurstFastChecks = args.includes('--burst-fast-checks');
  const pushAfterCycle = args.includes('--push-after-cycle');

  const trigger = isDailySweep
    ? 'daily_sweep_05jst'
    : isManualCli
    ? 'manual_cli'
    : 'scheduled_5m';

  const startedAt = Date.now();
  let cycle = 1;

  while (true) {
    const result = await runAutoSyncCycle({
      trigger,
      forceDailySweep: isDailySweep && cycle === 1,
    });

    console.log(
      `[auto-sync cycle ${cycle}]`,
      JSON.stringify(result, null, 2)
    );

    // 初回収集や差分更新が出たら、次サイクルの3分待機を待たずにその場で即サイトへ反映させる
    if (
      pushAfterCycle &&
      (result.collectedVideoIds.length > 0 || result.updatedVideoIds.length > 0)
    ) {
      commitAndPushDataNow(cycle);
    }

    if (!enableBurstFastChecks) {
      break;
    }

    const waitMs = result.nextFastCheckWaitMs;
    const elapsedMs = Date.now() - startedAt;

    // 配信終了直後の待機（最大2分）＋3分間隔×2回点検を1ジョブ内で完走させる（最大10分以内）
    if (
      waitMs !== null &&
      waitMs <= MAX_SINGLE_WAIT_MS &&
      elapsedMs + waitMs <= MAX_BURST_TOTAL_MS
    ) {
      const waitSec = Math.ceil((waitMs + 1500) / 1000);
      console.log(
        `[auto-sync] 配信終了直後の高速追従点検を継続するため ${waitSec} 秒待機します...`
      );
      await sleep(waitSec * 1000);
      cycle += 1;
      continue;
    }

    break;
  }
}

main().catch((err) => {
  console.error('Auto sync failed:', err);
  process.exit(1);
});
