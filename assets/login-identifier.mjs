export async function resolveLoginEmail(client, value) {
    const identifier = String(value ?? '').trim();
    if (!identifier) return null;
    if (identifier.includes('@')) return identifier;

    const { data, error } = await client.rpc('resolve_games_login_email', {
        p_identifier: identifier
    });
    return !error && typeof data === 'string' && data ? data : null;
}
