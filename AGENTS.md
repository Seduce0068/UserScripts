---
type: Playbook
title: "UserScripts fork 運用ルール"
description: "フォーク運用・履歴サニタイズ・リモート構成のプロジェクト固有ルール。"
tags:
  - playbook
  - git
  - fork
generated:
  by: dsh-agent
  at: "2026-12-11T13:55:00+09:00"
status: "approved"
---

## グローバル設定との関係

- 共通規約はグローバル `~/.agents/AGENTS.md` を継承する。
- 本ファイルは本リポジトリ固有の差分だけを記述する。
- 本ファイルとグローバルが矛盾する場合は、本ファイルを優先する。

## リモート構成

- 追跡先は `origin`（`https://github.com/Seduce0068/UserScripts.git`）のみとする。
- 本 fork は履歴を全面書き換え済みで、フォーク元 `hoothin/UserScripts` とは
  共通祖先が存在しない。このため merge / rebase による追従はできない。

### upstream は登録しない

- `git remote add upstream https://github.com/hoothin/UserScripts.git` および
  `git fetch upstream` は行わない。
- 理由: 本家の履歴には削除済みの語（成人向けサイト名など）が残っており、
  fetch すると `refs/remotes/upstream/*` としてローカルに取り込まれ、
  `git log --all` や全履歴スキャンが誤検知する。
- 本家の更新を取り込みたい場合は、この clone に remote を足すのではなく、
  別ディレクトリに本家を clone して差分を確認し、必要な変更だけを手で適用する
  （または patch として当てる）。
- 例外: ユーザーが明示的に指示した場合のみ upstream を扱う。

## 履歴と秘密情報

- 履歴はサニタイズ済み。過去の bundle や旧 SHA からの復元・巻き戻しは行わない。
- コミット前に `betterleaks` を実行し、秘密情報と削除対象語が
  入っていないことを確認する。
- 履歴の書き換え（force push）が必要な場合は、実行前にユーザー確認を得る。

## 検証

- スクリプトのメタデータ検証は `node --test test/` で行う。
- 変更後のリモート確認は `git remote -v` と `git log --oneline -1` で行う。
