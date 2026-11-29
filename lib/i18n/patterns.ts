import type { MessageCatalog } from './messages';

export interface Rule {
  regex: RegExp;
  slots: string[];
  template: string;
  specificity: number;
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;
const OFFSET = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*\s*[+-]\s*\d+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseTemplate(source: string): { parts: string[]; slots: string[] } | null {
  const parts: string[] = [];
  const slots: string[] = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(source)) !== null) {
    const slot = match[1].trim();
    if (!IDENT.test(slot) && !OFFSET.test(slot)) return null;
    parts.push(source.slice(last, match.index));
    slots.push(slot);
    last = match.index + match[0].length;
  }

  parts.push(source.slice(last));
  return { parts, slots };
}

export function buildRules(catalog: MessageCatalog): Rule[] {
  const rules: Rule[] = [];

  for (const [source, template] of Object.entries(catalog)) {
    if (!source.includes('{')) continue;

    const from = parseTemplate(source);
    const to = parseTemplate(template);
    if (!from || !to) continue;
    if (from.slots.length === 0) continue;
    if (from.slots.length > 3) continue;
    if (!to.slots.every((slot) => from.slots.includes(slot))) continue;

    const staticLength = from.parts.reduce((total, part) => total + part.length, 0);
    if (staticLength < 2) continue;

    const pattern = from.parts.map(escapeRegExp).join('(.+?)');

    rules.push({
      regex: new RegExp('^' + pattern + '$'),
      slots: from.slots,
      template,
      specificity: staticLength,
    });
  }

  rules.sort((a, b) => b.specificity - a.specificity);
  return rules;
}

export function applyRule(rule: Rule, values: string[]): string {
  const mapping = new Map<string, string>();
  rule.slots.forEach((slot, index) => mapping.set(slot, values[index] ?? ''));

  return rule.template.replace(/\{([^{}]+)\}/g, (whole, name: string) => {
    const value = mapping.get(name.trim());
    return value === undefined ? whole : value;
  });
}
