export function tamperJwt(token: string): string {
  const segments = token.split('.');

  if (
    segments.length !== 3 ||
    segments.some((segment) => segment.length === 0)
  ) {
    throw new Error('Cannot tamper with an invalid JWT structure');
  }

  const [header, payload, signature] = segments;

  const replacementCharacter =
    signature[0] === 'A' ? 'B' : 'A';

  const tamperedSignature =
    replacementCharacter + signature.slice(1);

  return `${header}.${payload}.${tamperedSignature}`;
}