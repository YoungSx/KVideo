import assert from 'node:assert/strict';
import { test } from 'node:test';

import { prepareLocale, setActiveLocale, t } from '../lib/i18n';
import { EN_MESSAGES, JA_MESSAGES } from '../lib/i18n/messages';
import { applyRule, buildRules } from '../lib/i18n/patterns';

function withLocale<T>(locale: 'zh-CN' | 'zh-TW' | 'en' | 'ja', fn: () => T): T {
  setActiveLocale(locale);
  try {
    return fn();
  } finally {
    setActiveLocale('zh-CN');
  }
}

test('english resolves known strings and keeps unknown ones', () => {
  withLocale('en', () => {
    assert.equal(t('取消'), 'Cancel');
    assert.equal(t('搜索'), 'Search');
    assert.equal(t('这不是目录里的字符串'), '这不是目录里的字符串');
  });
});

test('japanese resolves known strings', () => {
  withLocale('ja', () => {
    assert.equal(t('取消'), 'キャンセル');
    assert.equal(t('搜索'), '検索');
  });
});

test('placeholders are substituted and unknown slots are preserved', () => {
  withLocale('en', () => {
    assert.equal(t('共 {effectiveChannels.length} 个频道', { 'effectiveChannels.length': 5 }), '5 channels in total');
    assert.equal(t('共 {missing} 个频道'), '共 {missing} 个频道');
  });
});

test('zh-CN only substitutes params', () => {
  assert.equal(t('第 {i} 项', { i: 3 }), '第 3 项');
});

test('zh-TW converts simplified source', async () => {
  await prepareLocale('zh-TW');
  withLocale('zh-TW', () => {
    assert.equal(t('设置'), '設置');
  });
});

test('catalogs stay in sync', () => {
  assert.deepEqual(Object.keys(EN_MESSAGES).sort(), Object.keys(JA_MESSAGES).sort());
  for (const [key, value] of Object.entries(EN_MESSAGES)) {
    assert.ok(value.trim(), `empty en value for ${key}`);
    assert.ok(JA_MESSAGES[key].trim(), `empty ja value for ${key}`);
  }
});

test('templated strings match rendered text', () => {
  const enRules = buildRules(EN_MESSAGES);
  const match = (text: string) => {
    for (const rule of enRules) {
      const found = rule.regex.exec(text);
      if (found) return applyRule(rule, found.slice(1));
    }
    return null;
  };

  assert.equal(match('第 3 集'), 'Episode 3');
  assert.equal(match('3天前'), '3 days ago');
  assert.equal(match('共 5 个频道'), '5 channels in total');
  assert.equal(match('12 个视频'), '12 videos');
  assert.equal(match('3 个结果'), '3 results');
  assert.equal(match('共 12 个视频'), '12 videos in total');
  assert.equal(match('非凡 视频源，3 个视频'), '非凡 source, 3 videos');
  assert.equal(match('动作 类型，3 个视频，已选中'), '动作, 3 videos, selected');
  assert.equal(match('非凡 - 2 个源'), '非凡 - 2 sources');
});

test('normalizeLocale rejects unknown values', async () => {
  const { normalizeLocale } = await import('../lib/store/settings-store');
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('ja'), 'ja');
  assert.equal(normalizeLocale('fr'), 'zh-CN');
  assert.equal(normalizeLocale(undefined), 'zh-CN');
});
