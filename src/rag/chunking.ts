import type { ChunkRecord, ChunkType, DocumentPage, ExtractedBlock } from '../types/rag.ts';

export const DEFAULT_CHUNK_TARGET_CHARS = 1100;
export const DEFAULT_CHUNK_OVERLAP_CHARS = 220;

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function normalizeWhitespace(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isLikelyFaqPage(blocks: ExtractedBlock[], section: string): boolean {
  if (/faq/i.test(section)) return true;
  const qCount = blocks.filter((b) => /^Q\s*:/i.test(b.text.trim())).length;
  return qCount >= 2;
}

/**
 * Splits a long Markdown table into row-preserving sub-chunks while repeating
 * the header and separator row on every split chunk so each chunk stays self-contained.
 */
export function splitMarkdownTable(tableText: string, maxChars: number): string[] {
  const lines = tableText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (tableText.length <= maxChars || lines.length <= 4) {
    return [tableText.trim()];
  }

  const headerLine = lines[0];
  const sepLine = lines[1]?.startsWith('|') && lines[1].includes('---') ? lines[1] : null;
  const headerBlock = sepLine ? `${headerLine}\n${sepLine}` : headerLine;
  const dataLines = sepLine ? lines.slice(2) : lines.slice(1);

  const chunks: string[] = [];
  let current = headerBlock;

  for (const row of dataLines) {
    if (current.length + row.length + 1 > maxChars && current !== headerBlock) {
      chunks.push(current);
      current = `${headerBlock}\n${row}`;
    } else {
      current = `${current}\n${row}`;
    }
  }

  if (current !== headerBlock) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [tableText.trim()];
}

/**
 * Splits prose into overlapping chunks trying to break on paragraph,
 * bullet, or sentence boundaries rather than mid-word or mid-rule.
 */
export function splitTextWithOverlap(
  text: string,
  targetChars = DEFAULT_CHUNK_TARGET_CHARS,
  overlapChars = DEFAULT_CHUNK_OVERLAP_CHARS
): string[] {
  const cleaned = normalizeWhitespace(text);
  if (cleaned.length <= targetChars) {
    return cleaned ? [cleaned] : [];
  }

  // Split by paragraphs first, preserving bullet blocks together where possible.
  const units = cleaned.split(/\n{2,}/).flatMap((para) => {
    if (para.length <= targetChars) return [para];
    const lines = para.split('\n');
    if (lines.every((l) => l.length <= targetChars) && lines.length > 1) {
      return lines;
    }
    // Fall back to sentence splitting for very long single paragraphs
    return para.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [para];
  });

  const chunks: string[] = [];
  let currentUnits: string[] = [];
  let currentLen = 0;

  for (const unit of units) {
    if (currentLen > 0 && currentLen + unit.length + 2 > targetChars) {
      chunks.push(currentUnits.join('\n\n').trim());

      // Carry over trailing units up to overlapChars so rules spanning boundaries stay connected
      const overlapUnits: string[] = [];
      let overlapLen = 0;
      for (let i = currentUnits.length - 1; i >= 0; i--) {
        const candidate = currentUnits[i];
        if (overlapLen + candidate.length > overlapChars && overlapUnits.length > 0) {
          break;
        }
        overlapUnits.unshift(candidate);
        overlapLen += candidate.length + 2;
      }
      currentUnits = [...overlapUnits];
      currentLen = overlapUnits.reduce((acc, u) => acc + u.length + 2, 0);
    }

    currentUnits.push(unit);
    currentLen += unit.length + 2;
  }

  if (currentUnits.length > 0) {
    const tail = currentUnits.join('\n\n').trim();
    if (tail && (chunks.length === 0 || tail !== chunks[chunks.length - 1])) {
      chunks.push(tail);
    }
  }

  return chunks;
}

/**
 * Splits FAQ blocks into individual Q&A pairs (grouped lightly if very short)
 * so each FAQ stays atomic with its question and answer together.
 */
function chunkFaqBlocks(
  blocks: ExtractedBlock[],
  targetChars: number
): string[] {
  const full = blocks.map((b) => b.text).join('\n\n');
  const pairs = full
    .split(/(?=\n?Q\s*:)/i)
    .map((p) => normalizeWhitespace(p))
    .filter((p) => p.length > 10);

  if (pairs.length <= 1) {
    return splitTextWithOverlap(full, targetChars, 140);
  }

  const out: string[] = [];
  let buf = '';
  for (const pair of pairs) {
    if (buf && buf.length + pair.length + 2 > targetChars) {
      out.push(buf);
      buf = pair;
    } else {
      buf = buf ? `${buf}\n\n${pair}` : pair;
    }
  }
  if (buf) out.push(buf);
  return out;
}

/**
 * Builds structured chunks from extracted DocumentPages while preserving
 * printed page numbers, PDF page numbers, active section headings across
 * page breaks, and intact Markdown tables.
 */
export function buildChunksFromPages(
  pages: DocumentPage[],
  options?: { targetChars?: number; overlapChars?: number }
): ChunkRecord[] {
  const targetChars = options?.targetChars ?? DEFAULT_CHUNK_TARGET_CHARS;
  const overlapChars = options?.overlapChars ?? DEFAULT_CHUNK_OVERLAP_CHARS;

  const chunks: ChunkRecord[] = [];
  let currentSection = 'General Regulations';
  let currentSubsection: string | undefined;

  for (const page of pages) {
    let chunkIndexOnPage = 0;

    // Group contiguous blocks under the same section & type
    interface Segment {
      section: string;
      subsection?: string;
      type: ChunkType;
      blocks: ExtractedBlock[];
    }

    const segments: Segment[] = [];
    let pendingTextBlocks: ExtractedBlock[] = [];

    const flushPendingText = () => {
      if (pendingTextBlocks.length === 0) return;
      const isFaq = isLikelyFaqPage(pendingTextBlocks, currentSection);
      segments.push({
        section: currentSection,
        subsection: currentSubsection,
        type: isFaq ? 'faq' : 'text',
        blocks: [...pendingTextBlocks],
      });
      pendingTextBlocks = [];
    };

    for (const block of page.blocks) {
      if (block.type === 'heading') {
        flushPendingText();
        const headingText = normalizeWhitespace(block.text);
        if (headingText.length >= 2) {
          // Treat major top-level headings cleanly vs subsections
          const isSubHeading =
            /^(key guidelines|registration flexibilities|major flexibilities|program add-ons|entry and exit options|special purpose semesters|summer term registration|academic excellence|sports representation|first offense|second offense|third offense|repeated violations|academic counselling|career counselling|psychological counselling|significance of course handout|expectations from the course handout|effective use of the course handout|credit transfer from|credit transfer through|\(i\)\s*absolute grading|\(ii\)\s*relative grading)/i.test(
              headingText
            );
          if (isSubHeading) {
            currentSubsection = headingText;
          } else {
            currentSection = headingText;
            currentSubsection = undefined;
          }
          // Keep heading text as a lead-in line for the next block on the page
          pendingTextBlocks.push({ type: 'text', text: headingText, heading: currentSection });
        }
        continue;
      }

      if (block.type === 'table') {
        // Attach a concise context label before tables if immediately preceded by a short heading
        let tablePrefix = '';
        if (
          pendingTextBlocks.length === 1 &&
          pendingTextBlocks[0].text.length < 180
        ) {
          tablePrefix = pendingTextBlocks.pop()!.text;
        } else {
          flushPendingText();
        }
        segments.push({
          section: currentSection,
          subsection: currentSubsection,
          type: 'table',
          blocks: tablePrefix
            ? [{ type: 'text', text: tablePrefix }, block]
            : [block],
        });
        continue;
      }

      pendingTextBlocks.push(block);
    }

    flushPendingText();

    for (const seg of segments) {
      let pieceTexts: string[] = [];

      if (seg.type === 'table') {
        const prefixText = seg.blocks
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        const tableText = seg.blocks
          .filter((b) => b.type === 'table')
          .map((b) => b.text)
          .join('\n\n')
          .trim();

        const tableParts = splitMarkdownTable(tableText, Math.max(targetChars * 1.6, 1800));
        pieceTexts = tableParts.map((part) => (prefixText ? `${prefixText}\n\n${part}` : part));
      } else if (seg.type === 'faq') {
        pieceTexts = chunkFaqBlocks(seg.blocks, targetChars);
      } else {
        const joined = seg.blocks.map((b) => b.text).join('\n\n');
        pieceTexts = splitTextWithOverlap(joined, targetChars, overlapChars);
      }

      for (const body of pieceTexts) {
        const trimmed = body.trim();
        if (!trimmed || trimmed.length < 18) continue;

        const sectionHeader = seg.subsection
          ? `${seg.section} — ${seg.subsection}`
          : seg.section;

        // Prefix chunk with explicit section & page context for stronger embeddings
        const enrichedText = `[Section: ${sectionHeader} | Page ${page.printedPage}]\n${trimmed}`;
        chunkIndexOnPage += 1;
        const id = `p${String(page.printedPage).padStart(2, '0')}_c${String(chunkIndexOnPage).padStart(2, '0')}`;

        chunks.push({
          id,
          pageNumber: page.printedPage,
          pdfPage: page.pdfPage,
          section: seg.section,
          subsection: seg.subsection,
          chunkType: seg.type,
          chunkIndexOnPage,
          text: enrichedText,
          charCount: enrichedText.length,
          approxTokens: estimateTokens(enrichedText),
          hasTable: seg.type === 'table' || /\|[\s-]{3,}\|/.test(trimmed),
        });
      }
    }
  }

  return chunks;
}
