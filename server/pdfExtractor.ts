import fs from 'fs';
import path from 'path';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { DocumentPage, ExtractedBlock } from '../src/types/rag.ts';
import { extractVisualTablesFromPdf, isGeminiConfigured } from './geminiClient.ts';

interface TextGlyph {
  str: string;
  x: number;
  y: number; // PDF y (bottom-up)
  width: number;
  height: number;
  fontName: string;
  isBold: boolean;
}

function groupGlyphsByLine(glyphs: TextGlyph[], yTolerance = 4.2): TextGlyph[][] {
  if (glyphs.length === 0) return [];
  const sorted = [...glyphs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextGlyph[][] = [[sorted[0]]];
  let lineY = sorted[0].y;

  for (let i = 1; i < sorted.length; i++) {
    const g = sorted[i];
    if (Math.abs(g.y - lineY) <= yTolerance) {
      lines[lines.length - 1].push(g);
    } else {
      lines.push([g]);
      lineY = g.y;
    }
  }
  return lines;
}

function joinGlyphsToLine(glyphs: TextGlyph[]): string {
  const sorted = [...glyphs].sort((a, b) => a.x - b.x);
  let out = '';
  let prevEndX = -Infinity;

  for (const g of sorted) {
    const text = g.str;
    if (!text) continue;
    if (prevEndX > -Infinity) {
      const gap = g.x - prevEndX;
      const needsSpace =
        gap > 1.8 &&
        !out.endsWith(' ') &&
        !text.startsWith(' ') &&
        !/^[,.;:)\]]/.test(text) &&
        !/[(\[-]$/.test(out);
      if (needsSpace) out += ' ';
    }
    out += text;
    prevEndX = Math.max(prevEndX, g.x + Math.max(g.width, text.length * 3));
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Splits a text line into separate table cells whenever there is a wide
 * horizontal gap between adjacent glyph clusters (used for native text tables).
 */
function splitLineIntoColumns(glyphs: TextGlyph[], gapThreshold = 14): string[] {
  const sorted = [...glyphs].sort((a, b) => a.x - b.x);
  const cells: TextGlyph[][] = [];

  for (const g of sorted) {
    if (!g.str || !g.str.trim()) continue;
    const prevCell = cells[cells.length - 1];
    if (!prevCell) {
      cells.push([g]);
      continue;
    }
    const last = prevCell[prevCell.length - 1];
    const lastEnd = last.x + Math.max(last.width, last.str.length * 2.5);
    if (g.x - lastEnd >= gapThreshold) {
      cells.push([g]);
    } else {
      prevCell.push(g);
    }
  }

  return cells.map(joinGlyphsToLine).filter(Boolean);
}

/**
 * Detects native multi-column text tables (e.g., College of Engineering 60/40 table,
 * PEOs, PO & PSO) and formats them as clean Markdown tables while leaving prose intact.
 */
function convertMultiColumnRunsToTables(
  lines: TextGlyph[][],
  bodyHeight: number
): Array<{ type: 'heading' | 'text' | 'table'; text: string; sortY: number }> {
  const blocks: Array<{ type: 'heading' | 'text' | 'table'; text: string; sortY: number }> = [];

  const rowInfo = lines.map((line) => ({
    glyphs: line,
    text: joinGlyphsToLine(line),
    cols: splitLineIntoColumns(line, 12),
    avgY: line.reduce((s, g) => s + g.y, 0) / Math.max(1, line.length),
  }));

  // Helper to detect explicit heading lines
  const isHeading = (text: string, lineGlyphs: TextGlyph[]): boolean => {
    const clean = text.trim();
    if (!clean || clean.length > 90 || clean.length < 3) return false;
    if (/^[-•·–]/.test(clean) || /^Q\s*:/i.test(clean) || /^A\s*:/i.test(clean)) return false;
    if (/^\(?\d+[.)]/.test(clean) || /^Clause\s+\d+:/i.test(clean)) return false;
    if (clean.endsWith('.') && !clean.endsWith('..')) return false;
    if (/\b(?:is|are|was|were|must|shall|should|will|can|may)\b/i.test(clean) && clean.split(' ').length > 6) {
      return false;
    }
    if (/^(Note|Penalty|Eligibility|Limit|Minimum Attendance|Condonation|Marginal Cases|Optional Marks|Mark Distribution|Applicability|Next Steps after detention):/i.test(clean)) {
      return false;
    }

    const avgHeight = lineGlyphs.reduce((s, g) => s + g.height, 0) / Math.max(1, lineGlyphs.length);
    const boldCount = lineGlyphs.filter((g) => g.isBold).length;
    const mostlyBold = boldCount / Math.max(1, lineGlyphs.length) >= 0.65;

    if (avgHeight >= bodyHeight * 1.08 && !clean.includes(':')) return true;
    if (mostlyBold && clean.split(' ').length <= 8 && !clean.includes(',')) return true;

    const cleanNoColon = clean.replace(/:$/, '');
    return /^(Program Educational Objectives|Program Outcomes|Program Rules & Regulations|Admission Eligibility Criteria|Program Structure and Curriculum|Course Credit Structure|Course Precedence|Academic Flexibilities|Major Flexibilities|Program Add-ons|Registration Process|Key Guidelines|Registration Flexibilities|Summer Term Registration|Course Categories|Requirements for the award of Degree|Multiple Entry and Exit System|Entry and Exit Options|Branch Transfer|Academic Bank of Credits|Award of Class|Award of Medals|Course Flexibilities|Attendance calculation in a course|Attendance requirements leading to promotion|Attendance-based marks|Attendance waiver|Compensatory \(Extra\) attendance policy|Course-based promotion and detention policy|Eligibility for appearing Sem-End Examination|Assessment & Evaluation|Semester-In Evaluation|Semester-End Evaluation|Absence in Assessment and Examination|Make-up Exams|Remedial Exams|Remedial Classes Policy|Assessment of Project\/Research based Courses|Grading Process|\(i\)\s*Absolute Grading|\(ii\)\s*Relative Grading|Course handout|Betterment|Supplementary|Revaluation|Credit Transfer|Credit transfer between KLEF|Credit transfer from another institution|Credit Transfer Through MOOCs|Semester Promotion policy|Counselling procedure|Academic Counselling|Career Counselling|Psychological Counselling|Mentor-Mentee allocation|Academic Counselling Board|Rustication policy|Malpractice penalty policy|Plagiarism Penalty Policy|First Offense|Second Offense|Third Offense|Repeated Violations|Terminology|FAQs|PEOs|PO & PSO)$/i.test(
      cleanNoColon
    );
  };

  let paraLines: { text: string; y: number }[] = [];
  const flushPara = () => {
    if (paraLines.length === 0) return;
    const merged = paraLines
      .map((l) => l.text)
      .join('\n')
      .replace(/\n(?=[a-z(,])/g, ' ')
      .trim();
    if (merged) {
      blocks.push({
        type: 'text',
        text: merged,
        sortY: paraLines[0].y,
      });
    }
    paraLines = [];
  };

  // Detect native Assessment table (College/School Name ... College of Engineering 60 40 40 40)
  // and PEO/PO-PSO tabular rows cleanly without mangling regular prose
  let i = 0;
  while (i < rowInfo.length) {
    const row = rowInfo[i];
    if (!row.text || /^Koneru Lakshmaiah Education Foundation/i.test(row.text)) {
      i++;
      continue;
    }

    // Native 2-row Assessment & Evaluation table pattern on p. 13 (detected generically by numeric weightage rows)
    const isAssessmentHeader =
      /College\s*\/\s*School\s*Name/i.test(row.text) &&
      i + 2 < rowInfo.length &&
      /College of Engineering/i.test(rowInfo.slice(i, i + 5).map((r) => r.text).join(' '));
    if (isAssessmentHeader) {
      flushPara();
      const slice = rowInfo.slice(i, Math.min(rowInfo.length, i + 6));
      const dataRow = slice.find((r) => /College of Engineering/i.test(r.text));
      const nums = dataRow?.text.match(/\b\d+\b/g) ?? [];
      if (dataRow && nums.length >= 4) {
        const mdTable = [
          '| College / School Name | Semester-In Evaluation Weightage % (A) | Sem End Examination Weightage % (B) | Minimum Pass % Total (A+B) | Minimum Pass % Sem End (B) |',
          '| --- | --- | --- | --- | --- |',
          `| College of Engineering | ${nums[0]} | ${nums[1]} | ${nums[2]} | ${nums[3]} |`,
        ].join('\n');
        blocks.push({ type: 'table', text: mdTable, sortY: row.avgY });
        const dataIdx = rowInfo.indexOf(dataRow);
        i = dataIdx + 1;
        continue;
      }
    }

    // Native 2-column code/description table header formatting (PO1..PO11, PSO1..PSO3 only where row codes align)
    const isCodeTableHeader =
      /^(PO\/PSO\s+PO\/PSO Description)$/i.test(row.text.trim()) ||
      (row.cols.length === 2 && /^(PO\/PSO)$/i.test(row.cols[0].trim()));

    if (isCodeTableHeader) {
      flushPara();
      const headerCols = row.cols.length >= 2 ? row.cols : ['PO/PSO', 'PO/PSO Description'];
      const mdRows: string[][] = [];
      let j = i + 1;
      while (j < rowInfo.length) {
        const next = rowInfo[j];
        if (!next.text || /^Koneru Lakshmaiah Education Foundation/i.test(next.text)) {
          j++;
          continue;
        }
        const isNewRow = /^(?:PO\d+|PSO\d+)\b/.test(next.text.trim()) && next.cols.length >= 2;
        if (isNewRow) {
          mdRows.push([next.cols[0], next.cols.slice(1).join(' ')]);
        } else if (mdRows.length > 0 && next.text.length > 3) {
          mdRows[mdRows.length - 1][1] += ` ${next.text}`;
        } else {
          break;
        }
        j++;
      }
      if (mdRows.length > 0) {
        const mdTable = [
          `| ${headerCols[0]} | ${headerCols.slice(1).join(' ')} |`,
          '| --- | --- |',
          ...mdRows.map((r) => `| ${r[0].replace(/\|/g, '\\|')} | ${r[1].replace(/\|/g, '\\|')} |`),
        ].join('\n');
        blocks.push({ type: 'table', text: mdTable, sortY: row.avgY });
        i = j;
        continue;
      }
    }

    if (isHeading(row.text, row.glyphs)) {
      flushPara();
      blocks.push({
        type: 'heading',
        text: row.text.replace(/:$/, '').trim(),
        sortY: row.avgY,
      });
      i++;
      continue;
    }

    const prevY = paraLines.length > 0 ? paraLines[paraLines.length - 1].y : row.avgY;
    const largeGap = paraLines.length > 0 && prevY - row.avgY > bodyHeight * 1.9;
    const startsNewItem =
      /^[•●▪–-]\s+/.test(row.text) ||
      /^Q\s*:/i.test(row.text) ||
      /^A\s*:/i.test(row.text) ||
      /^Clause\s+\d+:/i.test(row.text) ||
      /^\([a-z]\)\s+/.test(row.text) ||
      /^Note\s*:/i.test(row.text) ||
      /^Penalty\s*:/i.test(row.text);

    if (largeGap || (startsNewItem && paraLines.length > 0)) {
      flushPara();
    }
    paraLines.push({ text: row.text, y: row.avgY });
    i++;
  }
  flushPara();

  return blocks;
}

/**
 * Extracts structured text, headings, printed page numbers, native tables, AND
 * image-embedded tables (automatically transcribed via Gemini multimodal OCR)
 * from KLH_Document.pdf.
 */
export async function extractPdfDocument(
  pdfPath: string,
  options?: { enableVisualTableOcr?: boolean }
): Promise<DocumentPage[]> {
  const enableVisualOcr = options?.enableVisualTableOcr ?? true;
  const absolutePath = path.resolve(pdfPath);
  const rawBuffer = fs.readFileSync(absolutePath);
  const data = new Uint8Array(rawBuffer);

  const loadingTask = getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const pages: DocumentPage[] = [];
  const pagesWithImages: number[] = [];

  for (let pdfPageNum = 1; pdfPageNum <= pdfDoc.numPages; pdfPageNum++) {
    const page = await pdfDoc.getPage(pdfPageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageHeight = viewport.height;

    const [textContent, opList] = await Promise.all([
      page.getTextContent(),
      page.getOperatorList(),
    ]);

    // Detect pages containing embedded raster images (e.g., scanned/screenshot tables & math symbols)
    const hasEmbeddedImage = opList.fnArray.some((fn) => fn === OPS.paintImageXObject);
    if (hasEmbeddedImage) {
      pagesWithImages.push(pdfPageNum);
    }

    const styles = (textContent.styles ?? {}) as Record<string, { fontFamily?: string }>;
    const allGlyphs: TextGlyph[] = [];

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      if (!str || !str.trim()) continue;
      const [, , , d, tx, ty] = item.transform as number[];
      const fontName = item.fontName ?? '';
      const styleInfo = styles[fontName]?.fontFamily ?? '';
      const isBold = /bold|black|heavy|semibold|demi|medi/i.test(`${fontName} ${styleInfo}`);
      allGlyphs.push({
        str,
        x: tx,
        y: ty,
        width: item.width ?? 0,
        height: Math.max(Math.abs(d), item.height ?? 0, 8),
        fontName,
        isBold,
      });
    }

    const headerGlyphs = allGlyphs.filter((g) => g.y > pageHeight - 52);
    const footerGlyphs = allGlyphs.filter((g) => g.y < 52);
    const bodyGlyphs = allGlyphs.filter((g) => g.y <= pageHeight - 52 && g.y >= 52);

    const headerText = groupGlyphsByLine(headerGlyphs).map(joinGlyphsToLine).join(' ').trim();
    const footerText = groupGlyphsByLine(footerGlyphs).map(joinGlyphsToLine).join(' ').trim();

    let printedPage = pdfPageNum + 1;
    const headerNumMatch = headerText.match(/(\d{1,3})\s*$/);
    if (headerNumMatch) {
      const parsedNum = Number(headerNumMatch[1]);
      if (parsedNum >= 1 && parsedNum <= 200) {
        printedPage = parsedNum;
      }
    }

    const heights = bodyGlyphs.map((g) => g.height).sort((a, b) => a - b);
    const bodyHeight = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 10;

    const lines = groupGlyphsByLine(bodyGlyphs, 4.4);
    const blocks: ExtractedBlock[] = convertMultiColumnRunsToTables(lines, bodyHeight).map(
      ({ type, text }) => ({ type, text })
    );

    const rawText = [headerText, ...blocks.map((b) => b.text), footerText].filter(Boolean).join('\n\n');

    pages.push({
      pdfPage: pdfPageNum,
      printedPage,
      headerText,
      blocks,
      rawText,
      tableCount: blocks.filter((b) => b.type === 'table').length,
    });
  }

  // Automatically transcribe any image-embedded tables via Gemini multimodal OCR (one-time at ingestion)
  if (enableVisualOcr && pagesWithImages.length > 0 && isGeminiConfigured()) {
    console.log(
      `[PDFExtractor] Detected embedded images on PDF page(s): ${pagesWithImages.join(', ')}. Running multimodal table transcription...`
    );
    const pdfBase64 = rawBuffer.toString('base64');
    const ocrTables = await extractVisualTablesFromPdf(pdfBase64, pagesWithImages);

    for (const [pdfPageNum, markdown] of ocrTables.entries()) {
      const target = pages.find((p) => p.pdfPage === pdfPageNum);
      if (!target) continue;
      const tableSegments = markdown
        .split(/\n{2,}(?=\||\(?[ivx]+\)|#{1,3})/i)
        .map((s) => s.trim())
        .filter(Boolean);

      for (const seg of tableSegments) {
        const isMdTable = /\|[\s-]{3,}\|/.test(seg);
        target.blocks.push({
          type: isMdTable ? 'table' : 'text',
          text: seg,
        });
      }
      target.tableCount = target.blocks.filter((b) => b.type === 'table').length;
      target.rawText = `${target.rawText}\n\n${markdown}`;
      console.log(
        `[PDFExtractor] Transcribed visual table(s) for PDF p.${pdfPageNum} (Printed p.${target.printedPage}): ${markdown.length} chars.`
      );
    }
  }

  return pages;
}
