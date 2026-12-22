import { translate, type LocalizedText, type MessageKey, type MessageParams } from '../i18n';

/** An error with a translated text for the player. `message` stays English, for the logs. */
export class UserError extends Error {
  public readonly text: LocalizedText;

  constructor(key: MessageKey, params?: MessageParams) {
    const text = { key, params };
    super(translate('en', text));
    this.text = text;
  }
}

/** Turns anything that was thrown into a text the UI can translate. */
export function toLocalizedText(err: unknown): LocalizedText {
  if (err instanceof UserError) return err.text;
  // Node's fetch throws exactly these when there is no connection, or it breaks mid-download.
  if (err instanceof TypeError && ['fetch failed', 'terminated'].includes(err.message))
    return { key: 'error.offline' };
  return {
    key: 'error.unexpected',
    params: { details: err instanceof Error ? err.message : String(err) },
  };
}

/** The backend answers in English. These are the texts players can run into, with their keys. */
const SERVER_ERRORS: [RegExp, MessageKey][] = [
  [/^Invalid credentials\./, 'error.invalidCredentials'],
  [/^This account is banned: (?<reason>.+)$/s, 'error.bannedReason'],
  [/^This account is banned\.$/, 'error.banned'],
  [/^Username must be 3-16 characters/, 'error.usernameRules'],
  [/^That username is already taken\.$/, 'error.usernameTaken'],
  [/^Password is required\.$/, 'error.passwordRequired'],
  [/^Password must be at least (?<count>\d+) characters\.$/, 'error.passwordShort'],
  [/^Password must be at most (?<count>\d+) characters\.$/, 'error.passwordLong'],
  [/^An invite code is required\.$/, 'error.inviteRequired'],
  [/^This invite code is invalid/, 'error.inviteInvalid'],
  [/^Too many attempts\./, 'error.tooManyAttempts'],
];

/** Finds the translation for a backend error. Unknown texts are shown as they are. */
export function serverErrorText(status: number, message?: string): LocalizedText {
  if (!message || status >= 500) return { key: 'error.serverStatus', params: { status } };
  for (const [pattern, key] of SERVER_ERRORS) {
    const match = pattern.exec(message);
    if (match) return { key, params: { ...match.groups } };
  }
  return { key: 'error.server', params: { message } };
}
