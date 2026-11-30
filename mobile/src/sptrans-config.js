export const DEFAULT_SPTRANS_TOKEN = 'e56f70cb74e699c07522d9557fca54b15ecb261cacd3b409c7f84443720050a3';
export function resolveSptransToken(saved) {
  return typeof saved === 'string' && saved.trim() ? saved.trim() : DEFAULT_SPTRANS_TOKEN;
}
