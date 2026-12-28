import { NextResponse } from 'next/server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';

const OWNER = process.env.GITHUB_OWNER || 'Rintaroyamakawa';
const REPO = process.env.GITHUB_REPO || 'dengeki-analyze';
const WORKFLOW_FILE = 'auto-sync-dengekiniko.yml';

type WorkflowRun = {
  id: number;
  name?: string;
  display_title?: string;
  event: string;
  status: string;
  conclusion: string | null;
  run_started_at?: string;
  created_at: string;
  updated_at: string;
  html_url: string;
  run_number: number;
};

type JobStep = {
  name: string;
  status: string;
  conclusion: string | null;
};

type WorkflowJob = {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  steps?: JobStep[];
};

export async function GET(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dengeki-analyze-admin',
  };

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const runsUrl = `https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=20`;
    const runsRes = await fetch(runsUrl, {
      headers,
      cache: 'no-store',
    });

    if (!runsRes.ok) {
      const errText = await runsRes.text().catch(() => '');
      console.error('GitHub Actions 履歴取得エラー:', runsRes.status, errText.slice(0, 200));
      return NextResponse.json(
        {
          error: `GitHub Actions 履歴の取得に失敗しました (${runsRes.status})`,
          actionsUrl: `https://github.com/${OWNER}/${REPO}/actions/workflows/${WORKFLOW_FILE}`,
        },
        { status: 502 }
      );
    }

    const runsJson = await runsRes.json();
    const allRuns: WorkflowRun[] = Array.isArray(runsJson.workflow_runs)
      ? runsJson.workflow_runs
      : [];

    // 5:00 JST (20:00 UTC) 付近のスケジュール実行を優先しつつ、直近の実行も取得
    const fiveAmRuns = allRuns.filter((run) => {
      const startStr = run.run_started_at || run.created_at;
      const d = new Date(startStr);
      if (Number.isNaN(d.getTime())) return false;
      // JST (+9) で 4:50 〜 5:30 の間に開始したものを5時巡回として扱う
      const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
      const jstHour = jst.getUTCHours();
      const jstMin = jst.getUTCMinutes();
      const totalMins = jstHour * 60 + jstMin;
      return totalMins >= 4 * 60 + 50 && totalMins <= 5 * 60 + 30;
    });

    const targetRuns = (fiveAmRuns.length > 0 ? fiveAmRuns : allRuns).slice(0, 10);

    const enriched = await Promise.all(
      targetRuns.map(async (run) => {
        const startIso = run.run_started_at || run.created_at;
        const isCompleted = run.status === 'completed';
        const isSuccess = isCompleted && run.conclusion === 'success';

        const failedSteps: string[] = [];
        const missingInfoNotes: string[] = [];

        try {
          const jobsRes = await fetch(
            `https://api.github.com/repos/${OWNER}/${REPO}/actions/runs/${run.id}/jobs`,
            { headers, cache: 'no-store' }
          );
          if (jobsRes.ok) {
            const jobsJson = await jobsRes.json();
            const jobs: WorkflowJob[] = Array.isArray(jobsJson.jobs) ? jobsJson.jobs : [];
            for (const job of jobs) {
              for (const step of job.steps || []) {
                if (step.conclusion === 'failure' || step.conclusion === 'timed_out' || step.conclusion === 'cancelled') {
                  failedSteps.push(`${step.name} (${step.conclusion})`);
                }
              }
            }
          }
        } catch {
          // ジョブ詳細の取得失敗は致命的ではないため継続
        }

        if (!isCompleted) {
          missingInfoNotes.push(`実行中または未完了 (status: ${run.status})`);
        } else if (!isSuccess) {
          missingInfoNotes.push(`処理が正常完遂せず (conclusion: ${run.conclusion || 'unknown'})`);
        }

        if (failedSteps.length > 0) {
          missingInfoNotes.push(`失敗ステップ: ${failedSteps.join(', ')}`);
        }

        // YOUTUBE_API_KEY が未設定だとスクリプト側で一部情報が欠ける可能性がある旨の目安
        if (!process.env.YOUTUBE_API_KEY && run.event === 'schedule') {
          missingInfoNotes.push('ローカル環境変数に YOUTUBE_API_KEY 未設定（APIキー依存情報の有無はGitHub側ログ要確認）');
        }

        return {
          id: run.id,
          runNumber: run.run_number,
          title: run.display_title || run.name || 'Auto Sync',
          event: run.event,
          startedAt: startIso,
          updatedAt: run.updated_at,
          status: run.status,
          conclusion: run.conclusion,
          completedNormally: isSuccess && failedSteps.length === 0,
          hasMissingInfo: !isSuccess || failedSteps.length > 0,
          missingInfoNotes,
          url: run.html_url,
        };
      })
    );

    return NextResponse.json({
      runs: enriched,
      isFiveAmFiltered: fiveAmRuns.length > 0,
      actionsUrl: `https://github.com/${OWNER}/${REPO}/actions/workflows/${WORKFLOW_FILE}`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '不明なエラー';
    return NextResponse.json(
      {
        error: `5時巡回履歴の取得中にエラーが発生しました: ${message}`,
        actionsUrl: `https://github.com/${OWNER}/${REPO}/actions/workflows/${WORKFLOW_FILE}`,
      },
      { status: 500 }
    );
  }
}