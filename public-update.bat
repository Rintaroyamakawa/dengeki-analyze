\@echo off
chcp 65001 > nul
setlocal enabledelayedexpansion

echo ==========================================
echo  ニコすこ！ サイト更新＆公開ツール
echo ==========================================
echo.

git rev-parse --is-inside-work-tree > nul 2>&1
if errorlevel 1 (
  echo [エラー] ここがGitリポジトリではありません。
  pause
  exit /b 1
)

if exist ".git\rebase-merge" (
  echo [エラー] 現在リベース処理が途中で止まっています。
  echo 対処: git rebase --abort で戻すか、競合を解決して git rebase --continue を実行してください。
  pause
  exit /b 1
)

if exist ".git\rebase-apply" (
  echo [エラー] 現在リベース/パッチ適用が途中で止まっています。
  echo 対処: git rebase --abort で戻してください。
  pause
  exit /b 1
)

if exist ".git\MERGE_HEAD" (
  echo [エラー] 現在マージ処理が途中で止まっています。
  echo 対処: 競合を解決して git commit するか、git merge --abort で戻してください。
  pause
  exit /b 1
)

echo 🔄 GitHubの最新状態を確認・取り込み中...
git pull --no-rebase origin main
if errorlevel 1 (
  echo.
  echo [エラー] リモート取り込み中に競合またはエラーが発生しました。
  echo 競合ファイルを直したあと、git add -A と git commit を完了してから再実行してください。
  pause
  exit /b 1
)

echo.
echo 📦 変更されたファイルをまとめています...
git add -A

git diff --cached --quiet
if errorlevel 1 (
  echo 📝 変更内容を記録しています...
  for /f "delims=" %%i in ('powershell -NoProfile -Command "Get-Date -Format \"yyyy-MM-dd HH:mm:ss\""') do set "NOW_TS=%%i"
  git commit -m "Auto update: !NOW_TS!"
  if errorlevel 1 (
    echo.
    echo [エラー] コミットに失敗しました。
    pause
    exit /b 1
  )
) else (
  echo ℹ️ 新しいローカル変更はありません。コミットをスキップします。
)

echo.
echo 🚀 GitHubへアップロード中（公開版に反映）...
git push origin main
if errorlevel 1 (
  echo.
  echo [エラー] GitHubへのプッシュに失敗しました。
  pause
  exit /b 1
)

echo.
echo ==========================================
echo  ✨ すべての更新が完了しました！
echo ==========================================
pause
endlocal