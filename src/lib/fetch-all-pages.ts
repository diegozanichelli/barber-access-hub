type Page<T> = { data: T[] | null; error: Error | null };

/** A API devolve no máximo 1.000 linhas por chamada e corta o resto sem avisar. */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>,
  size = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await fetchPage(from, from + size - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < size) return rows;
  }
}
