import type { ReactNode } from 'react';
import './cold-loading-skeleton.css';

export function ColdLoadingSkeleton({ route, children }: { route: string; children: ReactNode }) {
	return (
		<div className="cold-skeleton" data-cold-skeleton={route} aria-hidden="true">
			{children}
		</div>
	);
}

export function SkeletonLine({ kind = 'detail' }: { kind?: 'title' | 'detail' | 'value' | 'track' }) {
	return <span className={'cold-skeleton-line cold-skeleton-line--' + kind} />;
}

export function SkeletonMetric({ track = false }: { track?: boolean }) {
	return (
		<div className="cold-skeleton-metric">
			<SkeletonLine />
			<SkeletonLine kind="value" />
			{track && (
				<>
					<SkeletonLine />
					<SkeletonLine kind="track" />
				</>
			)}
		</div>
	);
}

export function SkeletonRows({ count = 2 }: { count?: number }) {
	return (
		<div className="cold-skeleton-rows">
			{Array.from({ length: count }, (_, i) => (
				<div key={i} className="cold-skeleton-row">
					<SkeletonLine />
					<SkeletonLine kind="value" />
				</div>
			))}
		</div>
	);
}

export function SkeletonPanel({ children }: { children: ReactNode }) {
	return (
		<div className="cold-skeleton-panel">
			<SkeletonLine kind="title" />
			{children}
		</div>
	);
}
