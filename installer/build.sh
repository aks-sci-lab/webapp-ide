#!/usr/bin/env bash
# 웹앱제작기 윈도우 설치 파일 만들기 (리눅스에서): makensis, python3+Pillow, iconv, curl 필요
# 사용: installer/build.sh [출력폴더]   →  웹앱제작기-설치-<버전>.exe
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/dist-installer}"
NODE_VERSION="${NODE_VERSION:-v26.14.0}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
VERSION="$(node -p "require('$ROOT/package.json').version")"
STAMP="$(date +%Y%m%d)"
mkdir -p "$OUT"

# 1) 윈도우용 Node (공식 zip, SHA256 확인)
CACHE="${NODE_CACHE:-$HOME/.cache/webapp-ide-installer}"
mkdir -p "$CACHE"
ZIP="node-$NODE_VERSION-win-x64.zip"
[ -f "$CACHE/$ZIP" ] || curl -sSfL -o "$CACHE/$ZIP" "https://nodejs.org/dist/$NODE_VERSION/$ZIP"
curl -sSfL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $ZIP\$" | (cd "$CACHE" && sha256sum -c -)
STAGE="$WORK/stage"
mkdir -p "$STAGE"
(cd "$WORK" && unzip -q "$CACHE/$ZIP" && mv "node-$NODE_VERSION-win-x64" "$STAGE/node")
rm -rf "$STAGE/node/include" "$STAGE/node/CHANGELOG.md" "$STAGE/node/README.md"

# 2) 제작기 파일 (git 에 있는 것만, 시험·배포 설정 빼고) + 실행에 필요한 node_modules
git -C "$ROOT" archive HEAD server.js package.json package-lock.json README.md lib public scripts | tar -x -C "$STAGE"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
rm -f "$STAGE/package-lock.json"

# 3) 실행·끄기 스크립트 (VBScript 는 한글을 위해 UTF-16), 아이콘
iconv -f UTF-8 -t UTF-16 "$ROOT/installer/launcher.vbs" > "$STAGE/웹앱제작기 실행.vbs"
cp "$ROOT/웹앱제작기 종료.vbs" "$STAGE/웹앱제작기 종료.vbs"
python3 "$ROOT/installer/make-icon.py" "$STAGE/app.ico"
rm -f "$STAGE/app.png"

# 4) 설치 파일
OUTFILE="$OUT/웹앱제작기-설치-$VERSION-$STAMP.exe"
LANG=C.UTF-8 LC_ALL=C.UTF-8 makensis -V2 -INPUTCHARSET UTF8 \
  -DSTAGE="$STAGE" -DVERSION="$VERSION ($STAMP)" -DVIVERSION="$VERSION.0" -DOUTFILE="$OUTFILE" \
  "$ROOT/installer/webapp-ide.nsi"
echo "$OUTFILE"
