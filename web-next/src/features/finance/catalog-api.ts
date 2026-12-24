import { isCatalog, isReceipt, type Catalog, type Mutation, type Receipt } from './catalog-types';
import { getJSON, postJSON } from '../../core/transport';
const endpoint = '/api/v2/finance/catalog';
export const fetchCatalog = (signal?: AbortSignal): Promise<Catalog> => getJSON(endpoint, isCatalog, signal);
export const mutateCatalog = (request: Mutation, scope?: string): Promise<Receipt> => postJSON(endpoint, request, isReceipt, scope);
