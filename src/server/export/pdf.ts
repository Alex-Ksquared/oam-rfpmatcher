import "server-only";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import type { Browser } from "playwright-core";
import { env } from "@/server/env";
import { PermanentJobError } from "@/server/jobs";
import { renderHtml, tocEntries } from "./html";
import { FIRM, type ExportModel } from "./model";

function chromiumPath(): string {
  if (env.chromiumPath) return env.chromiumPath;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");
  const builds = existsSync(root) ? readdirSync(root).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1])) : [];
  const candidates = [
    ...builds.flatMap((d) => ["chrome-headless-shell-linux64/chrome-headless-shell", "chrome-linux64/chrome", "chrome-linux/headless_shell", "chrome-linux/chrome", "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-win/chrome.exe"].map((f) => path.join(root, d, f))),
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new PermanentJobError("PDF export needs Chromium. Set CHROMIUM_PATH, or run: npx playwright install chromium");
  return found;
}

export async function renderPdf(model: ExportModel): Promise<Buffer> {
  const { chromium } = await import("playwright-core");
  // Chromium's own sandbox cannot start as root, which is how most containers run.
  const browser = await chromium.launch({ executablePath: chromiumPath(), chromiumSandbox: process.getuid?.() !== 0 });
  try {
    let pages = new Map<string, number>();
    let pdf = await print(browser, renderHtml(model, pages));
    // Page numbers come from the printed file itself. A third pass runs only if filling them in moved something.
    for (let pass = 0; pass < 3; pass++) {
      const actual = await headingPages(pdf, model);
      if (tocEntries(model).every((e) => actual.get(e.id) === pages.get(e.id))) break;
      pages = actual;
      pdf = await print(browser, renderHtml(model, pages));
    }
    return await withMetadata(pdf, model);
  } finally {
    await browser.close();
  }
}

/** Prints with scripts and the network switched off, because the document contains text from uploaded files. */
async function print(browser: Browser, html: string): Promise<Buffer> {
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  try {
    const page = await context.newPage();
    await page.route("**/*", (r) => r.abort());
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  } finally {
    await context.close();
  }
}

async function headingPages(pdf: Buffer, model: ExportModel): Promise<Map<string, number>> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  const doc = await task.promise;
  try {
    type Node = { title: string; dest: string | unknown[] | null; items: Node[] };
    const flat: Node[] = [];
    const walk = (nodes: Node[]) => { for (const n of nodes) { flat.push(n); walk(n.items); } };
    walk(((await doc.getOutline()) ?? []) as Node[]);
    const entries = tocEntries(model);
    if (flat.length !== entries.length) throw new Error(`The PDF has ${flat.length} bookmarks for ${entries.length} contents entries`);
    const pages = new Map<string, number>();
    for (const [i, entry] of entries.entries()) {
      const { dest } = flat[i]!;
      const target = typeof dest === "string" ? await doc.getDestination(dest) : dest;
      pages.set(entry.id, (await doc.getPageIndex(target![0] as never)) + 1);
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function withMetadata(pdf: Buffer, model: ExportModel): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  doc.setTitle(`${model.cover.title}: Response to Request for Proposal`, { showInWindowTitleBar: true });
  doc.setAuthor(FIRM);
  doc.setSubject(`Response prepared for ${model.cover.preparedFor || "the recipient"}, ${model.cover.strategy}`);
  doc.setCreator("OAM RFP Matcher");
  doc.setProducer("OAM RFP Matcher");
  doc.setModificationDate(new Date());
  return Buffer.from(await doc.save({ useObjectStreams: true }));
}
