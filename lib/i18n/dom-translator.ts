/**
 * DOM-level locale translator.
 *
 * The app renders Chinese source strings. This module swaps known strings in
 * text nodes and user-facing attributes for the active locale: zh-TW through
 * opencc, en/ja through the catalogs. Unknown text (titles, source names,
 * user content) is never touched, because only catalog keys match.
 *
 * Originals are cached so switching back to zh-CN restores the DOM exactly.
 */

import { EN_MESSAGES, JA_MESSAGES, type MessageCatalog } from './messages';
import { getActiveLocale, t } from './index';
import { applyRule, buildRules, type Rule } from './patterns';

const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'];
const ATTRIBUTE_SELECTOR = ATTRIBUTES.map((name) => `[${name}]`).join(',');
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CODE', 'PRE']);

interface TextState {
  source: string;
  translated: string;
}

const textState = new WeakMap<Text, TextState>();
const attrState = new WeakMap<Element, Record<string, TextState>>();

function catalogFor(locale: string): MessageCatalog | null {
  if (locale === 'en') return EN_MESSAGES;
  if (locale === 'ja') return JA_MESSAGES;
  return null;
}

const ruleCache = new Map<string, Rule[]>();

function rulesFor(locale: string): Rule[] {
  let rules = ruleCache.get(locale);
  if (!rules) {
    const catalog = catalogFor(locale);
    rules = catalog ? buildRules(catalog) : [];
    ruleCache.set(locale, rules);
  }
  return rules;
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CN_DATE = /^(\d{1,2})月(\d{1,2})日$/;

function translateFixed(core: string, locale: string): string | null {
  if (locale !== 'en') return null;
  const match = CN_DATE.exec(core);
  if (!match) return null;
  return `${EN_MONTHS[Number(match[1]) - 1]} ${Number(match[2])}`;
}

function translateCore(core: string): string {
  const locale = getActiveLocale();
  if (!core) return core;

  const localized = t(core);
  if (localized !== core) return localized;

  const fixed = translateFixed(core, locale);
  if (fixed) return fixed;

  if (locale === 'en' || locale === 'ja') {
    for (const rule of rulesFor(locale)) {
      const match = rule.regex.exec(core);
      if (!match) continue;
      return applyRule(rule, match.slice(1));
    }
  }

  return core;
}

function translateTextNode(node: Text): void {
  if (textState.get(node)?.translated === node.data) return;

  const raw = node.data;
  const core = raw.trim();
  if (!core) return;

  const next = translateCore(core);
  if (next === core) {
    textState.delete(node);
    return;
  }

  const translated = raw.replace(core, next);
  textState.set(node, { source: raw, translated });
  node.data = translated;
}

function translateAttributes(element: Element): void {
  let state = attrState.get(element);
  if (!state) {
    state = {};
    attrState.set(element, state);
  }

  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (!value) continue;
    if (state[name]?.translated === value) continue;

    const next = translateCore(value);
    if (next === value) continue;

    state[name] = { source: value, translated: next };
    element.setAttribute(name, next);
  }
}

function shouldSkip(element: Element | null): boolean {
  if (!element) return true;
  if (SKIP_TAGS.has(element.tagName)) return true;
  return element.closest('[data-i18n-skip]') !== null;
}

function translateTree(root: Node): void {
  if (root instanceof Text) {
    const parent = root.parentElement;
    if (!shouldSkip(parent)) translateTextNode(root);
    return;
  }

  if (!(root instanceof Element) && !(root instanceof DocumentFragment)) return;

  if (root instanceof Element) translateAttributes(root);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!shouldSkip(node.parentElement)) translateTextNode(node as Text);
  }

  const elements = root.querySelectorAll(ATTRIBUTE_SELECTOR);
  for (const element of elements) translateAttributes(element);
}

function restoreAttributes(element: Element): void {
  const state = attrState.get(element);
  if (!state) return;
  for (const name of Object.keys(state)) element.setAttribute(name, state[name].source);
}

function restoreTree(root: Node): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const state = textState.get(node as Text);
    if (state) (node as Text).data = state.source;
  }

  if (root instanceof Element) {
    restoreAttributes(root);
    for (const element of root.querySelectorAll(ATTRIBUTE_SELECTOR)) restoreAttributes(element);
  }
}

const originalTitle = typeof document !== 'undefined' ? document.title : '';

export function applyLocaleToDocument(locale: 'zh-CN' | 'zh-TW' | 'en' | 'ja'): () => void {
  if (typeof document === 'undefined' || !document.body) return () => {};

  document.documentElement.lang = locale;

  if (locale === 'zh-CN') {
    restoreTree(document.body);
    if (originalTitle) document.title = originalTitle;
    return () => {};
  }

  translateTree(document.body);

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData' && record.target instanceof Text) {
        translateTextNode(record.target);
      } else if (record.type === 'childList') {
        for (const added of record.addedNodes) translateTree(added);
      } else if (record.type === 'attributes' && record.target instanceof Element) {
        translateAttributes(record.target);
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRIBUTES,
  });

  const applyTitle = () => {
    if (!originalTitle) return;
    const next = translateCore(originalTitle);
    if (document.title !== next) document.title = next;
  };
  applyTitle();

  const titleObserver = new MutationObserver(applyTitle);
  titleObserver.observe(document.head, { childList: true, subtree: true, characterData: true });

  return () => {
    observer.disconnect();
    titleObserver.disconnect();
    restoreTree(document.body);
    if (originalTitle) document.title = originalTitle;
  };
}
