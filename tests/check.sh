#!/bin/zsh
set -eu
set -o pipefail
cd "${0:A:h}/.."
tmp=$(mktemp -d "$PWD/.boardform-test.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/test"
cp tests/smoke.js "$tmp/test/qa.js"
QA=1 ./build.sh "$tmp/Test.app"
BOARD_TEST_READER="$PWD/tests/reader-fixture.py" BOARD_DIR="$tmp/test" python3 tests/mcp.py "$tmp/Test.app/Contents/MacOS/Boardform" | tee "$tmp/log"
grep -q "Checks passed" "$tmp/log"
test -s "$tmp/test/Product launch.pdf"
test -s "$tmp/test/Test scan.svg"
test -s "$tmp/test/Release handoff.pdf"
test -s "$tmp/test/Release handoff.json"
mkdir "$tmp/editor"
for test in editor reopen; do
  cp "tests/$test.js" "$tmp/editor/qa.js"
  BOARD_DIR="$tmp/editor" "$tmp/Test.app/Contents/MacOS/Boardform" | tee "$tmp/$test.log"
  grep -q "$test passed" "$tmp/$test.log"
done
test -s "$tmp/editor/Size check.pdf"
