import { runAutoSyncCycle } from '../src/lib/autoSyncEngine';

async function main() {
  const args = process.argv.slice(2);
  const isDailySweep = args.includes('--daily-sweep');
  const isManualCli = args.includes('--manual');

  const trigger = isDailySweep
    ? 'daily_sweep_05jst'
    : isManualCli
    ? 'manual_cli'
    : 'scheduled_5m';

  const result = await runAutoSyncCycle({
    trigger,
    forceDailySweep: isDailySweep,
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('Auto sync failed:', err);
  process.exit(1);
});