#!/bin/sh
# Build the workbook, the Word book and the page, then check them. Stops at the first failure.
# Run from anywhere:  sh outputs/gtm-book/build/make_all.sh
set -e
cd "$(dirname "$0")/.."
PY=.venv/bin/python
for step in build.build_xlsx build.export_values build.charts build.build_docx build.build_html build.check_consistency; do
    echo "== $step"
    $PY -m "$step"
done
echo "== pytest"
$PY -m pytest -q
