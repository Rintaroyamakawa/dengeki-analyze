import { NextResponse } from 'next/server';

const TO_EMAIL = 'yamakawa.rin2525@gmail.com';
const FROM_EMAIL = 'ニコすこ！お問い合わせ <onboarding@resend.dev>';

const CATEGORY_LABELS: Record<string, string> = {
  bug: '不具合・バグ報告',
  request: '機能要望・改善アイデア',
  other: 'その他のお問い合わせ',
};

const isValidEmail = (value: string): boolean => {
  if (!value) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
};

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'リクエスト形式が正しくありません。' },
        { status: 400 }
      );
    }

    const rawBody = body as Record<string, unknown>;
    const categoryKey =
      typeof rawBody.category === 'string' ? rawBody.category : 'other';
    const categoryLabel = CATEGORY_LABELS[categoryKey] ?? 'お問い合わせ';
    const name = typeof rawBody.name === 'string' ? rawBody.name.trim() : '';
    const replyEmail =
      typeof rawBody.email === 'string' ? rawBody.email.trim() : '';
    const message =
      typeof rawBody.message === 'string' ? rawBody.message.trim() : '';
    const pageUrl =
      typeof rawBody.pageUrl === 'string' ? rawBody.pageUrl.trim() : '';
    const userAgent =
      typeof rawBody.userAgent === 'string' ? rawBody.userAgent.trim() : '';

    if (message.length < 3) {
      return NextResponse.json(
        { ok: false, error: 'お問い合わせ内容を3文字以上で入力してください。' },
        { status: 400 }
      );
    }

    if (message.length > 4000) {
      return NextResponse.json(
        {
          ok: false,
          error: 'お問い合わせ内容は4000文字以内で入力してください。',
        },
        { status: 400 }
      );
    }

    if (!isValidEmail(replyEmail)) {
      return NextResponse.json(
        { ok: false, error: '返信用メールアドレスの形式が正しくありません。' },
        { status: 400 }
      );
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'メール送信APIキー（RESEND_API_KEY）が未設定です。Vercelの環境変数を確認してください。',
        },
        { status: 500 }
      );
    }

    const subject = `【ニコすこ！お問い合わせ】${categoryLabel}${
      name ? `（${name}）` : ''
    }`;

    const textBody = [
      `■ 種別: ${categoryLabel}`,
      `■ お名前: ${name || '未記入（匿名エレメイト）'}`,
      `■ 返信先メール: ${replyEmail || '未記入'}`,
      `■ 送信元ページ: ${pageUrl || '不明'}`,
      `■ 端末・ブラウザ: ${userAgent || '不明'}`,
      '',
      '--- お問い合わせ内容 ---',
      message,
    ].join('\n');

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [TO_EMAIL],
        ...(replyEmail ? { reply_to: replyEmail } : {}),
        subject,
        text: textBody,
      }),
    });

    if (!resendRes.ok) {
      const errorText = await resendRes.text();
      console.error('Resend API 送信エラー:', resendRes.status, errorText);
      return NextResponse.json(
        {
          ok: false,
          error: 'メールの送信に失敗しました。時間をおいて再度お試しください。',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('お問い合わせAPIエラー:', err);
    return NextResponse.json(
      { ok: false, error: 'サーバー処理中にエラーが発生しました。' },
      { status: 500 }
    );
  }
}