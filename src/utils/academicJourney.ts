import type { HydratedRegulation } from '../data/regulations';
import { formatChunkForReader } from '../data/regulations';

export interface JourneyStage {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  regulationId: string;
  pageLabel: string;
  firstPdfPage: number;
  officialRuleSummary: string[];
  guidanceNote: string;
  sections: Array<{
    heading: string;
    pageLabel: string;
    pdfPage: number;
    excerpt: string;
  }>;
  askQuestion: string;
  hasTable: boolean;
}

interface StageTemplate {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  regulationId: string;
  sectionFilter: string[];
  guidanceNote: string;
  askQuestion: string;
}

const STAGE_TEMPLATES: StageTemplate[] = [
  {
    id: 'stage-registration',
    order: 1,
    title: 'Registration & Credit Planning',
    subtitle: 'Course enrollment windows, credit limits, and prerequisite precedence.',
    regulationId: 'registration',
    sectionFilter: ['Registration Process', 'Course Credit Structure', 'Course Precedence'],
    guidanceNote:
      'Reading note: Verify your semester registration window and prerequisite clearances directly against the cited handbook pages before selecting courses.',
    askQuestion: 'What are the credit limits, add/drop windows, and prerequisite rules for registration?',
  },
  {
    id: 'stage-attendance',
    order: 2,
    title: 'Attendance & Eligibility',
    subtitle: 'Minimum attendance, condonation rules, waivers, and detention policy.',
    regulationId: 'attendance',
    sectionFilter: [
      'Attendance calculation in a course',
      'Attendance requirements leading to promotion',
      'Attendance-based marks',
      'Attendance waiver',
      'Course-based promotion and detention policy',
    ],
    guidanceNote:
      'Reading note: Attendance calculation and condonation exceptions are separate clauses — check both printed pages when evaluating your own standing.',
    askQuestion: 'How is attendance calculated and what are the rules for condonation, waivers, and detention?',
  },
  {
    id: 'stage-evaluation',
    order: 3,
    title: 'Semester Evaluation & Exams',
    subtitle: 'Sem-In & Sem-End assessment split, exam eligibility, and make-up exams.',
    regulationId: 'examinations',
    sectionFilter: [
      'Eligibility for appearing Sem-End Examination',
      'Assessment & Evaluation',
      'Semester-In Evaluation',
      'Semester-End Evaluation',
      'Make-up Exams',
      'Remedial Exams',
    ],
    guidanceNote:
      'Reading note: Pay close attention to passing thresholds specified separately for aggregate evaluation and the Semester-End component.',
    askQuestion: 'How are Semester-In and Semester-End evaluations structured and what is needed to pass?',
  },
  {
    id: 'stage-grading',
    order: 4,
    title: 'Grading, Revaluation & Improvement',
    subtitle: 'Absolute and relative grading scales, betterment, and answer-script review.',
    regulationId: 'grading',
    sectionFilter: ['Grading Process', 'Betterment', 'Revaluation'],
    guidanceNote:
      'Reading note: Confirm whether your course uses absolute or relative grading in the course handout, as the handbook specifies distinct conditions for each.',
    askQuestion: 'How do absolute grading, relative grading, betterment, and revaluation work?',
  },
  {
    id: 'stage-supplementary',
    order: 5,
    title: 'Supplementary & Recovery',
    subtitle: 'Options when you do not meet minimum passing marks or miss a component.',
    regulationId: 'grading',
    sectionFilter: ['Supplementary', 'Betterment'],
    guidanceNote:
      'Reading note: Check how supplementary or betterment attempts interact with degree class and Honors eligibility before registering.',
    askQuestion: 'Who is eligible for supplementary exams and how does it affect First Class with Distinction?',
  },
  {
    id: 'stage-progression',
    order: 6,
    title: 'Credit Progression & Degree Awards',
    subtitle: 'Honors, Minor, Double Major, MEES exit points, class, and graduation rules.',
    regulationId: 'degrees',
    sectionFilter: [
      'Academic Flexibilities',
      'Requirements for the award of Degree',
      'Multiple Entry and Exit System',
      'Award of Class',
      'Award of Medals',
    ],
    guidanceNote:
      'Reading note: Degree flexibilities carry additional credit and outcome requirements on top of the base B.Tech. criteria. Confirm final standing with the Dean of Academics.',
    askQuestion: 'What are the credit and CGPA requirements to graduate with a regular degree, Minor, Double Major, or Honors?',
  },
];

function extractRuleLines(rawText: string, heading: string, maxLines = 3): string[] {
  const cleaned = formatChunkForReader(rawText, heading)
    .replace(/\|[^\n]+\|/g, ' ')
    .replace(/[#*_`>]/g, '')
    .replace(/\r/g, '');
  const lines = cleaned
    .split('\n')
    .map((l) => l.replace(/^[-•\s]+/, '').trim())
    .filter((l) => l.length >= 28 && !/^[-:|]+$/.test(l));
  return lines.slice(0, maxLines);
}

/**
 * Derives Academic Journey stages strictly from live hydrated KLH_Document.pdf regulations.
 * Zero hardcoded academic facts — every excerpt and page reference comes from indexed chunks.
 */
export function buildAcademicJourneyStages(regulations: HydratedRegulation[]): JourneyStage[] {
  const byId = new Map<string, HydratedRegulation>();
  for (const r of regulations) byId.set(r.id, r);

  const stages: JourneyStage[] = [];
  for (const tpl of STAGE_TEMPLATES) {
    const reg = byId.get(tpl.regulationId);
    if (!reg) continue;

    const matchedSections = reg.sections.filter((sec) =>
      tpl.sectionFilter.some((f) => sec.heading.toLowerCase() === f.toLowerCase())
    );
    const chosenSections = matchedSections.length > 0 ? matchedSections : reg.sections.slice(0, 3);
    if (chosenSections.length === 0) continue;

    const allPages = Array.from(new Set(chosenSections.flatMap((s) => s.pages))).sort((a, b) => a - b);
    const allPdfPages = Array.from(new Set(chosenSections.flatMap((s) => s.pdfPages))).sort((a, b) => a - b);
    const pageLabel =
      allPages.length === 0
        ? reg.pageLabel
        : allPages.length === 1
        ? `p. ${allPages[0]}`
        : `pp. ${allPages[0]}–${allPages[allPages.length - 1]}`;

    const sectionItems = chosenSections.map((s) => {
      const candidateChunks = s.chunks.filter((c) => c.chunkType !== 'table');
      let lines: string[] = [];
      for (const ch of candidateChunks) {
        const extracted = extractRuleLines(ch.text, s.heading, 2).filter(
          (l) => l.toLowerCase() !== s.heading.toLowerCase()
        );
        if (extracted.length > 0) {
          lines = extracted;
          break;
        }
      }
      const fallbackChunk = candidateChunks[0] ?? s.chunks[0];
      const secPageLabel =
        s.pages.length === 1 ? `p. ${s.pages[0]}` : `pp. ${s.pages[0]}–${s.pages[s.pages.length - 1]}`;
      return {
        heading: s.heading,
        pageLabel: secPageLabel,
        pdfPage: s.pdfPages[0] ?? 1,
        excerpt:
          lines.join(' ') ||
          (fallbackChunk ? fallbackChunk.text.replace(/^\[Section:[^\]]+\]\n?/, '').slice(0, 180) : ''),
      };
    });

    const summaryLines: string[] = [];
    for (const s of chosenSections) {
      for (const ch of s.chunks) {
        if (ch.chunkType === 'table') continue;
        for (const line of extractRuleLines(ch.text, s.heading, 2)) {
          if (summaryLines.length < 3 && !summaryLines.includes(line)) {
            summaryLines.push(line);
          }
        }
        if (summaryLines.length >= 3) break;
      }
      if (summaryLines.length >= 3) break;
    }

    stages.push({
      id: tpl.id,
      order: tpl.order,
      title: tpl.title,
      subtitle: tpl.subtitle,
      regulationId: tpl.regulationId,
      pageLabel,
      firstPdfPage: allPdfPages[0] ?? reg.firstPdfPage,
      officialRuleSummary: summaryLines,
      guidanceNote: tpl.guidanceNote,
      sections: sectionItems,
      askQuestion: tpl.askQuestion,
      hasTable: chosenSections.some((s) => s.chunks.some((c) => c.hasTable)),
    });
  }

  return stages;
}
