export async function sha256(value) {
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
export const clientScope = (principal) => sha256('lifeos:v2:principal:' + principal);
