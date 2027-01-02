import { alphabetical, compareText } from "./alphabetical";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  LayoutDashboard,
  WalletCards,
  ArrowLeftRight,
  ListFilter,
  Upload,
  Settings as SettingsIcon,
  LogOut,
  ArrowUpRight,
  PanelLeftClose,
  PanelLeftOpen,
  BarChart3,
  Landmark,
  CreditCard,
} from "lucide-react";
import { configured, db, client, list } from "./api";
import {
  authStartedKey,
  beginFinTinSignIn,
  clearFinTinSession,
  remainingSessionMs,
} from "./auth-session";
import type { Account, Alias, Category } from "./types";
import { months } from "./types";
import { Summary, AccountsPage, type YearProps } from "./Dashboard";
import { MovementPage, filtersFor } from "./Movements";
import { ComparisonsPage } from "./Comparisons";
import { DepositsPage } from "./Deposits";
import { FinancingPage } from "./Financing";
import { ImportPage } from "./Import";
import { Settings, type SettingsSection } from "./Settings";
import {
  GeneralSettings,
  useShowFlows,
  useShowInitial,
} from "./GeneralSettings";
import { YearPicker } from "./YearPicker";
import { Field, Form, ErrorBox, Empty, text } from "./ui";
import fintinLogo from "./fintin-logo.png";
import "./style.css";
const pages = [
  {
    id: "resumen",
    name: "Resumen",
    icon: LayoutDashboard,
    description: "Una visión clara de tu dinero.",
  },
  {
    id: "cuentas",
    name: "Cuentas",
    icon: WalletCards,
    description: "La evolución de tus saldos, mes a mes.",
  },
  {
    id: "conciliacion",
    name: "Conciliación",
    icon: ArrowLeftRight,
    description: "Contrasta tus cálculos con el banco.",
  },
  {
    id: "movimientos",
    name: "Movimientos",
    icon: ListFilter,
    description: "Cada movimiento, en su lugar.",
  },
  {
    id: "comparativas",
    name: "Comparativas",
    icon: BarChart3,
    description: "Compara tus ingresos y gastos entre ejercicios.",
  },
  {
    id: "depositos",
    name: "Depósitos",
    icon: Landmark,
    description: "Consulta tus depósitos a plazo fijo y sus vencimientos.",
  },
  {
    id: "financiera",
    name: "Financiera",
    icon: CreditCard,
    description: "Consulta tus compras financiadas y registra sus pagos.",
  },
  {
    id: "importacion",
    name: "Importación CSV",
    icon: Upload,
    description: "CSV del agregador y cargas de movimientos manuales.",
  },
  {
    id: "configuracion",
    name: "Configuración",
    icon: SettingsIcon,
    description: "Tus cuentas, categorías y correspondencias.",
  },
];
const settingsPages: {
  id: string;
  name: string;
  description: string;
  section: SettingsSection | "general";
}[] = [
  {
    id: "configuracion/cuentas",
    name: "Cuentas",
    description: "Gestiona tus cuentas y saldos de partida.",
    section: "cuentas",
  },
  {
    id: "configuracion/aliases",
    name: "Alias de cuentas",
    description: "Asocia los productos de tus CSV a las cuentas de FinTin.",
    section: "aliases",
  },
  {
    id: "configuracion/categorias",
    name: "Categorías",
    description: "Organiza las categorías de tus movimientos.",
    section: "categorias",
  },
  {
    id: "configuracion/general",
    name: "General",
    description: "Preferencias generales de FinTin.",
    section: "general",
  },
];
export default function App() {
  const [session, setSession] = useState<Session | null>(null),
    [authReady, setAuthReady] = useState(false),
    [authorization, setAuthorization] = useState<{
      uid: string;
      allowed: boolean;
    } | null>(null),
    [authError, setAuthError] = useState("");
  useEffect(() => {
    if (!db) {
      setAuthReady(true);
      return;
    }
    const auth = db.auth;
    let live = true;
    let receivedAuthEvent = false;
    auth.getSession().then(({ data, error }) => {
      if (!live || receivedAuthEvent) return;
      if (error) setAuthError(error.message);
      if (data.session && remainingSessionMs() === 0) {
        setSession(null);
        void auth.signOut({ scope: "local" });
      } else setSession(data.session);
      setAuthReady(true);
    });
    const { data } = auth.onAuthStateChange((event, s) => {
      if (!live) return;
      receivedAuthEvent = true;
      if (!s || event === "SIGNED_OUT") {
        clearFinTinSession();
        setAuthorization(null);
      }
      if (s && remainingSessionMs() === 0) {
        setAuthorization(null);
        setSession(null);
        void auth.signOut({ scope: "local" });
      } else setSession(s);
      setAuthReady(true);
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!session || !db) return;
    const auth = db.auth;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      clearTimeout(timer);
      const remaining = remainingSessionMs();
      if (remaining <= 0) {
        setSession(null);
        setAuthorization(null);
        void auth.signOut({ scope: "local" });
      } else timer = setTimeout(checkExpiry, remaining + 10);
    };
    const onVisibility = () => {
      if (!document.hidden) checkExpiry();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === authStartedKey) checkExpiry();
    };
    checkExpiry();
    window.addEventListener("focus", checkExpiry);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", checkExpiry);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session?.user.id]);
  useEffect(() => {
    let live = true;
    if (session) {
      const uid = session.user.id;
      // Revalidar la misma sesión no debe desmontar Workspace ni borrar sus filtros.
      // La autorización solo es reutilizable para el mismo UUID; RLS sigue vigente.
      Promise.resolve(client().rpc("fintin_usuario_habilitado"))
        .then((r) => {
          if (!live) return;
          setAuthError(r.error?.message || "");
          setAuthorization({ uid, allowed: !r.error && r.data === true });
        })
        .catch((error: Error) => {
          if (!live) return;
          setAuthError(error.message);
          setAuthorization({ uid, allowed: false });
        });
    }
    return () => {
      live = false;
    };
  }, [session]);
  const allowed =
    session && authorization?.uid === session.user.id
      ? authorization.allowed
      : null;
  if (!configured)
    return (
      <Access>
        <h1>Tu dinero, con claridad.</h1>
        <p>FinTin está listo para conectarse a tu Supabase.</p>
        <div className="notice">
          Configura <code>VITE_SUPABASE_URL</code> y una clave pública en{" "}
          <code>.env.local</code>. Reinicia Vite después de guardar. Consulta
          README.md para preparar la base de datos de pruebas y autorizar tu
          usuario.
        </div>
        <p className="muted">
          No se han cargado datos financieros. No se aceptan claves secretas.
        </p>
      </Access>
    );
  if (!authReady)
    return (
      <Access>
        <Empty>Comprobando sesión…</Empty>
      </Access>
    );
  if (!session)
    return (
      <Access>
        <Form
          button="Entrar en FinTin"
          onSave={async (d) => {
            beginFinTinSignIn();
            const supabase = client();
            const identifier = text(d, "identifier");
            const email = identifier.includes("@")
              ? identifier
              : (
                  await supabase.rpc("resolve_games_login_email", {
                    p_identifier: identifier,
                  })
                ).data;
            if (typeof email !== "string" || !email)
              throw new Error(
                "No se pudo iniciar sesión. Revisa el correo o alias y la contraseña.",
              );
            const r = await supabase.auth.signInWithPassword({
              email,
              password: String(d.get("password") || ""),
            });
            if (r.error) throw r.error;
          }}
        >
          <Field label="Correo electrónico o alias">
            <input
              name="identifier"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </Field>
          <Field label="Contraseña">
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </Field>
        </Form>
        <ErrorBox error={authError} />
      </Access>
    );
  if (allowed === null)
    return (
      <Access>
        <Empty>Verificando autorización de FinTin…</Empty>
      </Access>
    );
  if (!allowed)
    return (
      <Access>
        <h1>Acceso no autorizado</h1>
        <p>
          Tu sesión está iniciada, pero no tienes autorización activa para
          FinTin. El administrador debe añadir tu UUID a la lista de usuarios
          autorizados.
        </p>
        <ErrorBox error={authError} />
        <button
          onClick={() => {
            void client().auth.signOut({ scope: "local" });
          }}
        >
          Cerrar sesión
        </button>
      </Access>
    );
  return <Workspace key={session.user.id} session={session} />;
}
function Access({ children }: { children: React.ReactNode }) {
  return (
    <div className="access">
      <main className="access-form">
        <header className="access-heading">
          <img className="access-logo" src={fintinLogo} alt="" />
          <h1>FinTin</h1>
        </header>
        {children}
      </main>
    </div>
  );
}
function Brand() {
  return (
    <div className="brand">
      <img src={fintinLogo} alt="" />
      <span>FinTin</span>
    </div>
  );
}
function Workspace({ session }: { session: Session }) {
  const [showFlows, setShowFlows] = useShowFlows();
  const [showInitial, setShowInitial] = useShowInitial();
  const uid = session.user.id,
    [route, setRoute] = useState(location.hash.slice(1) || "resumen"),
    [year, setYear] = useState(new Date().getFullYear()),
    [currency, setCurrency] = useState("EUR"),
    [entity, setEntity] = useState(""),
    [account, setAccount] = useState(""),
    [summaryMonth, setSummaryMonth] = useState(""),
    [accounts, setAccounts] = useState<Account[]>([]),
    [categories, setCategories] = useState<Category[]>([]),
    [aliases, setAliases] = useState<Alias[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [filters, setFilters] = useState(filtersFor(year)),
    [menu, setMenu] = useState(() => window.innerWidth > 700),
    [revision, setRevision] = useState(0),
    [importBusy, setImportBusy] = useState(false);
  useEffect(() => {
    const onHash = () => {
      setRoute(location.hash.slice(1) || "resumen");
      if (window.innerWidth <= 700) setMenu(false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const reload = useCallback(async () => {
    const [a, c, l] = await Promise.all([
      list<Account>("cuentas", uid),
      list<Category>("categorias", uid),
      list<Alias>("cuenta_aliases", uid),
    ]);
    setAccounts(alphabetical(a, (v) => v.nombre_producto));
    setCategories(c);
    setAliases(l);
    setRevision((v) => v + 1);
  }, [uid]);
  useEffect(() => {
    setLoading(true);
    reload()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [reload]);
  const settingsPage =
    settingsPages.find((p) => p.id === route) ||
    (route === "configuracion" ? settingsPages[0] : undefined);
  const page = settingsPage || pages.find((p) => p.id === route) || pages[0];
  const base = { uid, accounts, categories, aliases, reload };
  const open: YearProps["open"] = (f) => {
    const selected = accounts.find((a) => a.id === f.account);
    const month = f.month;
    setFilters({
      ...filtersFor(year),
      from: f.through
        ? selected?.fecha_saldo_inicial || `${year}-01-01`
        : month
          ? `${year}-${String(month).padStart(2, "0")}-01`
          : `${year}-01-01`,
      to:
        f.through ||
        (month
          ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
          : `${year}-12-31`),
      account: f.account || account,
      entity,
      category: f.category || "",
      kind: f.kind || "",
      currency: f.currency || currency,
    });
    location.hash = "movimientos";
  };
  const yearProps = {
    ...base,
    year,
    currency,
    entity,
    account,
    open,
    showFlows,
    showInitial,
  };
  const summaryCurrencies = [
    ...new Set(
      accounts
        .filter(
          (a) =>
            (!entity || a.entidad === entity) && (!account || a.id === account),
        )
        .map((a) => a.moneda),
    ),
  ].sort();
  if (!summaryCurrencies.length) summaryCurrencies.push("EUR");
  return (
    <div className={menu ? "app menu-open" : "app menu-closed"}>
      <aside className="sidebar">
        <div className="sidebar-heading">
          {menu && <Brand />}
          <button
            type="button"
            className="menu-toggle"
            aria-label={menu ? "Plegar menú" : "Desplegar menú"}
            title={menu ? "Plegar menú" : "Desplegar menú"}
            aria-expanded={menu}
            aria-controls="navigation-panel"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
          </button>
        </div>
        <nav id="navigation-panel" aria-label="Principal">
          {pages.map((p) => (
            <div key={p.id}>
              <a
                href={"#" + p.id}
                className={
                  page.id === p.id || (p.id === "configuracion" && settingsPage)
                    ? "active"
                    : ""
                }
                aria-current={page.id === p.id ? "page" : undefined}
                aria-label={p.name}
                title={menu ? undefined : p.name}
              >
                <p.icon size={19} />
                {menu && <span>{p.name}</span>}
                {menu && page.id === p.id && <span className="nav-dot" />}
              </a>
              {menu && p.id === "configuracion" && (
                <div
                  className="settings-subnav"
                  role="group"
                  aria-label="Configuración"
                >
                  {settingsPages.map((s) => (
                    <a
                      key={s.id}
                      href={"#" + s.id}
                      className={page.id === s.id ? "active" : ""}
                      aria-current={page.id === s.id ? "page" : undefined}
                    >
                      {s.name}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        {menu && (
          <div className="sidebar-bottom">
            <div className="user">
              <div className="avatar">
                {session.user.email?.[0].toUpperCase() || "U"}
              </div>
              <div>
                <b>Mi espacio</b>
                <small title={session.user.email}>{session.user.email}</small>
              </div>
              <button
                aria-label="Cerrar sesión"
                onClick={() => {
                  void client().auth.signOut({ scope: "local" });
                }}
              >
                <LogOut size={17} />
              </button>
            </div>
            <div className="connection">
              <i aria-hidden="true" /> Conexión privada
            </div>
          </div>
        )}
      </aside>
      {menu && (
        <button
          className="menu-backdrop"
          aria-label="Cerrar menú"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="workspace">
        <main className="content">
          <div className="page-heading">
            <div>
              <h1>{page.name}</h1>
              <p>{page.description}</p>
            </div>
            {page.id === "resumen" && (
              <div className="page-actions">
                <button type="button" onClick={() => window.print()}>
                  Informe
                </button>
                <a className="button" href="#importacion">
                  Importar CSV <ArrowUpRight size={17} />
                </a>
              </div>
            )}
            {page.id === "cuentas" && (
              <div className="page-actions">
                <button type="button" onClick={() => window.print()}>
                  Imprimir
                </button>
              </div>
            )}
          </div>
          {(page.id === "resumen" || page.id === "cuentas") && (
            <div className="print-only print-heading">
              <div className="print-title">
                <img src={fintinLogo} alt="" />
                <h1>FinTin · {page.name}</h1>
              </div>
              <p className="print-context">
                Ejercicio {year} ·{" "}
                {page.id === "resumen"
                  ? `Mes: ${summaryMonth ? months[Number(summaryMonth) - 1] : "Todos"}`
                  : `Moneda: ${currency}`}{" "}
                · Entidad: {entity || "Todas"} · Cuenta:{" "}
                {accounts.find((a) => a.id === account)?.nombre_producto ||
                  "Todas"}
              </p>
            </div>
          )}
          {!settingsPage &&
            !["comparativas", "depositos", "financiera"].includes(page.id) && (
              <div className="context-bar">
                <YearPicker
                  value={year}
                  disabled={importBusy}
                  onChange={(y) => {
                    setYear(y);
                    setFilters(filtersFor(y));
                  }}
                />
                {["resumen", "cuentas", "conciliacion"].includes(page.id) && (
                  <>
                    {page.id === "resumen" ? (
                      <Field label="Mes">
                        <select
                          value={summaryMonth}
                          onChange={(e) => setSummaryMonth(e.target.value)}
                        >
                          <option value="">Todos</option>
                          {months.map((m, i) => (
                            <option
                              key={m}
                              value={String(i + 1).padStart(2, "0")}
                            >
                              {m}
                            </option>
                          ))}
                        </select>
                      </Field>
                    ) : (
                      <Field label="Moneda">
                        <select
                          value={currency}
                          onChange={(e) => {
                            setCurrency(e.target.value);
                            setAccount("");
                          }}
                        >
                          {[
                            ...new Set([
                              "EUR",
                              ...accounts.map((a) => a.moneda),
                            ]),
                          ]
                            .sort()
                            .map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                        </select>
                      </Field>
                    )}
                    <Field label="Entidad">
                      <select
                        value={entity}
                        onChange={(e) => {
                          const next = e.target.value;
                          setEntity(next);
                          if (
                            next &&
                            account &&
                            accounts.find((a) => a.id === account)?.entidad !==
                              next
                          )
                            setAccount("");
                        }}
                      >
                        <option value="">Todas</option>
                        {[...new Set(accounts.map((a) => a.entidad))]
                          .sort(compareText)
                          .map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <Field label="Cuenta">
                      <select
                        value={account}
                        onChange={(e) => {
                          setAccount(e.target.value);
                          const selected = accounts.find(
                            (a) => a.id === e.target.value,
                          );
                          if (selected) setCurrency(selected.moneda);
                        }}
                      >
                        <option value="">Todas las cuentas</option>
                        {accounts
                          .filter(
                            (a) =>
                              (!entity || a.entidad === entity) &&
                              (page.id === "resumen" || a.moneda === currency),
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.nombre_producto}
                            </option>
                          ))}
                      </select>
                    </Field>
                  </>
                )}
              </div>
            )}
          <ErrorBox error={error} />
          {loading ? (
            <Empty>Cargando tu espacio…</Empty>
          ) : error ? (
            <button
              onClick={() => {
                setError("");
                setLoading(true);
                reload()
                  .catch((e) => setError(e.message))
                  .finally(() => setLoading(false));
              }}
            >
              Reintentar conexión
            </button>
          ) : (
            <>
              {page.id === "resumen" &&
                summaryCurrencies.map((code) => (
                  <section
                    key={`${revision}|${code}`}
                    aria-label={`Resumen en ${code}`}
                  >
                    {summaryCurrencies.length > 1 && <h2>Resumen en {code}</h2>}
                    <Summary
                      {...yearProps}
                      currency={code}
                      month={summaryMonth}
                    />
                  </section>
                ))}{" "}
              {page.id === "cuentas" && (
                <AccountsPage key={revision} {...yearProps} />
              )}{" "}
              {page.id === "conciliacion" && (
                <AccountsPage key={revision} {...yearProps} reconcile />
              )}{" "}
              {page.id === "movimientos" && (
                <MovementPage
                  {...base}
                  year={year}
                  filters={filters}
                  setFilters={setFilters}
                />
              )}{" "}
              {page.id === "comparativas" && (
                <ComparisonsPage {...base} year={year} />
              )}
              {page.id === "depositos" && <DepositsPage uid={uid} />}
              {page.id === "financiera" && <FinancingPage uid={uid} />}
              {page.id === "importacion" && (
                <ImportPage {...base} year={year} onBusy={setImportBusy} />
              )}{" "}
              {settingsPage && (
                <>
                  <p className="muted">
                    Usuario actual: {session.user.email} · UUID: {uid}
                  </p>
                  {settingsPage.section === "general" ? (
                    <GeneralSettings
                      showFlows={showFlows}
                      onShowFlows={setShowFlows}
                      showInitial={showInitial}
                      onShowInitial={setShowInitial}
                    />
                  ) : (
                    <Settings
                      key={settingsPage.id}
                      {...base}
                      section={settingsPage.section}
                    />
                  )}
                </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
