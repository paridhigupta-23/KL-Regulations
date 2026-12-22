import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Lock,
  Search,
  Table2,
} from 'lucide-react';
import type { ChunkRecord } from '../../types/rag';
import type { KnowledgeVersionRecord } from '../../types/platform';
import { apiJson } from '../../utils/api';
import { MarkdownContent } from '../MarkdownContent';
import {
  Button,
  ErrorBanner,
  Input,
  Panel,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  StatusLabel,
  Textarea,
} from '../ui/Primitives';

type KbTab = 'chunks' | 'governance';

interface ChunksResponse {
  total: number;
  filtered: number;
  chunks: ChunkRecord[];
}

interface VersionsResponse {
  activeLockedToSinglePdf: boolean;
  versions: KnowledgeVersionRecord[];
  chunkConfig: { targetChars: number; overlapChars: number };
}

interface PreviewResponse {
  staged: KnowledgeVersionRecord;
  previewChunks: ChunkRecord[];
  activeIndexModified: boolean;
}

export const KnowledgeBaseView: React.FC = () => {
  const [tab, setTab] = useState<KbTab>('chunks');

  // Chunks state
  const [chunks, setChunks] = useState<ChunkRecord[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [query, setQuery] = useState('');
  const [pageFilter, setPageFilter] = useState('');
  const [tablesOnly, setTablesOnly] = useState(false);
  const [chunksLoading, setChunksLoading] = useState(true);
  const [chunksError, setChunksError] = useState<string | null>(null);
  const [expandedChunkId, setExpandedChunkId] = useState<string | null>(null);

  // Versions & Governance state
  const [versionsData, setVersionsData] = useState<VersionsResponse | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  // Staging preview form
  const [stageFilename, setStageFilename] = useState('');
  const [stageLabel, setStageLabel] = useState('');
  const [stageText, setStageText] = useState('');
  const [stageTarget, setStageTarget] = useState(1100);
  const [stageOverlap, setStageOverlap] = useState(220);
  const [staging, setStaging] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<PreviewResponse | null>(null);

  const fetchChunks = useCallback(async () => {
    setChunksLoading(true);
    setChunksError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (pageFilter.trim()) params.set('page', pageFilter.trim());
      if (tablesOnly) params.set('tablesOnly', 'true');
      const data = await apiJson<ChunksResponse>(`/api/document/chunks?${params.toString()}`);
      setChunks(data.chunks ?? []);
      setTotalChunks(data.total ?? data.chunks.length);
      setFilteredCount(data.filtered ?? data.chunks.length);
    } catch (err) {
      setChunksError(err instanceof Error ? err.message : 'Unable to load indexed chunks.');
    } finally {
      setChunksLoading(false);
    }
  }, [query, pageFilter, tablesOnly]);

  const fetchVersions = useCallback(async () => {
    setVersionsLoading(true);
    setVersionsError(null);
    try {
      const data = await apiJson<VersionsResponse>('/api/faculty/knowledge-versions');
      setVersionsData(data);
    } catch (err) {
      setVersionsError(err instanceof Error ? err.message : 'Unable to load source governance data.');
    } finally {
      setVersionsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchChunks();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [fetchChunks]);

  useEffect(() => {
    if (tab === 'governance' && !versionsData && !versionsLoading) {
      void fetchVersions();
    }
  }, [tab, versionsData, versionsLoading, fetchVersions]);

  const handleStagePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setStageError(null);
    setPreviewResult(null);
    if (!stageFilename.trim() || !stageLabel.trim() || stageText.trim().length < 20) {
      setStageError('Provide a filename, label, and at least 20 characters of sample text to preview chunking.');
      return;
    }
    setStaging(true);
    try {
      const res = await apiJson<PreviewResponse>('/api/faculty/knowledge-versions/preview', {
        method: 'POST',
        body: JSON.stringify({
          filename: stageFilename.trim(),
          label: stageLabel.trim(),
          sampleText: stageText.trim(),
          targetChars: stageTarget,
          overlapChars: stageOverlap,
        }),
      });
      setPreviewResult(res);
      void fetchVersions();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Staging preview failed.');
    } finally {
      setStaging(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Knowledge Base
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Inspect the locked vector index chunks from <span className="font-mono text-[#F4F0F1]">KLH_Document.pdf</span> and test non-destructive staging previews.
          </p>
        </div>
        <SegmentedTabs<KbTab>
          ariaLabel="Knowledge Base views"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'chunks', label: 'Indexed Chunks', count: totalChunks || undefined },
            { value: 'governance', label: 'Source & Governance' },
          ]}
        />
      </div>

      {tab === 'chunks' ? (
        <div className="space-y-4">
          {/* Search & filter bar */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-6 relative">
              <Search
                className="w-4 h-4 text-[#7E7884] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search section title, regulation term, or table value..."
                aria-label="Search indexed chunks"
                className="pl-10"
              />
            </div>
            <div className="md:col-span-2">
              <Input
                type="number"
                min={2}
                max={29}
                value={pageFilter}
                onChange={(e) => setPageFilter(e.target.value)}
                placeholder="Page (2–29)"
                aria-label="Filter by printed page number"
                className="font-mono tabular-nums"
              />
            </div>
            <div className="md:col-span-4 flex items-center justify-between md:justify-end gap-3">
              <label className="inline-flex items-center gap-2 text-[13px] text-[#A8A1AA] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={tablesOnly}
                  onChange={(e) => setTablesOnly(e.target.checked)}
                  className="accent-[#C98F9D] w-4 h-4 cursor-pointer"
                />
                Tables only
              </label>
              <span className="text-[12px] font-mono tabular-nums text-[#7E7884]">
                {filteredCount} / {totalChunks} shown
              </span>
            </div>
          </div>

          {chunksError && <ErrorBanner message={chunksError} onRetry={fetchChunks} />}

          <Panel className="overflow-hidden">
            {chunksLoading ? (
              <div className="p-4 space-y-2.5">
                <SkeletonBlock className="h-12" />
                <SkeletonBlock className="h-12" />
                <SkeletonBlock className="h-12" />
              </div>
            ) : chunks.length === 0 ? (
              <div className="py-12 px-6 text-center text-[13.5px] text-[#A8A1AA]">
                No chunks match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#34313B] text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                      <th className="py-2.5 pl-4 pr-2 w-8" />
                      <th className="py-2.5 px-3 font-medium">Chunk ID</th>
                      <th className="py-2.5 px-3 font-medium">Section</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium text-right">Printed</th>
                      <th className="py-2.5 px-3 font-medium text-right">Tokens</th>
                      <th className="py-2.5 pl-3 pr-4 font-medium text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#34313B]/50">
                    {chunks.map((chunk) => {
                      const open = expandedChunkId === chunk.id;
                      return (
                        <React.Fragment key={chunk.id}>
                          <tr
                            onClick={() => setExpandedChunkId(open ? null : chunk.id)}
                            className={`cursor-pointer transition-colors ${
                              open ? 'bg-[#282833]/70' : 'hover:bg-[#282833]/40'
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-2 text-[#7E7884]">
                              {open ? (
                                <ChevronDown className="w-4 h-4 text-[#C98F9D]" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#F4F0F1] whitespace-nowrap">
                              {chunk.id}
                            </td>
                            <td className="py-2.5 px-3 text-[#F4F0F1] max-w-[360px]">
                              <p className="truncate font-medium">{chunk.section}</p>
                              {chunk.subsection && (
                                <p className="truncate text-[11.5px] text-[#7E7884]">
                                  {chunk.subsection}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#A8A1AA] whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 font-mono text-[11.5px]">
                                {chunk.hasTable && (
                                  <Table2 className="w-3.5 h-3.5 text-[#C98F9D]" aria-hidden="true" />
                                )}
                                {chunk.chunkType}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                              p.{chunk.pageNumber}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                              ~{chunk.approxTokens}
                            </td>
                            <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                              <a
                                href={`/api/source-pdf#page=${chunk.pdfPage}`}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-[12px] text-[#C98F9D] hover:text-[#D9A6B1] font-mono tabular-nums"
                              >
                                #{chunk.pdfPage}
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            </td>
                          </tr>
                          {open && (
                            <tr className="bg-[#17171F]/80">
                              <td colSpan={7} className="px-6 py-4 border-t border-[#34313B]/60">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[11.5px] font-mono text-[#7E7884]">
                                  <span>
                                    {chunk.charCount} chars · ~{chunk.approxTokens} tokens · Index #{chunk.chunkIndexOnPage} on page {chunk.pageNumber}
                                  </span>
                                  <a
                                    href={`/api/source-pdf#page=${chunk.pdfPage}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1"
                                  >
                                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                    Verify on PDF page {chunk.pdfPage}
                                  </a>
                                </div>
                                <div className="max-w-[78ch] text-[13.5px]">
                                  <MarkdownContent content={chunk.text} />
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Version registry */}
          <div className="xl:col-span-7 space-y-4">
            {versionsError && <ErrorBanner message={versionsError} onRetry={fetchVersions} />}

            <Panel className="p-5">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#F4F0F1]">Source Lock Policy</h2>
                  <p className="text-[12.5px] text-[#A8A1AA] mt-0.5 leading-relaxed">
                    The active student assistant answers exclusively from <span className="font-mono text-[#F4F0F1]">KLH_Document.pdf</span>. Arbitrary uploads are staged for chunking preview only and never silently overwrite production embeddings.
                  </p>
                </div>
                <StatusLabel tone="ok">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Locked
                </StatusLabel>
              </div>

              {versionsData?.chunkConfig && (
                <div className="pt-3 border-t border-[#34313B] flex flex-wrap gap-x-6 gap-y-2 text-[12px] font-mono tabular-nums text-[#A8A1AA]">
                  <span>Target: {versionsData.chunkConfig.targetChars} chars</span>
                  <span>Overlap: {versionsData.chunkConfig.overlapChars} chars</span>
                </div>
              )}
            </Panel>

            <Panel className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#34313B]">
                <h2 className="text-[14px] font-semibold text-[#F4F0F1]">Document Versions</h2>
              </div>
              {versionsLoading ? (
                <div className="p-4">
                  <SkeletonBlock className="h-24" />
                </div>
              ) : !versionsData || versionsData.versions.length === 0 ? (
                <div className="p-6 text-[13px] text-[#A8A1AA]">No version records loaded.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#34313B]/70 text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                        <th className="py-2.5 pl-5 pr-3 font-medium">File / Label</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium text-right">Chunks</th>
                        <th className="py-2.5 pl-3 pr-5 font-medium text-right">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#34313B]/50">
                      {versionsData.versions.map((v) => (
                        <tr key={v.id}>
                          <td className="py-3 pl-5 pr-3">
                            <p className="font-mono text-[#F4F0F1] text-[12px]">{v.filename}</p>
                            <p className="text-[11.5px] text-[#A8A1AA] mt-0.5">{v.label}</p>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusLabel
                              tone={
                                v.status === 'active'
                                  ? 'ok'
                                  : v.status === 'staged'
                                  ? 'warn'
                                  : 'muted'
                              }
                            >
                              {v.status}
                            </StatusLabel>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                            {v.chunkCount}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right font-mono tabular-nums text-[#7E7884]">
                            {v.sha256Short}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          {/* Non-destructive staging preview */}
          <Panel className="xl:col-span-5 p-5">
            <h2 className="text-[14px] font-semibold text-[#F4F0F1]">
              Draft Chunking Preview
            </h2>
            <p className="text-[12.5px] text-[#A8A1AA] mt-1 leading-relaxed">
              Test how proposed regulation text splits under the current chunker. Staged previews do not modify the live index.
            </p>

            <form onSubmit={handleStagePreview} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#A8A1AA] mb-1.5">
                  Proposed Filename
                </label>
                <Input
                  value={stageFilename}
                  onChange={(e) => setStageFilename(e.target.value)}
                  placeholder="KLH_Y26_Amendment_Draft.pdf"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#A8A1AA] mb-1.5">
                  Revision Label
                </label>
                <Input
                  value={stageLabel}
                  onChange={(e) => setStageLabel(e.target.value)}
                  placeholder="Attendance Waiver Draft v2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#A8A1AA] mb-1.5">
                    Target Chars
                  </label>
                  <Select
                    className="w-full font-mono tabular-nums"
                    value={String(stageTarget)}
                    onChange={(e) => setStageTarget(Number(e.target.value))}
                  >
                    <option value="700">700</option>
                    <option value="1100">1100 (default)</option>
                    <option value="1500">1500</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#A8A1AA] mb-1.5">
                    Overlap Chars
                  </label>
                  <Select
                    className="w-full font-mono tabular-nums"
                    value={String(stageOverlap)}
                    onChange={(e) => setStageOverlap(Number(e.target.value))}
                  >
                    <option value="120">120</option>
                    <option value="220">220 (default)</option>
                    <option value="320">320</option>
                  </Select>
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#A8A1AA] mb-1.5">
                  Sample Regulation Text
                </label>
                <Textarea
                  rows={5}
                  value={stageText}
                  onChange={(e) => setStageText(e.target.value)}
                  placeholder="Paste plain text or Markdown table rows to preview chunk boundaries..."
                />
              </div>

              {stageError && <ErrorBanner message={stageError} />}

              <Button type="submit" variant="primary" size="md" disabled={staging} className="w-full">
                {staging ? 'Generating chunk preview...' : 'Stage Chunking Preview'}
              </Button>
            </form>

            {previewResult && (
              <div className="mt-5 pt-4 border-t border-[#34313B] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[#F4F0F1]">
                    Generated {previewResult.previewChunks.length} preview chunk
                    {previewResult.previewChunks.length === 1 ? '' : 's'}
                  </span>
                  <StatusLabel tone="ok">Active index untouched</StatusLabel>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {previewResult.previewChunks.map((ch) => (
                    <div
                      key={ch.id}
                      className="p-3 rounded-lg bg-[#111116] border border-[#34313B]/80 text-[12px]"
                    >
                      <p className="font-mono text-[#C98F9D] text-[11px] mb-1">
                        {ch.id} · {ch.charCount} chars · ~{ch.approxTokens} tokens
                      </p>
                      <p className="text-[#A8A1AA] line-clamp-3 leading-relaxed">{ch.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
};
