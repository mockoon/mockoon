#!/usr/bin/env bash
set -euo pipefail

export SHELL="${SHELL:-/bin/bash}"

usage() {
  cat <<'EOF'
Usage: run-ci.sh [target] [wdio args...]

Targets:
  all             Run lint, format, libs, serverless, cli, and all Linux desktop tests (default)
  lint            Run ESLint and Prettier checks
  libs            Build and test @mockoon/commons and @mockoon/commons-server
  serverless      Build libs & @mockoon/serverless and run serverless tests
  cli             Build libs & @mockoon/cli and run CLI tests
  desktop         Build, package Linux desktop app, and run WebdriverIO tests (accepts extra wdio args, e.g. --spec "basic-calls.spec.ts" or --shard=1/4)
  desktop-smoke   Build, package Linux desktop app, and run basic-calls.spec.ts
  help            Show this help message
EOF
}

TARGET="${1:-all}"
if [ "$#" -gt 0 ]; then
  shift
fi

case "$TARGET" in
  help|-h|--help)
    usage
    exit 0
    ;;
  all|lint|libs|serverless|cli|desktop|desktop-smoke)
    ;;
  *)
    echo "Unknown target: $TARGET" >&2
    usage >&2
    exit 1
    ;;
esac

if [ -f /src/package.json ]; then
  echo "==> Copying repository from /src to /workspace..."
  find /workspace -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  tar -C /src \
    --exclude='./.git' \
    --exclude='./node_modules' \
    --exclude='./packages/*/node_modules' \
    --exclude='./packages/*/dist' \
    --exclude='./packages/app/.angular' \
    --exclude='./packages/app/packages' \
    --exclude='./packages/app/tmp*' \
    --exclude='./packages/cli/oclif.manifest.json' \
    --exclude='./packages/*/tsconfig.tsbuildinfo' \
    -cf - . | tar -C /workspace -xf -
elif [ ! -f /workspace/package.json ]; then
  echo "Error: Repository not found. Mount the monorepo root to /src (e.g. -v \"\$PWD:/src:ro\")." >&2
  exit 1
fi

cd /workspace

if [ "${SKIP_INSTALL:-0}" != "1" ]; then
  echo "==> Installing dependencies (npm ci)..."
  npm ci
fi

run_lint() {
  echo "==> Running lint and format checks..."
  npm run lint
  npm run format
}

run_libs() {
  echo "==> Building and testing libraries..."
  npm run build:libs
  npm run test:libs
}

run_serverless() {
  echo "==> Building and testing serverless..."
  npm run build:libs
  npm run build:serverless
  npm run test:serverless
}

run_cli() {
  echo "==> Building and testing CLI..."
  npm run build:libs
  npm run build:cli
  npm run test:cli
}

XVFB_PID=""

cleanup_xvfb() {
  if [ -n "${XVFB_PID:-}" ]; then
    kill "$XVFB_PID" 2>/dev/null || true
  fi
}

run_desktop_tests() {
  echo "==> Running Linux desktop tests under Xvfb..."
  export DISPLAY=':99.0'
  rm -f /tmp/.X99-lock
  Xvfb :99 -screen 0 1024x768x24 -ac > /dev/null 2>&1 &
  XVFB_PID=$!
  trap cleanup_xvfb EXIT

  local i=0
  while [ ! -S /tmp/.X11-unix/X99 ] && [ "$i" -lt 20 ]; do
    sleep 0.25
    i=$((i + 1))
  done

  if [ "$#" -gt 0 ]; then
    dbus-run-session -- npm run test:desktop:linux -- -- "$@"
  else
    dbus-run-session -- npm run test:desktop:linux
  fi
}

run_desktop() {
  echo "==> Building and packaging Linux desktop app..."
  npm run build:libs
  npm run build:desktop:ci
  npm run package:desktop:test:linux
  run_desktop_tests "$@"
}

case "$TARGET" in
  lint)
    run_lint
    ;;
  libs)
    run_libs
    ;;
  serverless)
    run_serverless
    ;;
  cli)
    run_cli
    ;;
  desktop)
    run_desktop "$@"
    ;;
  desktop-smoke)
    run_desktop --spec "basic-calls.spec.ts"
    ;;
  all)
    run_lint
    echo "==> Building and testing libraries..."
    npm run build:libs
    npm run test:libs
    echo "==> Building and testing serverless..."
    npm run build:serverless
    npm run test:serverless
    echo "==> Building and testing CLI..."
    npm run build:cli
    npm run test:cli
    echo "==> Building and packaging Linux desktop app..."
    npm run build:desktop:ci
    npm run package:desktop:test:linux
    run_desktop_tests "$@"
    ;;
esac
