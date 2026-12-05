<#
.SYNOPSIS
    Continuum (PhoneVision Lab Web) — Windows x64 便携包构建脚本（PyInstaller onedir + 烟雾验收 + ZIP）。

.DESCRIPTION
    在干净的虚拟环境里运行网页测试套件、通过 PyInstaller（web/packaging/Continuum.spec）
    打包 Continuum.exe 便携目录，校验产物完整性与依赖排除，执行冻结版 EXE 端到端 HTTP
    烟雾测试，最终生成带顶层 Continuum/ 目录的 ZIP、SHA-256 与 build-info.json。

    清理只允许删除 web\build、web\dist 内的产物（双保险守卫）。
    本脚本不含任何本机绝对路径或用户名。

.PARAMETER SkipTests
    跳过单元测试（默认运行全量 web/tests）。
.PARAMETER NoInstall
    跳过依赖安装（假设虚拟环境已就绪）。
.PARAMETER KeepVenv
    构建后保留 .venv-web-build 虚拟环境（默认清理）。
.PARAMETER PythonExe
    可选：显式指定已安装构建依赖的 python.exe（配合 -NoInstall 复用本地环境）。
.PARAMETER SkipDesktopVerify
    可选：跳过原生 WebView2 窗口弹窗验收（仅用于无交互桌面的 CI runner，仍执行完整无头 HTTP/API 烟雾测试）。

.EXAMPLE
    .\web\scripts\build_windows.ps1                  # 完整干净构建
    .\web\scripts\build_windows.ps1 -NoInstall       # 复用已有 .venv-web-build
#>
[CmdletBinding()]
param(
    [switch]$SkipTests,
    [switch]$NoInstall,
    [switch]$KeepVenv,
    [switch]$SkipDesktopVerify,
    [string]$PythonExe = ""
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

# ------------------------------------------------------------------
# 0. 基础路径（全部相对推导，无硬编码本机路径）
# ------------------------------------------------------------------
$ScriptDir    = Split-Path -Parent $MyInvocation.MyCommand.Path   # web/scripts/
$WebRoot      = Split-Path -Parent $ScriptDir                     # web/
$RepoParent   = Split-Path -Parent $WebRoot                       # 仓库根
$BuildVenv    = Join-Path $WebRoot ".venv-web-build"
$BuildDir     = Join-Path $WebRoot "build"
$DistDir      = Join-Path $WebRoot "dist"
$Artifacts    = Join-Path $RepoParent "artifacts\web"
$SpecFile     = Join-Path $WebRoot "packaging\Continuum.spec"
$ReqFile      = Join-Path $WebRoot "packaging\requirements-web-build.txt"
$ReadmeTmpl   = Join-Path $WebRoot "packaging\README.portable.txt"
$NoticesFile  = Join-Path $WebRoot "packaging\THIRD_PARTY_NOTICES.md"
$LicenseFile  = Join-Path $RepoParent "LICENSE"
$VersionPy    = Join-Path $RepoParent "pc-client\qt_client\version.py"
$AppSlug      = "Continuum"

Write-Host "== Continuum (PhoneVision Lab Web) Windows x64 portable build ==" -ForegroundColor Cyan
Write-Host "  web        : $WebRoot"

# ------------------------------------------------------------------
# 1. 环境与文件检查
# ------------------------------------------------------------------
if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
    throw "此脚本只支持 Windows。"
}
if ($PSVersionTable.PSVersion.Major -lt 5) { throw "需要 PowerShell 5.1+。" }
foreach ($Required in @($VersionPy, $SpecFile, $ReqFile, $ReadmeTmpl, $NoticesFile, $LicenseFile)) {
    if (-not (Test-Path -LiteralPath $Required)) { throw "缺少必需构建文件：$Required" }
}

$VersionMatch = Select-String -Path $VersionPy -Pattern '__version__\s*=\s*"([^"]+)"'
if (-not $VersionMatch) { throw "version.py 中未找到 __version__。" }
$Version     = $VersionMatch.Matches[0].Groups[1].Value
$VersionSafe = ($Version -replace '[^\w.-]', '_')
$Product     = "$AppSlug-$VersionSafe-win-x64"

# ------------------------------------------------------------------
# 2. 解析或创建构建 Python 环境
# ------------------------------------------------------------------
function Test-IsUsablePython([string]$ExePath) {
    if (-not $ExePath -or -not (Test-Path -LiteralPath $ExePath)) { return $false }
    try {
        & $ExePath -c "print('ok')" 2>$null | Out-Null
        return $LASTEXITCODE -eq 0
    } catch { return $false }
}

$CreatedOwnVenv = $false
if ($PythonExe) {
    if (-not (Test-IsUsablePython $PythonExe)) {
        throw "指定的 -PythonExe 不可用：$PythonExe"
    }
    $Py = (Resolve-Path -LiteralPath $PythonExe).Path
    $PyScripts = Split-Path -Parent $Py
    $Pip = Join-Path $PyScripts "pip.exe"
    $PyInst = Join-Path $PyScripts "pyinstaller.exe"
    Write-Host "  python     : $Py (custom)" -ForegroundColor Green
} else {
    if (-not (Test-Path -LiteralPath $BuildVenv)) {
        Write-Host "创建干净构建虚拟环境：$BuildVenv" -ForegroundColor Cyan
        python -m venv $BuildVenv
        if ($LASTEXITCODE -ne 0) { throw "创建 venv 失败。" }
        $CreatedOwnVenv = $true
    } elseif (-not (Test-IsUsablePython (Join-Path $BuildVenv "Scripts\python.exe"))) {
        throw ".venv-web-build 已存在但损坏，请手动删除后重试（脚本不自动删除）。"
    } else {
        Write-Host ".venv-web-build 已存在且可用。" -ForegroundColor Green
    }
    $Py     = Join-Path $BuildVenv "Scripts\python.exe"
    $Pip    = Join-Path $BuildVenv "Scripts\pip.exe"
    $PyInst = Join-Path $BuildVenv "Scripts\pyinstaller.exe"
}

# ------------------------------------------------------------------
# 3. 安装构建依赖（不含 PySide6 / TensorFlow）
# ------------------------------------------------------------------
if (-not $NoInstall) {
    Write-Host "== 安装构建依赖 ==" -ForegroundColor Cyan
    & $Pip install --disable-pip-version-check --upgrade pip | Out-Host
    & $Pip install --disable-pip-version-check -r $ReqFile
    if ($LASTEXITCODE -ne 0) { throw "依赖安装失败。" }
} else {
    Write-Host "== 跳过依赖安装（-NoInstall）==" -ForegroundColor Yellow
}

if (-not (Test-Path -LiteralPath $PyInst)) { throw "PyInstaller 不可用：$PyInst" }

# ------------------------------------------------------------------
# 4. 运行网页全量测试套件
# ------------------------------------------------------------------
if (-not $SkipTests) {
    Write-Host "== 运行网页测试套件 ==" -ForegroundColor Cyan
    Push-Location $WebRoot
    try {
        & $Py -m unittest discover -s tests -t tests
        if ($LASTEXITCODE -ne 0) { throw "测试失败，终止构建。" }
    } finally { Pop-Location }
} else {
    Write-Host "== 跳过测试（-SkipTests）==" -ForegroundColor Yellow
}

# ------------------------------------------------------------------
# 5. 安全清理 web/build 与 web/dist（双保险守卫）
# ------------------------------------------------------------------
foreach ($target in @($BuildDir, $DistDir)) {
    if (-not (Test-Path -LiteralPath $target)) { continue }
    $resolved = (Resolve-Path -LiteralPath $target).Path
    $isUnderWeb = $resolved.StartsWith($WebRoot + "\", [System.StringComparison]::OrdinalIgnoreCase)
    $isAllowedName = $resolved.EndsWith("\build", [System.StringComparison]::OrdinalIgnoreCase) -or
                     $resolved.EndsWith("\dist", [System.StringComparison]::OrdinalIgnoreCase)
    if (-not ($isUnderWeb -and $isAllowedName)) {
        throw "安全守卫阻止删除非预期目录：$resolved"
    }
    Remove-Item -Recurse -Force $target
}

# ------------------------------------------------------------------
# 6. PyInstaller 打包（Continuum.spec）
# ------------------------------------------------------------------
Write-Host "== PyInstaller 打包（Continuum.spec）==" -ForegroundColor Cyan
Push-Location $WebRoot
try {
    & $PyInst --noconfirm --clean --distpath $DistDir --workpath $BuildDir $SpecFile
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller 打包失败。" }
} finally { Pop-Location }

$DistApp = Join-Path $DistDir $AppSlug
$ExePath = Join-Path $DistApp "$AppSlug.exe"
if (-not (Test-Path -LiteralPath $ExePath)) { throw "打包后找不到 EXE：$ExePath" }
Write-Host "EXE 已生成：$ExePath" -ForegroundColor Green

# ------------------------------------------------------------------
# 7. 产物静态结构校验（确保不含 PySide6/TensorFlow 且含全部双语资源）
# ------------------------------------------------------------------
Write-Host "== 校验便携包内部结构 ==" -ForegroundColor Cyan
$RequiredInside = @(
    "$AppSlug.exe",
    "_internal\static\index.html",
    "_internal\static\i18n.js",
    "_internal\static\courses-en.js",
    "_internal\static\icon.svg",
    "_internal\static\welcome.html",
    "_internal\assets\app.png",
    "_internal\assets\app.ico"
)
foreach ($rel in $RequiredInside) {
    $full = Join-Path $DistApp $rel
    if (-not (Test-Path -LiteralPath $full)) {
        throw "便携包缺少关键文件：$rel"
    }
}
foreach ($forbidden in @("_internal\PySide6", "_internal\shiboken6", "_internal\tensorflow")) {
    $full = Join-Path $DistApp $forbidden
    if (Test-Path -LiteralPath $full) {
        throw "便携包误打入了应排除的重型目录：$forbidden"
    }
}

# ------------------------------------------------------------------
# 8. 附带双语 README、LICENSE 与第三方声明
# ------------------------------------------------------------------
$ReadmeContent = (Get-Content -LiteralPath $ReadmeTmpl -Raw -Encoding UTF8) `
    -replace '__VERSION__', $Version `
    -replace '__PLATFORM__', 'Windows x64'
Set-Content -Path (Join-Path $DistApp "README.txt") -Value $ReadmeContent -Encoding UTF8
Copy-Item -LiteralPath $LicenseFile -Destination (Join-Path $DistApp "LICENSE") -Force
Copy-Item -LiteralPath $NoticesFile -Destination (Join-Path $DistApp "THIRD_PARTY_NOTICES.md") -Force

# ------------------------------------------------------------------
# 9. 冻结版 EXE 端到端真机烟雾测试（HTTP 全接口 + 可选原生 WebView2 桌面窗口）
# ------------------------------------------------------------------
Write-Host "== 冻结版 EXE 端到端烟雾与桌面窗口验收 ==" -ForegroundColor Cyan
$SmokePy = Join-Path $ScriptDir "smoke_portable.py"
if (-not (Test-Path -LiteralPath $SmokePy)) { throw "缺少烟雾脚本：$SmokePy" }
$SmokeArgs = @($SmokePy, "--version", $Version, "--cwd", $DistApp)
if (-not $SkipDesktopVerify) {
    $SmokeArgs += "--verify-desktop"
} else {
    Write-Host "  (已指定 -SkipDesktopVerify，仅执行完整无头 HTTP/API 烟雾验收)" -ForegroundColor Yellow
}
$SmokeArgs += @("--", $ExePath)
& $Py @SmokeArgs
if ($LASTEXITCODE -ne 0) { throw "冻结版 EXE 烟雾或桌面窗口验收失败，终止发布打包。" }

# ------------------------------------------------------------------
# 10. 生成带顶层目录 Continuum/ 的 ZIP + SHA-256 + build-info.json
# ------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $Artifacts)) {
    New-Item -ItemType Directory -Path $Artifacts -Force | Out-Null
}
$ZipPath = Join-Path $Artifacts "$Product.zip"
if (Test-Path -LiteralPath $ZipPath) { Remove-Item -Force $ZipPath }

Write-Host "== 生成便携 ZIP ==" -ForegroundColor Cyan
Compress-Archive -Path $DistApp -DestinationPath $ZipPath -CompressionLevel Optimal
if (-not (Test-Path -LiteralPath $ZipPath)) { throw "ZIP 生成失败。" }

$Hash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLower()
$HashLine = "$Hash  $(Split-Path -Leaf $ZipPath)"
Set-Content -Path "$ZipPath.sha256" -Value $HashLine -Encoding ASCII

$BuildInfo = [ordered]@{
    brand                   = "Continuum"
    app                     = $AppSlug
    engine                  = "PhoneVision Lab"
    version                 = $Version
    platform                = "win-x64"
    bundle_type             = "self-contained-desktop-webview2"
    built_at                = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    sha256                  = $Hash
    entry                   = "Continuum/Continuum.exe"
    dependencies            = @("pywebview", "opencv-python", "numpy", "requests", "pillow", "tkinter")
    excluded                = @("PySide6", "tensorflow")
    smoke_tested            = $true
    desktop_window_verified = (-not $SkipDesktopVerify)
    notes                   = "Continuum Windows x64 standalone desktop portable build using native Edge WebView2 (no Python installation or external browser required)."
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $Artifacts "$Product.build-info.json") -Value $BuildInfo -Encoding UTF8

# ------------------------------------------------------------------
# 11. 汇总与清理
# ------------------------------------------------------------------
$ZipSize   = [math]::Round((Get-Item $ZipPath).Length / 1MB, 1)
$AppSize   = [math]::Round(((Get-ChildItem $DistApp -Recurse -File | Measure-Object -Property Length -Sum).Sum) / 1MB, 1)
$FileCount = (Get-ChildItem $DistApp -Recurse -File).Count

Write-Host ""
Write-Host "== Windows x64 便携包构建完成 ==" -ForegroundColor Green
Write-Host "  目录体积 : $AppSize MB（$FileCount 个文件）"
Write-Host "  ZIP      : $ZipPath（$ZipSize MB）"
Write-Host "  SHA-256  : $Hash"

if ((-not $KeepVenv) -and (-not $PythonExe) -and $CreatedOwnVenv) {
    Write-Host "== 清理临时构建虚拟环境 ==" -ForegroundColor Cyan
    Remove-Item $BuildVenv -Recurse -Force -ErrorAction SilentlyContinue
}
