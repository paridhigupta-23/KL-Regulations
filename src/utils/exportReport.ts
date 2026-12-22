import type { CitationReviewNote, RetrievalTraceRecord } from '../types/platform';
import type { EvaluationReport, VerifiedCitation } from '../types/rag';

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function formatAnswerExportMarkdown(
  question: string,
  answer: string,
  citations: VerifiedCitation[]
): string {
  const lines = [
    '# KLH Academic Intelligence — Grounded Answer Export',
    '',
    `**Exported:** ${new Date().toLocaleString()}`,
    `**Source:** KLH_Document.pdf (Y25 B.Tech. AI & Data Science)`,
    '',
    '## Question',
    question,
    '',
    '## Answer',
    answer,
    '',
    '## Verified Citations',
  ];

  if (citations.length === 0) {
    lines.push('No supporting citations recorded.');
  } else {
    for (const c of citations) {
      lines.push(
        `- **[${c.sourceId}] ${c.section}${c.subsection ? ` — ${c.subsection}` : ''}** (Printed p. ${c.pageNumber}, PDF p. ${c.pdfPage})`,
        `  > ${c.excerpt.replace(/\n/g, ' ')}`
      );
    }
  }
  return lines.join('\n');
}

export function exportEvaluationMarkdown(report: EvaluationReport): void {
  const s = report.summary;
  const lines = [
    '# KLH Faculty Intelligence — Evaluation Report',
    '',
    `- **Generated:** ${report.generatedAt}`,
    `- **Pipeline:** ${report.pipelineVersion ?? 'baseline-v1'}`,
    `- **Models:** ${report.embeddingModel} + ${report.generationModel}`,
    `- **Indexed Chunks:** ${report.chunkCount}`,
    `- **Total Evaluated:** ${s.totalEvaluated ?? report.results.length}`,
    `- **Passed:** ${s.passedCount ?? '—'}`,
    `- **Compulsory Page Hits:** ${s.compulsoryPageCitationHits}/${s.compulsoryTotal}`,
    `- **Refusals Handled:** ${s.outOfScopeProperlyRefused}/${s.outOfScopeTotal}`,
    `- **Avg Latency:** ${(s.avgLatencyMs / 1000).toFixed(2)}s`,
    '',
    '## Results',
    '| ID | Category | Cited Pages | Insufficient Info | Latency (ms) |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const r of report.results) {
    lines.push(
      `| ${r.id} | ${r.category} | ${r.citedPages.join(', ') || 'None'} | ${r.insufficientInfo ? 'Yes' : 'No'} | ${r.totalMs} |`
    );
  }
  downloadTextFile(
    `klh-evaluation-report-${new Date().toISOString().slice(0, 10)}.md`,
    lines.join('\n')
  );
}

export function exportCitationAuditMarkdown(
  traces: RetrievalTraceRecord[],
  reviews: CitationReviewNote[]
): void {
  const lines = [
    '# KLH Faculty Intelligence — Citation Audit Report',
    '',
    `**Exported:** ${new Date().toLocaleString()}`,
    `**Total Traces Inspected:** ${traces.length}`,
    `**Faculty Review Notes:** ${reviews.length}`,
    '',
    '## Review Notes',
  ];
  if (reviews.length === 0) {
    lines.push('No manual faculty review notes recorded yet.');
  } else {
    for (const r of reviews) {
      lines.push(
        `- **${r.flagStatus.replace(/_/g, ' ')}** (Trace \`${r.traceId}\`, Claim #${r.claimIndex + 1}) by ${r.reviewedBy}`,
        `  - Claim: ${r.claimText}`,
        `  - Note: ${r.note || '—'}`
      );
    }
  }
  lines.push('', '## Recent Traced Queries');
  for (const t of traces.slice(0, 20)) {
    lines.push(
      `### ${t.id} — ${t.question}`,
      `- Status: ${t.citationVerification.status} | Supported: ${t.citationVerification.supportedClaims}/${t.citationVerification.citedClaims} | Pages: ${t.citations.map((c) => `p.${c.pageNumber}`).join(', ') || 'None'}`
    );
  }
  downloadTextFile(
    `klh-citation-audit-${new Date().toISOString().slice(0, 10)}.md`,
    lines.join('\n')
  );
}
