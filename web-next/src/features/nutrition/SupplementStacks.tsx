import { useState, useRef } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { endpoint, isStacks, mutateStack, resolveStackFoods, type Stack } from './stacks-api';
import { StackEditor } from './StackEditor';
const nowRome = () =>
	new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
type Editing = { stack: Stack; token: string; deleting?: boolean };
export function useSupplementStacks(day: string, onDiaryChanged: () => void, disabled: boolean, scope: string | null) {
	const [open, setOpen] = useState(false),
		[editing, setEditing] = useState<Editing | null>(null),
		[time, setTime] = useState(nowRome),
		[notice, setNotice] = useState(''),
		[resolving, setResolving] = useState(false);
	const busy = useRef(false);
	const q = useQuery(endpoint, isStacks, !!scope);
	const m = useCommandMutation(
		mutateStack,
		() => {
			q.refresh();
			onDiaryChanged();
		},
		scope,
		'supplement-stack',
	);
	// The current validated diary response identifies the journal owner.
	// Sending or rendering Stack records still requires its own matching read.
	const verified = !!scope && q.data?.clientScope === scope;
	const retryDisabled = disabled || !verified || q.loading || m.saving;
	const block = disabled || !verified || !m.ready || m.saving || !!m.pending || resolving || q.loading || !!q.error;
	const stale = editing && q.data && editing.token !== q.data.token;
	async function save(stack?: Stack) {
		if (!q.data || !editing || stale || block) return;
		const next = editing.deleting
			? q.data.stacks.filter((s) => s.id !== editing.stack.id)
			: [...q.data.stacks.filter((s) => s.id !== stack?.id), stack!].sort((a, b) => a.name.localeCompare(b.name));
		if (await m.run({ type: 'config', requestId: crypto.randomUUID(), expectedToken: editing.token, stacks: next })) setEditing(null);
	}
	async function retry() {
		if (retryDisabled) return;
		if (await m.run()) setEditing(null);
	}
	async function record(stack: Stack) {
		if (block || !q.data || busy.current || !time) return;
		const state = q.data;
		busy.current = true;
		setResolving(true);
		setNotice('');
		try {
			const foodTokens = await resolveStackFoods(stack, state.clientScope);
			await m.run({ type: 'record', requestId: crypto.randomUUID(), expectedToken: state.token, stackId: stack.id, foodTokens, day, time });
		} catch (e) {
			setNotice(e instanceof Error ? e.message : 'Impossibile verificare gli integratori. Nessuna registrazione.');
		} finally {
			busy.current = false;
			setResolving(false);
		}
	}
	return {
		open,
		setOpen,
		editing,
		setEditing,
		time,
		setTime,
		notice,
		resolving,
		q,
		m,
		block,
		stale,
		save,
		record,
		retry,
		verified,
		retryDisabled,
	};
}
type StackModel = ReturnType<typeof useSupplementStacks>;
export function StackRecovery({ model }: { model: StackModel }) {
	const { m, q, retry, retryDisabled } = model;
	if (!m.pending) return null;
	return (
		<div className="actions">
			<p role="status" data-state-tone={m.notice ? m.noticeTone : 'attention'}>
				{m.notice || 'Registrazione stack da verificare.'}
			</p>
			{q.error && (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova verifica stack</Button>
				</>
			)}
			<Button disabled={retryDisabled} onClick={() => void retry()}>
				Riprova stack
			</Button>
		</div>
	);
}
export function SupplementStacks({ model }: { model: StackModel }) {
	const { open, setOpen, editing, setEditing, time, setTime, notice, resolving, q, m, block, stale, save, record, verified } = model;
	return (
		<Panel title="Stack">
			<Button onClick={() => setOpen((v) => !v)} aria-expanded={open} disabled={m.saving || resolving || !!editing}>
				Stack integratori
			</Button>
			{open && (
				<div className="nutrition-stack">
					{q.loading && <p role="status">Aggiornamento stack.</p>}
					{q.error && !m.pending && (
						<>
							<p role="alert">{q.error}</p>
							<Button onClick={q.refresh}>Riprova</Button>
						</>
					)}
					{m.notice && !m.pending && (
						<p role="status" data-state-tone={m.noticeTone}>
							{m.notice}
						</p>
					)}
					{notice && <p role="alert">{notice}</p>}
					{verified && q.data && !editing && (
						<>
							<div className="actions">
								<label>
									Ora stack
									<input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={block} />
								</label>
								<Button
									disabled={block}
									onClick={() => setEditing({ stack: { id: crypto.randomUUID(), name: '', items: [] }, token: q.data!.token })}
								>
									Nuova stack
								</Button>
							</div>
							{q.data.stacks.length === 0 && <p className="muted">Nessuna stack configurata.</p>}
							{q.data.stacks.map((stack) => (
								<div className="diary-entry" key={stack.id}>
									<div>
										<strong>{stack.name}</strong>
										<p className="muted">{stack.items.map((i) => i.name + ' × ' + i.quantity).join(' · ')}</p>
									</div>
									<div className="actions">
										<Button
											variant="primary"
											disabled={block || !time}
											onClick={() => void record(stack)}
											aria-label={'Registra ' + stack.name}
										>
											Registra
										</Button>
										<Button
											disabled={block}
											onClick={() => setEditing({ stack, token: q.data!.token })}
											aria-label={'Modifica ' + stack.name}
										>
											Modifica
										</Button>
										<Button
											disabled={block}
											onClick={() => setEditing({ stack, token: q.data!.token, deleting: true })}
											aria-label={'Elimina ' + stack.name}
										>
											Elimina
										</Button>
									</div>
								</div>
							))}
						</>
					)}
					{editing && stale && <p role="alert">La configurazione è cambiata altrove. Annulla e riapri la stack prima di modificare.</p>}
					{editing &&
						(editing.deleting ? (
							<div className="actions">
								<p>Eliminare {editing.stack.name}? Il diario resta invariato.</p>
								<Button onClick={() => setEditing(null)} disabled={m.saving || !!m.pending}>
									Annulla
								</Button>
								<Button disabled={block || !!stale} onClick={() => void save()}>
									Conferma eliminazione
								</Button>
							</div>
						) : (
							<StackEditor
								key={editing.stack.id}
								initial={editing.stack}
								cancelDisabled={m.saving || !!m.pending}
								disabled={block || !!stale}
								onCancel={() => setEditing(null)}
								onSave={(s) => void save(s)}
							/>
						))}
				</div>
			)}
		</Panel>
	);
}
