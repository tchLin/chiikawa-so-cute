import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { messages, normalizeLanguage, translate } from '../src/i18n.js';
test('all UI translations and placeholders are present in both Chinese scripts', async () => {
  const keys = Object.keys(messages.en).sort();
  for (const language of ['zh-Hant', 'zh-Hans']) {
    assert.deepEqual(Object.keys(messages[language]).sort(), keys);
    for (const key of keys) {
      assert.ok(messages[language][key].length);
      assert.deepEqual(messages[language][key].match(/\{\w+\}/g), messages.en[key].match(/\{\w+\}/g));
    }
  }
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-i18n(?:-label|-tooltip)?="([^"]+)"/g)) assert.ok(messages.en[key], key);
  assert.equal(translate('zh-TW', 'selected', { name: '小八貓' }), '已選擇小八貓。');
  assert.equal(translate('zh-CN', 'selected', { name: '小八猫' }), '已选择小八猫。');
});
test('browser language detection distinguishes Chinese scripts and falls back to English', () => {
  for (const locale of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-US']) assert.equal(normalizeLanguage(locale), 'zh-Hant');
  for (const locale of ['zh-CN', 'zh-SG', 'zh-Hans', 'zh']) assert.equal(normalizeLanguage(locale), 'zh-Hans');
  for (const locale of ['en-US', 'ja', 'fr', '']) assert.equal(normalizeLanguage(locale), 'en');
});
