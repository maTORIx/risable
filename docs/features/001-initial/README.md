# 001 Initial Feature Discovery

このディレクトリは、Ollama上で動く「階層型エージェントチーム」の初期構想を、実装可能な仕様に落とすための質問集です。

## 目的

- ユーザー目的から常にタスク分解できるエージェント群を定義する
- 上下関係を持つエージェント組織を設計する
- エージェントを監視する監督エージェントを設計する
- 自己改善（自分のコード変更を含む）を安全に実現する

## 参考にした `opencode` の要点

以下のパターンを参考にする:

- Primary Agent / Subagent の明確な役割分離
- `task` ツールで子セッションを作る委譲モデル（`parentID` を持つ）
- `permission` と `question` を分離した、人間承認を含む制御フロー
- Plan（探索/設計）と Build（実装）の分離

## 使い方

1. `01` から順に回答する
2. 未定は `TBD` と書く
3. 重要度が高い問いに `P0/P1/P2` をつける
4. 回答後、`06-roadmap-and-open-choices.md` で初期実装スコープを確定する
5. 実装時は `07-implementation-task-breakdown.md` をIssue分割の基準として使う

## ドキュメント一覧

- `01-product-scope-questions.md`
- `02-agent-org-questions.md`
- `03-runtime-tools-ollama-questions.md`
- `04-safety-governance-questions.md`
- `05-self-improvement-questions.md`
- `06-roadmap-and-open-choices.md`
- `07-implementation-task-breakdown.md`
