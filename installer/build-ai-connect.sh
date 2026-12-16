#!/usr/bin/env bash
# 💻 "AI 연결" 윈도우 설치 파일 만들기 (리눅스에서): makensis, python3+Pillow, iconv, curl, unzip, node 필요
# 제작기 폴더에서 npm install(또는 npm ci)을 먼저 해 두세요 (파일 하나로 묶을 때 esbuild 를 씀)
# 사용: installer/build-ai-connect.sh [출력폴더]   →  WebappIDE-ai-connect.exe (이름은 늘 같음 — 웹 버전이 같은 주소로 받게)
# 들어가는 것: 윈도우용 Node(npm 포함) + webapp-ide-ai-connect.mjs(scripts/ai-bridge.js 를 묶은 것) + 켜기·끄기 스크립트 + 아이콘
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/dist-installer}"
NODE_VERSION="${NODE_VERSION:-v26.14.0}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
VERSION="$(node -p "require('$ROOT/package.json').version")"
TAG="${RELEASE_TAG:-v$VERSION-$(TZ=Asia/Seoul date +%Y%m%d-%H%M)}"
mkdir -p "$OUT"
# makensis 는 .nsi 가 있는 폴더(installer/)로 옮겨 가서 돌므로, 출력 폴더를 상대 경로(out)로 주면
# "Can't open output file" 로 멈춥니다 → 처음부터 전체 경로로 바꿔 둡니다
OUT="$(cd "$OUT" && pwd)"

# 1) 윈도우용 Node (공식 zip, SHA256 확인) — build.sh 와 같은 판
CACHE="${NODE_CACHE:-$HOME/.cache/webapp-ide-installer}"
mkdir -p "$CACHE"
ZIP="node-$NODE_VERSION-win-x64.zip"
[ -f "$CACHE/$ZIP" ] || curl -sSfL -o "$CACHE/$ZIP" "https://nodejs.org/dist/$NODE_VERSION/$ZIP"
curl -sSfL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $ZIP\$" | (cd "$CACHE" && sha256sum -c -)
STAGE="$WORK/stage"
mkdir -p "$STAGE"
(cd "$WORK" && unzip -q "$CACHE/$ZIP" && mv "node-$NODE_VERSION-win-x64" "$STAGE/node")
rm -rf "$STAGE/node/include" "$STAGE/node/CHANGELOG.md" "$STAGE/node/README.md"

# 2) 연결 다리 파일 하나 (node 기본 모듈만 씀 — node_modules 없음)
node "$ROOT/scripts/build-ai-connect.js" "$STAGE/webapp-ide-ai-connect.mjs" >/dev/null
TAG="$TAG" COMMIT="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo '')" \
  node -e 'const e = process.env; require("fs").writeFileSync(process.argv[1], JSON.stringify({ app: "webapp-ide-ai-connect", tag: e.TAG, commit: e.COMMIT, builtAt: new Date().toISOString() }, null, 2) + "\n")' "$STAGE/build-info.json"

# 3) 켜기·끄기 스크립트 (VBScript 는 한글을 위해 UTF-16), 아이콘
iconv -f UTF-8 -t UTF-16 "$ROOT/installer/ai-connect-launcher.vbs" > "$STAGE/AI 연결 켜기.vbs"
iconv -f UTF-8 -t UTF-16 "$ROOT/installer/ai-connect-stop.vbs" > "$STAGE/AI 연결 끄기.vbs"
python3 "$ROOT/installer/make-icon.py" "$STAGE/ai-connect.ico" ai
rm -f "$STAGE/ai-connect.png"

# 4) 설치 파일
OUTFILE="$OUT/WebappIDE-ai-connect.exe"
LANG=C.UTF-8 LC_ALL=C.UTF-8 makensis -V2 -INPUTCHARSET UTF8 \
  -DSTAGE="$STAGE" -DVERSION="$TAG" -DVIVERSION="$VERSION.0" -DOUTFILE="$OUTFILE" \
  "$ROOT/installer/ai-connect.nsi"
echo "$OUTFILE"
