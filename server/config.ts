export function requiredJwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 32 || secret.startsWith('replace-with-')) {
    throw new Error('Set JWT_SECRET to a random value with at least 32 characters.')
  }
  return secret
}
