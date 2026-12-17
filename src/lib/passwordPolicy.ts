export const MIN_PASSWORD_LENGTH = 7;
export const PASSWORD_REQUIREMENTS = 'At least 7 characters, including uppercase, lowercase, a number and a symbol.';
export function meetsPasswordRequirements(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]/.test(password);
}
