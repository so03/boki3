# CLAUDE.md

簿記3級の学習アプリ（Vite + React + TypeScript、pnpm）。応答・コミットメッセージ・PR は日本語で書く。

- 開発の進め方は [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) に従う。特に:
  - PR はレビュー用エージェントがレビューし、指摘を修正してからマージする
  - 教科書・問題・解説などの学習コンテンツは、公開前にレビュー用エージェントが正確さ・分かりやすさを推敲・レビューする
- マージ前に `pnpm lint && pnpm test && pnpm build` を通す（PR に CI はない）
- この git リポジトリは SHA-256 形式。新規 `git init` したものは push できないので clone して作業する
- 出題範囲は2026年度（2027年3月までの試験）。2027年4月以降の改定内容を混ぜない
