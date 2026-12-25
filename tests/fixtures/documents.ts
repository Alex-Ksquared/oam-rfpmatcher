import { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun } from "docx";

const cell = (text: string) => new TableCell({ children: text.split("\n").map((t) => new Paragraph(t)) });
const table = (rows: string[][]) => new Table({ rows: rows.map((r) => new TableRow({ children: r.map(cell) })) });
const save = (children: (Paragraph | Table)[], numbering?: ConstructorParameters<typeof Document>[0]["numbering"]) => Packer.toBuffer(new Document({ numbering, sections: [{ children }] }));

/** ILPA style: questions and answers in adjacent columns, with placeholder answers and a table that follows. */
export const ilpaRows = [
  ["#", "Question", "Answer"],
  ["1.0", "Firm Information", ""],
  ["1.1", "Provide the legal name of the firm.", "Answer here"],
  ["1.2", "Is the firm registered with the SEC?", "Answer here"],
  ["1.10", "Provide assets under management by strategy.", "Answer in table below"],
  ["2.0", "Investment Strategy", ""],
  ["2.1", "Describe the investment strategy in no more than 100 words.", "Answer here"],
];
export const ilpaBlank = () => save([new Paragraph({ text: "Due Diligence Questionnaire", heading: HeadingLevel.TITLE }), table(ilpaRows), new Paragraph(""), table([["Strategy", "Assets"], ["", ""]])]);
export const ilpaAnswered = () => save([
  new Paragraph({ text: "Due Diligence Questionnaire", heading: HeadingLevel.TITLE }),
  table([ilpaRows[0]!, ilpaRows[1]!, ["1.1", ilpaRows[2]![1]!, "Example Manager, LLC (sample)"], ["1.2", ilpaRows[3]![1]!, "Yes.\nThe firm files Form ADV each year."]]),
]);

/** Answered response with shaded question headers, multi-paragraph answers, a numbered list and a table inside an answer. */
export const shadedResponse = () => {
  const question = (t: string) => new Paragraph({ shading: { type: ShadingType.CLEAR, fill: "EEF0F4" }, children: [new TextRun({ text: t, bold: true })] });
  return save([
    new Paragraph({ text: "Response to Request for Proposal", heading: HeadingLevel.TITLE }), new Paragraph("Prepared for: Sample County Pension Fund"), new Paragraph("Submission Date: March 14, 2025"),
    new Paragraph({ text: "Table of Contents", heading: HeadingLevel.HEADING_1 }), new Paragraph("A. Investment Process ........ 3"),
    new Paragraph({ text: "A. Investment Process", heading: HeadingLevel.HEADING_1 }),
    question("1. Describe your sell discipline."),
    new Paragraph("We sell for three reasons."), new Paragraph("1. The thesis is broken."), new Paragraph("2. The valuation is full."), new Paragraph("3. A better idea is available."),
    new Paragraph({ children: [new TextRun("The review is "), new TextRun({ text: "continuous", bold: true }), new TextRun(".")] }),
    question("2. Provide personnel by function."),
    table([["Function", "People"], ["Research", "[EXAMPLE / VERIFY]"]]),
    new Paragraph("Figures are as of quarter-end."),
    new Paragraph({ text: "B. Risk", heading: HeadingLevel.HEADING_1 }),
    question("1. How is risk monitored?"), new Paragraph("Risk is reviewed weekly. Why weekly? Because small-cap liquidity changes quickly."),
    new Paragraph({ text: "Certification", heading: HeadingLevel.HEADING_1 }), new Paragraph("Signed: ________________"),
  ]);
};

/** Real Word multilevel numbering: 1., 1.1, (a). */
export const wordNumbering = () => {
  const level = (n: number, format: (typeof LevelFormat)[keyof typeof LevelFormat], text: string) => ({ level: n, format, text, alignment: AlignmentType.LEFT });
  const item = (t: string, l: number) => new Paragraph({ text: t, numbering: { reference: "outline", level: l } });
  return save([
    item("Organization", 0), item("Describe the history of the firm.", 1), item("Describe the ownership of the firm.", 1), item("Identify each owner.", 2), item("Describe planned changes.", 2),
    item("Risk", 0), item("Describe risk controls.", 1),
  ], { config: [{ reference: "outline", levels: [level(0, LevelFormat.DECIMAL, "%1."), level(1, LevelFormat.DECIMAL, "%1.%2"), level(2, LevelFormat.LOWER_LETTER, "(%3)")] }] });
};
export const spreadsheetLike = () => save([new Paragraph("The quick brown fox jumps over the lazy dog.")]);

export const DECIMAL_TEXT = `1.0 Firm Information

1.1 Provide an overview of the firm.
1.2 Does the firm have any affiliates?
☐ Yes ☐ No
1.3 Describe the client base.
(a) By client type
(b) By region
1.10 List all offices.

2.0 Investment Process

2.1 Describe the investment process. Maximum 1,500 characters.
2.3(a) Describe the sell discipline.
2.3(b) Describe turnover.`;

export const Q_TEXT = `SECTION A: GENERAL

Q1. What is the firm's legal name?
A: Example Manager, LLC (sample).

Q2. How many offices does the firm have?
A: Two offices.

They are listed below:
- Chicago
- Hong Kong

Q12: Describe the compliance program.
A: The Chief Compliance Officer runs an annual review.
Are there exceptions? None in the period.`;
