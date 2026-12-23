export type CountType = "opening" | "closing" | "handover";

export const COUNT_TYPE_LABELS: Record<CountType, string> = {
  opening: "Abertura",
  closing: "Fechamento",
  handover: "Recebimento do repasse",
};

export type CountAttempt = {
  id: string;
  unit_id: string;
  shift_id: string | null;
  count_type: CountType;
  counted_by: string;
  counted_total: number;
  expected_total: number | null;
  matched: boolean;
  created_at: string;
};

export type CountSequence = {
  key: string;
  unitId: string;
  countType: CountType;
  countedBy: string;
  /** Da primeira para a última. */
  attempts: CountAttempt[];
  /** A última contagem bateu com o esperado. */
  matched: boolean;
};

/** Na abertura ainda não há turno: pausa maior que esta começa outra contagem. */
const OPENING_GAP_MS = 2 * 60 * 60 * 1000;

export function attemptDifference(attempt: CountAttempt): number | null {
  if (attempt.expected_total === null) return null;
  return Math.round((Number(attempt.counted_total) - Number(attempt.expected_total)) * 100) / 100;
}

/** Junta as tentativas de uma mesma contagem; as mais recentes vêm primeiro. */
export function groupCountAttempts(rows: CountAttempt[]): CountSequence[] {
  const ordered = [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const current = new Map<string, CountSequence>();
  const sequences: CountSequence[] = [];

  for (const row of ordered) {
    const key = [row.unit_id, row.shift_id ?? "", row.count_type, row.counted_by].join("|");
    const open = current.get(key);
    const last = open?.attempts.at(-1);
    const continues =
      open &&
      last &&
      (row.shift_id !== null ||
        (!last.matched &&
          Date.parse(row.created_at) - Date.parse(last.created_at) <= OPENING_GAP_MS));
    if (continues) {
      open.attempts.push(row);
      open.matched = row.matched;
      continue;
    }
    const sequence: CountSequence = {
      key: row.id,
      unitId: row.unit_id,
      countType: row.count_type,
      countedBy: row.counted_by,
      attempts: [row],
      matched: row.matched,
    };
    current.set(key, sequence);
    sequences.push(sequence);
  }

  return sequences.sort(
    (a, b) => Date.parse(b.attempts.at(-1)!.created_at) - Date.parse(a.attempts.at(-1)!.created_at),
  );
}

export type PersonRecounts = { countedBy: string; total: number; recounted: number };

/** Quantas contagens cada pessoa fez e quantas precisou refazer. */
export function recountsByPerson(sequences: CountSequence[]): PersonRecounts[] {
  const people = new Map<string, PersonRecounts>();
  for (const { countedBy, attempts } of sequences) {
    const person = people.get(countedBy) ?? { countedBy, total: 0, recounted: 0 };
    person.total += 1;
    if (attempts.length > 1) person.recounted += 1;
    people.set(countedBy, person);
  }
  return [...people.values()]
    .filter((person) => person.recounted > 0)
    .sort((a, b) => b.recounted - a.recounted || a.total - b.total);
}
