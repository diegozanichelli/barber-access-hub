import { normalizeName } from "./subscription-reconciliation";

export type CardMethod = "Débito" | "Crédito";
export type CardSale = { date: string; method: CardMethod; amount: number };

export type ParsedStatement = {
  sales: CardSale[];
  /** Linhas de Pix no extrato (não entram na conferência de cartões). */
  pixRows: number;
  /** Linhas puladas: canceladas, sem valor, sem data ou de outro tipo. */
  ignoredRows: number;
};

export type CardReconciliationStatus = "matched" | "missing_in_cash" | "extra_in_cash";

export type CardReconciliationRow = {
  date: string;
  method: CardMethod;
  machineTotal: number;
  machineCount: number;
  systemTotal: number;
  systemCount: number;
  /** Sistema − maquininha. Negativo: falta lançar no caixa. */
  difference: number;
  status: CardReconciliationStatus;
};

/** Lê bytes de um CSV: UTF-8 quando válido, senão o Latin-1 comum em extratos. */
export function decodeStatementBytes(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function csvToMatrix(text: string): string[][] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  // O separador é o caractere mais frequente entre ; , e tab nas primeiras linhas.
  const sample = lines.slice(0, 10).join("\n");
  const count = (ch: string) => sample.split(ch).length - 1;
  const delimiter = [";", "\t", ","].reduce((best, ch) => (count(ch) > count(best) ? ch : best));
  return lines.map((line) => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out.map((v) => v.trim());
  });
}

function toAmount(cell: unknown): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.round(cell * 100) / 100 : null;
  let s = String(cell ?? "").replace(/\s|R\$/gi, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function toDate(cell: unknown): string | null {
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    return cell.toISOString().slice(0, 10);
  }
  const s = String(cell ?? "");
  const br = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

const has = (text: string, ...words: string[]) => words.some((w) => text.includes(w));

function bestColumn(header: string[], score: (h: string) => number | null): number {
  let best = -1;
  let bestScore = -Infinity;
  header.forEach((h, i) => {
    const s = score(h);
    if (s !== null && s > bestScore) {
      best = i;
      bestScore = s;
    }
  });
  return best;
}

function findColumns(header: string[]) {
  const date = bestColumn(header, (h) => {
    if (!has(h, "data") && h !== "dia") return null;
    let s = 0;
    if (has(h, "venda", "transacao", "hora", "captura", "autorizacao")) s += 2;
    if (has(h, "pagamento", "recebimento", "previs", "liquidacao", "vencimento", "repasse")) s -= 2;
    return s;
  });
  const amount = bestColumn(header, (h) => {
    if (!has(h, "valor", "bruto", "total")) return null;
    let s = 0;
    if (has(h, "bruto")) s += 3;
    if (has(h, "venda", "transacao")) s += 2;
    if (has(h, "liquido", "taxa", "desconto", "tarifa", "mdr", "antecip", "parcela")) s -= 4;
    return s;
  });
  const status = header.findIndex((h) => has(h, "status", "situacao"));
  const type = header
    .map((h, i) => ({ h, i }))
    .filter(
      ({ h, i }) =>
        i !== date &&
        i !== amount &&
        i !== status &&
        has(
          h,
          "produto",
          "modalidade",
          "tipo",
          "forma",
          "meio",
          "pagamento",
          "operacao",
          "bandeira",
          "descricao",
        ),
    )
    .map(({ i }) => i);
  return { date, amount, status, type };
}

/**
 * Lê o extrato de vendas de uma maquininha (linhas × colunas, vindas de CSV ou
 * Excel). Não depende de uma marca: procura a linha de cabeçalho com data e
 * valor, e classifica cada venda como débito ou crédito pelo texto das colunas
 * de produto/modalidade/tipo. Vendas canceladas, negadas ou estornadas saem.
 */
export function parseCardStatement(matrix: unknown[][]): ParsedStatement {
  let headerIndex = -1;
  let columns: ReturnType<typeof findColumns> | null = null;
  for (let i = 0; i < Math.min(matrix.length, 30); i++) {
    const header = (matrix[i] ?? []).map((c) => normalizeName(String(c ?? "")));
    const found = findColumns(header);
    if (found.date >= 0 && found.amount >= 0) {
      headerIndex = i;
      columns = found;
      break;
    }
  }
  if (!columns) {
    throw new Error("Arquivo não reconhecido: não encontrei as colunas de data e valor da venda.");
  }
  if (columns.type.length === 0) {
    throw new Error(
      "Arquivo não reconhecido: não encontrei a coluna que diz se a venda é débito ou crédito.",
    );
  }

  const sales: CardSale[] = [];
  let pixRows = 0;
  let ignoredRows = 0;
  for (const row of matrix.slice(headerIndex + 1)) {
    if (!row || row.every((c) => c === null || c === undefined || String(c).trim() === "")) {
      continue;
    }
    const date = toDate(row[columns.date]);
    const amount = toAmount(row[columns.amount]);
    const status = columns.status >= 0 ? normalizeName(String(row[columns.status] ?? "")) : "";
    if (
      !date ||
      amount === null ||
      amount <= 0 ||
      has(status, "cancel", "negad", "recus", "estorn", "falh", "nao autoriz", "desfeit")
    ) {
      ignoredRows += 1;
      continue;
    }
    const kind = columns.type
      .map((i) => normalizeName(String(row[i] ?? "")))
      .find((v) => has(v, "debit", "credit", "pix"));
    if (!kind) {
      ignoredRows += 1;
    } else if (kind.includes("debit")) {
      sales.push({ date, method: "Débito", amount });
    } else if (kind.includes("credit")) {
      sales.push({ date, method: "Crédito", amount });
    } else {
      pixRows += 1;
    }
  }
  return { sales, pixRows, ignoredRows };
}

/** Compara, por dia e por tipo de cartão, o total da maquininha com o do caixa. */
export function reconcileCards(machine: CardSale[], system: CardSale[]): CardReconciliationRow[] {
  type Bucket = { m: number; mc: number; s: number; sc: number };
  const buckets = new Map<string, Bucket>();
  const bucket = (sale: CardSale) => {
    const key = `${sale.date}|${sale.method}`;
    let b = buckets.get(key);
    if (!b) {
      b = { m: 0, mc: 0, s: 0, sc: 0 };
      buckets.set(key, b);
    }
    return b;
  };
  for (const sale of machine) {
    const b = bucket(sale);
    b.m += Math.round(sale.amount * 100);
    b.mc += 1;
  }
  for (const sale of system) {
    const b = bucket(sale);
    b.s += Math.round(sale.amount * 100);
    b.sc += 1;
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, b]) => {
      const [date, method] = key.split("|") as [string, CardMethod];
      const diff = b.s - b.m;
      return {
        date,
        method,
        machineTotal: b.m / 100,
        machineCount: b.mc,
        systemTotal: b.s / 100,
        systemCount: b.sc,
        difference: diff / 100,
        status: diff === 0 ? "matched" : diff < 0 ? "missing_in_cash" : "extra_in_cash",
      };
    });
}
