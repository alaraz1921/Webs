import { resolveLoginEmail } from '../../assets/login-identifier.mjs';

const supabaseClient = window.websSupabase;
const loginForm = document.getElementById('trastero-login-form');
const identifierInput = document.getElementById('trastero-identifier');
const passwordInput = document.getElementById('trastero-password');
const messageBox = document.getElementById('trastero-login-message');

function showLoginMessage(text, type = 'info') {
    messageBox.textContent = text;
    messageBox.dataset.type = type;
    messageBox.hidden = false;
}

function setLoginLoading(isLoading) {
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = isLoading;
    button.textContent = isLoading ? 'Entrando...' : 'Entrar en Traster';
}

async function enterTraster() {
    const { data, error } = await supabaseClient.rpc('can_access_trastero');
    if (error || data !== true) {
        await supabaseClient.auth.signOut();
        showLoginMessage('Acceso reservado a usuarios autorizados de Traster.', 'error');
        return;
    }
    window.location.replace('app.html');
}

loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setLoginLoading(true);
    messageBox.hidden = true;

    try {
        const email = await resolveLoginEmail(supabaseClient, identifierInput.value);
        if (!email) throw new Error('Identificador no válido');
        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email,
            password: passwordInput.value
        });
        if (error || !data?.user) throw new Error('Inicio de sesión no válido');

        passwordInput.value = '';
        await enterTraster();
    } catch {
        showLoginMessage('No se pudo iniciar sesión. Revisa el correo o alias y la contraseña.', 'error');
    } finally {
        setLoginLoading(false);
    }
});

async function initLogin() {
    const { data } = await supabaseClient.auth.getSession();
    if (data.session?.user) await enterTraster();
}

initLogin();
