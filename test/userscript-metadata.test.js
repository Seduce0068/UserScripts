'use strict';

// 全ユーザースクリプトのメタデータブロックを検証する。
// 外部依存なし。実行: node --test test/

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const REPO_ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', '.serena', '_site']);
const SCRIPT_EXT = '.user.js';

const REQUIRED_KEYS = ['name', 'version', 'grant'];

function collectUserscripts(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectUserscripts(full, found);
    } else if (entry.isFile() && entry.name.endsWith(SCRIPT_EXT)) {
      found.push(full);
    }
  }
  return found;
}

function relative(file) {
  return path.relative(REPO_ROOT, file).split(path.sep).join('/');
}

// `// @key value` 形式の行だけを拾い、キーごとに値を配列で返す。
// label は失敗メッセージ用（未指定なら空）。
// ブロックはコメント行の連続として読み、本文中の同名文字列を誤検出しない。
function parseMetadata(source, label = '') {
  const prefix = label ? `${label}: ` : '';
  const lines = source.split(/\r?\n/);
  const openLine = lines.findIndex((line) => line.trim() === '// ==UserScript==');
  assert.notEqual(openLine, -1, `${prefix}==UserScript== が見つからない`);

  const meta = new Map();
  let closeLine = -1;

  for (let i = openLine + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === '// ==/UserScript==') {
      closeLine = i;
      break;
    }
    // コメント行が途切れた時点で閉じ忘れとみなす。
    if (!line.startsWith('//')) break;
    const matched = line.match(/^\/\/\s*@([A-Za-z][\w:-]*)\s*(.*)$/);
    if (!matched) continue;
    const key = matched[1];
    const value = matched[2].trim();
    if (!meta.has(key)) meta.set(key, []);
    meta.get(key).push(value);
  }

  assert.notEqual(closeLine, -1, `${prefix}==/UserScript== が閉じられていない`);
  const header = lines.slice(openLine, closeLine + 1).join('\n');

  return { meta, header };
}

const scripts = collectUserscripts(REPO_ROOT);
const parsed = scripts.map((file) => {
  const source = fs.readFileSync(file, 'utf8');
  return { file, rel: relative(file), source };
});

test('ユーザースクリプトの検出件数が 0 ではない', () => {
  assert.ok(scripts.length > 0, '.user.js が 1 件も見つからない');
  assert.ok(
    scripts.some((file) => path.dirname(file) !== REPO_ROOT),
    'サブディレクトリを走査できていない',
  );
});

test('メタデータブロックが正しく開閉されている', () => {
  for (const { rel, source } of parsed) {
    const firstLine = source.split(/\r?\n/, 1)[0].trim();
    assert.equal(firstLine, '// ==UserScript==', `${rel}: 1 行目がブロック開始でない`);
    assert.doesNotThrow(() => parseMetadata(source, rel), `${rel}: ブロックが閉じていない`);
  }
});

test('検証ロジックが壊れたメタデータを拒否する', () => {
  assert.throws(
    () => parseMetadata('// ==UserScript==\n// @name broken\n', 'broken'),
    /閉じられていない/,
    '閉じタグ欠落を検出できていない',
  );
  assert.throws(
    () => parseMetadata('// @name broken\n// ==/UserScript==\n', 'broken'),
    /見つからない/,
    '開始タグ欠落を検出できていない',
  );
  assert.throws(
    () => parseMetadata('// ==UserScript==\nalert(1);\n// ==/UserScript==\n', 'broken'),
    /閉じられていない/,
    '途中にコードが混ざったブロックを検出できていない',
  );

  const { meta } = parseMetadata(
    ['// ==UserScript==', '// @name sample', '// ==/UserScript==', ''].join('\n'),
    'sample',
  );
  assert.equal(meta.get('name')[0], 'sample', 'キー値を読み取れていない');
  assert.ok(!meta.has('version'), '未定義キーを検出できていない');
});

test('必須キー (@name / @version / @grant) が存在し空でない', () => {
  for (const { rel, source } of parsed) {
    const { meta } = parseMetadata(source);
    for (const key of REQUIRED_KEYS) {
      assert.ok(meta.has(key), `${rel}: @${key} がない`);
      assert.ok(
        meta.get(key).every((value) => value.length > 0),
        `${rel}: @${key} が空`,
      );
    }
  }
});

test('@match または @include が 1 件以上ある', () => {
  for (const { rel, source } of parsed) {
    const { meta } = parseMetadata(source);
    const matches = meta.get('match') || [];
    const includes = meta.get('include') || [];
    assert.ok(
      matches.length + includes.length > 0,
      `${rel}: @match / @include がない`,
    );
    for (const target of matches) {
      // `http*://` は http/https をまとめるユーザースクリプト管理側の慣用表記。
      assert.match(
        target,
        /^(https?|ftps?|file|\*|http\*):\/\//,
        `${rel}: 不正な @match パターン "${target}"`,
      );
      assert.ok(!/\s/.test(target), `${rel}: @match に空白 "${target}"`);
    }
    // @include は `*` などの旧来表記を許容し、空値だけを弾く。
    for (const target of includes) {
      assert.ok(!/^\s*$/.test(target), `${rel}: 空の @include`);
    }
  }
});

test('@version が数字と区切り文字のみで構成される', () => {
  for (const { rel, source } of parsed) {
    const { meta } = parseMetadata(source);
    for (const version of meta.get('version')) {
      assert.match(
        version,
        /^\d{1,4}([.-]\d{1,4}){0,6}$/,
        `${rel}: 不正な @version "${version}"`,
      );
    }
  }
});

test('@grant が none / unsafeWindow / GM_* / GM.* のいずれか', () => {
  for (const { rel, source } of parsed) {
    const { meta } = parseMetadata(source);
    for (const grant of meta.get('grant')) {
      assert.match(
        grant,
        /^(none|unsafeWindow|GM_?[A-Za-z]+|GM\.[A-Za-z]+)$/,
        `${rel}: 不正な @grant "${grant}"`,
      );
    }
  }
});

test('@name が重複していない', () => {
  const seen = new Map();
  for (const { file, rel, source } of parsed) {
    // dist.user.js はビルド生成物で本体と同名になるため除外する。
    if (path.basename(file) === 'dist.user.js') continue;
    const { meta } = parseMetadata(source);
    const name = meta.get('name')[0];
    assert.ok(!seen.has(name), `${rel}: @name "${name}" が ${seen.get(name)} と重複`);
    seen.set(name, rel);
  }
});
