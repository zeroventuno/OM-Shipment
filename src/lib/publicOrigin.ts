/**
 * Endereço que vai nos links públicos (formulários, links pessoais): numa
 * prévia da Vercel usa o de produção, para o link copiado não morrer.
 */
export function publicOrigin(origin: string): string {
  const host = new URL(origin).host;
  return /\.vercel\.app$/.test(host) && host !== "om-shipment.vercel.app" ? "https://om-shipment.vercel.app" : origin;
}
