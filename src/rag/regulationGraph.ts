import type { ChunkRecord } from '../types/rag';
import type {
  LearningCard,
  RegulationGraphEdge,
  RegulationGraphNode,
} from '../types/platform';
import { hydrateRegulationsFromChunks, stripChunkHeader } from '../data/regulations';

/**
 * Terms used strictly to detect real cross-references ALREADY WRITTEN inside
 * KLH_Document.pdf chunks. Edges are emitted ONLY when chunks belonging to
 * node A explicitly contain terminology belonging to node B inside the PDF text.
 */
const TOPIC_KEYWORDS: Record<string, string[]> = {
  attendance: ['attendance', 'condonation', 'detained', 'dt grade', '75%', '85%', 'waiver'],
  examinations: [
    'semester-end',
    'sem-end',
    'sem end',
    'sem-in',
    'semester-in',
    'make-up',
    'remedial',
    'hall ticket',
    'eligible to write',
  ],
  grading: [
    'grading',
    'absolute grading',
    'relative grading',
    'grade point',
    'betterment',
    'supplementary',
    'revaluation',
    'cgpa',
    'sgpa',
  ],
  degrees: [
    'minor degree',
    'double major',
    'honors',
    'specialization',
    'first class',
    'distinction',
    'award of degree',
    'medal',
    'mees',
  ],
  registration: [
    'registration',
    'credit limit',
    'add a course',
    'drop or change',
    'pre-requisite',
    'prerequisite',
    'summer term',
    'moocs',
    'credit transfer',
  ],
  'branch-transfer': ['branch transfer', 'change of branch', 'third semester', 'seat availability'],
  discipline: ['malpractice', 'plagiarism', 'rustication', 'expulsion', 'impersonation', 'clause 3'],
  reference: ['mentor', 'counselling', 'counseling', 'dacb', 'cacb', 'peo', 'abc'],
};

/**
 * Builds the Regulation Navigator graph strictly from cross-references
 * found inside the actual indexed PDF chunks.
 */
export function buildRegulationGraph(chunks: ChunkRecord[]): {
  nodes: RegulationGraphNode[];
  edges: RegulationGraphEdge[];
} {
  const regulations = hydrateRegulationsFromChunks(chunks);
  const nodes: RegulationGraphNode[] = regulations.map((reg) => ({
    id: reg.id,
    label: reg.shortTitle,
    pageLabel: reg.pageLabel,
    chunkCount: reg.chunkCount,
    sectionCount: reg.sections.length,
    summary: reg.summaryExcerpt || reg.description,
  }));

  const nodeIds = new Set(nodes.map((n) => n.id));
  const rawEdges = new Map<
    string,
    { from: string; to: string; weight: number; terms: Set<string>; samplePage: number }
  >();

  for (const reg of regulations) {
    for (const section of reg.sections) {
      for (const chunk of section.chunks) {
        const lower = stripChunkHeader(chunk.text).toLowerCase();
        for (const [targetId, keywords] of Object.entries(TOPIC_KEYWORDS)) {
          if (targetId === reg.id || !nodeIds.has(targetId)) continue;
          const matchedTerms = keywords.filter((kw) => lower.includes(kw));
          if (matchedTerms.length === 0) continue;

          // Undirected canonical pair so graph stays readable
          const [a, b] = reg.id < targetId ? [reg.id, targetId] : [targetId, reg.id];
          const key = `${a}__${b}`;
          const existing = rawEdges.get(key);
          if (!existing) {
            rawEdges.set(key, {
              from: a,
              to: b,
              weight: matchedTerms.length,
              terms: new Set(matchedTerms.slice(0, 4)),
              samplePage: chunk.pageNumber,
            });
          } else {
            existing.weight += matchedTerms.length;
            for (const t of matchedTerms) {
              if (existing.terms.size < 4) existing.terms.add(t);
            }
          }
        }
      }
    }
  }

  const edges: RegulationGraphEdge[] = Array.from(rawEdges.values())
    .filter((e) => e.weight >= 2)
    .sort((a, b) => b.weight - a.weight)
    .map((e) => ({
      from: e.from,
      to: e.to,
      weight: e.weight,
      evidenceTerms: Array.from(e.terms),
      samplePage: e.samplePage,
    }));

  return { nodes, edges };
}

/**
 * Generates concise Academic Learning Cards dynamically from the actual indexed
 * chunks in KLH_Document.pdf. Zero hardcoded academic facts.
 */
export function buildLearningCards(chunks: ChunkRecord[], regulationFilter?: string): LearningCard[] {
  const regulations = hydrateRegulationsFromChunks(chunks);
  const targets = regulationFilter
    ? regulations.filter((r) => r.id === regulationFilter)
    : regulations;

  const cards: LearningCard[] = [];

  for (const reg of targets) {
    for (const sec of reg.sections) {
      // Pick the richest non-empty chunk for this section
      const proseChunks = sec.chunks.filter((c) => c.chunkType !== 'table');
      const primary = (proseChunks.length > 0 ? proseChunks : sec.chunks).sort(
        (a, b) => b.charCount - a.charCount
      )[0];
      if (!primary) continue;

      const rawBody = stripChunkHeader(primary.text);
      const headingEscaped = sec.heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const cleanedBody = rawBody.replace(new RegExp(`^${headingEscaped}\\s*\\n*`, 'i'), '').trim();

      // Extract bulleted or sentence-level conditions verbatim from PDF text
      const bulletLines = cleanedBody
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^[•\-*]\s+/.test(line))
        .map((line) => line.replace(/^[•\-*]\s+/, '').trim())
        .filter((line) => line.length >= 18 && line.length <= 220);

      const plainLines = cleanedBody
        .replace(/\|[^|\n]+\|/g, ' ')
        .replace(/•\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      const sentences = plainLines
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 28 && !s.startsWith('---'));

      const explanation =
        sentences[0] && sentences[0].length <= 260
          ? sentences[0]
          : plainLines.slice(0, 240).trim() + (plainLines.length > 240 ? '…' : '');

      const conditions =
        bulletLines.length > 0
          ? bulletLines.slice(0, 3)
          : sentences.slice(1, 4).map((s) => (s.length > 180 ? `${s.slice(0, 177).trim()}…` : s));

      if (!explanation) continue;

      cards.push({
        id: `card_${primary.id}`,
        regulationId: reg.id,
        regulationTitle: reg.shortTitle,
        sectionTitle: primary.subsection ? `${sec.heading} — ${primary.subsection}` : sec.heading,
        pageNumber: primary.pageNumber,
        pdfPage: primary.pdfPage,
        explanation,
        conditions,
        suggestedQuestion: `Explain the "${sec.heading}" rule from page ${primary.pageNumber} in plain English with key conditions.`,
        hasTable: sec.chunks.some((c) => c.hasTable),
      });
    }
  }

  return cards;
}
