Option Explicit
Dim shell, files, studioDir, kind, host, command, result
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
studioDir = files.GetParentFolderName(WScript.ScriptFullName)
kind = "both"
If WScript.Arguments.Count > 0 Then kind = LCase(WScript.Arguments(0))
If kind <> "both" And kind <> "studio" And kind <> "soundboard" Then WScript.Quit 1
host = Chr(34) & WScript.FullName & Chr(34)
command = host & " //E:JScript " & Chr(34) & studioDir & "\public\builtin\shortcuts\Tao_Shortcut_Desktop.js" & Chr(34) & " create " & kind
result = shell.Run(command, 1, True)
WScript.Quit result
