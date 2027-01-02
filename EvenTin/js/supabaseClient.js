(function () {
    const config = window.eventPlatformConfig;

    const hasConfig = config?.supabaseUrl
        && config?.supabaseAnonKey
        && !config.supabaseUrl.includes('TU-PROYECTO')
        && !config.supabaseAnonKey.includes('TU_ANON_PUBLIC_KEY');

    if (!window.supabase || !hasConfig) {
        window.eventSupabase = null;
        return;
    }

    window.eventSupabase = window.supabase.createClient(
        config.supabaseUrl,
        config.supabaseAnonKey
    );

    window.eventSignIn = async (value, password) => {
        const identifier = String(value ?? '').trim().toLowerCase();
        const client = window.eventSupabase;
        if (identifier.includes('@')) {
            return client.auth.signInWithPassword({ email: identifier, password });
        }

        const { data, error } = await client.functions.invoke('sign-in-with-alias', {
            body: { alias: identifier, password }
        });
        if (error || !data?.access_token || !data?.refresh_token) {
            return { error: error || new Error('Acceso no válido.') };
        }
        return client.auth.setSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token
        });
    };
})();
