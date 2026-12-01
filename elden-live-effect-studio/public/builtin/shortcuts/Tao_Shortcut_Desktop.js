// Windows Script Host entry point for creating and opening the Studio shortcuts.
var shell = new ActiveXObject('WScript.Shell');
var files = new ActiveXObject('Scripting.FileSystemObject');
var launcher = WScript.ScriptFullName;
var studioDir = files.GetParentFolderName(files.GetParentFolderName(files.GetParentFolderName(files.GetParentFolderName(launcher))));
var icon = studioDir + '\\public\\brand\\elden-media.ico';
var system32 = shell.ExpandEnvironmentStrings('%SystemRoot%\\System32\\');
var command = WScript.Arguments.length > 0 ? WScript.Arguments.Item(0) : 'create';
var kind = WScript.Arguments.length > 1 ? WScript.Arguments.Item(1) : 'both';
var configuredPort = WScript.Arguments.length > 2 ? WScript.Arguments.Item(2) : shell.ExpandEnvironmentStrings('%PORT%');
var port = /^(\d{1,5})$/.test(configuredPort) && Number(configuredPort) > 0 && Number(configuredPort) <= 65535 ? Number(configuredPort) : 3000;
var shortcuts = { studio: 'LiveEffect Studio', soundboard: 'EldenEffect - Am thanh' };

function quote(value) {
    return '"' + value + '"';
}

function matchesPath(left, right) {
    return String(left).toLowerCase() === String(right).toLowerCase();
}

function createShortcut(type) {
    var target = shell.SpecialFolders('Desktop') + '\\' + shortcuts[type] + '.lnk';
    var shortcut = shell.CreateShortcut(target);
    var args = '//E:JScript ' + quote(launcher) + ' open ' + type + ' ' + port;
    if (files.FileExists(target)) {
        var isCurrent = matchesPath(shortcut.TargetPath, system32 + 'wscript.exe') &&
            shortcut.Arguments.toLowerCase().indexOf(quote(launcher).toLowerCase() + ' open ' + type + ' ') >= 0;
        var isPrevious = type === 'studio' ? matchesPath(shortcut.TargetPath, studioDir + '\\KhoiDong_Studio.bat') :
            matchesPath(shortcut.TargetPath, system32 + 'wscript.exe') &&
            matchesPath(shortcut.Arguments, quote(studioDir + '\\Mo_Bang_Am_Thanh.vbs'));
        if (!isCurrent && !isPrevious) throw new Error('Shortcut name is already in use: ' + shortcuts[type]);
    }
    shortcut.TargetPath = system32 + 'wscript.exe';
    shortcut.Arguments = args;
    shortcut.WorkingDirectory = studioDir;
    shortcut.IconLocation = icon + ',0';
    shortcut.Description = type === 'studio' ? 'Mo bang dieu khien LiveEffect Studio' : 'Mo bang Sound Effect EldenEffect';
    shortcut.Save();
}

function studioIsRunning(url) {
    try {
        var request = new ActiveXObject('WinHttp.WinHttpRequest.5.1');
        request.SetTimeouts(500, 500, 500, 500);
        request.SetProxy(1);
        request.Open('GET', url + '/api/ping', false);
        request.Send();
        return request.Status === 200 && /"ok":\s*true/.test(request.ResponseText);
    } catch (error) {
        return false;
    }
}

function openShortcut(type) {
    var base = 'http://127.0.0.1:' + port;
    if (!studioIsRunning(base)) {
        var node = studioDir + '\\runtime\\node.exe';
        shell.CurrentDirectory = studioDir;
        shell.Run(quote(files.FileExists(node) ? node : 'node.exe') + ' server.js --soundboard ' + port, 0, false);
        for (var attempt = 0; attempt < 20 && !studioIsRunning(base); attempt++) WScript.Sleep(350);
        if (!studioIsRunning(base)) throw new Error('Khong mo duoc Studio tai ' + base);
    }
    if (type === 'studio') {
        shell.Run(base + '/admin.html', 1, false);
        return;
    }
    var url = base + '/builtin/sounds/board.html';
    var browsers = [
        '%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe',
        '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe',
        '%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe',
        '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe',
        '%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    for (var i = 0; i < browsers.length; i++) {
        var browser = shell.ExpandEnvironmentStrings(browsers[i]);
        if (!files.FileExists(browser)) continue;
        shell.Run(quote(browser) + ' --app=' + quote(url) + ' --window-size=500,560', 1, false);
        return;
    }
    shell.Run(url, 1, false);
}

try {
    if (!files.FileExists(studioDir + '\\server.js') || !files.FileExists(icon)) throw new Error('Mo tep tao shortcut trong thu muc Studio.');
    if (command === 'create' && kind === 'both') {
        createShortcut('studio');
        createShortcut('soundboard');
    } else if ((kind === 'studio' || kind === 'soundboard') && command === 'create') {
        createShortcut(kind);
    } else if ((kind === 'studio' || kind === 'soundboard') && command === 'open') {
        openShortcut(kind);
        WScript.Quit(0);
    } else {
        throw new Error('Lenh tao shortcut khong hop le.');
    }
    WScript.Echo('Da tao shortcut tren Desktop.');
} catch (error) {
    WScript.Echo(error.description || error.message);
    WScript.Quit(1);
}
