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
for test in controls workflows overview recheck; do
  for size in regular compact; do
    folder="$tmp/$test-$size"
    mkdir "$folder"
    cat tests/interaction.js "tests/$test.js" > "$folder/qa.js"
    compact=0
    if [[ "$size" == compact ]]; then compact=1; fi
    BOARD_TEST_READER="$PWD/tests/reader-fixture.py" BOARD_TEST_COMPACT="$compact" BOARD_DIR="$folder" "$tmp/Test.app/Contents/MacOS/Boardform" | tee "$folder/log"
    grep -q "$test passed" "$folder/log"
    if [[ "$test" == workflows ]]; then
      for ext in json svg pdf png; do test -s "$folder/Export check.$ext"; done
      sips -g pixelWidth -g pixelHeight "$folder/Export check.png" > "$folder/dimensions"
      grep -q "pixelWidth: 4800" "$folder/dimensions"
      grep -q "pixelHeight: 2400" "$folder/dimensions"
    fi
  done
done
