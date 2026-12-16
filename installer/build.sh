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
# 🆕 새 판(업데이트)용 판 정보 (lib/updater.js): 릴리스 흐름이 RELEASE_TAG(v0.1.0-20261216-0930 모양)와 UPDATE_CHANNEL(training 연수용 | dist 배포용)을 준다.
# 갈래 없이 직접 만든 설치 파일은 새 판을 찾지 않는다 (UPDATE_CHANNEL=training 처럼 직접 줄 수는 있음)
TAG="${RELEASE_TAG:-v$VERSION-$(TZ=Asia/Seoul date +%Y%m%d-%H%M)}"
CHANNEL="${UPDATE_CHANNEL:-}"
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-[0-9]{8}-[0-9]{4}$ ]] || { echo "판 이름 모양이 틀렸어요: $TAG (v0.1.0-20261216-0930 모양)" >&2; exit 2; }
case "$CHANNEL" in ""|training|dist) ;; *) echo "UPDATE_CHANNEL 은 training 또는 dist 여야 해요: $CHANNEL" >&2; exit 2 ;; esac
mkdir -p "$OUT"
# makensis 는 .nsi 가 있는 폴더(installer/)로 옮겨 가서 돌므로, 출력 폴더를 상대 경로(out)로 주면
# "Can't open output file" 로 멈춥니다 → 처음부터 전체 경로로 바꿔 둡니다
OUT="$(cd "$OUT" && pwd)"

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

# 판 정보: 이 판의 이름·갈래·커밋 (제작기가 새 판을 찾을 때 씀. 받은 사람 컴퓨터의 다른 정보는 들어 있지 않음)
TAG="$TAG" CHANNEL="$CHANNEL" COMMIT="$(git -C "$ROOT" rev-parse HEAD)" COMMIT_DATE="$(git -C "$ROOT" log -1 --format=%cI HEAD)" \
  node -e 'const e = process.env; require("fs").writeFileSync(process.argv[1], JSON.stringify({ tag: e.TAG, channel: e.CHANNEL, commit: e.COMMIT, commitDate: e.COMMIT_DATE, builtAt: new Date().toISOString() }, null, 2) + "\n")' "$STAGE/build-info.json"

# 3) 실행·끄기 스크립트 (VBScript 는 한글을 위해 UTF-16), 아이콘
iconv -f UTF-8 -t UTF-16 "$ROOT/installer/launcher.vbs" > "$STAGE/웹앱제작기 실행.vbs"
cp "$ROOT/웹앱제작기 종료.vbs" "$STAGE/웹앱제작기 종료.vbs"
python3 "$ROOT/installer/make-icon.py" "$STAGE/app.ico"
rm -f "$STAGE/app.png"

# 4) 설치 파일
OUTFILE="$OUT/웹앱제작기-설치-$VERSION-$STAMP.exe"
LANG=C.UTF-8 LC_ALL=C.UTF-8 makensis -V2 -INPUTCHARSET UTF8 \
  -DSTAGE="$STAGE" -DVERSION="$TAG" -DVIVERSION="$VERSION.0" -DOUTFILE="$OUTFILE" \
  "$ROOT/installer/webapp-ide.nsi"
echo "$OUTFILE"
