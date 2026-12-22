import { formatBRL } from "./cash";
import { downloadBlob } from "./download";
import type { DreRow } from "./dre";

export type DreExpenseLine = {
  date: string;
  unit: string;
  category: string;
  text: string;
  amount: number;
};

export type DreExportInput = {
  /** Ex.: "Dezembro de 2026". */
  period: string;
  /** Ex.: "Todas as unidades" ou o nome da unidade. */
  scope: string;
  /** Títulos das colunas de valor (unidades e/ou total). */
  columns: string[];
  rows: DreRow[];
  expenses: DreExpenseLine[];
  /** Nome do arquivo sem extensão. */
  fileBase: string;
};

const money = (v: number) => formatBRL(v).replace(/\u00a0/g, " ");

/** Carrega as bibliotecas de PDF e Excel com antecedência, para o clique baixar na hora. */
export function preloadDreExporters() {
  void import("jspdf");
  void import("jspdf-autotable");
  void import("write-excel-file/browser");
}

export async function exportDrePdf(input: DreExportInput) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Grupo Roots - DRE e fechamento mensal", 40, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${input.period} · ${input.scope}`, 40, 60);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, 40, 74);

  const span = input.columns.length + 1;
  autoTable(doc, {
    startY: 90,
    head: [["", ...input.columns]],
    body: input.rows.map((row) =>
      row.kind === "section"
        ? [{ content: row.label.toUpperCase(), colSpan: span }]
        : [row.label, ...row.values.map(money)],
    ),
    styles: { font: "helvetica", fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [40, 40, 40], textColor: 255, halign: "right" },
    columnStyles: Object.fromEntries(
      input.columns.map((_, i) => [i + 1, { halign: "right" as const }]),
    ),
    didParseCell: (data) => {
      if (data.section !== "body") return;
      const row = input.rows[data.row.index];
      if (!row) return;
      if (row.kind === "section") {
        data.cell.styles.fillColor = [225, 225, 225];
        data.cell.styles.fontStyle = "bold";
      } else if (row.kind === "total") {
        data.cell.styles.fontStyle = "bold";
      } else if (row.kind === "result") {
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fillColor = [214, 236, 220];
      }
    },
  });

  if (input.expenses.length > 0) {
    doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`Despesas da gaveta - ${input.period}`, 40, 42);
    autoTable(doc, {
      startY: 56,
      head: [["Data", "Unidade", "Categoria", "Descrição", "Valor"]],
      body: input.expenses.map((e) => [e.date, e.unit, e.category, e.text, money(e.amount)]),
      styles: { font: "helvetica", fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [40, 40, 40], textColor: 255 },
      columnStyles: { 4: { halign: "right" } },
    });
  }

  downloadBlob(doc.output("blob"), `${input.fileBase}.pdf`);
}

export async function exportDreExcel(input: DreExportInput) {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const format = "#,##0.00";
  const bold = { fontWeight: "bold" as const };
  const head = { ...bold, backgroundColor: "#282828", color: "#ffffff" };

  const dre = [
    [{ value: "Grupo Roots - DRE e fechamento mensal", ...bold, fontSize: 14 }],
    [{ value: `${input.period} · ${input.scope}` }],
    [],
    [
      { value: "Linha", ...head },
      ...input.columns.map((c) => ({ value: c, ...head, align: "right" as const })),
    ],
    ...input.rows.map((row) => {
      if (row.kind === "section") {
        return [
          { value: row.label.toUpperCase(), ...bold, backgroundColor: "#e1e1e1" },
          ...input.columns.map(() => ({ value: "", backgroundColor: "#e1e1e1" })),
        ];
      }
      const style =
        row.kind === "result"
          ? { ...bold, backgroundColor: "#d6ecdc" }
          : row.kind === "total"
            ? bold
            : {};
      return [
        { value: row.label, ...style },
        ...row.values.map((v) => ({ value: v, type: Number, format, ...style })),
      ];
    }),
  ];

  const expenses = [
    ["Data", "Unidade", "Categoria", "Descrição", "Valor (R$)"].map((value) => ({
      value,
      ...head,
    })),
    ...input.expenses.map((e) => [
      { value: e.date },
      { value: e.unit },
      { value: e.category },
      { value: e.text },
      { value: e.amount, type: Number, format },
    ]),
  ];

  const blob = await writeExcelFile([
    {
      sheet: "DRE",
      data: dre,
      columns: [{ width: 48 }, ...input.columns.map(() => ({ width: 18 }))],
    },
    {
      sheet: "Despesas",
      data: expenses,
      columns: [{ width: 18 }, { width: 22 }, { width: 28 }, { width: 60 }, { width: 14 }],
      stickyRowsCount: 1,
    },
  ]).toBlob();
  downloadBlob(blob, `${input.fileBase}.xlsx`);
}
