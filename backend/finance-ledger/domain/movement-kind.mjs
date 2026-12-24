export function semanticMovementType(type, amount) {
	return type === 'Spesa' && Number.isFinite(amount) && amount > 0 ? 'Rimborso' : type;
}
export function allowedCategoryKinds(type, amount) {
	const semantic = semanticMovementType(type, amount);
	return (
		{
			Spesa: ['expense'],
			Entrata: ['income'],
			Rimborso: ['expense', 'income'],
			Trasferimento: ['transfer'],
			Investimento: ['other'],
			'Da verificare': ['other'],
		}[semantic] ?? []
	);
}
