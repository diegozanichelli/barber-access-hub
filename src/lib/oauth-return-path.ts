/** Caminho interno seguro para voltar depois do login; qualquer outra coisa vira "/". */
export function oauthReturnPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    // eslint-disable-next-line no-control-regex -- recusar caracteres de controle é o objetivo.
    /[\\\u0000-\u001f\u007f]/.test(value)
  )
    return "/";
  // Origem fixa: mantém a validação segura também durante o SSR.
  const origin = "https://app.invalid";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return "/";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/";
  }
}
