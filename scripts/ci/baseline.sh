#!/usr/bin/env bash
# Run at repository root. Only committed files are tested.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export LOGS=${LOGS:-$(mktemp -d)}
mkdir -p "$LOGS"
LOGS=$(realpath "$LOGS")
export TZ=UTC CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
echo "Baseline logs: $LOGS"
exec > >(tee "$LOGS/runner.log") 2>&1
git rev-parse HEAD
node --version
npm --version
python3 --version
corepack --version
test "$(node -p 'process.versions.node')" = "$(cat .nvmrc)"
git archive HEAD > "$work/source.tar"
mkdir "$work/bin"
export PATH="$work/bin:$PATH"
corepack enable --install-directory "$work/bin" pnpm
export COREPACK_ENABLE_AUTO_PIN=0
failed=0
check() {
    local name=$1
    shift
    if "$@" > "$LOGS/$name.log" 2>&1; then
        echo "PASS $name"
    else
        echo "FAIL $name"
        tail -40 "$LOGS/$name.log"
        failed=1
    fi
}

for run in 1 2; do
    mkdir "$work/$run"
    cd "$work/$run"
    tar -xf "$work/source.tar"
    if [[ $run == 1 ]]; then
        python3 scripts/ci/check.py inventory > "$LOGS/inventory.json"
        check guards python3 scripts/ci/check.py self-test
        check metadata-readiness node --test scripts/ci/metadata-readiness.test.mjs
        check golden node --test scripts/ci/golden.mjs
        sha256sum i18n/*.{po,pot} > "$LOGS/catalogs-before.sha256"
        corepack prepare pnpm@10.32.1 --activate
        pnpm --version
        test "$(pnpm --version)" = 10.32.1
    fi
    sha256sum pnpm-lock.yaml > "$work/lock.sha256"
    if ! pnpm install --frozen-lockfile > "$LOGS/install-$run.log" 2>&1; then
        tail -40 "$LOGS/install-$run.log"
        exit 1
    fi
    sha256sum -c "$work/lock.sha256"
    if [[ $run == 1 ]]; then
        check lint pnpm lint --format json --output-file "$work/lint.json"
        check lint-budget python3 scripts/ci/check.py lint "$work/lint.json"
        head -1 "$LOGS/lint-budget.log"
        check packages pnpm run test:packages
        awk '/^# pass / {n += $3} END {print n, "workspace tests passed"}' "$LOGS/packages.log"
        check app pnpm test --watchAll=false --jestConfig scripts/ci/jest.cjs
        check discovery python3 scripts/ci/check.py jest "$LOGS/jest.json"
        tail -8 "$LOGS/app.log"
        tail -1 "$LOGS/discovery.log"
    fi
    # The supported build must leave the installed CLI extractor unchanged.
    extractor=node_modules/@dhis2/cli-app-scripts/src/lib/i18n/extract.js
    sha256sum "$extractor" > "$work/extractor.sha256"
    sha256sum i18n/*.{po,pot} > "$work/catalogs-before-build.sha256"
    check "build-$run" pnpm build
    sha256sum -c "$work/extractor.sha256"
    sha256sum -c "$work/catalogs-before-build.sha256"
    sha256sum i18n/*.{po,pot} > "$LOGS/catalogs-after-$run.sha256"
    archive="build/bundle/$(node -p 'const p=require("./package.json");p.name+"-"+p.version').zip"
    sha256sum "$archive" > "$LOGS/build-$run.sha256"
    cat "$LOGS/build-$run.sha256"
    python3 scripts/ci/check.py release "$archive" > "$LOGS/contents-$run.json"
done
diff -u "$LOGS/contents-1.json" "$LOGS/contents-2.json"
exit "$failed"
