Option Explicit
Dim shell, files, studioDir, command, result
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
studioDir = files.GetParentFolderName(WScript.ScriptFullName)
command = Chr(34) & WScript.FullName & Chr(34) & " //E:JScript " & Chr(34) & studioDir & "\public\builtin\shortcuts\Tao_Shortcut_Desktop.js" & Chr(34) & " open soundboard"
result = shell.Run(command, 1, True)
WScript.Quit result
