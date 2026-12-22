import type {
  CitationVerificationReport,
  ClaimVerificationItem,
  RetrievedChunk,
  VerifiedCitation,
} from '../types/rag.ts';
import { tokenizeForBm25 } from './vectorMath.ts';

function splitIntoClaims(answer: string): string[] {
  const cleaned = answer
    .replace(/^#{1,6}\s+.*$/gm, '') // skip markdown headings
    .replace(/\|[\s-]{3,}\|/g, '') // skip markdown separator lines
    .trim();

  const rawUnits = cleaned
    .split(/\n+/)
    .flatMap((line) => {
      const trimmed = line.replace(/^[-*•]\s+/, '').trim();
      if (!trimmed || trimmed.length < 18) return [];
      // Keep markdown table data rows as single claims
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        if (/^\|[\s-:|]+\|$/.test(trimmed)) return [];
        const cells = trimmed.split('|').map((c) => c.trim()).filter(Boolean);
        return cells.length >= 2 ? [cells.join(' ')] : [];
      }
      // Split prose sentences conservatively
      return trimmed
        .split(/(?<=[.!?])\s+(?=[A-Z*\[(])/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 22);
    });

  return rawUnits.filter((c) => {
    // Ignore pure conversational lead-ins
    if (/^(based on|according to|here (?:is|are)|below (?:is|are)|summary:|note:|in summary)/i.test(c) && c.endsWith(':')) {
      return false;
    }
    // Ignore standalone bold subheadings/questions without body text
    if (/^\*\*[^*]{2,90}[:?]\*\*$/.test(c.trim())) {
      return false;
    }
    return true;
  });
}

function computeClaimOverlap(claimText: string, evidenceText: string): number {
  const claimNoCite = claimText.replace(/\[S\d+\]/gi, '');
  const claimTokens = Array.from(new Set(tokenizeForBm25(claimNoCite))).filter(
    (t) => t.length >= 2 || /^\d/.test(t)
  );
  if (claimTokens.length === 0) return 1;

  const evidenceTokens = new Set(tokenizeForBm25(evidenceText));
  let matched = 0;
  for (const tok of claimTokens) {
    if (evidenceTokens.has(tok)) {
      matched += 1;
    } else if (/^\d+$/.test(tok)) {
      // Allow numbers matching a numeric range in evidence (e.g. 72 -> 70-79)
      const n = Number(tok);
      const ranges = Array.from(evidenceText.matchAll(/\b(\d{1,3})\s*[-–]\s*(\d{1,3})\b/g));
      if (ranges.some((m) => n >= Number(m[1]) && n <= Number(m[2]))) {
        matched += 1;
      }
    }
  }
  return matched / claimTokens.length;
}

/**
 * Claim-level server-side citation verification:
 * - Verifies every [S#] tag points to an actually retrieved chunk (valid page & section).
 * - Checks lexical & numeric grounding overlap between each claim and its cited passage(s).
 * - Flags missing citations, invalid IDs, and weakly supported claims.
 */
export function verifyClaimCitations(
  answer: string,
  citations: VerifiedCitation[],
  retrieved: RetrievedChunk[],
  insufficientInfo: boolean
): CitationVerificationReport {
  if (insufficientInfo) {
    return {
      status: 'not_applicable',
      totalClaims: 0,
      citedClaims: 0,
      supportedClaims: 0,
      missingCitationCount: 0,
      invalidCitationIds: [],
      weaklySupportedCount: 0,
      claims: [],
    };
  }

  const bySourceId = new Map<string, RetrievedChunk>();
  for (const item of retrieved) {
    bySourceId.set(item.sourceId.toUpperCase(), item);
  }

  // Also check any citation metadata passed in
  const invalidSet = new Set<string>();
  for (const cite of citations) {
    const match = bySourceId.get(cite.sourceId.toUpperCase());
    if (!match || match.chunk.pageNumber !== cite.pageNumber || match.chunk.pageNumber < 2 || match.chunk.pageNumber > 29) {
      invalidSet.add(cite.sourceId.toUpperCase());
    }
  }

  const claimTexts = splitIntoClaims(answer);
  const claims: ClaimVerificationItem[] = [];
  let citedClaims = 0;
  let supportedClaims = 0;
  let missingCitationCount = 0;
  let weaklySupportedCount = 0;

  for (const claimText of claimTexts) {
    const rawIds: string[] = [];
    for (const bracketMatch of claimText.matchAll(/\[([^\]]+)\]/g)) {
      const inner = bracketMatch[1];
      if (!/S\d+/i.test(inner)) continue;
      for (const idMatch of inner.matchAll(/\b(S\d+)\b/gi)) {
        rawIds.push(idMatch[1].toUpperCase());
      }
    }
    const uniqueIds = Array.from(new Set(rawIds));
    const validSourceIds = uniqueIds.filter((id) => bySourceId.has(id));
    const invalidSourceIds = uniqueIds.filter((id) => !bySourceId.has(id));

    for (const bad of invalidSourceIds) invalidSet.add(bad);

    if (invalidSourceIds.length > 0 && validSourceIds.length === 0) {
      claims.push({
        claimText: claimText.slice(0, 220),
        citedSourceIds: uniqueIds,
        validSourceIds,
        invalidSourceIds,
        status: 'invalid_citation',
        overlapScore: 0,
      });
      continue;
    }

    if (validSourceIds.length === 0) {
      // Allow short transition sentences that contain no numbers/rules? Be transparent:
      const looksFactual = /\d|%|cgpa|sgpa|credit|exam|grade|attendance|semester|honor|minor|major|branch|plagiarism|clause|fee|detained|betterment|supplementary|condonation/i.test(
        claimText
      );
      if (looksFactual) {
        missingCitationCount += 1;
        claims.push({
          claimText: claimText.slice(0, 220),
          citedSourceIds: [],
          validSourceIds: [],
          invalidSourceIds: [],
          status: 'missing_citation',
          overlapScore: 0,
        });
      }
      continue;
    }

    citedClaims += 1;
    const combinedEvidence = validSourceIds
      .map((id) => bySourceId.get(id)?.chunk.text ?? '')
      .join(' ');
    const overlapScore = Number(computeClaimOverlap(claimText, combinedEvidence).toFixed(3));

    if (overlapScore >= 0.25) {
      supportedClaims += 1;
      claims.push({
        claimText: claimText.slice(0, 220),
        citedSourceIds: uniqueIds,
        validSourceIds,
        invalidSourceIds,
        status: 'supported',
        overlapScore,
      });
    } else {
      weaklySupportedCount += 1;
      claims.push({
        claimText: claimText.slice(0, 220),
        citedSourceIds: uniqueIds,
        validSourceIds,
        invalidSourceIds,
        status: 'weak_support',
        overlapScore,
      });
    }
  }

  const invalidCitationIds = Array.from(invalidSet);
  const totalChecked = claims.length;

  let status: CitationVerificationReport['status'];
  if (invalidCitationIds.length > 0) {
    status = 'unverified';
  } else if (missingCitationCount === 0 && weaklySupportedCount === 0 && supportedClaims > 0) {
    status = 'verified';
  } else if (supportedClaims > 0) {
    status = 'partial';
  } else {
    status = totalChecked === 0 ? 'partial' : 'unverified';
  }

  return {
    status,
    totalClaims: totalChecked,
    citedClaims,
    supportedClaims,
    missingCitationCount,
    invalidCitationIds,
    weaklySupportedCount,
    claims,
  };
}
