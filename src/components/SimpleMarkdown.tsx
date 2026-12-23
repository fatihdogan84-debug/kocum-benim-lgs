import React from 'react';

interface SimpleMarkdownProps {
  content: string;
  className?: string;
  tone?: 'default' | 'inverted';
  inline?: boolean;
}

/**
 * Safely parses inline Markdown (**bold**, *italic*, `code`) into pure React nodes.
 * Never uses dangerouslySetInnerHTML or raw HTML injection.
 */
function renderInlineNodes(
  text: string,
  tone: 'default' | 'inverted',
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, ***bold italic***, **bold**, __bold__, *italic*, or _italic_ (not mid-word)
  const tokenRegex =
    /`([^`]+)`|\*\*\*([^*]+?)\*\*\*|\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\n]+?)\*|(?<![\p{L}\p{N}])_([^_\n]+?)_(?![\p{L}\p{N}])/gu;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-t${tokenIdx++}`;
    const [
      ,
      codeContent,
      boldItalicContent,
      boldStarContent,
      boldUnderContent,
      italicStarContent,
      italicUnderContent,
    ] = match;

    if (codeContent !== undefined) {
      nodes.push(
        <code
          key={key}
          className={`px-1.5 py-0.5 rounded font-mono text-[0.9em] ${
            tone === 'inverted'
              ? 'bg-white/20 text-current'
              : 'bg-surface-muted border border-subtle text-primary'
          }`}
        >
          {codeContent}
        </code>
      );
    } else if (boldItalicContent !== undefined) {
      nodes.push(
        <strong key={key} className="font-semibold">
          <em className="italic">
            {renderInlineNodes(boldItalicContent, tone, key)}
          </em>
        </strong>
      );
    } else if (boldStarContent !== undefined || boldUnderContent !== undefined) {
      const inner = boldStarContent ?? boldUnderContent ?? '';
      nodes.push(
        <strong
          key={key}
          className={
            tone === 'inverted' ? 'font-semibold text-current' : 'font-semibold text-primary'
          }
        >
          {renderInlineNodes(inner, tone, key)}
        </strong>
      );
    } else if (italicStarContent !== undefined || italicUnderContent !== undefined) {
      const inner = italicStarContent ?? italicUnderContent ?? '';
      nodes.push(
        <em key={key} className="italic">
          {renderInlineNodes(inner, tone, key)}
        </em>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: Array<{ text: string; nested: boolean }> }
  | { type: 'ol'; items: Array<{ num: number; text: string }> }
  | { type: 'paragraph'; lines: string[] };

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const HR_RE = /^(-{3,}|\*{3,}|_{3,})\s*$/;
const UL_RE = /^(\s*)([-*•])\s+(.+)$/;
const OL_RE = /^(\s*)(\d+)[.)]\s+(.+)$/;
const QUOTE_RE = /^>\s?(.*)$/;

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    if (QUOTE_RE.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && QUOTE_RE.test(lines[i].trim())) {
        const m = lines[i].trim().match(QUOTE_RE);
        if (m) quoteLines.push(m[1]);
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    if (UL_RE.test(line)) {
      const items: Array<{ text: string; nested: boolean }> = [];
      while (i < lines.length) {
        const ulMatch = lines[i].match(UL_RE);
        if (!ulMatch) break;
        items.push({
          nested: ulMatch[1].length >= 2,
          text: ulMatch[3].trim(),
        });
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (OL_RE.test(line)) {
      const items: Array<{ num: number; text: string }> = [];
      while (i < lines.length) {
        const olMatch = lines[i].match(OL_RE);
        if (!olMatch) break;
        items.push({
          num: Number(olMatch[2]) || items.length + 1,
          text: olMatch[3].trim(),
        });
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Collect contiguous paragraph lines until blank line or next block token
    const paraLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i];
      const currentTrimmed = current.trim();
      if (
        !currentTrimmed ||
        HR_RE.test(currentTrimmed) ||
        HEADING_RE.test(currentTrimmed) ||
        QUOTE_RE.test(currentTrimmed) ||
        UL_RE.test(current) ||
        OL_RE.test(current)
      ) {
        break;
      }
      paraLines.push(currentTrimmed);
      i++;
    }
    if (paraLines.length) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}

export const SimpleMarkdown: React.FC<SimpleMarkdownProps> = ({
  content,
  className = '',
  tone = 'default',
  inline = false,
}) => {
  if (!content || !content.trim()) return null;

  if (inline) {
    return <span className={className}>{renderInlineNodes(content.trim(), tone, 'inl')}</span>;
  }

  const blocks = parseBlocks(content);
  const headingColor = tone === 'inverted' ? 'text-current' : 'text-primary';

  return (
    <div className={`space-y-3 text-base leading-relaxed ${className}`}>
      {blocks.map((block, idx) => {
        const key = `md-b${idx}`;

        if (block.type === 'hr') {
          return (
            <hr
              key={key}
              className={tone === 'inverted' ? 'my-3 border-white/25' : 'my-4 border-subtle'}
            />
          );
        }

        if (block.type === 'heading') {
          const rendered = renderInlineNodes(block.text, tone, key);
          if (block.level === 1) {
            return (
              <h2
                key={key}
                className={`text-2xl font-bold tracking-tight pt-2 first:pt-0 ${headingColor}`}
              >
                {rendered}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3
                key={key}
                className={`text-xl font-bold tracking-tight pt-2 first:pt-0 ${headingColor}`}
              >
                {rendered}
              </h3>
            );
          }
          if (block.level === 3) {
            return (
              <h4
                key={key}
                className={`text-lg font-bold pt-1.5 first:pt-0 ${headingColor}`}
              >
                {rendered}
              </h4>
            );
          }
          return (
            <h5
              key={key}
              className={`text-base font-bold pt-1 first:pt-0 ${headingColor}`}
            >
              {rendered}
            </h5>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={key}
              className={`pl-4 py-1 border-l-2 italic space-y-1 ${
                tone === 'inverted'
                  ? 'border-white/40 text-current/90'
                  : 'border-accent text-secondary'
              }`}
            >
              {block.lines.map((l, li) => (
                <p key={`${key}-q${li}`}>{renderInlineNodes(l, tone, `${key}-q${li}`)}</p>
              ))}
            </blockquote>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={key} className="list-disc pl-5 space-y-2">
              {block.items.map((item, li) => (
                <li
                  key={`${key}-li${li}`}
                  className={item.nested ? 'ml-5 list-[circle] leading-relaxed' : 'leading-relaxed'}
                >
                  {renderInlineNodes(item.text, tone, `${key}-li${li}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={key} className="list-decimal pl-5 space-y-2">
              {block.items.map((item, li) => (
                <li key={`${key}-oi${li}`} className="leading-relaxed">
                  {renderInlineNodes(item.text, tone, `${key}-oi${li}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={key} className="leading-relaxed">
            {block.lines.map((lineText, li) => (
              <React.Fragment key={`${key}-p${li}`}>
                {li > 0 && <br />}
                {renderInlineNodes(lineText, tone, `${key}-p${li}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};
