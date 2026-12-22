import type { ChunkRecord } from '../types/rag';

export interface RegulationGroupDef {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  iconName:
    | 'calendar'
    | 'file-check'
    | 'bar-chart'
    | 'layers'
    | 'award'
    | 'arrow-left-right'
    | 'shield'
    | 'book-open';
  sections: string[];
  suggestedQuestion: string;
}

export interface HydratedRegulation {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  iconName: RegulationGroupDef['iconName'];
  suggestedQuestion: string;
  sections: Array<{
    heading: string;
    chunks: ChunkRecord[];
    pages: number[];
    pdfPages: number[];
  }>;
  pages: number[];
  pageLabel: string;
  firstPdfPage: number;
  summaryExcerpt: string;
  hasTable: boolean;
  chunkCount: number;
}

/**
 * Category mappings referencing ONLY the exact section headings present inside
 * KLH_Document.pdf (data/vector_store.json). No academic rules or answers are hardcoded;
 * every summary, excerpt, page range, and full text block is hydrated live from indexed chunks.
 */
export const REGULATION_GROUP_DEFS: RegulationGroupDef[] = [
  {
    id: 'attendance',
    title: 'Attendance & Condonation',
    shortTitle: 'Attendance',
    description: 'Minimum attendance, condonation, waivers, marks, and detention policies.',
    iconName: 'calendar',
    sections: [
      'Attendance calculation in a course',
      'Attendance requirements leading to promotion',
      'Attendance-based marks',
      'Attendance waiver',
      'Compensatory (Extra) attendance policy',
      'Course-based promotion and detention policy',
    ],
    suggestedQuestion: 'Can you explain the attendance and condonation rules in simple language?',
  },
  {
    id: 'examinations',
    title: 'Examinations & Assessment',
    shortTitle: 'Examinations',
    description: 'Eligibility, Sem-In & Sem-End evaluation, make-up, and remedial exams.',
    iconName: 'file-check',
    sections: [
      'Eligibility for appearing Sem-End Examination',
      'Assessment & Evaluation',
      'Semester-In Evaluation',
      'Semester-End Evaluation',
      'Absence in Assessment and Examination',
      'Make-up Exams',
      'Remedial Exams',
      'Remedial Classes Policy',
      'Assessment of Project/Research based Courses',
    ],
    suggestedQuestion:
      'How are Semester-In and Semester-End marks split and what is required to pass?',
  },
  {
    id: 'grading',
    title: 'Evaluation & Grading',
    shortTitle: 'Grading',
    description: 'Absolute & relative grading tables, betterment, supplementary, and revaluation.',
    iconName: 'bar-chart',
    sections: [
      'Grading Process',
      'Course handout',
      'Betterment',
      'Supplementary',
      'Revaluation',
    ],
    suggestedQuestion: 'How do absolute grading and relative grading work under KLH regulations?',
  },
  {
    id: 'degrees',
    title: 'Minor, Double Major & Degrees',
    shortTitle: 'Degrees & Awards',
    description: 'Honors, specializations, degree requirements, MEES, classes, and medals.',
    iconName: 'award',
    sections: [
      'Academic Flexibilities',
      'Requirements for the award of Degree',
      'Multiple Entry and Exit System',
      'Academic Bank of Credits',
      'Award of Class',
      'Award of Medals',
      'Semester Promotion policy',
    ],
    suggestedQuestion:
      'What are the requirements for a Minor degree, Double Major, and Honors flexibility?',
  },
  {
    id: 'registration',
    title: 'Registration, Credits & Courses',
    shortTitle: 'Registration',
    description: 'Credit limits, add/drop windows, L-T-P-S structure, MOOCs, and course categories.',
    iconName: 'layers',
    sections: [
      'Registration Process',
      'Course Credit Structure',
      'Course Precedence',
      'Credit Transfer',
      'Course Flexibilities',
      'Course Categories',
    ],
    suggestedQuestion:
      'What are the credit limits and add/drop rules for regular semesters and summer term?',
  },
  {
    id: 'branch-transfer',
    title: 'Branch Transfer & Admissions',
    shortTitle: 'Branch Transfer',
    description: 'Branch change eligibility, admission criteria, and program structure.',
    iconName: 'arrow-left-right',
    sections: [
      'Branch Transfer',
      'Admission Eligibility Criteria',
      'Program Rules & Regulations',
      'Program Structure and Curriculum',
    ],
    suggestedQuestion: 'Who is eligible to transfer branches and when does it take effect?',
  },
  {
    id: 'discipline',
    title: 'Conduct, Malpractice & Plagiarism',
    shortTitle: 'Conduct & Penalties',
    description: 'Exam malpractice clauses, plagiarism offense penalties, and rustication policy.',
    iconName: 'shield',
    sections: [
      'Malpractice penalty policy',
      'Plagiarism Penalty Policy',
      'Rustication policy',
    ],
    suggestedQuestion: 'What are the examination malpractice clauses and plagiarism penalties?',
  },
  {
    id: 'reference',
    title: 'Counselling, Outcomes & FAQs',
    shortTitle: 'Handbook & FAQs',
    description: 'Mentor-mentee counselling, PEOs, POs/PSOs, terminology glossary, and FAQs.',
    iconName: 'book-open',
    sections: [
      'Counselling procedure',
      'Mentor-Mentee allocation',
      'Program Educational Objectives (PEOs)',
      'PEOs',
      'Program Outcomes & Program Specific Outcomes (PO & PSO)',
      'PO & PSO',
      'Terminology',
      'FAQs',
    ],
    suggestedQuestion: 'How does the KLH mentor-mentee counselling procedure work?',
  },
];

export function stripChunkHeader(text: string): string {
  return text.replace(/^\[Section:[^\]]+\]\n?/, '').trim();
}

export function formatChunkForReader(text: string, heading: string): string {
  let body = stripChunkHeader(text);
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  body = body.replace(new RegExp(`^${escaped}\\s*\\n+`, 'i'), '').trim();
  // Convert PDF-extracted bullet lines ("• Item") into proper GFM lists ("- Item")
  body = body.replace(/(^|\n)[ \t]*•[ \t]+/g, '$1- ');
  return body;
}

function formatPageRange(pages: number[]): string {
  if (pages.length === 0) return '—';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (sorted.length === 1) return `p. ${sorted[0]}`;
  // Detect contiguous ranges cleanly
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return `pp. ${ranges.join(', ')}`;
}

function buildExcerptFromChunks(chunks: ChunkRecord[]): string {
  const candidates = chunks.filter((c) => c.chunkType !== 'table');
  let body = '';
  for (const ch of candidates.length > 0 ? candidates : chunks) {
    const headingEscaped = ch.section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const subEscaped = ch.subsection ? ch.subsection.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
    let cleaned = stripChunkHeader(ch.text)
      .replace(new RegExp(`^${headingEscaped}\\s*\\n*`, 'i'), '')
      .trim();
    if (subEscaped) {
      cleaned = cleaned.replace(new RegExp(`^${subEscaped}\\s*\\n*`, 'i'), '').trim();
    }
    cleaned = cleaned
      .replace(/•\s*/g, '')
      .replace(/\|[^|\n]+\|/g, ' ')
      .replace(/[#*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 65) {
      body = cleaned;
      break;
    }
    if (!body && cleaned.length > 0) body = cleaned;
  }
  if (!body) return '';
  if (body.length <= 165) return body;
  const cut = body.slice(0, 165);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Hydrates regulation category cards directly from the live vector-store chunks.
 * Automatically omits any category or section that has zero matching chunks.
 */
export function hydrateRegulationsFromChunks(chunks: ChunkRecord[]): HydratedRegulation[] {
  const bySection = new Map<string, ChunkRecord[]>();
  for (const chunk of chunks) {
    const list = bySection.get(chunk.section) ?? [];
    list.push(chunk);
    bySection.set(chunk.section, list);
  }

  const results: HydratedRegulation[] = [];
  for (const def of REGULATION_GROUP_DEFS) {
    const sections = def.sections
      .map((heading) => {
        const list = (bySection.get(heading) ?? []).slice().sort((a, b) => {
          if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
          return a.chunkIndexOnPage - b.chunkIndexOnPage;
        });
        if (list.length === 0) return null;
        return {
          heading,
          chunks: list,
          pages: Array.from(new Set(list.map((c) => c.pageNumber))).sort((a, b) => a - b),
          pdfPages: Array.from(new Set(list.map((c) => c.pdfPage))).sort((a, b) => a - b),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    if (sections.length === 0) continue;

    const allChunks = sections.flatMap((s) => s.chunks);
    const pages = Array.from(new Set(allChunks.map((c) => c.pageNumber))).sort((a, b) => a - b);
    const pdfPages = Array.from(new Set(allChunks.map((c) => c.pdfPage))).sort((a, b) => a - b);

    results.push({
      id: def.id,
      title: def.title,
      shortTitle: def.shortTitle,
      description: def.description,
      iconName: def.iconName,
      suggestedQuestion: def.suggestedQuestion,
      sections,
      pages,
      pageLabel: formatPageRange(pages),
      firstPdfPage: pdfPages[0] ?? 1,
      summaryExcerpt: buildExcerptFromChunks(allChunks),
      hasTable: allChunks.some((c) => c.hasTable),
      chunkCount: allChunks.length,
    });
  }

  return results;
}
