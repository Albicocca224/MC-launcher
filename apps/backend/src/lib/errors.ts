/**
 * Error format expected by Minecraft / authlib-injector:
 *   { "error": "ForbiddenOperationException", "errorMessage": "Invalid token." }
 * We use the same shape for our own API so the launcher handles every error the same way.
 */
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string,
  ) {
    super(message);
  }

  toJSON() {
    return { error: this.error, errorMessage: this.message };
  }
}

export const Errors = {
  invalidCredentials: () =>
    new ApiError(
      403,
      'ForbiddenOperationException',
      'Invalid credentials. Invalid username or password.',
    ),
  invalidToken: () => new ApiError(403, 'ForbiddenOperationException', 'Invalid token.'),
  banned: (reason?: string | null) =>
    new ApiError(
      403,
      'ForbiddenOperationException',
      reason ? `This account is banned: ${reason}` : 'This account is banned.',
    ),
  badRequest: (message: string) => new ApiError(400, 'IllegalArgumentException', message),
  conflict: (message: string) => new ApiError(409, 'ConflictException', message),
  unauthorized: () => new ApiError(401, 'UnauthorizedException', 'Please log in.'),
  forbidden: () => new ApiError(403, 'ForbiddenOperationException', 'Admins only.'),
  notFound: (message = 'Not found.') => new ApiError(404, 'NotFoundException', message),
};
