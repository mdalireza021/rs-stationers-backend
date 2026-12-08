import type { EmailTemplate } from '../email-message.js';
import { isBodyOnly, MESSAGE_TEMPLATES } from './message-tokens.js';
import { tokensIn, tokenText } from './token-renderer.js';

/**
 * What is wrong with a template of `template`, one message per problem: a
 * token it does not have, a body-only token in the subject, or a required
 * token missing from the body. `body` is the sanitized body, so a token in
 * an attribute that sanitizing removed counts as missing.
 */
export function templateErrors(
  template: EmailTemplate,
  subject: string,
  body: string,
): string[] {
  const specs = new Map(
    MESSAGE_TEMPLATES[template].tokens.map((spec) => [spec.name, spec]),
  );
  const errors: string[] = [];
  const subjectTokens = tokensIn(subject);
  const bodyTokens = tokensIn(body);

  for (const name of subjectTokens) {
    const spec = specs.get(name);
    if (!spec) {
      errors.push(`subject: ${tokenText(name)} is not a token of ${template}`);
    } else if (isBodyOnly(spec)) {
      errors.push(`subject: ${tokenText(name)} may only be in the body`);
    }
  }
  for (const name of bodyTokens) {
    if (!specs.has(name)) {
      errors.push(`body: ${tokenText(name)} is not a token of ${template}`);
    }
  }
  if (body === '') {
    errors.push('body: nothing is left once unsafe HTML is removed');
  } else {
    for (const spec of specs.values()) {
      if (spec.required && !bodyTokens.includes(spec.name)) {
        errors.push(`body: must show ${tokenText(spec.name)}`);
      }
    }
  }
  return errors;
}
