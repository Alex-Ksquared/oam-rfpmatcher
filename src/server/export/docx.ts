import "server-only";
import {
  AlignmentType, Bookmark, BorderStyle, Document, Footer, Header, HeadingLevel, HeightRule, ImageRun, LevelFormat, LineRuleType, Packer, PageNumber, Paragraph,
  ShadingType, Table, TableCell, TableLayoutType, TableOfContents, TableRow, TabStopType, TextRun, VerticalAlignTable, WidthType,
  type FileChild, type IBorderOptions, type ILevelsOptions, type IParagraphOptions,
} from "docx";
import { estimatePageNumbersWith } from "docx/layout";
import type { Block, ListBlock, TableBlock } from "@/lib/types";
import { FIRM, internalOf, type ExportModel, type ExportQuestion } from "./model";
import { markRuns, reviewLine, splitMarkers, tableLayout } from "./layout";
import { logoImage } from "./logo";

const TWIPS = 1440;
const NONE: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: "auto" };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const FILL = "F1F2F4", LINE = "C9CDD4", MUTED = "5B6472", NOTE = "FFF8E1";
/** Body text is 10.5 pt at 1.15 spacing with 6 pt after each paragraph. */
const BODY = 21;

export async function renderDocx(model: ExportModel): Promise<Buffer> {
  return Packer.toBuffer(new DocxWriter(model).build());
}

class DocxWriter {
  private readonly primary: string;
  private readonly accent: string;
  private readonly highlight: boolean;
  private readonly width: number;
  private lists = 0;

  constructor(private readonly model: ExportModel) {
    this.primary = model.brand.primary.replace("#", "").toUpperCase();
    this.accent = model.brand.accent.replace("#", "").toUpperCase();
    this.highlight = model.mode === "internal";
    this.width = 8.5 * TWIPS - 2 * model.options.marginInches * TWIPS;
  }

  build(): Document {
    const { model } = this;
    const margin = model.options.marginInches * TWIPS;
    const body = model.brand.bodyFont, heading = model.brand.headingFont;
    return new Document({
      title: `${model.cover.title}: Response to Request for Proposal`,
      creator: FIRM,
      lastModifiedBy: FIRM,
      subject: `Response prepared for ${model.cover.preparedFor || "the recipient"}`,
      description: model.mode === "internal" ? "Internal review copy. Not for distribution." : "",
      pageNumbers: estimatePageNumbersWith({ guess: true }),
      features: { updateFields: true },
      styles: {
        default: {
          document: { run: { font: body, size: BODY, color: "1D2433" }, paragraph: { spacing: { after: 120, line: 276, lineRule: LineRuleType.AUTO } } },
          heading1: { run: { font: heading, size: 32, bold: true, color: this.primary }, paragraph: { spacing: { before: 0, after: 200 }, keepNext: true, keepLines: true } },
          heading2: { run: { font: heading, size: 24, bold: true, color: this.primary }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, keepLines: true } },
        },
        paragraphStyles: [
          { id: "Question", name: "Question", basedOn: "Normal", next: "Normal", quickFormat: true, run: { bold: true, color: this.primary }, paragraph: { spacing: { after: 40, line: 264, lineRule: LineRuleType.AUTO }, keepNext: true, keepLines: true } },
          { id: "TableText", name: "Table Text", basedOn: "Normal", quickFormat: true, run: { size: 19 }, paragraph: { spacing: { after: 0, line: 252, lineRule: LineRuleType.AUTO } } },
          { id: "ReviewNote", name: "Review Note", basedOn: "Normal", run: { size: 17, color: "5C4A12" }, paragraph: { spacing: { after: 0, line: 252, lineRule: LineRuleType.AUTO } } },
          { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", paragraph: { spacing: { before: 80, after: 40 } } },
          { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { size: 19, color: MUTED }, paragraph: { spacing: { after: 20 }, indent: { left: 280 } } },
          { id: "FrontTitle", name: "Front Title", basedOn: "Normal", next: "Normal", run: { font: heading, size: 32, bold: true, color: this.primary }, paragraph: { spacing: { after: 200 }, keepNext: true } },
        ],
      },
      numbering: { config: [{ reference: "bullets", levels: levels(false) }, { reference: "numbers", levels: levels(true) }] },
      sections: [{
        properties: { titlePage: true, page: { size: { width: 8.5 * TWIPS, height: 11 * TWIPS }, margin: { top: margin, bottom: margin, left: margin, right: margin, header: 0.5 * TWIPS, footer: 0.45 * TWIPS } } },
        headers: { first: new Header({ children: [new Paragraph("")] }), default: this.header() },
        footers: { first: new Footer({ children: [new Paragraph("")] }), default: this.footer() },
        children: [
          ...this.cover(), ...this.letter(), ...this.summary(), ...this.contents(), ...this.body(), ...this.appendices(), ...this.certification(),
        ],
      }],
    });
  }

  // ── Page furniture ──────────────────────────────────────────────────────
  private header(): Header {
    const { cover, mode } = this.model;
    return new Header({ children: [new Paragraph({
      spacing: { after: 0 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: this.accent, space: 4 } },
      children: [new TextRun({ text: `${FIRM} | ${clip(cover.title, 50)} | ${mode === "internal" ? "Internal review" : "Confidential"}`, size: 17, color: MUTED })],
    })] });
  }
  private footer(): Footer {
    const run = { size: 17, color: MUTED };
    return new Footer({ children: [new Paragraph({
      spacing: { after: 0 },
      tabStops: [{ type: TabStopType.RIGHT, position: this.width }],
      children: [new TextRun({ ...run, text: "Confidential\t" }), new TextRun({ ...run, children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES] })],
    })] });
  }

  // ── Front matter ────────────────────────────────────────────────────────
  private cover(): FileChild[] {
    const { cover, brand, mode } = this.model;
    const headingFont = brand.headingFont;
    const logo = logoImage(brand.logo);
    const mark = logo
      ? [new Paragraph({ children: [new ImageRun({ type: logo.type, data: logo.data, transformation: logo.fit(220, 70), altText: { name: "Logo", title: FIRM, description: `${FIRM} logo` } })] })]
      : [
          new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: "Oberweis", font: headingFont, size: 44, bold: true, color: this.primary })] }),
          new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: "Asset Management", font: headingFont, size: 22, color: MUTED })] }),
        ];
    const detail = (label: string, value: string) => new Paragraph({
      spacing: { after: 70 }, tabStops: [{ type: TabStopType.LEFT, position: 1750 }], indent: { left: 1750, hanging: 1750 },
      children: [new TextRun({ text: `${label}\t`, color: MUTED }), ...this.inline(value)],
    });
    const row = (height: number, vertical: (typeof VerticalAlignTable)[keyof typeof VerticalAlignTable], children: FileChild[]) =>
      new TableRow({ height: { value: height, rule: HeightRule.ATLEAST }, cantSplit: true, children: [new TableCell({ borders: NO_BORDERS, margins: { left: 0, right: 0, top: 0, bottom: 0 }, verticalAlign: vertical, width: { size: this.width, type: WidthType.DXA }, children: children as Paragraph[] })] });
    return [
      new Table({
        width: { size: this.width, type: WidthType.DXA }, columnWidths: [this.width], layout: TableLayoutType.FIXED, borders: NO_BORDERS,
        rows: [
          row(1700, VerticalAlignTable.TOP, mark),
          row(7200, VerticalAlignTable.CENTER, [
            new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: "Response to Request for Proposal", size: 26, color: MUTED })] }),
            new Paragraph({ spacing: { after: 240, line: 252, lineRule: LineRuleType.AUTO }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: this.accent, space: 14 } }, children: [new TextRun({ text: cover.title, font: headingFont, size: cover.title.length > 90 ? 40 : cover.title.length > 50 ? 48 : 56, bold: true, color: this.primary })] }),
            new Paragraph({ spacing: { after: 60 }, children: [] }),
            ...(cover.rfpId ? [detail("RFP ID:", cover.rfpId)] : []),
            ...(cover.preparedFor ? [detail("Prepared for:", cover.preparedFor)] : []),
            detail("Strategy:", cover.strategy),
            detail("Submitted by:", cover.submittedBy),
            detail("Date:", cover.dateLong),
          ]),
          row(3600, VerticalAlignTable.BOTTOM, [
            ...[cover.contact.name, cover.contact.title, cover.contact.address, cover.contact.phone, cover.contact.email].filter(Boolean).map((line, i) =>
              new Paragraph({ spacing: { after: 10 }, children: this.inline(line, { size: 19, bold: i === 0 }) })),
            new Paragraph({ spacing: { before: 280, after: 0 }, children: [new TextRun({ text: cover.confidentiality, size: 18, italics: true, color: MUTED })] }),
            ...(mode === "internal" ? [new Paragraph({ spacing: { before: 120, after: 0 }, children: [new TextRun({ text: "Internal review copy. Contains match scores and review notes. Do not send to the prospect.", size: 18, bold: true, color: "A92A22" })] })] : []),
          ]),
        ],
      }),
    ];
  }

  private letter(): FileChild[] {
    const { letter } = this.model;
    const line = (s: string, options: IParagraphOptions = {}) => new Paragraph({ spacing: { after: 0 }, ...options, children: this.inline(s) });
    return [
      new Paragraph({ pageBreakBefore: true, spacing: { after: 360 }, children: [this.anchor("letter", letter.date)] }),
      ...letter.addressee.map((l) => line(l)),
      new Paragraph({ spacing: { before: 280, after: 160 }, children: this.inline(letter.salutation) }),
      ...this.blocks(letter.body),
      new Paragraph({ spacing: { before: 200, after: 640 }, keepNext: true, children: [new TextRun("Sincerely,")] }),
      this.rule(),
      line(letter.signerName, { keepNext: true }),
      line(letter.signerTitle, { keepNext: true }),
      line(FIRM),
    ];
  }
  private summary(): FileChild[] {
    const { executiveSummary } = this.model;
    return executiveSummary ? [this.h1("Executive summary", "summary", true), ...this.blocks(executiveSummary)] : [];
  }
  private contents(): FileChild[] {
    return [
      new Paragraph({ style: "FrontTitle", pageBreakBefore: true, children: [new TextRun("Table of contents")] }),
      new TableOfContents("Table of contents", { hyperlink: true, headingStyleRange: "1-2" }),
    ];
  }

  // ── Questionnaire ───────────────────────────────────────────────────────
  private body(): FileChild[] {
    const { sections, options } = this.model;
    return sections.flatMap((section, i) => [
      this.h1(section.title, section.id, options.sectionPageBreaks || i === 0),
      ...section.groups.flatMap((g) => [
        ...(g.heading ? [new Paragraph({ heading: HeadingLevel.HEADING_2, children: [this.anchor(g.id, g.heading)] })] : []),
        ...(g.questions as ExportQuestion[]).flatMap((q) => this.question(q)),
      ]),
    ]);
  }
  private question(q: ExportQuestion): FileChild[] {
    const review = internalOf(q);
    const edge = { style: BorderStyle.SINGLE, size: 24, color: this.accent };
    const lines = q.text.split("\n");
    return [
      new Table({
        width: { size: this.width, type: WidthType.DXA }, columnWidths: [this.width], layout: TableLayoutType.FIXED,
        borders: NO_BORDERS,
        rows: [new TableRow({ cantSplit: true, children: [new TableCell({
          width: { size: this.width, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, right: NONE, left: edge },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: FILL }, margins: { top: 100, bottom: 80, left: 160, right: 140 },
          children: [
            ...lines.map((l, i) => new Paragraph({ style: "Question", children: [...(i === 0 && q.number ? [new TextRun(`${q.number}  `)] : []), new TextRun(l)] })),
            ...q.subQuestions.map((s) => new Paragraph({ style: "Question", children: [new TextRun({ text: s, bold: false })] })),
          ],
        })] })],
      }),
      spacer(120, true),
      ...this.blocks(q.answer),
      ...(review ? this.note(review) : []),
      spacer(200),
    ];
  }
  private note(r: NonNullable<ReturnType<typeof internalOf>>): FileChild[] {
    const text = [reviewLine(r).join("   |   "), ...(r.notes ? [`Notes: ${r.notes}`] : []), ...(r.openComments ? [`${r.openComments} open ${r.openComments === 1 ? "comment" : "comments"}`] : [])];
    return [new Table({
      width: { size: this.width, type: WidthType.DXA }, columnWidths: [this.width], layout: TableLayoutType.FIXED, borders: NO_BORDERS,
      rows: [new TableRow({ children: [new TableCell({
        width: { size: this.width, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, shading: { type: ShadingType.CLEAR, color: "auto", fill: NOTE }, margins: { top: 70, bottom: 70, left: 140, right: 140 },
        children: text.map((s) => new Paragraph({ style: "ReviewNote", children: [new TextRun(s)] })),
      })] })],
    })];
  }

  private appendices(): FileChild[] {
    return this.model.appendices.flatMap((a) => [this.h1(`${a.label}: ${a.title}`, a.id, true), ...this.blocks(a.blocks)]);
  }
  private certification(): FileChild[] {
    const { statement, name, title } = this.model.certification;
    const field = (label: string, value: string) => [
      new Paragraph({ spacing: { before: 320, after: 40 }, keepNext: true, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "7A8190", space: 2 } }, indent: { right: this.width * 0.4 }, children: value ? this.inline(value) : [new TextRun(" ")] }),
      new Paragraph({ spacing: { after: 0 }, keepNext: label !== "Date", children: [new TextRun({ text: label, size: 18, color: MUTED })] }),
    ];
    return [this.h1("Certification", "certification", true), ...this.blocks(statement), ...field("Signature", ""), ...field("Name", name), ...field("Title", title), ...field("Date", "")];
  }

  // ── Building blocks ─────────────────────────────────────────────────────
  private h1(title: string, id: string, breakBefore: boolean): Paragraph {
    return new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: breakBefore, ...(!breakBefore && { spacing: { before: 400, after: 200 } }), children: [this.anchor(id, title)] });
  }
  private anchor = (id: string, text: string) => new Bookmark({ id: id.replace(/-/g, "_"), children: [new TextRun(text)] });
  private rule = () => new Paragraph({ spacing: { after: 40 }, keepNext: true, indent: { right: this.width * 0.55 }, border: { top: { style: BorderStyle.SINGLE, size: 4, color: "7A8190", space: 1 } }, children: [] });

  private inline(text: string, format: { size?: number; bold?: boolean; italics?: boolean; underline?: boolean; color?: string } = {}): TextRun[] {
    const { underline, ...rest } = format;
    return splitMarkers(text).flatMap((part) => part.text.split("\n").map((s, i) => new TextRun({
      text: s, ...rest, ...(underline && { underline: {} }), ...(i > 0 && { break: 1 }), ...(part.marker && this.highlight && { highlight: "yellow" as const }),
    })));
  }
  private blocks(blocks: Block[]): FileChild[] {
    return blocks.flatMap((b): FileChild[] => {
      if (b.type === "paragraph") return [new Paragraph({ widowControl: true, children: markRuns(b.runs).flatMap((r) => this.inline(r.text, { bold: r.bold, italics: r.italic, underline: r.underline })) })];
      if (b.type === "list") return this.list(b);
      return [
        ...(b.caption ? [new Paragraph({ keepNext: true, spacing: { before: 60, after: 60 }, children: this.inline(b.caption, { bold: true, size: 19 }) })] : []),
        this.table(b),
        spacer(120),
      ];
    });
  }
  private list(list: ListBlock): Paragraph[] {
    const instance = ++this.lists;
    return list.items.map((item, i) => new Paragraph({
      numbering: { reference: list.ordered ? "numbers" : "bullets", level: Math.min(item.level, 4), instance },
      spacing: { after: i === list.items.length - 1 ? 120 : 50 },
      children: item.runs.flatMap((r) => this.inline(r.text, { bold: r.bold, italics: r.italic, underline: r.underline })),
    }));
  }
  private table(table: TableBlock): Table {
    const { numeric, shares } = tableLayout(table);
    const widths = shares.map((s) => Math.round(s * this.width));
    const line = { style: BorderStyle.SINGLE, size: 4, color: LINE };
    return new Table({
      width: { size: this.width, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: table.rows.map((row, r) => {
        const head = table.header && r === 0;
        return new TableRow({
          tableHeader: head, cantSplit: row.every((c) => c.length < 700),
          children: row.map((cell, c) => new TableCell({
            width: { size: widths[c]!, type: WidthType.DXA }, margins: { top: 50, bottom: 50, left: 90, right: 90 }, verticalAlign: head ? VerticalAlignTable.BOTTOM : VerticalAlignTable.TOP,
            ...(head && { shading: { type: ShadingType.CLEAR, color: "auto", fill: "E6E8EC" } }),
            children: [new Paragraph({ style: "TableText", keepNext: head, alignment: numeric[c] ? AlignmentType.RIGHT : AlignmentType.LEFT, children: this.inline(cell, { bold: head }) })],
          })),
        });
      }),
    });
  }
}

const spacer = (twips: number, keepNext = false) => new Paragraph({ keepNext, spacing: { before: 0, after: 0, line: twips, lineRule: LineRuleType.EXACT }, children: [] });
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
function levels(ordered: boolean): ILevelsOptions[] {
  const formats = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN] as const;
  return Array.from({ length: 5 }, (_, level) => ({
    level, format: ordered ? formats[level % 3]! : LevelFormat.BULLET, text: ordered ? `%${level + 1}.` : level % 2 ? "–" : "•", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 280 } } },
  }));
}
