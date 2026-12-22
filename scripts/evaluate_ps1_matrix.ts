import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { answerQuestion } from '../server/ragPipeline.ts';
import {
  ALL_EVALUATION_CASES,
  COMPULSORY_TEST_CASES,
  OUT_OF_SCOPE_TEST_CASES,
  UNSEEN_TEST_CASES,
} from '../src/data/evaluationMatrix.ts';
import {
  assessFactCoverage,
  assessOutOfScopeRefusal,
  buildRubricSummary,
  type EvaluatedCaseRun,
} from '../src/utils/rubricEvaluator.ts';

async function main() {
  console.log(`Starting live PS1 matrix evaluation (${ALL_EVALUATION_CASES.length} queries)...`);
  console.log(
    `Breakdown: ${COMPULSORY_TEST_CASES.length} compulsory, ${UNSEEN_TEST_CASES.length} unseen, ${OUT_OF_SCOPE_TEST_CASES.length} out-of-scope.\n`,
  );

  const runs: EvaluatedCaseRun[] = [];
  const runsByCaseId: Record<string, EvaluatedCaseRun> = {};

  for (const tc of ALL_EVALUATION_CASES) {
    const start = Date.now();
    process.stdout.write(`[${tc.id}] ${tc.topic} ... `);
    try {
      const rag = await answerQuestion(tc.question, {
        topK: 8,
        history: [],
        enableRerank: true,
      });

      const run: EvaluatedCaseRun = {
        caseId: tc.id,
        category: tc.category,
        question: tc.question,
        answer: rag.answer,
        insufficientInfo: Boolean(rag.insufficientInfo),
        citations: rag.citations.map((c) => ({
          sourceId: c.sourceId,
          section: c.subsection ? `${c.section} — ${c.subsection}` : c.section,
          pageNumber: c.pageNumber,
          pdfPage: c.pdfPage,
          snippet: c.excerpt,
        })),
        citationVerification: rag.citationVerification,
        latencyMs: rag.totalMs,
        modelUsed: rag.model,
        confidenceTier: rag.evidenceTier,
        timestamp: new Date().toISOString(),
        source: 'cli_snapshot',
      };

      runs.push(run);
      runsByCaseId[tc.id] = run;

      if (tc.category === 'out_of_scope') {
        const oos = assessOutOfScopeRefusal(run.answer, run.citations, run.insufficientInfo);
        console.log(
          `${oos.verdict.toUpperCase()} | refused=${oos.refusedProperly} | cites=${run.citations.length} | model=${rag.model} | ${rag.totalMs}ms`,
        );
        if (oos.issues.length) console.log(`    issues: ${oos.issues.join('; ')}`);
      } else {
        const cov = assessFactCoverage(run.answer, run.citations, tc, run.insufficientInfo);
        const citePages = Array.from(new Set(run.citations.map((c) => c.pageNumber))).sort(
          (a, b) => (a ?? 0) - (b ?? 0),
        );
        console.log(
          `${cov.verdict.toUpperCase()} | facts=${cov.matchedFacts.length}/${tc.expectedFacts.length} | pages=[${citePages.join(',')}] | model=${rag.model} | ${rag.totalMs}ms`,
        );
        if (cov.missingFacts.length) {
          console.log(`    missing: ${cov.missingFacts.map((f) => f.id).join(', ')}`);
        }
        if (cov.flags.length) {
          console.log(`    flags: ${cov.flags.join('; ')}`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`ERROR after ${Date.now() - start}ms: ${msg}`);
      const errorRun: EvaluatedCaseRun = {
        caseId: tc.id,
        category: tc.category,
        question: tc.question,
        answer: `Evaluation error: ${msg}`,
        insufficientInfo: false,
        citations: [],
        latencyMs: Date.now() - start,
        modelUsed: 'error',
        timestamp: new Date().toISOString(),
        source: 'cli_snapshot',
      };
      runs.push(errorRun);
      runsByCaseId[tc.id] = errorRun;
    }
  }

  const summary = buildRubricSummary(
    COMPULSORY_TEST_CASES,
    UNSEEN_TEST_CASES,
    OUT_OF_SCOPE_TEST_CASES,
    runsByCaseId,
  );

  const outPath = path.resolve(process.cwd(), 'data', 'ps1_matrix_results.json');
  const payload = {
    generatedAt: new Date().toISOString(),
    totalQueries: runs.length,
    summary,
    runs,
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf-8');

  console.log('\n=== SUMMARY ===');
  console.log(
    `Compulsory (10): ${summary.compulsoryStats.pass} pass, ${summary.compulsoryStats.partial} partial, ${summary.compulsoryStats.fail} fail`,
  );
  console.log(
    `Unseen (${UNSEEN_TEST_CASES.length}): ${summary.unseenStats.pass} pass, ${summary.unseenStats.partial} partial, ${summary.unseenStats.fail} fail`,
  );
  console.log(
    `Out-of-Scope (${OUT_OF_SCOPE_TEST_CASES.length}): ${summary.oosStats.pass} pass, ${summary.oosStats.partial} partial, ${summary.oosStats.fail} fail`,
  );
  console.log(
    `Citation Audit (${summary.citationBuckets.totalClaims} claims): ${summary.citationBuckets.correct.length} correct, ${summary.citationBuckets.unsupportedPage.length} weak_support, ${summary.citationBuckets.missing.length} missing, ${summary.citationBuckets.incorrect.length} invalid (${summary.citationBuckets.strictAccuracyPct}% strict)`,
  );
  console.log(`Saved to ${outPath}`);
}

main().catch((err) => {
  console.error('Fatal evaluation error:', err);
  process.exit(1);
});
