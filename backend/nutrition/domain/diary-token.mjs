import { sha256 } from '../../common/hash.mjs';
export const diaryFields = [
	'id',
	'day',
	'at',
	'name',
	'grams',
	'ml',
	'kcal',
	'protein',
	'carbs',
	'fat',
	'fibre',
	'revision',
	'modified',
	'deleted',
	'app',
];
export const diaryToken = (row) => sha256(JSON.stringify(diaryFields.map((k) => row[k] ?? null)));
