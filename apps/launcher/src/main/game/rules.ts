import type { Argument, Platform, Rule } from './types';

function ruleMatches(rule: Rule, platform: Platform): boolean {
  if (rule.os?.name && rule.os.name !== platform.os) return false;
  if (rule.os?.arch && rule.os.arch !== platform.arch) return false;
  if (rule.features) {
    for (const [name, wanted] of Object.entries(rule.features)) {
      if ((platform.features[name] ?? false) !== wanted) return false;
    }
  }
  return true;
}

/**
 * Mojang's rule logic: start with "disallowed"; each matching rule sets allow/disallow;
 * the last matching rule wins. No rules at all means "allowed".
 */
export function rulesAllow(rules: Rule[] | undefined, platform: Platform): boolean {
  if (!rules || rules.length === 0) return true;
  let allowed = false;
  for (const rule of rules) {
    if (ruleMatches(rule, platform)) allowed = rule.action === 'allow';
  }
  return allowed;
}

/** Turns a list of (possibly conditional) arguments into plain strings with ${vars} filled in. */
export function resolveArguments(
  args: Argument[],
  platform: Platform,
  vars: Record<string, string>,
): string[] {
  const out: string[] = [];
  for (const arg of args) {
    if (typeof arg === 'string') {
      out.push(arg);
    } else if (rulesAllow(arg.rules, platform)) {
      out.push(...(Array.isArray(arg.value) ? arg.value : [arg.value]));
    }
  }
  return out.map((a) => a.replace(/\$\{(\w+)\}/g, (match, name: string) => vars[name] ?? match));
}
