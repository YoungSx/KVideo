'use client';

/**
 * LocaleProvider - applies the selected interface locale to the document.
 *
 * zh-CN / zh-TW keep the Chinese source strings (opencc converts them in
 * place); en / ja are resolved through the catalog translator. Both paths
 * operate on the rendered DOM, so statically prerendered pages translate
 * exactly like client-rendered ones.
 */

import { useEffect, useState } from 'react';
import { settingsStore, type LocaleOption } from '@/lib/store/settings-store';
import { prepareLocale, setActiveLocale } from '@/lib/i18n';
import { applyLocaleToDocument } from '@/lib/i18n/dom-translator';

export function LocaleProvider() {
  const [locale, setLocale] = useState<LocaleOption>('zh-CN');

  useEffect(() => {
    setLocale(settingsStore.getSettings().locale);

    const unsub = settingsStore.subscribe(() => {
      setLocale(settingsStore.getSettings().locale);
    });

    return unsub;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void (async () => {
      await prepareLocale(locale);
      if (cancelled) return;
      setActiveLocale(locale);
      cleanup = applyLocaleToDocument(locale);
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [locale]);

  return null;
}
