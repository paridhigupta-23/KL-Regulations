export interface SuggestedQuestion {
  id: string;
  category: string;
  label: string;
  question: string;
}

/**
 * Plain-English question prompts ONLY — zero pre-written answers.
 * Every question executes live through /api/ask -> embedding -> hybrid retrieval -> Gemini generation.
 */
export const PS1_TEST_QUERIES: SuggestedQuestion[] = [
  {
    id: 'ps1-01',
    category: 'Attendance',
    label: 'Minimum attendance for promotion',
    question:
      'What is the minimum attendance needed for course promotion and to write the semester-end exam?',
  },
  {
    id: 'ps1-02',
    category: 'Attendance',
    label: '78% medical condonation & marks',
    question:
      'I have 78% attendance because of a medical emergency. Can I write the semester-end exam, what must I do, and will I get attendance marks?',
  },
  {
    id: 'ps1-03',
    category: 'Assessment',
    label: 'Sem-In & Sem-End marks split',
    question:
      'In the College of Engineering, how are marks split between Semester-In and Semester-End evaluation, and what is needed to pass?',
  },
  {
    id: 'ps1-04',
    category: 'Grading',
    label: 'Absolute grade for 72% & relative grading',
    question:
      'Under absolute grading, what letter grade and grade point does 72% get? When can relative grading be used?',
  },
  {
    id: 'ps1-05',
    category: 'Graduation',
    label: 'First Class with Distinction & supplementary',
    question:
      'What are the conditions for First Class with Distinction, and does taking a supplementary exam affect it?',
  },
  {
    id: 'ps1-06',
    category: 'Examinations',
    label: 'Betterment eligibility & Honors impact',
    question:
      'Who is eligible for a betterment exam, and how does it affect an Honors degree?',
  },
  {
    id: 'ps1-07',
    category: 'Registration',
    label: 'Max credits (regular & summer)',
    question:
      'What is the maximum number of credits I can register for in a regular semester and in the summer term?',
  },
  {
    id: 'ps1-08',
    category: 'Degrees',
    label: 'Minor vs Double Major credits',
    question:
      'What is the difference between a Minor degree and a Double Major in additional credits required?',
  },
  {
    id: 'ps1-09',
    category: 'Discipline',
    label: 'Copying & impersonation penalties',
    question:
      'What are the penalties for copying from unauthorised material and for impersonation in an examination?',
  },
  {
    id: 'ps1-10',
    category: 'Branch Transfer',
    label: 'Branch change eligibility & semester',
    question:
      'Can I change my branch? Who is eligible, and from which semester does the change take effect?',
  },
];

export const SAMPLE_UNSEEN_QUESTIONS: SuggestedQuestion[] = [
  {
    id: 'unseen-01',
    category: 'Credits',
    label: 'MOOCs credit transfer limit',
    question: 'What percentage of graduation credits can I earn through MOOCs, and can I earn extra credits for Honors?',
  },
  {
    id: 'unseen-02',
    category: 'Attendance',
    label: 'Attendance waiver CGPA rule',
    question: 'What CGPA and SGPA do I need to qualify for an attendance waiver, and for how many courses?',
  },
  {
    id: 'unseen-03',
    category: 'Plagiarism',
    label: 'Plagiarism third offense penalty',
    question: 'What happens on a first, second, and third plagiarism offense?',
  },
];

export const SAMPLE_OUT_OF_SCOPE_QUESTIONS: SuggestedQuestion[] = [
  {
    id: 'oos-01',
    category: 'Out of Scope',
    label: 'Hostel fees & mess menu',
    question: 'What are the hostel accommodation fees and weekly mess menu at KLH?',
  },
  {
    id: 'oos-02',
    category: 'Out of Scope',
    label: 'Campus bus routes',
    question: 'What are the bus timings and routes from Vijayawada to the KLH campus?',
  },
];
