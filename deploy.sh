#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="flowstate-project-guide"
GITHUB_USER="alizahir23"
ROOT="$(cd "$(dirname "$0")" && pwd)"

cd "$ROOT"
node scripts/build.mjs

if ! gh auth status -h github.com >/dev/null 2>&1; then
  echo "Run: gh auth login -h github.com"
  exit 1
fi

if [[ ! -d .git ]] || ! git rev-parse --git-dir >/dev/null 2>&1; then
  rm -rf .git
  git init -b main --template=""
fi

git add -A
git diff --cached --quiet || git commit -m "Update Flowstate interview guide site"

if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
else
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
fi

gh api "repos/${GITHUB_USER}/${REPO_NAME}/pages" -X POST -f build_type=workflow 2>/dev/null || \
  gh api "repos/${GITHUB_USER}/${REPO_NAME}/pages" -X PUT -f build_type=workflow 2>/dev/null || true

echo ""
echo "Site: https://${GITHUB_USER}.github.io/${REPO_NAME}/"
