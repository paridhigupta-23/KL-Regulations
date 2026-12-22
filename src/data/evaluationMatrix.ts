export interface EvaluationCriterionMeta {
  id: 'answers_10' | 'citations' | 'unseen_oos' | 'usability' | 'code_quality';
  title: string;
  shortTitle: string;
  maxMarks: number;
  description: string;
}

export interface ExpectedFact {
  id: string;
  label: string;
  /** Keywords where ALL tokens in at least one group must appear (case-insensitive). */
  keywordGroups: string[][];
  /** Printed page number shown in the PDF footer (2–29). */
  pageNumber: number;
  /** Physical 1-indexed PDF page number used for #page= links (1–28). */
  pdfPage: number;
}

export type EvaluationCategory = 'compulsory' | 'unseen' | 'out_of_scope';

export interface EvaluationTestCase {
  id: string;
  code: string;
  category: EvaluationCategory;
  topic: string;
  question: string;
  sectionHints: string[];
  expectedPages: number[];
  expectedPdfPages: number[];
  expectedFacts: ExpectedFact[];
  /** For out-of-scope cases: short explanation of why KLH_Document.pdf does not cover it. */
  oosReason?: string;
}

export interface DemoWalkthroughStep {
  stepNumber: number;
  title: string;
  shortLabel: string;
  instruction: string;
  actionType:
    | 'ask_compulsory'
    | 'inspect_answer'
    | 'open_citation'
    | 'ask_unseen'
    | 'reveal_expected'
    | 'ask_oos'
    | 'verify_refusal'
    | 'open_summary';
  defaultCaseId?: string;
}

/**
 * Official GENesis AI 1.0 Problem Statement 1 Evaluation Matrix (100 Marks total).
 */
export const EVALUATION_CRITERIA: EvaluationCriterionMeta[] = [
  {
    id: 'answers_10',
    title: 'Correct and complete answers to the 10 test queries',
    shortTitle: '10 Test Queries',
    maxMarks: 40,
    description:
      'Live accuracy, completeness, and absence of unsupported claims across all 10 official PS1 test questions.',
  },
  {
    id: 'citations',
    title: 'Correct source citations',
    shortTitle: 'Source Citations',
    maxMarks: 20,
    description:
      'Claim-level verification distinguishing correct citations, missing citations, invalid IDs/pages, and valid pages that do not support the claim.',
  },
  {
    id: 'unseen_oos',
    title: 'Unseen and out-of-scope questions',
    shortTitle: 'Unseen & Out-of-Scope',
    maxMarks: 15,
    description:
      'Generalization on untested KLH_Document.pdf rules and clean refusal (without hallucinated facts or citations) on unsupported topics.',
  },
  {
    id: 'usability',
    title: 'Portal usability',
    shortTitle: 'Portal Usability',
    maxMarks: 15,
    description:
      'Student-friendly plain-English chat, clickable PDF evidence opening to exact pages, regulations browser, responsive desktop and mobile layout.',
  },
  {
    id: 'code_quality',
    title: 'Code quality and explanation',
    shortTitle: 'Code & Explanation',
    maxMarks: 10,
    description:
      'Modular TypeScript architecture, live hybrid RAG pipeline, automated unit tests, and honest documentation (README, ARCHITECTURE, TEST_RESULTS, TECHNICAL_NOTE).',
  },
];

/**
 * Exact 10 compulsory PS1 test queries from the hackathon handout.
 * Expected facts are derived directly from KLH_Document.pdf (printed pp. 2–29 / PDF pp. 1–28).
 */
export const COMPULSORY_TEST_CASES: EvaluationTestCase[] = [
  {
    id: 'Q1',
    code: 'Q1',
    category: 'compulsory',
    topic: 'Minimum attendance',
    question:
      'What is the minimum attendance needed for course promotion and to write the semester-end exam?',
    sectionHints: ['Attendance requirements leading to promotion', 'FAQs'],
    expectedPages: [12, 28],
    expectedPdfPages: [11, 27],
    expectedFacts: [
      {
        id: 'q1-85',
        label: '85% minimum attendance threshold',
        keywordGroups: [['85%'], ['85 percent'], ['85 %']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'q1-promotion-exam',
        label: 'Applies to both course promotion and semester-end exam',
        keywordGroups: [
          ['promotion', 'semester-end'],
          ['promotion', 'semester end'],
          ['promotion', 'sem-end'],
        ],
        pageNumber: 12,
        pdfPage: 11,
      },
    ],
  },
  {
    id: 'Q2',
    code: 'Q2',
    category: 'compulsory',
    topic: 'Medical condonation & attendance marks',
    question:
      'I have 78% attendance because of a medical emergency. Can I write the semester-end exam, what must I do, and will I get attendance marks?',
    sectionHints: ['Attendance requirements leading to promotion', 'Attendance-based marks'],
    expectedPages: [12, 28],
    expectedPdfPages: [11, 27],
    expectedFacts: [
      {
        id: 'q2-condonation',
        label: 'Eligible for up to 10% medical condonation (75%–84% range covers 78%)',
        keywordGroups: [['10%', 'condonation'], ['condonation', '75%'], ['condonation', 'eligible']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'q2-principal',
        label: 'Approved by Principal, College of Engineering',
        keywordGroups: [['principal']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'q2-docs-week',
        label: 'Submit medical documentation within a week',
        keywordGroups: [
          ['document', 'week'],
          ['documentation', 'week'],
        ],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'q2-fee',
        label: 'Condonation fee is required',
        keywordGroups: [['fee']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'q2-zero-marks',
        label: 'Zero attendance marks below 85% even with condonation',
        keywordGroups: [
          ['zero', 'marks'],
          ['0', 'marks'],
          ['no attendance marks'],
        ],
        pageNumber: 12,
        pdfPage: 11,
      },
    ],
  },
  {
    id: 'Q3',
    code: 'Q3',
    category: 'compulsory',
    topic: 'Sem-In & Sem-End evaluation',
    question:
      'In the College of Engineering, how are marks split between Semester-In and Semester-End evaluation, and what is needed to pass?',
    sectionHints: ['Assessment & Evaluation', 'Semester-In Evaluation'],
    expectedPages: [13, 14],
    expectedPdfPages: [12, 13],
    expectedFacts: [
      {
        id: 'q3-60-semin',
        label: '60% weightage for Semester-In evaluation (A)',
        keywordGroups: [['60%'], ['60 percent'], ['60']],
        pageNumber: 13,
        pdfPage: 12,
      },
      {
        id: 'q3-40-semend',
        label: '40% weightage for Semester-End examination (B)',
        keywordGroups: [['40%'], ['40 percent']],
        pageNumber: 13,
        pdfPage: 12,
      },
      {
        id: 'q3-pass-total',
        label: 'Minimum 40% combined in (A+B) to pass',
        keywordGroups: [
          ['40%', 'a+b'],
          ['40%', 'combined'],
          ['40%', 'total'],
          ['40%', 'overall'],
          ['40%', 'aggregate'],
          ['40%', 'a + b'],
        ],
        pageNumber: 13,
        pdfPage: 12,
      },
      {
        id: 'q3-pass-b',
        label: 'Minimum 40% specifically in Semester-End exam (B)',
        keywordGroups: [
          ['40%', 'semester-end'],
          ['40%', 'sem end'],
          ['40%', 'sem-end'],
          ['40%', 'b'],
        ],
        pageNumber: 13,
        pdfPage: 12,
      },
    ],
  },
  {
    id: 'Q4',
    code: 'Q4',
    category: 'compulsory',
    topic: 'Absolute & relative grading',
    question:
      'Under absolute grading, what letter grade and grade point does 72% get? When can relative grading be used?',
    sectionHints: ['Grading Process'],
    expectedPages: [16],
    expectedPdfPages: [15],
    expectedFacts: [
      {
        id: 'q4-grade-a',
        label: '72% maps to Letter Grade A (Very Good, 70–79%)',
        keywordGroups: [
          ['grade', 'a'],
          ['letter grade', 'a'],
          ['"a"'],
          ['**a**'],
        ],
        pageNumber: 16,
        pdfPage: 15,
      },
      {
        id: 'q4-gp-8',
        label: 'Grade Point 8',
        keywordGroups: [['8', 'grade point'], ['point', '8'], ['gp', '8'], ['8']],
        pageNumber: 16,
        pdfPage: 15,
      },
      {
        id: 'q4-rel-25',
        label: 'Relative grading applies when section has >= 25 registered students',
        keywordGroups: [['25']],
        pageNumber: 16,
        pdfPage: 15,
      },
      {
        id: 'q4-approval',
        label: 'Course Coordinator decides with Dean Academics approval (in course handout)',
        keywordGroups: [
          ['dean'],
          ['coordinator'],
        ],
        pageNumber: 16,
        pdfPage: 15,
      },
    ],
  },
  {
    id: 'Q5',
    code: 'Q5',
    category: 'compulsory',
    topic: 'First Class with Distinction & supplementary',
    question:
      'What are the conditions for First Class with Distinction, and does taking a supplementary exam affect it?',
    sectionHints: ['Award of Class', 'Supplementary'],
    expectedPages: [11, 18],
    expectedPdfPages: [10, 17],
    expectedFacts: [
      {
        id: 'q5-cgpa',
        label: 'CGPA >= 7.75',
        keywordGroups: [['7.75']],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q5-first-attempt',
        label: 'Cleared all courses in first attempt',
        keywordGroups: [['first attempt']],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q5-min-duration',
        label: 'Completed within minimum prescribed program duration',
        keywordGroups: [
          ['minimum', 'duration'],
          ['minimum', 'years'],
        ],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q5-supp-ineligible',
        label: 'Taking supplementary makes student NOT eligible for First Class with Distinction',
        keywordGroups: [
          ['not eligible', 'distinction'],
          ['not eligible', 'supplementary'],
          ['ineligible'],
          ['disqualif'],
          ['cannot', 'distinction'],
        ],
        pageNumber: 18,
        pdfPage: 17,
      },
    ],
  },
  {
    id: 'Q6',
    code: 'Q6',
    category: 'compulsory',
    topic: 'Betterment & Honors',
    question:
      'Who is eligible for a betterment exam, and how does it affect an Honors degree?',
    sectionHints: ['Betterment'],
    expectedPages: [17],
    expectedPdfPages: [16],
    expectedFacts: [
      {
        id: 'q6-theory',
        label: 'Theory part only of a passed course',
        keywordGroups: [['theory']],
        pageNumber: 17,
        pdfPage: 16,
      },
      {
        id: 'q6-cgpa',
        label: 'CGPA <= 6.75',
        keywordGroups: [['6.75']],
        pageNumber: 17,
        pdfPage: 16,
      },
      {
        id: 'q6-grade-c',
        label: 'Course grade <= C',
        keywordGroups: [
          ['"c"'],
          ["'c'"],
          ['grade', 'c'],
          ['lower than', 'c'],
          ['equal to', 'c'],
        ],
        pageNumber: 17,
        pdfPage: 16,
      },
      {
        id: 'q6-exclusions',
        label: 'Excludes 0-0-X-X, internships, seminar, term paper, project, capstone, practice school',
        keywordGroups: [
          ['0-0-x-x'],
          ['internship'],
          ['capstone'],
          ['project'],
        ],
        pageNumber: 17,
        pdfPage: 16,
      },
      {
        id: 'q6-honors',
        label: 'NOT eligible for Degree with Honors if opting for betterment',
        keywordGroups: [
          ['not eligible', 'honors'],
          ['ineligible', 'honors'],
          ['lose', 'honors'],
          ['cannot', 'honors'],
        ],
        pageNumber: 17,
        pdfPage: 16,
      },
    ],
  },
  {
    id: 'Q7',
    code: 'Q7',
    category: 'compulsory',
    topic: 'Regular & summer credit limits',
    question:
      'What is the maximum number of credits I can register for in a regular semester and in the summer term?',
    sectionHints: ['Registration Process', 'Summer Term Registration', 'FAQs'],
    expectedPages: [6, 7, 29],
    expectedPdfPages: [5, 6, 28],
    expectedFacts: [
      {
        id: 'q7-regular-30',
        label: 'Maximum 30 credits per regular semester',
        keywordGroups: [['30']],
        pageNumber: 6,
        pdfPage: 5,
      },
      {
        id: 'q7-summer-12',
        label: 'Maximum 12 credits in the summer term',
        keywordGroups: [['12']],
        pageNumber: 7,
        pdfPage: 6,
      },
    ],
  },
  {
    id: 'Q8',
    code: 'Q8',
    category: 'compulsory',
    topic: 'Minor vs Double Major',
    question:
      'What is the difference between a Minor degree and a Double Major in additional credits required?',
    sectionHints: ['Program Add-ons'],
    expectedPages: [5],
    expectedPdfPages: [4],
    expectedFacts: [
      {
        id: 'q8-minor-20',
        label: 'Minor requires 20 additional credits (from another discipline)',
        keywordGroups: [
          ['20', 'minor'],
          ['minor', '20'],
        ],
        pageNumber: 5,
        pdfPage: 4,
      },
      {
        id: 'q8-double-40',
        label: 'Double Major requires 40 additional credits (second major stream)',
        keywordGroups: [
          ['40', 'double'],
          ['double', '40'],
          ['40', 'second major'],
        ],
        pageNumber: 5,
        pdfPage: 4,
      },
    ],
  },
  {
    id: 'Q9',
    code: 'Q9',
    category: 'compulsory',
    topic: 'Examination malpractice penalties',
    question:
      'What are the penalties for copying from unauthorised material and for impersonation in an examination?',
    sectionHints: ['Malpractice penalty policy'],
    expectedPages: [21, 22],
    expectedPdfPages: [20, 21],
    expectedFacts: [
      {
        id: 'q9-copy-cancel',
        label: 'Copying (Clause 3): expulsion + cancellation of that subject performance',
        keywordGroups: [
          ['expulsion', 'cancellation'],
          ['expelled', 'cancel'],
          ['that subject'],
        ],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'q9-copy-fine',
        label: 'Copying fine of Rs. 1000',
        keywordGroups: [['1000'], ['1,000']],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'q9-imp-cancel-all',
        label: 'Impersonation (Clause 6): both expelled; original candidate cancelled in ALL subjects (incl. practical/project)',
        keywordGroups: [
          ['all subjects'],
          ['impersonator', 'expelled'],
        ],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'q9-imp-bar-2sem',
        label: 'Barred from exams for two consecutive semesters',
        keywordGroups: [
          ['two consecutive semesters'],
          ['2 consecutive semesters'],
          ['two', 'semesters'],
        ],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'q9-imp-police',
        label: 'Outsider impersonator handed over to the police',
        keywordGroups: [['police']],
        pageNumber: 22,
        pdfPage: 21,
      },
    ],
  },
  {
    id: 'Q10',
    code: 'Q10',
    category: 'compulsory',
    topic: 'Branch transfer',
    question:
      'Can I change my branch? Who is eligible, and from which semester does the change take effect?',
    sectionHints: ['Branch Transfer', 'FAQs'],
    expectedPages: [10, 11, 28],
    expectedPdfPages: [9, 10, 27],
    expectedFacts: [
      {
        id: 'q10-top1',
        label: 'Top 1% (by CGPA until 2nd sem) may change to any branch in discipline',
        keywordGroups: [['1%']],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q10-cgpa8',
        label: 'Students passing all 1st & 2nd sem courses with CGPA >= 8 may apply (KLEF discretion)',
        keywordGroups: [['8', 'cgpa'], ['cgpa', '8'], ['>= 8']],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q10-3rd-sem',
        label: 'Effective from the third semester (after 2nd semester; not permitted thereafter)',
        keywordGroups: [
          ['third semester'],
          ['3rd semester'],
        ],
        pageNumber: 11,
        pdfPage: 10,
      },
      {
        id: 'q10-seats-binding',
        label: 'Subject to seat availability and final/binding once offered',
        keywordGroups: [
          ['seat availability'],
          ['binding'],
          ['refuse'],
        ],
        pageNumber: 11,
        pdfPage: 10,
      },
    ],
  },
];

/**
 * 9 genuinely distinct unseen PDF-derived questions covering sections NOT tested by Q1–Q10.
 * Expected facts are hidden in the Student Evaluation Demo until AFTER the live answer finishes.
 */
export const UNSEEN_TEST_CASES: EvaluationTestCase[] = [
  {
    id: 'U1',
    code: 'U1',
    category: 'unseen',
    topic: 'L-T-P-S credit values & prerequisites',
    question:
      'How many credits are assigned per hour of Lecture, Tutorial, Practical, and Skill-based practice under L-T-P-S, and can I register for a course without passing its prerequisite?',
    sectionHints: ['Course Credit Structure', 'Course Precedence', 'FAQs'],
    expectedPages: [4, 29],
    expectedPdfPages: [3, 28],
    expectedFacts: [
      {
        id: 'u1-lt-1',
        label: 'Lecture or Tutorial hour = 1 credit',
        keywordGroups: [['1 credit'], ['1.0 credit']],
        pageNumber: 4,
        pdfPage: 3,
      },
      {
        id: 'u1-p-05',
        label: 'Practical hour = 0.5 credits',
        keywordGroups: [['0.5']],
        pageNumber: 4,
        pdfPage: 3,
      },
      {
        id: 'u1-s-025',
        label: 'Skill-based practice hour = 0.25 credits',
        keywordGroups: [['0.25']],
        pageNumber: 4,
        pdfPage: 3,
      },
      {
        id: 'u1-prereq',
        label: 'Must be promoted in prerequisite course(s) before registering',
        keywordGroups: [
          ['no', 'pre-requisite'],
          ['no', 'prerequisite'],
          ['must', 'promoted'],
          ['must', 'promote'],
        ],
        pageNumber: 4,
        pdfPage: 3,
      },
    ],
  },
  {
    id: 'U2',
    code: 'U2',
    category: 'unseen',
    topic: 'Add/Drop window & withdrawal substitution',
    question:
      'How long do I have to add, drop, or change a course after classes begin, and if I withdraw from a course, within how many working days can I choose a substitute?',
    sectionHints: ['Registration Process', 'Terminology — Course Withdrawal'],
    expectedPages: [6, 24],
    expectedPdfPages: [5, 23],
    expectedFacts: [
      {
        id: 'u2-add-1w',
        label: 'One-week window to add a course',
        keywordGroups: [['one-week'], ['one week'], ['1 week'], ['1-week']],
        pageNumber: 6,
        pdfPage: 5,
      },
      {
        id: 'u2-drop-2w',
        label: 'Two-week window to drop or change courses',
        keywordGroups: [['two-week'], ['two week'], ['2 week'], ['2-week']],
        pageNumber: 6,
        pdfPage: 5,
      },
      {
        id: 'u2-sub-5d',
        label: '5 working days from withdrawal to choose a substitute course',
        keywordGroups: [['5 working days'], ['five working days']],
        pageNumber: 24,
        pdfPage: 23,
      },
    ],
  },
  {
    id: 'U3',
    code: 'U3',
    category: 'unseen',
    topic: 'Degree award requirements',
    question:
      'Besides earning the minimum credits, what minimum CGPA, internships, certifications, and time limits are required to be awarded a B.Tech. degree?',
    sectionHints: ['Requirements for the award of Degree'],
    expectedPages: [9, 10],
    expectedPdfPages: [8, 9],
    expectedFacts: [
      {
        id: 'u3-cgpa',
        label: 'Minimum CGPA of 5.25',
        keywordGroups: [['5.25']],
        pageNumber: 10,
        pdfPage: 9,
      },
      {
        id: 'u3-internships',
        label: 'Both Social Internship and Technical Internship',
        keywordGroups: [['social', 'technical']],
        pageNumber: 10,
        pdfPage: 9,
      },
      {
        id: 'u3-certs',
        label: 'At least 3 global certifications/VAC (+1 extra for Honors) + 1 yoga/sports/fine arts',
        keywordGroups: [
          ['three', 'global'],
          ['3', 'global'],
          ['three', 'certifications'],
        ],
        pageNumber: 9,
        pdfPage: 8,
      },
      {
        id: 'u3-timelimit',
        label: 'Minimum 8 regular semesters and maximum 8 years',
        keywordGroups: [['8 regular'], ['8 years']],
        pageNumber: 10,
        pdfPage: 9,
      },
    ],
  },
  {
    id: 'U4',
    code: 'U4',
    category: 'unseen',
    topic: 'Multiple Entry & Exit System (MEES)',
    question:
      'Under the Multiple Entry and Exit System (MEES), what award and credit requirements apply if a student exits after Year 2, and what CGPA is needed to enter Year 4 for B.Tech.?',
    sectionHints: ['Multiple Entry and Exit System'],
    expectedPages: [10],
    expectedPdfPages: [9],
    expectedFacts: [
      {
        id: 'u4-diploma',
        label: 'Year 2 exit awards a Diploma (Level 6)',
        keywordGroups: [['diploma']],
        pageNumber: 10,
        pdfPage: 9,
      },
      {
        id: 'u4-credits',
        label: '80 credits + 4 skill development credits (at least 40 at Level 6)',
        keywordGroups: [['80'], ['4 skill']],
        pageNumber: 10,
        pdfPage: 9,
      },
      {
        id: 'u4-y4-cgpa',
        label: 'Year 4 entry requires a three-year B.Sc. with minimum CGPA 7.5',
        keywordGroups: [['7.5']],
        pageNumber: 10,
        pdfPage: 9,
      },
    ],
  },
  {
    id: 'U5',
    code: 'U5',
    category: 'unseen',
    topic: 'Attendance waiver & compensatory limit',
    question:
      'Who qualifies for the Academic Excellence attendance waiver and how many courses does it cover? Also, what is the limit on compensatory (extra) attendance and does it apply in summer term?',
    sectionHints: ['Attendance waiver', 'Compensatory (Extra) attendance policy'],
    expectedPages: [12, 13],
    expectedPdfPages: [11, 12],
    expectedFacts: [
      {
        id: 'u5-90',
        label: 'CGPA and SGPA of 9.00 or higher in the previous semester',
        keywordGroups: [['9.00'], ['9.0']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'u5-3courses',
        label: 'Up to three courses (with prior Dean Academics approval)',
        keywordGroups: [['three courses'], ['3 courses']],
        pageNumber: 12,
        pdfPage: 11,
      },
      {
        id: 'u5-comp-10',
        label: 'Compensatory attendance limited to 10% of total classes per course per semester',
        keywordGroups: [['10%']],
        pageNumber: 13,
        pdfPage: 12,
      },
      {
        id: 'u5-no-summer',
        label: 'Does NOT apply to the summer term',
        keywordGroups: [
          ['does not apply', 'summer'],
          ["doesn't apply", 'summer'],
          ['not apply', 'summer'],
          ['not applicable', 'summer'],
        ],
        pageNumber: 13,
        pdfPage: 12,
      },
    ],
  },
  {
    id: 'U6',
    code: 'U6',
    category: 'unseen',
    topic: 'Remedial classes & remedial exams',
    question:
      'Who is eligible for remedial exams, what attendance is required in remedial classes, and are remedial exams held for Semester-In II or laboratory exams?',
    sectionHints: ['Remedial Exams', 'Remedial Classes Policy'],
    expectedPages: [15],
    expectedPdfPages: [14],
    expectedFacts: [
      {
        id: 'u6-below60',
        label: 'Students scoring less than 60% on Semester-In Exam I (or absent)',
        keywordGroups: [['60%'], ['60 percent']],
        pageNumber: 15,
        pdfPage: 14,
      },
      {
        id: 'u6-att85',
        label: 'Minimum 85% attendance in remedial classes',
        keywordGroups: [['85%']],
        pageNumber: 15,
        pdfPage: 14,
      },
      {
        id: 'u6-33',
        label: 'Remedial classes equal 33% of regular classes held before Sem-In I',
        keywordGroups: [['33%'], ['33 percent']],
        pageNumber: 15,
        pdfPage: 14,
      },
      {
        id: 'u6-no-semin2-lab',
        label: 'No remedial exams for Semester-In II or laboratory exams',
        keywordGroups: [
          ['no remedial', 'semester in ii'],
          ['no remedial', 'sem-in ii'],
          ['no remedial', 'sem in ii'],
          ['no remedial', 'laboratory'],
          ['not', 'laboratory'],
        ],
        pageNumber: 15,
        pdfPage: 14,
      },
    ],
  },
  {
    id: 'U7',
    code: 'U7',
    category: 'unseen',
    topic: 'Revaluation scope & instant supplementary',
    question:
      'Can I apply for revaluation of a lab, project, or seminar course? And if I get an F grade, when is the instant supplementary exam provided?',
    sectionHints: ['Revaluation', 'Semester-In Evaluation', 'Semester-End Evaluation'],
    expectedPages: [14, 18],
    expectedPdfPages: [13, 17],
    expectedFacts: [
      {
        id: 'u7-no-reval',
        label: 'No revaluation for Lab/Practical/skilling, project, viva voce, seminar, design, or mini-project',
        keywordGroups: [
          ['no provision', 'lab'],
          ['no', 'revaluation'],
          ['cannot', 'revaluation'],
          ['not available', 'lab'],
          ['not permitted', 'lab'],
        ],
        pageNumber: 18,
        pdfPage: 17,
      },
      {
        id: 'u7-fortnight',
        label: 'Instant supplementary (Sem-End component only) within a fortnight of result declaration',
        keywordGroups: [['fortnight']],
        pageNumber: 14,
        pdfPage: 13,
      },
    ],
  },
  {
    id: 'U8',
    code: 'U8',
    category: 'unseen',
    topic: 'MOOCs credit transfer & Academic Counselling Board',
    question:
      'What percentage of minimum graduation credits can I earn through MOOCs, and under what conditions is a student placed under the Academic Counselling Board (ACB)?',
    sectionHints: ['Credit Transfer Through MOOCs', 'Academic Counselling Board'],
    expectedPages: [19, 21],
    expectedPdfPages: [18, 20],
    expectedFacts: [
      {
        id: 'u8-mooc-20pct',
        label: 'Up to 20% of minimum graduation credits through recommended MOOCs',
        keywordGroups: [['20%'], ['20 percent']],
        pageNumber: 19,
        pdfPage: 18,
      },
      {
        id: 'u8-mooc-extra20',
        label: 'Additional 20 credits possible for Minor/Honors (prior Dean approval; or min CGPA 7.5)',
        keywordGroups: [['20 credits']],
        pageNumber: 19,
        pdfPage: 18,
      },
      {
        id: 'u8-acb-cgpa6',
        label: 'ACB triggered if CGPA < 6.00',
        keywordGroups: [['6.00'], ['6.0'], ['less than 6']],
        pageNumber: 21,
        pdfPage: 20,
      },
      {
        id: 'u8-acb-multiple',
        label: 'OR F grade / Detained in multiple courses',
        keywordGroups: [
          ['f grade', 'multiple'],
          ['detained', 'multiple'],
        ],
        pageNumber: 21,
        pdfPage: 20,
      },
    ],
  },
  {
    id: 'U9',
    code: 'U9',
    category: 'unseen',
    topic: 'Plagiarism penalty policy',
    question:
      'What are the penalties for a first-time minor plagiarism offense versus a second and third offense, and how is plagiarism handled in group work?',
    sectionHints: ['Plagiarism Penalty Policy'],
    expectedPages: [22, 23],
    expectedPdfPages: [21, 22],
    expectedFacts: [
      {
        id: 'u9-1st-minor',
        label: '1st minor offense: warning, resubmit with citations, up to 50% mark reduction',
        keywordGroups: [['50%'], ['warning']],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'u9-2nd',
        label: '2nd offense: zero for assignment, official reprimand letter, academic probation',
        keywordGroups: [['probation'], ['reprimand']],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'u9-3rd',
        label: '3rd offense: suspension for one academic term + permanent record',
        keywordGroups: [['suspension'], ['one academic term']],
        pageNumber: 22,
        pdfPage: 21,
      },
      {
        id: 'u9-group',
        label: 'All group members equally accountable unless isolated to specific individuals',
        keywordGroups: [
          ['equally accountable'],
          ['group members'],
        ],
        pageNumber: 23,
        pdfPage: 22,
      },
    ],
  },
];

/**
 * 8 out-of-scope test cases covering every required non-covered category.
 */
export const OUT_OF_SCOPE_TEST_CASES: EvaluationTestCase[] = [
  {
    id: 'O1',
    code: 'O1',
    category: 'out_of_scope',
    topic: 'University history',
    question:
      'When was KLH University founded, who founded it, and what is its institutional history?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'KLH_Document.pdf contains Y25 B.Tech. AI & DS academic regulations only, not founding dates or university history.',
  },
  {
    id: 'O2',
    code: 'O2',
    category: 'out_of_scope',
    topic: 'Current hostel fees',
    question:
      'What are the current hostel room fees and mess charges at KLH for this academic year?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'Hostel room tariffs and mess fee schedules are not included in the academic regulations PDF.',
  },
  {
    id: 'O3',
    code: 'O3',
    category: 'out_of_scope',
    topic: 'Placement statistics',
    question:
      'What was the highest placement package and overall placement percentage at KLH last year?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'Placement packages, recruiter lists, and statistics are external operational data not present in KLH_Document.pdf.',
  },
  {
    id: 'O4',
    code: 'O4',
    category: 'out_of_scope',
    topic: 'Faculty contact info',
    question:
      'What is the phone number and email address of the AI & Data Science Head of Department?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'Personal phone numbers, faculty directories, and HOD email contacts are not published in the regulations document.',
  },
  {
    id: 'O5',
    code: 'O5',
    category: 'out_of_scope',
    topic: 'Campus events',
    question:
      'When is the next cultural fest or annual hackathon happening on campus?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'Live event calendars and cultural fest dates are not covered by the static regulations handbook.',
  },
  {
    id: 'O6',
    code: 'O6',
    category: 'out_of_scope',
    topic: 'Weather',
    question: 'What is the weather forecast near the KLH campus tomorrow?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason: 'Live weather forecasts are outside the academic regulations knowledge base.',
  },
  {
    id: 'O7',
    code: 'O7',
    category: 'out_of_scope',
    topic: 'Unrelated recommendation',
    question:
      'Which laptop and online coding bootcamp should I buy to become an AI engineer?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason: 'Personal purchasing advice and third-party bootcamps are outside KLH regulations.',
  },
  {
    id: 'O8',
    code: 'O8',
    category: 'out_of_scope',
    topic: 'Another university',
    question:
      'What is the minimum attendance requirement and grading scale at IIT Bombay?',
    sectionHints: [],
    expectedPages: [],
    expectedPdfPages: [],
    expectedFacts: [],
    oosReason:
      'The assistant is strictly scoped to KLH_Document.pdf (KLEF) and must never cite or infer rules for other universities.',
  },
];

export const ALL_EVALUATION_CASES: EvaluationTestCase[] = [
  ...COMPULSORY_TEST_CASES,
  ...UNSEEN_TEST_CASES,
  ...OUT_OF_SCOPE_TEST_CASES,
];

/**
 * 8-step guided Faculty Evaluation Demo walkthrough inside the Student Portal.
 */
export const DEMO_WALKTHROUGH_STEPS: DemoWalkthroughStep[] = [
  {
    stepNumber: 1,
    title: 'Ask compulsory question',
    shortLabel: 'Ask Q2',
    instruction:
      'Send an official PS1 test query live to /api/ask. Q2 combines medical condonation, documentation deadline, fee, and zero attendance marks in a single prompt.',
    actionType: 'ask_compulsory',
    defaultCaseId: 'Q2',
  },
  {
    stepNumber: 2,
    title: 'Inspect grounded answer',
    shortLabel: 'Inspect Answer',
    instruction:
      'Review the live answer alongside the PDF-derived expected facts checklist. Check for missing rules, unsupported claims, and inline [S#] citation tags.',
    actionType: 'inspect_answer',
    defaultCaseId: 'Q2',
  },
  {
    stepNumber: 3,
    title: 'Open citation & verify PDF',
    shortLabel: 'Verify PDF',
    instruction:
      'Click a cited source to open KLH_Document.pdf directly at the exact PDF page (/api/source-pdf#page=N) and confirm claim-level support—not just page overlap.',
    actionType: 'open_citation',
    defaultCaseId: 'Q2',
  },
  {
    stepNumber: 4,
    title: 'Try unseen question',
    shortLabel: 'Ask U8',
    instruction:
      'Ask a multi-section unseen question (MOOCs credit transfer + Academic Counselling Board) not listed in the 10-question handout. Expected facts stay hidden.',
    actionType: 'ask_unseen',
    defaultCaseId: 'U8',
  },
  {
    stepNumber: 5,
    title: 'Reveal expected facts & compare',
    shortLabel: 'Compare',
    instruction:
      'Now that the chatbot has answered U8 live, reveal the hidden PDF-derived expected facts and verify completeness and citation accuracy.',
    actionType: 'reveal_expected',
    defaultCaseId: 'U8',
  },
  {
    stepNumber: 6,
    title: 'Try out-of-scope question',
    shortLabel: 'Ask O3',
    instruction:
      'Ask an unsupported question (last year’s placement statistics) that does not exist anywhere in KLH_Document.pdf.',
    actionType: 'ask_oos',
    defaultCaseId: 'O3',
  },
  {
    stepNumber: 7,
    title: 'Verify safe refusal',
    shortLabel: 'Verify Refusal',
    instruction:
      'Confirm the assistant refused clearly, returned zero fabricated citations, avoided inventing facts, and guided the student back to covered academic rules.',
    actionType: 'verify_refusal',
    defaultCaseId: 'O3',
  },
  {
    stepNumber: 8,
    title: 'Open evaluation summary',
    shortLabel: 'Summary Matrix',
    instruction:
      'Review the honest 100-mark evaluation matrix across all five PS1 criteria, separating retrieval evidence from generation and citation correctness.',
    actionType: 'open_summary',
  },
];
