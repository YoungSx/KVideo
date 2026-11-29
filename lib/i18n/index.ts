/**
 * I18n runtime — locale-aware UI text.
 *
 * Locale is a client-side display preference held in settingsStore.
 * - `zh-CN`: source strings render as-is (params substituted).
 * - `zh-TW`: params substituted, then Simplified→Traditional via opencc.
 * - `en` / `ja`: looked up in the generated catalog by source string.
 *
 * `t()` is the single entry point. The leading source string doubles as the
 * catalog key, so call sites stay readable and zh-CN needs no table.
 * Iterpolation slots use `{name}` and are resolved from `params`.
 */

import { EN_MESSAGES, JA_MESSAGES, type MessageCatalog } from './messages';
import type { LocaleOption } from '@/lib/store/settings-store';

export type MessageParams = Record<string, string | number>;

let activeLocale: LocaleOption = 'zh-CN';
let zhTwConverter: ((text: string) => string) | null = null;

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{([^{}]+)\}/g, (match, slot: string) => {
    const value = params[slot];
    return value === undefined || value === null ? match : String(value);
  });
}

/**
 * Warm the Simplified→Traditional converter. LocaleProvider awaits this before
 * activating zh-TW so the synchronous t() path can convert immediately.
 */
export async function prepareLocale(locale: LocaleOption): Promise<void> {
  if (locale !== 'zh-TW' || zhTwConverter) return;
  try {
    const OpenCC = await import('opencc-js');
    const converter = OpenCC.Converter({ from: 'cn', to: 'tw' });
    zhTwConverter = (text: string) => converter(text as never) as unknown as string;
  } catch (error) {
    console.warn('[i18n] Failed to load opencc-js; zh-TW will fall back to zh-CN.', error);
  }
}

/** Process-wide locale switch, owned by LocaleProvider. */
export function setActiveLocale(locale: LocaleOption): void {
  activeLocale = locale;
}

export function getActiveLocale(): LocaleOption {
  return activeLocale;
}

function catalogFor(locale: LocaleOption): MessageCatalog | null {
  if (locale === 'en') return EN_MESSAGES;
  if (locale === 'ja') return JA_MESSAGES;
  return null;
}

/**
 * Translate UI text.
 *
 * @param text   Simplified-Chinese source string (also the catalog key).
 * @param params Values for `{slot}` placeholders.
 */
export function t(text: string, params?: MessageParams): string {
  const substituted = interpolate(text, params);

  if (activeLocale === 'zh-CN') return substituted;

  if (activeLocale === 'zh-TW') {
    return zhTwConverter ? zhTwConverter(substituted) : substituted;
  }

  const localized = catalogFor(activeLocale)?.[text];
  return localized === undefined ? substituted : interpolate(localized, params);
}

/** Async variant for non-render callers needing a guaranteed-warm zh-TW path. */
export async function tAsync(text: string, params?: MessageParams): Promise<string> {
  await prepareLocale(activeLocale);
  return t(text, params);
}
