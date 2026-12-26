import { Fragment, type ReactNode } from "react";

type MarkdownBlock =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; lines: string[] }
  | { type: "heading"; text: string };

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.flatMap((token, tokenIndex) => {
    let node: ReactNode;
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      node = <strong key={`bold-${tokenIndex}`} className="font-black">{token.slice(2, -2)}</strong>;
    } else if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      node = <code key={`code-${tokenIndex}`} dir="ltr" className="rounded px-1.5 py-0.5 text-[0.92em] font-mono" style={{ background: "color-mix(in srgb, var(--fp-accent) 12%, var(--fp-bg))", color: "var(--fp-accent)" }}>{token.slice(1, -1)}</code>;
    } else {
      return token.split("\n").flatMap((line, lineIndex) => lineIndex === 0
        ? [line]
        : [<br key={`br-${tokenIndex}-${lineIndex}`} />, line]);
    }
    return [node];
  });
}

export function SimpleMarkdown({ text, className }: { text: string; className?: string }) {
  const blocks: MarkdownBlock[] = [];
  let current: MarkdownBlock | null = null;
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) {
      if (current) blocks.push(current);
      current = null;
      continue;
    }
    const heading = line.match(/^\s*#{1,6}\s+(.+)$/);
    if (heading) {
      if (current) blocks.push(current);
      current = null;
      blocks.push({ type: "heading", text: heading[1] });
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) {
      if (current?.type !== "list") {
        if (current) blocks.push(current);
        current = { type: "list", lines: [] };
      }
      current.lines.push(bullet[1]);
    } else {
      if (current?.type !== "paragraph") {
        if (current) blocks.push(current);
        current = { type: "paragraph", lines: [] };
      }
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  return (
    <div className={["break-words [overflow-wrap:anywhere]", className].filter(Boolean).join(" ")}>
      {blocks.map((block, index) => block.type === "list"
        ? <ul key={index} className="list-disc ps-5 my-2 grid gap-1">
            {block.lines.map((line, lineIndex) => <li key={lineIndex}>{renderInline(line)}</li>)}
          </ul>
        : block.type === "heading"
          ? <p key={index} className="font-black text-[1.03em] mt-2 first:mt-0">{renderInline(block.text)}</p>
          : <p key={index} className={index > 0 ? "mt-2" : undefined}>
            {block.lines.map((line, lineIndex) => <Fragment key={lineIndex}>{lineIndex > 0 && <br />}{renderInline(line)}</Fragment>)}
          </p>)}
    </div>
  );
}
