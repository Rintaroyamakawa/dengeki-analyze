import { runAutoSyncCycle } from '../src/lib/autoSyncEngine';

const MAX_BURST_TOTAL_MS = 16 * 60 * 1000;
const MAX_SINGLE_WAIT_MS = 6 * 60 * 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const isDailySweep = args.includes('--daily-sweep');
  const isManualCli = args.includes('--manual');
  const enableBurstFastChecks = args.includes('--burst-fast-checks');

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

    if (!enableBurstFastChecks) {
      break;
    }

    const waitMs = result.nextFastCheckWaitMs;
    const elapsedMs = Date.now() - startedAt;

    // 配信終了直後の待機（最大5分）＋5分間隔×2回点検は、GitHub Actions の cron 遅延を避けるため
    // 1ジョブ内で連続実行して完走させる（最大16分以内）
    if (
      waitMs !== null &&
      waitMs <= MAX_SINGLE_WAIT_MS &&
      elapsedMs + waitMs <= MAX_BURST_TOTAL_MS
    ) {
      const waitSec = Math.ceil((waitMs + 2000) / 1000);
      console.log(
        `[auto-sync] 配信終了直後の5分間隔点検を継続するため ${waitSec} 秒待機します...`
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
