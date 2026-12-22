import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownContentProps {
  content: string;
  onCitationClick?: (sourceId: string) => void;
  activeSourceId?: string | null;
  compact?: boolean;
}

/**
 * Normalizes rare JSON-serialized Markdown where list items or table rows
 * were emitted on a single line (e.g. "| |" row boundaries).
 */
function normalizeInlineLists(markdown: string): string {
  let out = markdown;

  if (/\|[\s-]{3,}\|/.test(out)) {
    out = out.replace(/:\s*\|\s*(?=[A-Za-z|])/g, ':\n\n| ');
    out = out.replace(/\|\s+\|(?=\s*[^|\n])/g, '|\n|');
    out = out.replace(/\|\s+\|(?=\s*\|)/g, '|\n|');
    out = out.replace(/\|\s+(\([ivx]+\)\s+[A-Z])/gi, '|\n\n$1');
    out = out.replace(/\|\s+([μσ]\s+is\s+the\b)/gi, '|\n\n$1');
    out = out.replace(/\|\n\n\|/g, '|\n|');
    out = out.replace(/^\|\n\|(?=\s+[A-Za-z])/gm, '| |');
  }

  return out
    .replace(/\s+\*\s+(\*\*[^*]+:\*\*)/g, '\n- $1')
    .replace(/([.:!?])\s{2,}(\*\*\d+\.[^*]+\*\*)/g, '$1\n\n$2')
    .replace(/(\])\s+\*\s+(\*\*)/g, '$1\n- $2');
}

function linkifyCitations(markdown: string, enableLinks: boolean): string {
  const normalized = normalizeInlineLists(markdown);
  if (!enableLinks) return normalized;
  return normalized.replace(/\[(S\d+)\](?!\()/gi, (_, id: string) => {
    const upper = id.toUpperCase();
    return `[${upper}](#cite-${upper})`;
  });
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  onCitationClick,
  activeSourceId,
  compact = false,
}) => {
  const processed = useMemo(
    () => linkifyCitations(content, Boolean(onCitationClick)),
    [content, onCitationClick]
  );

  return (
    <div
      className={
        compact
          ? 'text-[13px] leading-relaxed text-[#A8A1AA]'
          : 'text-[15px] leading-[1.72] text-[#F4F0F1]/92'
      }
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className={compact ? 'mb-2 last:mb-0' : 'mb-3.5 last:mb-0'}>{children}</p>
          ),
          ul: ({ children }) => (
            <ul className={`list-disc pl-5 space-y-1.5 marker:text-[#C98F9D] ${compact ? 'mb-2' : 'mb-4'}`}>
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className={`list-decimal pl-5 space-y-1.5 marker:text-[#C98F9D] ${compact ? 'mb-2' : 'mb-4'}`}>
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#F4F0F1]">{children}</strong>
          ),
          h3: ({ children }) => (
            <h3 className="mt-5 mb-2 text-[15px] font-semibold text-[#F4F0F1]">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-4 mb-1.5 text-[14px] font-semibold text-[#F4F0F1]">{children}</h4>
          ),
          code: ({ children }) => (
            <code className="font-mono text-[0.86em] bg-[#272733] text-[#F4F0F1] border border-[#34313B] px-1.5 py-0.5 rounded">
              {children}
            </code>
          ),
          table: ({ children }) => (
            <div
              className={`overflow-x-auto border border-[#34313B] rounded-xl bg-[#17171F] ${
                compact ? 'my-2' : 'my-4'
              }`}
            >
              <table className="min-w-full border-collapse text-left tabular-nums text-[12.5px]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#20202A] border-b border-[#34313B]">{children}</thead>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-semibold text-[#F4F0F1] border-r border-[#34313B]/70 last:border-r-0 align-top">
              {children}
            </th>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[#34313B]/60">{children}</tbody>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 text-[#A8A1AA] border-r border-[#34313B]/40 last:border-r-0 align-top">
              {children}
            </td>
          ),
          a: ({ href, children }) => {
            if (href?.startsWith('#cite-') && onCitationClick) {
              const sid = href.replace('#cite-', '').toUpperCase();
              const isActive = activeSourceId?.toUpperCase() === sid;
              return (
                <button
                  type="button"
                  onClick={() => onCitationClick(sid)}
                  aria-label={`Inspect source ${sid}`}
                  className={`inline-flex items-center align-baseline mx-0.5 px-1.5 py-0 font-mono text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#C98F9D] text-[#111116] border-[#C98F9D]'
                      : 'bg-[#272733] text-[#C98F9D] border-[#C98F9D]/35 hover:bg-[#C98F9D]/20 hover:border-[#C98F9D]/60'
                  }`}
                >
                  {sid}
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C98F9D] underline underline-offset-2 hover:text-[#D9A6B1]"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
};
