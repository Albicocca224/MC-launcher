/**
 * Minecraft usernames: 3-16 characters, letters, digits and underscore only.
 * The account username is also the in-game name, so we enforce the same rule.
 */
export const USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;

export function isValidUsername(name: string): boolean {
  return USERNAME_REGEX.test(name);
}
