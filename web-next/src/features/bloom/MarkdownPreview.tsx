import { Button } from '../../ui/primitives';
import { Fragment, useState, type ReactNode } from 'react';
function inline(text: string): ReactNode[] {
	const out: ReactNode[] = [],
		pattern = /\*\*([^*\n]+)\*\*|(?<!!)\[([^\[\]\n]+)\]\(([^\s()]+)\)/g;
	let cursor = 0;
	for (const m of text.matchAll(pattern)) {
		const i = m.index ?? 0;
		out.push(text.slice(cursor, i));
		cursor = i + m[0].length;
		if (m[1]) {
			out.push(<strong key={i}>{m[1]}</strong>);
			continue;
		}
		let url: URL | null = null;
		try {
			url = new URL(m[3]!);
		} catch {}
		if (url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password)
			out.push(
				<a key={i} href={url.href} target="_blank" rel="noopener noreferrer">
					{m[2]}
				</a>,
			);
		else out.push(m[0]);
	}
	out.push(text.slice(cursor));
	return out;
}
export function MarkdownPreview({ text }: { text: string }) {
	const [limit, setLimit] = useState(500);
	const allLines = text.split(/\r?\n/);
	const nodes: ReactNode[] = [],
		lines = allLines.slice(0, limit);
	let i = 0;
	while (i < lines.length) {
		const line = lines[i]!,
			start = i;
		if (!line.trim()) {
			i++;
			continue;
		}
		const bullet = line.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
		if (bullet) {
			const numbered = bullet[1]!.endsWith('.'),
				items: ReactNode[] = [];
			while (i < lines.length) {
				const b = lines[i]!.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
				if (!b || b[1]!.endsWith('.') !== numbered) break;
				items.push(<li key={i}>{inline(b[2]!)}</li>);
				i++;
			}
			nodes.push(numbered ? <ol key={start}>{items}</ol> : <ul key={start}>{items}</ul>);
			continue;
		}
		const heading = line.match(/^(#{1,3})\s+(.+)$/);
		if (heading) {
			const h = inline(heading[2]!);
			nodes.push(heading[1]!.length === 1 ? <h3 key={i}>{h}</h3> : heading[1]!.length === 2 ? <h4 key={i}>{h}</h4> : <h5 key={i}>{h}</h5>);
		} else nodes.push(<p key={i}>{inline(line)}</p>);
		i++;
	}
	return (
		<div data-markdown className="bloom-markdown">
			{nodes.length ? nodes.map((n, i) => <Fragment key={i}>{n}</Fragment>) : <p>Nessun testo da visualizzare.</p>}
			{allLines.length > limit && (
				<Button type="button" onClick={() => setLimit((n) => n + 500)}>
					Mostra altri paragrafi ({allLines.length - limit} rimanenti)
				</Button>
			)}
		</div>
	);
}
