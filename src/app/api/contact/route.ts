import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/pushSecurity.server';

const TO_EMAIL = 'yamakawa.rin2525@gmail.com';
const FROM_EMAIL = 'ニコすこ！お問い合わせ <onboarding@resend.dev>';

const CATEGORY_LABELS: Record<string, string> = {
  bug: '不具合・バグ報告',
  request: '機能要望・改善アイデア',
  other: 'その他のお問い合わせ',
};

const CONTACT_RATE_WINDOW_MS = 10 * 60 * 1000;
const CONTACT_RATE_MAX = 5;
const contactRateBucket = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (contactRateBucket.get(ip) ?? []).filter(
    (t) => now - t < CONTACT_RATE_WINDOW_MS
  );
  if (prev.length >= CONTACT_RATE_MAX) {
    contactRateBucket.set(ip, prev);
    return true;
  }
  prev.push(now);
  contactRateBucket.set(ip, prev);
  if (contactRateBucket.size > 500) {
    for (const [k, v] of contactRateBucket.entries()) {
      if (v.every((t) => now - t >= CONTACT_RATE_WINDOW_MS)) {
        contactRateBucket.delete(k);
      }
    }
  }
  return false;
}

const stripLineBreaks = (value: string): string =>
  value.replace(/[\r\n]+/g, ' ').trim();

const isValidEmail = (value: string): boolean => {
  if (!value) return true;
  return value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
};

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { ok: false, error: '不正な送信元からのリクエストです。' },
        { status: 403 }
      );
    }

    const clientIp =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      'unknown';
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        {
          ok: false,
          error: '短時間に送信が集中しています。しばらく待ってから再度お試しください。',
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'リクエスト形式が正しくありません。' },
        { status: 400 }
      );
    }

    const rawBody = body as Record<string, unknown>;
    // ボット対策ハニーポット（通常ユーザーは空のまま送信）
    if (typeof rawBody.website === 'string' && rawBody.website.trim().length > 0) {
      return NextResponse.json({ ok: true });
    }
    const categoryKey =
      typeof rawBody.category === 'string' ? rawBody.category : 'other';
    const categoryLabel = CATEGORY_LABELS[categoryKey] ?? 'お問い合わせ';
    const name =
      typeof rawBody.name === 'string'
        ? stripLineBreaks(rawBody.name).slice(0, 80)
        : '';
    const replyEmail =
      typeof rawBody.email === 'string'
        ? stripLineBreaks(rawBody.email).slice(0, 120)
        : '';
    const message =
      typeof rawBody.message === 'string' ? rawBody.message.trim() : '';
    const pageUrl =
      typeof rawBody.pageUrl === 'string'
        ? stripLineBreaks(rawBody.pageUrl).slice(0, 300)
        : '';
    const userAgent =
      typeof rawBody.userAgent === 'string'
        ? stripLineBreaks(rawBody.userAgent).slice(0, 300)
        : '';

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
      console.error('Contact API error: RESEND_API_KEY is not configured');
      return NextResponse.json(
        {
          ok: false,
          error: '現在お問い合わせフォームの送信準備中です。時間をおいて再度お試しください。',
        },
        { status: 503 }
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
      signal: AbortSignal.timeout(15_000),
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