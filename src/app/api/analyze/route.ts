import { NextRequest, NextResponse } from 'next/server';
import { Innertube } from 'youtubei.js';
import fs from 'fs';
import path from 'path';

let youtubeClient: Innertube | null = null;

async function getYoutubeClient() {
  if (!youtubeClient) {
    youtubeClient = await Innertube.create({ retrieve_player: false });
  }
  return youtubeClient;
}

function extractVideoId(url: string): string | null {
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=|live\/)|youtu\.be\/)([^"&?\/\s]{11})/;
  const match = url.match(regex);
  return match ? match[1] : null;
}

function timeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function toFullwidthNumber(num: number): string {
  return String(num).replace(/[0-9]/g, (d) =>
    String.fromCharCode(d.charCodeAt(0) + 0xfee0)
  );
}

function cleanLabelText(raw: string): string {
  return raw
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/[~〜]+/g, ' ')
    .replace(/^[\s\-・:：、。/／()（）\[\]【】]+|[\s\-・:：、。/／()（）\[\]【】]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractTimestampsFromText(text: string, author: string) {
  const lines = text.split('\n');
  const results: { time: string; seconds: number; label: string; source: string; author: string }[] = [];
  const timeMatchRegex = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g;

  for (const line of lines) {
    const matches = Array.from(line.matchAll(timeMatchRegex));
    if (matches.length === 0) continue;

    // 1行にタイムスタンプが1つだけの場合
    if (matches.length === 1) {
      const timeStr = matches[0][1];
      const label =
        line
          .replace(timeStr, '')
          .replace(/^[\s\-・:：]+/, '')
          .trim() || '（見どころ）';

      results.push({
        time: timeStr,
        seconds: timeToSeconds(timeStr),
        label,
        source: 'コメント',
        author,
      });
      continue;
    }

    // 1行に複数タイムスタンプがある場合
    // 末尾または行全体にある共通ワード（例: "12:52 21:12 ... 24:19~ すき" -> "すき"）を優先して拾う
    const afterLastTimeText = cleanLabelText(
      line.slice((matches[matches.length - 1].index ?? 0) + matches[matches.length - 1][1].length)
    );
    const lineCleanedLabel = cleanLabelText(line);
    const sharedWord = afterLastTimeText || lineCleanedLabel || '（見どころ）';

    const rawItemsForLine = matches.map((m, i) => {
      const timeStr = m[1];
      const startIdx = (m.index ?? 0) + timeStr.length;
      const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? line.length) : line.length;
      const segmentText = cleanLabelText(line.slice(startIdx, endIdx));

      return {
        time: timeStr,
        seconds: timeToSeconds(timeStr),
        baseLabel: segmentText || sharedWord,
        source: 'コメント',
        author,
      };
    });

    // 時間順に並べて、同じラベル（ワード）が複数あるときは語尾に（１）（２）…を付ける
    rawItemsForLine.sort((a, b) => a.seconds - b.seconds);

    const labelCounts = new Map<string, number>();
    for (const item of rawItemsForLine) {
      labelCounts.set(item.baseLabel, (labelCounts.get(item.baseLabel) ?? 0) + 1);
    }

    const labelSeenIndex = new Map<string, number>();
    for (const item of rawItemsForLine) {
      const totalSame = labelCounts.get(item.baseLabel) ?? 1;
      if (totalSame > 1) {
        const nextIdx = (labelSeenIndex.get(item.baseLabel) ?? 0) + 1;
        labelSeenIndex.set(item.baseLabel, nextIdx);
        results.push({
          time: item.time,
          seconds: item.seconds,
          label: `${item.baseLabel}（${toFullwidthNumber(nextIdx)}）`,
          source: item.source,
          author: item.author,
        });
      } else {
        results.push({
          time: item.time,
          seconds: item.seconds,
          label: item.baseLabel,
          source: item.source,
          author: item.author,
        });
      }
    }
  }

  return results;
}

export async function GET() {
  try {
    const publicDataDir = path.join(process.cwd(), 'public', 'data');
    if (!fs.existsSync(publicDataDir)) {
      return NextResponse.json({ videos: [] });
    }
    const files = fs.readdirSync(publicDataDir);
    const videos = files
      .filter(file => file.endsWith('.json'))
      .map(file => {
        const videoId = file.replace('.json', '');
        return { videoId };
      });
    return NextResponse.json({ videos });
  } catch (error: any) {
    console.error('List API Error:', error);
    return NextResponse.json({ videos: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = body.url;
    const force = Boolean(body.force);
    const videoId = extractVideoId(url);

    if (!videoId) {
      return NextResponse.json({ error: '有効なYouTube URLではありません' }, { status: 400 });
    }

    const dataFilePath = path.join(process.cwd(), 'public', 'data', `${videoId}.json`);
    if (!force && fs.existsSync(dataFilePath)) {
      try {
        const fileContent = fs.readFileSync(dataFilePath, 'utf-8');
        const jsonData = JSON.parse(fileContent);
        if ((jsonData.timestamps && jsonData.timestamps.length > 0) || (jsonData.maxCount && jsonData.maxCount > 1)) {
          return NextResponse.json(jsonData);
        }
      } catch (e) {
        console.warn('保存済みJSONの読み込みに失敗しました:', e);
      }
    }

    const youtube = await getYoutubeClient();
    const info = await youtube.getBasicInfo(videoId);

    let title = info.basic_info?.title;
    if (!title || title === 'タイトル不明') {
      try {
        const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
        if (oembedRes.ok) {
          const oembedData = await oembedRes.json();
          if (oembedData.title) {
            title = oembedData.title;
          }
        }
      } catch (e) {
        console.warn('oEmbed取得失敗:', e);
      }
    }
    title = title || 'タイトル不明';

    const duration = info.basic_info.duration || 0;

    const rawDate = info.basic_info.start_timestamp || info.basic_info.upload_date;
    const publishedAt = rawDate ? new Date(rawDate).toISOString() : null;

    let rawTimestamps: { time: string; seconds: number; label: string; source: string; author: string }[] = [];

    try {
      const commentsSection: any = await youtube.getComments(videoId);
      const contents = commentsSection?.contents || commentsSection;

      if (contents && Array.isArray(contents)) {
        for (const thread of contents) {
          const comment = thread.comment;
          if (comment?.content?.text) {
            const text = comment.content.text;
            const author = comment.author?.name || '視聴者';
            const extracted = extractTimestampsFromText(text, author);
            rawTimestamps = rawTimestamps.concat(extracted);
          }

          const replies = thread.replies?.contents || thread.replies;
          if (replies && Array.isArray(replies)) {
            for (const reply of replies) {
              const replyComment = reply.comment;
              if (replyComment?.content?.text) {
                const text = replyComment.content.text;
                const replyAuthor = replyComment.author?.name || '視聴者';
                const extracted = extractTimestampsFromText(text, replyAuthor);
                rawTimestamps = rawTimestamps.concat(extracted);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('コメント取得スキップ:', e);
    }

    // 同じラベル（（１）（２）付き）や別の秒数は別々の項目として保持し、
    // 本当に同一秒数（±2秒）かつ同一ラベルのものだけ重複カウントする
    const mergedMap = new Map<string, { time: string; seconds: number; label: string; source: string; authors: string[]; count: number }>();

    for (const item of rawTimestamps) {
      let foundKey: string | null = null;
      for (const [key, existing] of mergedMap.entries()) {
        if (existing.label === item.label && Math.abs(existing.seconds - item.seconds) <= 2) {
          foundKey = key;
          break;
        }
      }

      if (foundKey !== null) {
        const group = mergedMap.get(foundKey)!;
        group.count += 1;
        if (!group.authors.includes(item.author)) {
          group.authors.push(item.author);
        }
      } else {
        const uniqueKey = `${item.seconds}_${item.label}_${mergedMap.size}`;
        mergedMap.set(uniqueKey, {
          time: item.time,
          seconds: item.seconds,
          label: item.label,
          source: 'コメント',
          authors: [item.author],
          count: 1,
        });
      }
    }

    const allTimestamps = Array.from(mergedMap.values());
    allTimestamps.sort((a, b) => a.seconds - b.seconds);

    const minuteMap: { [key: number]: number } = {};
    let chatFetchedCount = 0;

    try {
      const livechat: any = await info.getLiveChat();
      if (livechat && livechat.actions) {
        for (const action of livechat.actions) {
          const offsetMs = action.video_offset_time_msec || action.item?.video_offset_time_msec || 0;
          if (offsetMs > 0) {
            const seconds = Math.floor(Number(offsetMs) / 1000);
            const minuteKey = Math.floor(seconds / 60);
            minuteMap[minuteKey] = (minuteMap[minuteKey] || 0) + 1;
            chatFetchedCount++;
          }
        }
      }
    } catch (e) {
      console.warn('ライブチャットリプレイの取得に失敗しました:', e);
    }

    if (chatFetchedCount < 5) {
      allTimestamps.forEach(item => {
        const minuteKey = Math.floor(item.seconds / 60);
        minuteMap[minuteKey] = (minuteMap[minuteKey] || 0) + (item.count * 10);
      });
    }

    const totalMinutes = Math.ceil(duration / 60);
    const heatmapData = [];
    let maxCount = 1;

    for (let m = 0; m < totalMinutes; m++) {
      const count = minuteMap[m] || 0;
      if (count > maxCount) maxCount = count;

      const hours = Math.floor(m / 60);
      const mins = m % 60;
      const timeLabel = hours > 0 ? `${hours}h${mins}m` : `${mins}m`;

      heatmapData.push({
        minute: m,
        timeLabel,
        count,
      });
    }

    const responseData = {
      videoId,
      title,
      duration,
      publishedAt,
      timestamps: allTimestamps,
      heatmapData,
      maxCount,
    };

    try {
      const publicDataDir = path.join(process.cwd(), 'public', 'data');
      if (!fs.existsSync(publicDataDir)) {
        fs.mkdirSync(publicDataDir, { recursive: true });
      }
      const filePath = path.join(publicDataDir, `${videoId}.json`);
      fs.writeFileSync(filePath, JSON.stringify(responseData, null, 2), 'utf-8');
    } catch (saveErr) {
      console.warn('JSONファイルの保存に失敗しました:', saveErr);
    }

    return NextResponse.json(responseData);
  } catch (error: any) {
    console.error('API Error:', error);
    return NextResponse.json({ error: `エラー: ${error.message || '動画情報の取得に失敗しました'}` }, { status: 500 });
  }
}