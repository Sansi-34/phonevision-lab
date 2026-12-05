#!/usr/bin/env bash
# =====================================================================
# Continuum (PhoneVision Lab Web) — 原生 macOS .app 独立便携包构建脚本
#
# 用途：在 macOS（Apple Silicon arm64 或 Intel x86_64）宿主机或 GitHub
# Actions macos-latest runner 上构建完全零 Python 依赖的 Continuum.app，
# 执行端到端无头烟雾验收并输出 ZIP + SHA-256 + build-info.json。
#
# 用法：
#   ./web/scripts/build_macos.sh                 # 完整构建（含测试与烟雾）
#   ./web/scripts/build_macos.sh --skip-tests    # 跳过单元测试
#   ./web/scripts/build_macos.sh --keep-venv     # 保留构建虚拟环境
# =====================================================================
set -euo pipefail

SKIP_TESTS=0
KEEP_VENV=0
PYTHON_BIN="${PYTHON_BIN:-python3}"

for arg in "$@"; do
    case "$arg" in
        --skip-tests) SKIP_TESTS=1 ;;
        --keep-venv)  KEEP_VENV=1 ;;
        *)
            echo "Unknown option: $arg" >&2
            exit 2
            ;;
    esac
done

if [ "$(uname -s)" != "Darwin" ]; then
    echo "错误：build_macos.sh 必须在 macOS 上运行以编译原生 Mach-O 应用束。" >&2
    echo "提示：在 Windows/Linux 上请使用 python web/scripts/build_macos_portable.py 生成通用便携引导包。" >&2
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WEB_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$WEB_ROOT/.." && pwd)"
BUILD_VENV="$WEB_ROOT/.venv-web-build"
BUILD_DIR="$WEB_ROOT/build"
DIST_DIR="$WEB_ROOT/dist"
ARTIFACTS_DIR="$REPO_ROOT/artifacts/macos"
SPEC_FILE="$WEB_ROOT/packaging/Continuum.spec"
REQ_FILE="$WEB_ROOT/packaging/requirements-web-build.txt"
README_TMPL="$WEB_ROOT/packaging/README.portable.txt"
NOTICES_FILE="$WEB_ROOT/packaging/THIRD_PARTY_NOTICES.md"
LICENSE_FILE="$REPO_ROOT/LICENSE"
VERSION_PY="$REPO_ROOT/pc-client/qt_client/version.py"
APP_SLUG="Continuum"

ARCH_RAW="$(uname -m)"
if [ "$ARCH_RAW" = "arm64" ]; then
    ARCH_LABEL="arm64"
else
    ARCH_LABEL="x86_64"
fi

VERSION="$("$PYTHON_BIN" -c "import re; s=open('$VERSION_PY', encoding='utf-8').read(); print(re.search(r'__version__\s*=\s*\"([^\"]+)\"', s).group(1))")"
VERSION_SAFE="$(echo "$VERSION" | sed 's/[^A-Za-z0-9._-]/_/g')"
PRODUCT="${APP_SLUG}-${VERSION_SAFE}-macos-${ARCH_LABEL}"

echo "== Continuum macOS (${ARCH_LABEL}) native portable build =="
echo "  version : $VERSION"
echo "  web     : $WEB_ROOT"

# 1. 创建干净虚拟环境
if [ ! -d "$BUILD_VENV" ]; then
    "$PYTHON_BIN" -m venv "$BUILD_VENV"
fi
PY="$BUILD_VENV/bin/python"
PIP="$BUILD_VENV/bin/pip"
PYINST="$BUILD_VENV/bin/pyinstaller"

"$PIP" install --disable-pip-version-check --upgrade pip
"$PIP" install --disable-pip-version-check -r "$REQ_FILE"

# 2. 运行全量网页测试套件
if [ "$SKIP_TESTS" -eq 0 ]; then
    echo "== Running web test suite =="
    (cd "$WEB_ROOT" && "$PY" -m unittest discover -s tests -t tests)
fi

# 3. 安全清理 web/build 与 web/dist
rm -rf "$BUILD_DIR" "$DIST_DIR"

# 4. PyInstaller 编译原生 Continuum.app
echo "== Building Continuum.app with PyInstaller =="
(cd "$WEB_ROOT" && "$PYINST" --noconfirm --clean --distpath "$DIST_DIR" --workpath "$BUILD_DIR" "$SPEC_FILE")

APP_BUNDLE="$DIST_DIR/${APP_SLUG}.app"
APP_BIN="$APP_BUNDLE/Contents/MacOS/${APP_SLUG}"
if [ ! -x "$APP_BIN" ]; then
    echo "错误：未找到原生可执行文件 $APP_BIN" >&2
    exit 1
fi

# 5. 端到端真机无头烟雾验收
echo "== Running frozen Continuum.app smoke test =="
"$PY" "$SCRIPT_DIR/smoke_portable.py" --version "$VERSION" --cwd "$APP_BUNDLE/Contents/MacOS" -- "$APP_BIN"

# 6. 组装发布目录并用 ditto 打包（完整保留 macOS Bundle 属性与符号链接）
STAGE_DIR="$DIST_DIR/${PRODUCT}"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR"
cp -R "$APP_BUNDLE" "$STAGE_DIR/${APP_SLUG}.app"
sed -e "s/__VERSION__/${VERSION}/g" -e "s/__PLATFORM__/macOS ${ARCH_LABEL}/g" "$README_TMPL" > "$STAGE_DIR/README.txt"
cp "$LICENSE_FILE" "$STAGE_DIR/LICENSE"
cp "$NOTICES_FILE" "$STAGE_DIR/THIRD_PARTY_NOTICES.md"

mkdir -p "$ARTIFACTS_DIR"
ZIP_PATH="$ARTIFACTS_DIR/${PRODUCT}.zip"
rm -f "$ZIP_PATH"
ditto -c -k --sequesterRsrc --keepParent "$STAGE_DIR" "$ZIP_PATH"

HASH="$(shasum -a 256 "$ZIP_PATH" | awk '{print $1}')"
printf "%s  %s\n" "$HASH" "$(basename "$ZIP_PATH")" > "${ZIP_PATH}.sha256"

"$PY" - "$ARTIFACTS_DIR/${PRODUCT}.build-info.json" "$VERSION" "$ARCH_LABEL" "$HASH" <<'PYEOF'
import json, sys, time
out_path, version, arch, sha = sys.argv[1:5]
info = {
    "brand": "Continuum",
    "app": "Continuum.app",
    "engine": "PhoneVision Lab",
    "version": version,
    "platform": f"macos-{arch}",
    "bundle_type": "self-contained-desktop-wkwebview",
    "requires_python3_on_first_run": False,
    "built_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "sha256": sha,
    "smoke_tested": True,
    "notes": "Native self-contained macOS .app standalone desktop bundle using WKWebView via pywebview.",
}
with open(out_path, "w", encoding="utf-8") as fh:
    json.dump(info, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
PYEOF

echo "== macOS native build complete =="
echo "  ZIP     : $ZIP_PATH"
echo "  SHA-256 : $HASH"

if [ "$KEEP_VENV" -eq 0 ]; then
    rm -rf "$BUILD_VENV"
fi
