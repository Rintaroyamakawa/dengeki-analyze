Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "c:\dengekiniko_highlight-analytics"
WshShell.Run """C:\Program Files\nodejs\node.exe"" ""c:\dengekiniko_highlight-analytics\scripts\backfill-livechat-local.mjs""", 0, False
