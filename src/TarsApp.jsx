import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import "./TarsApp.css";

const WorkspaceModule = lazy(() => import("./WorkspaceModules.jsx"));

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const GOOGLE_API = "https://www.googleapis.com/calendar/v3";
const TOKEN_KEY = "tars-google-calendar-access";
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const NAV_GROUPS = [
  { id: "principal", label: "PRINCIPAL", items: [
    { id: "dashboard", label: "Dashboard", icon: "grid" },
    { id: "calendar", label: "Calendário", icon: "calendar" },
    { id: "tasks", label: "Tarefas", icon: "check" },
    { id: "goals", label: "Metas", icon: "target" },
    { id: "timeline", label: "Cronograma", icon: "timeline" },
  ] },
  { id: "university", label: "UNIVERSIDADE", items: [
    { id: "academics", label: "Visão acadêmica", icon: "grid" },
    { id: "disciplines", label: "Disciplinas", icon: "book" },
    { id: "notes", label: "Anotações", icon: "edit" },
    { id: "materials", label: "Materiais", icon: "folder" },
    { id: "assessments", label: "Provas e trabalhos", icon: "check" },
    { id: "timetable", label: "Grade de aulas", icon: "calendar" },
    { id: "study", label: "Estudos e revisões", icon: "clock" },
    { id: "grades", label: "Notas e frequência", icon: "target" },
  ] },
  { id: "intelligence", label: "INTELIGÊNCIA", items: [
    { id: "ai", label: "IA Assistente", icon: "sparkles" },
    { id: "performance", label: "Desempenho", icon: "timeline" },
    { id: "gamification", label: "Gamificação", icon: "target" },
  ] },
  { id: "system", label: "SISTEMA", items: [
    { id: "notifications", label: "Notificações", icon: "bell" },
    { id: "settings", label: "Configurações", icon: "edit" },
  ] },
];
const MODULES = NAV_GROUPS.flatMap((group) => group.items);
const MODULE_LABELS = Object.fromEntries(MODULES.map(({ id, label }) => [id, label]));
const CATEGORIES = [
  { id: "personal", label: "Pessoal", color: "violet" },
  { id: "class", label: "Aula", color: "blue" },
  { id: "task", label: "Tarefa", color: "pink" },
  { id: "goal", label: "Meta", color: "orange" },
];

function readToken() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
    return saved?.accessToken && saved.expiresAt > Date.now() + 30_000 ? saved.accessToken : "";
  } catch { return ""; }
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function eventDate(event) {
  const value = event.start?.dateTime || event.start?.date;
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function eventTime(event) {
  if (!event.start?.dateTime) return "Dia inteiro";
  return new Date(event.start.dateTime).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

function formatDate(value, options = { weekday: "long", day: "numeric", month: "long" }) {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("pt-BR", options);
}

function privateProps(event) { return event.extendedProperties?.private || {}; }
function categoryFor(event) {
  const id = privateProps(event).tarsModule || "personal";
  return CATEGORIES.find((category) => category.id === id) || CATEGORIES[0];
}

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/></>,
    check: <><rect x="3" y="3" width="18" height="18" rx="5"/><path d="m7 12 3 3 7-7"/></>,
    timeline: <><path d="M4 6h3M4 12h8M4 18h5"/><circle cx="17" cy="6" r="2"/><circle cx="17" cy="18" r="2"/><path d="M17 8v8"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.7 13A8.5 8.5 0 0 1 11 3.3 8.7 8.7 0 1 0 20.7 13Z"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    left: <path d="m15 18-6-6 6-6"/>,
    right: <path d="m9 18 6-6-6-6"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    trash: <><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    edit: <><path d="m4 16-.8 4.8L8 20l11.6-11.6a2.1 2.1 0 0 0-3-3L5 17"/><path d="m14.5 6.5 3 3"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8m-8 4h6"/></>,
    folder: <><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 9h18"/></>,
    sparkles: <><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.grid}</svg>;
}

function EventCard({ event, onEdit, onDelete, onToggleTask, compact = false }) {
  const category = categoryFor(event);
  const meta = privateProps(event);
  const done = meta.tarsStatus === "done";
  return (
    <article className={`tars-event-card ${compact ? "compact" : ""} ${done ? "is-done" : ""}`}>
      {category.id === "task" && <button className={`tars-check ${done ? "checked" : ""}`} aria-label={done ? "Reabrir tarefa" : "Concluir tarefa"} onClick={() => onToggleTask(event)}>{done ? "✓" : ""}</button>}
      <span className={`tars-event-dot ${category.color}`} />
      <div className="tars-event-main">
        <strong>{event.summary || "Sem título"}</strong>
        {!compact && event.description && <p>{event.description}</p>}
        <div className="tars-event-meta"><span className={`tars-category ${category.color}`}>{category.label}</span><span><Icon name="clock" size={14}/>{eventTime(event)}</span></div>
      </div>
      <div className="tars-event-actions">
        <button aria-label="Editar compromisso" onClick={() => onEdit(event)}><Icon name="edit" size={15}/></button>
        <button aria-label="Excluir compromisso" onClick={() => onDelete(event)}><Icon name="trash" size={15}/></button>
      </div>
    </article>
  );
}

function EmptyState({ connected, onConnect, title = "Sua agenda está livre", description = "Conecte o Google Calendar para carregar seus compromissos." }) {
  return <div className="tars-empty"><div className="tars-empty-icon">✦</div><strong>{connected ? title : "Conecte sua agenda"}</strong><p>{connected ? "Ainda não há compromissos neste período." : description}</p>{!connected && <button className="tars-button primary" onClick={onConnect}>Conectar Google Calendar</button>}</div>;
}

export default function TarsApp({ onExit }) {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("tars-theme") || "light"; } catch { return "light"; } });
  const [token, setToken] = useState(readToken);
  const [page, setPage] = useState("dashboard");
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState({ principal: true });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ title: "", description: "", date: dateKey(new Date()), timeStart: "", timeEnd: "", category: "personal" });

  useEffect(() => { try { localStorage.setItem("tars-theme", theme); } catch { /* Tema continua ativo na página. */ } }, [theme]);

  const requestAccess = () => {
    if (!GOOGLE_CLIENT_ID) { setStatus("Configure VITE_GOOGLE_CLIENT_ID para conectar sua agenda."); return; }
    if (!window.google?.accounts?.oauth2) { setStatus("O acesso do Google ainda está carregando. Atualize a página e tente novamente."); return; }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/calendar.events.owned",
      callback: (response) => {
        if (response.error) { setStatus("O acesso ao Google Calendar não foi autorizado."); return; }
        const saved = { accessToken: response.access_token, expiresAt: Date.now() + Number(response.expires_in || 3600) * 1000 };
        try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(saved)); } catch { /* Mantém o token em memória. */ }
        setToken(saved.accessToken);
        setStatus("Agenda conectada. Carregando eventos…");
      },
    });
    client.requestAccessToken();
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || token) return undefined;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (!window.google?.accounts?.oauth2) {
        if (attempts >= 20) window.clearInterval(timer);
        return;
      }
      window.clearInterval(timer);
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: "https://www.googleapis.com/auth/calendar.events.owned",
        callback: (response) => {
          if (response.error || !response.access_token) return;
          const saved = { accessToken: response.access_token, expiresAt: Date.now() + Number(response.expires_in || 3600) * 1000 };
          try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(saved)); } catch { /* Mantém o token apenas em memória. */ }
          setToken(saved.accessToken);
        },
        error_callback: () => {},
      });
      client.requestAccessToken({ prompt: "" });
    }, 150);
    return () => window.clearInterval(timer);
  }, [token]);

  const apiRequest = useCallback(async (path, options = {}) => {
    const response = await fetch(`${GOOGLE_API}${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
    });
    if (response.status === 401) {
      setToken("");
      try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* Ignora armazenamento indisponível. */ }
      throw new Error("Sua autorização expirou. Conecte a agenda novamente.");
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.error?.message || "Não foi possível acessar o Google Calendar.");
    }
    return response.status === 204 ? null : response.json();
  }, [token]);

  const refreshEvents = useCallback(async () => {
    if (!token) { setEvents([]); return; }
    setLoading(true);
    try {
      const start = new Date(month.getFullYear(), month.getMonth() - 1, 1);
      const end = new Date(month.getFullYear(), month.getMonth() + 3, 1);
      const params = new URLSearchParams({ singleEvents: "true", orderBy: "startTime", timeMin: start.toISOString(), timeMax: end.toISOString(), maxResults: "250" });
      const data = await apiRequest(`/calendars/primary/events?${params}`);
      setEvents(data.items || []);
      setStatus("");
    } catch (error) { setStatus(error.message); }
    finally { setLoading(false); }
  }, [apiRequest, month, token]);

  useEffect(() => { refreshEvents(); }, [refreshEvents]);

  const visibleEvents = useMemo(() => {
    const text = search.trim().toLocaleLowerCase("pt-BR");
    return [...events]
      .filter((event) => !text || `${event.summary || ""} ${event.description || ""}`.toLocaleLowerCase("pt-BR").includes(text))
      .sort((a, b) => (a.start?.dateTime || `${a.start?.date || ""}T00:00:00`).localeCompare(b.start?.dateTime || `${b.start?.date || ""}T00:00:00`));
  }, [events, search]);
  const upcoming = useMemo(() => visibleEvents.filter((event) => eventDate(event) >= dateKey(new Date())), [visibleEvents]);
  const tasks = useMemo(() => visibleEvents.filter((event) => privateProps(event).tarsModule === "task"), [visibleEvents]);
  const goals = useMemo(() => visibleEvents.filter((event) => privateProps(event).tarsModule === "goal"), [visibleEvents]);
  const today = dateKey(new Date());
  const dueToday = upcoming.filter((event) => eventDate(event) === today);
  const weekEnd = new Date(); weekEnd.setDate(weekEnd.getDate() + 7);
  const nextSevenDays = upcoming.filter((event) => eventDate(event) <= dateKey(weekEnd));

  const openCreate = (category = "personal", date = selectedDate) => {
    setEditingEvent(null);
    setForm({ title: "", description: "", date, timeStart: "", timeEnd: "", category });
    setModalOpen(true);
  };
  const openEdit = (event) => {
    const start = event.start?.dateTime;
    setEditingEvent(event);
    setForm({
      title: event.summary || "", description: event.description || "", date: eventDate(event),
      timeStart: start ? new Date(start).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }) : "",
      timeEnd: event.end?.dateTime ? new Date(event.end.dateTime).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }) : "",
      category: categoryFor(event).id,
    });
    setModalOpen(true);
  };

  const saveEvent = async (event) => {
    event.preventDefault();
    if (!token) { setModalOpen(false); requestAccess(); return; }
    if (!form.title.trim() || !form.date) return;
    if (Boolean(form.timeStart) !== Boolean(form.timeEnd)) { setStatus("Preencha os horários de início e término, ou deixe ambos vazios para um compromisso de dia inteiro."); return; }
    const timeZone = "America/Sao_Paulo";
    const endDate = new Date(`${form.date}T12:00:00`); endDate.setDate(endDate.getDate() + 1);
    const start = form.timeStart
      ? { dateTime: `${form.date}T${form.timeStart}:00`, timeZone }
      : { date: form.date };
    const end = form.timeEnd
      ? { dateTime: `${form.date}T${form.timeEnd}:00`, timeZone }
      : { date: dateKey(endDate) };
    const previousPrivate = editingEvent ? privateProps(editingEvent) : {};
    const payload = {
      summary: form.title.trim(), description: form.description.trim(), start, end,
      extendedProperties: { private: { ...previousPrivate, tarsModule: form.category, tarsStatus: previousPrivate.tarsStatus || "pending" } },
    };
    setLoading(true);
    try {
      const path = editingEvent
        ? `/calendars/primary/events/${encodeURIComponent(editingEvent.id)}`
        : "/calendars/primary/events";
      await apiRequest(path, { method: editingEvent ? "PATCH" : "POST", body: JSON.stringify(payload) });
      setModalOpen(false);
      setStatus(editingEvent ? "Compromisso atualizado na agenda." : "Compromisso adicionado à agenda.");
      await refreshEvents();
    } catch (error) { setStatus(error.message); }
    finally { setLoading(false); }
  };

  const deleteEvent = async (event) => {
    if (!token || !window.confirm(`Excluir “${event.summary || "Sem título"}” do Google Calendar?`)) return;
    setLoading(true);
    try {
      await apiRequest(`/calendars/primary/events/${encodeURIComponent(event.id)}`, { method: "DELETE" });
      setStatus("Compromisso excluído da agenda.");
      await refreshEvents();
    } catch (error) { setStatus(error.message); }
    finally { setLoading(false); }
  };

  const toggleTask = async (event) => {
    const privateData = privateProps(event);
    const nextStatus = privateData.tarsStatus === "done" ? "pending" : "done";
    try {
      await apiRequest(`/calendars/primary/events/${encodeURIComponent(event.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ extendedProperties: { private: { ...privateData, tarsStatus: nextStatus } } }),
      });
      await refreshEvents();
    } catch (error) { setStatus(error.message); }
  };

  const openModule = (module) => {
    setPage(module); setMenuOpen(false);
    const group = NAV_GROUPS.find((item) => item.items.some((entry) => entry.id === module));
    if (group) setExpandedGroups((current) => ({ ...current, [group.id]: true }));
  };
  const todayEvents = upcoming.filter((event) => eventDate(event) === selectedDate);
  const calendarCells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  }, [month]);
  const pageTitle = MODULE_LABELS[page] || "TARS";
  const pageDescription = {
    dashboard: "Um espaço tranquilo para organizar seu dia.",
    calendar: "Acompanhe aulas, entregas e compromissos em um só lugar.",
    tasks: "Organize atividades e acompanhe o que já concluiu.",
    timeline: "Veja os próximos compromissos da sua agenda.",
    goals: "Transforme seus objetivos em etapas com data marcada.",
  }[page];

  return (
    <div className={`tars-app ${theme}`}>
      {menuOpen && <button className="tars-backdrop" aria-label="Fechar navegação" onClick={() => setMenuOpen(false)} />}
      <aside className={`tars-sidebar ${menuOpen ? "open" : ""}`}>
        <button className="tars-brand" onClick={() => openModule("dashboard")} aria-label="TARS, voltar ao dashboard"><span className="brand-star">✦</span>TARS</button>
        <nav className="tars-nav" aria-label="Módulos TARS">
          {NAV_GROUPS.map((group) => <div className="tars-nav-group" key={group.id}><button className={`tars-nav-label ${expandedGroups[group.id] ? "expanded" : ""}`} aria-expanded={Boolean(expandedGroups[group.id])} onClick={() => setExpandedGroups((current) => ({ ...current, [group.id]: !current[group.id] }))}><span>{group.label}</span><Icon name="chevron" size={14}/></button>{expandedGroups[group.id] && group.items.map((module) => <button key={module.id} className={page === module.id ? "active" : ""} onClick={() => openModule(module.id)}><Icon name={module.icon}/><span>{module.label}</span></button>)}</div>)}
        </nav>
        <div className="tars-sidebar-bottom">
          <div className="tars-account"><div className="tars-avatar">✦</div><div><strong>Minha rotina</strong><span>{token ? "Google Calendar conectado" : "Agenda não conectada"}</span></div></div>
          {onExit && <button className="tars-back-site" onClick={onExit}>↗ <span>Voltar ao site do 3º DS</span></button>}
        </div>
      </aside>

      <main className="tars-main">
        <header className="tars-topbar">
          <button className="tars-mobile-menu" aria-label="Abrir navegação" onClick={() => setMenuOpen(true)}><Icon name="menu"/></button>
          <div className="tars-breadcrumb"><span>TARS</span><Icon name="chevron" size={14}/><strong>{pageTitle}</strong></div>
          <div className="tars-top-actions">
            <label className="tars-search"><Icon name="search" size={17}/><input aria-label="Buscar na agenda" placeholder="Buscar compromissos..." value={search} onChange={(e) => setSearch(e.target.value)}/><kbd>⌘ K</kbd></label>
            <button className="tars-icon-button" aria-label={theme === "light" ? "Ativar modo escuro" : "Ativar modo claro"} onClick={() => setTheme(theme === "light" ? "dark" : "light")}><Icon name={theme === "light" ? "moon" : "sun"}/></button>
            <button className="tars-icon-button tars-notification" aria-label="Abrir notificações" onClick={() => openModule("notifications")}><Icon name="bell"/><span /></button>
            <div className="tars-user-dot">M</div>
          </div>
        </header>

        <div className="tars-content">
          {page === "settings" || page === "ai" || page === "performance" || page === "gamification" || page === "academics" || ["disciplines", "notes", "materials", "assessments", "timetable", "study", "grades", "notifications"].includes(page)
            ? <Suspense fallback={<div className="workspace-loading">Carregando seu espaço…</div>}><WorkspaceModule page={page} theme={theme} onThemeChange={setTheme} calendarConnected={Boolean(token)} onConnectCalendar={requestAccess} /></Suspense>
            : <>
          <div className="tars-page-heading">
            <div><div className="tars-date-label">{formatDate(today, { weekday: "long", day: "numeric", month: "long" })}</div><h1>{page === "dashboard" ? "Olá, estudante ✨" : pageTitle}</h1><p>{pageDescription}</p></div>
            <div className="tars-heading-actions">
              {token && <button className="tars-button subtle" onClick={refreshEvents} disabled={loading}>↻ <span>Atualizar</span></button>}
              {token && page !== "timeline" && <button className="tars-button primary" onClick={() => openCreate(page === "tasks" ? "task" : page === "goals" ? "goal" : "personal")}><Icon name="plus" size={17}/>{page === "tasks" ? "Nova tarefa" : page === "goals" ? "Nova meta" : "Adicionar evento"}</button>}
              {!token && <button className="tars-button primary" onClick={requestAccess}>Conectar agenda</button>}
            </div>
          </div>

          {status && <div className={`tars-status ${status.includes("falha") || status.includes("expirou") || status.includes("não foi") ? "error" : ""}`} role="status">{status}<button aria-label="Dispensar mensagem" onClick={() => setStatus("")}><Icon name="close" size={15}/></button></div>}

          {page === "dashboard" && <DashboardPage
            connected={Boolean(token)} onConnect={requestAccess} events={upcoming} todayEvents={dueToday} weekEvents={nextSevenDays} tasks={tasks} goals={goals}
            onEdit={openEdit} onDelete={deleteEvent} onToggleTask={toggleTask} onOpen={openModule} onCreate={openCreate}
          />}

          {page === "calendar" && <section className="tars-calendar-layout">
            <div className="tars-panel tars-calendar-panel">
              <div className="tars-calendar-head"><div><h2>{MONTHS[month.getMonth()]} <span>{month.getFullYear()}</span></h2><p>Agenda principal do Google Calendar</p></div><div className="tars-month-controls"><button aria-label="Mês anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon name="left"/></button><button aria-label="Voltar ao mês atual" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Hoje</button><button aria-label="Próximo mês" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon name="right"/></button></div></div>
              <div className="tars-calendar-grid">{WEEKDAYS.map((day) => <div key={day} className="weekday">{day}</div>)}{calendarCells.map((day, index) => {
                const value = day ? dateKey(new Date(month.getFullYear(), month.getMonth(), day)) : `blank-${index}`;
                const dayEvents = day ? visibleEvents.filter((event) => eventDate(event) === value) : [];
                return <button key={value} disabled={!day} className={`tars-day ${value === selectedDate ? "selected" : ""} ${value === today ? "today" : ""} ${!day ? "empty" : ""}`} onClick={() => day && setSelectedDate(value)}><span className="day-num">{day}</span>{dayEvents.slice(0, 3).map((event) => <span className={`tars-day-event ${categoryFor(event).color}`} key={event.id}>{event.summary}</span>)}{dayEvents.length > 3 && <small>+{dayEvents.length - 3} mais</small>}</button>;
              })}</div>
              {!token && <EmptyState connected={false} onConnect={requestAccess}/>}
            </div>
            <div className="tars-panel tars-day-panel"><div className="tars-side-heading"><div><span className="tars-eyebrow">AGENDA DO DIA</span><h2>{formatDate(selectedDate, { day: "numeric", month: "long" })}</h2></div><button className="tars-round-plus" aria-label="Adicionar evento nesta data" onClick={() => openCreate("personal", selectedDate)}><Icon name="plus"/></button></div>{todayEvents.length ? todayEvents.map((event) => <EventCard key={event.id} event={event} onEdit={openEdit} onDelete={deleteEvent} onToggleTask={toggleTask} compact/>) : token ? <div className="tars-inline-empty">{loading ? "Carregando…" : "Sem compromissos neste dia."}</div> : <EmptyState connected={false} onConnect={requestAccess}/>}</div>
          </section>}

          {page === "tasks" && <ListPage title="Suas tarefas" subtitle="Tarefas são salvas como compromissos no calendário conectado." events={tasks} connected={Boolean(token)} loading={loading} onConnect={requestAccess} onCreate={() => openCreate("task")} onEdit={openEdit} onDelete={deleteEvent} onToggleTask={toggleTask} emptyTitle="Nenhuma tarefa por aqui" emptyText="Adicione uma tarefa para registrá-la na sua agenda Google."/>}
          {page === "goals" && <ListPage title="Metas com prazo" subtitle="Cada meta fica vinculada à data definida na sua agenda Google." events={goals} connected={Boolean(token)} loading={loading} onConnect={requestAccess} onCreate={() => openCreate("goal")} onEdit={openEdit} onDelete={deleteEvent} onToggleTask={toggleTask} emptyTitle="Suas metas começam aqui" emptyText="Crie uma meta com data para acompanhá-la na agenda."/>}
          {page === "timeline" && <section className="tars-panel tars-list-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">PRÓXIMOS COMPROMISSOS</span><h2>Seu cronograma</h2><p>Eventos carregados da agenda Google conectada.</p></div></div>{upcoming.length ? upcoming.map((event) => <div className="tars-date-group" key={event.id}><span className="tars-date-pill">{formatDate(eventDate(event), { weekday: "long", day: "numeric", month: "long" })}</span><EventCard event={event} onEdit={openEdit} onDelete={deleteEvent} onToggleTask={toggleTask}/></div>) : <EmptyState connected={Boolean(token)} onConnect={requestAccess} title="Sem próximos eventos"/>}</section>}
          </>}
        </div>
      </main>

      {modalOpen && <div className="tars-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}><form className="tars-modal" onSubmit={saveEvent} aria-labelledby="tars-event-title"><div className="tars-modal-head"><div><span className="tars-eyebrow">GOOGLE CALENDAR</span><h2 id="tars-event-title">{editingEvent ? "Editar compromisso" : form.category === "task" ? "Nova tarefa" : form.category === "goal" ? "Nova meta" : "Novo compromisso"}</h2></div><button type="button" className="tars-icon-button" aria-label="Fechar" onClick={() => setModalOpen(false)}><Icon name="close"/></button></div><label className="tars-field">Título<input autoFocus required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Prova de matemática"/></label><label className="tars-field">Descrição<textarea rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Detalhes do compromisso"/></label><div className="tars-field-row"><label className="tars-field">Data<input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })}/></label><label className="tars-field">Categoria<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label></div><div className="tars-field-row"><label className="tars-field">Início<input type="time" value={form.timeStart} onChange={(e) => setForm({ ...form, timeStart: e.target.value })}/></label><label className="tars-field">Término<input type="time" value={form.timeEnd} onChange={(e) => setForm({ ...form, timeEnd: e.target.value })}/></label></div><p className="tars-form-note">Deixe os horários vazios para um compromisso de dia inteiro. Fuso horário: America/Sao_Paulo.</p><div className="tars-modal-actions"><button type="button" className="tars-button subtle" onClick={() => setModalOpen(false)}>Cancelar</button><button className="tars-button primary" disabled={loading}>{loading ? "Salvando…" : editingEvent ? "Salvar alterações" : "Adicionar à agenda"}</button></div></form></div>}
    </div>
  );
}

function DashboardPage({ connected, onConnect, events, todayEvents, weekEvents, tasks, goals, onEdit, onDelete, onToggleTask, onOpen, onCreate }) {
  const completed = tasks.filter((event) => privateProps(event).tarsStatus === "done").length;
  const activeGoals = goals.filter((event) => privateProps(event).tarsStatus !== "done").length;
  return <>
    <section className="tars-stats-grid">
      <StatCard label="Eventos hoje" value={String(todayEvents.length)} note={todayEvents.length ? "Na sua agenda" : "Dia sem eventos"} icon="calendar" color="pink"/>
      <StatCard label="Próximos 7 dias" value={String(weekEvents.length)} note="Compromissos agendados" icon="timeline" color="violet"/>
      <StatCard label="Tarefas concluídas" value={`${completed}/${tasks.length}`} note="Tarefas da agenda" icon="check" color="green"/>
      <StatCard label="Metas ativas" value={String(activeGoals)} note="Com prazo definido" icon="target" color="orange"/>
    </section>
    <section className="tars-dashboard-grid">
      <div className="tars-panel tars-upcoming-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">SUA AGENDA</span><h2>Próximos eventos</h2><p>{connected ? "Sincronizado com seu Google Calendar" : "Conecte a agenda para carregar seus compromissos"}</p></div><button className="tars-text-button" onClick={() => onOpen("calendar")}>Ver calendário <Icon name="chevron" size={14}/></button></div>{connected ? events.slice(0, 5).map((event) => <EventCard key={event.id} event={event} onEdit={onEdit} onDelete={onDelete} onToggleTask={onToggleTask} compact/>) : <EmptyState connected={false} onConnect={onConnect}/>}</div>
      <div className="tars-panel tars-focus-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">FOCO DE HOJE</span><h2>Comece pelo essencial</h2><p>Um passo de cada vez também é progresso.</p></div><span className="tars-sparkle">✦</span></div><div className="tars-focus-illustration"><div className="tars-orbit orbit-one"/><div className="tars-orbit orbit-two"/><div className="tars-focus-gem">✦</div><span className="sparkle s-one">✧</span><span className="sparkle s-two">✦</span></div><div className="tars-focus-bottom"><div><strong>{connected ? `${events.length} compromissos no período` : "Sua agenda está a um passo"}</strong><span>{connected ? "Use as categorias para organizar sua rotina." : "Conecte o Google Calendar para trazer seus eventos."}</span></div><button className="tars-button secondary" onClick={connected ? () => onCreate("personal") : onConnect}>{connected ? "Planejar" : "Conectar agenda"}</button></div></div>
    </section>
    <section className="tars-bottom-grid"><div className="tars-panel tars-shortcut-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">ACESSO RÁPIDO</span><h2>O que vamos organizar?</h2></div></div><div className="tars-shortcuts"><button onClick={() => onCreate("task")}><span className="shortcut-icon pink"><Icon name="check"/></span><strong>Nova tarefa</strong><small>Adicione à agenda</small></button><button onClick={() => onCreate("goal")}><span className="shortcut-icon violet"><Icon name="target"/></span><strong>Definir meta</strong><small>Escolha uma data</small></button><button onClick={() => onOpen("timeline")}><span className="shortcut-icon blue"><Icon name="timeline"/></span><strong>Ver cronograma</strong><small>Seus próximos eventos</small></button></div></div><div className="tars-panel tars-week-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">ESTA SEMANA</span><h2>Agenda em números</h2></div></div><div className="tars-week-summary"><div><strong>{weekEvents.length}</strong><span>eventos</span></div><div><strong>{tasks.filter((event) => privateProps(event).tarsStatus !== "done").length}</strong><span>tarefas pendentes</span></div><div><strong>{activeGoals}</strong><span>metas ativas</span></div></div><div className="tars-week-bar"><span style={{ width: weekEvents.length ? `${Math.min(100, Math.max(8, (completed / Math.max(tasks.length, 1)) * 100))}%` : "0%" }}/></div><small className="tars-muted">{connected ? "Os números vêm dos eventos da agenda conectada." : "Conecte a agenda para ver seus dados reais."}</small></div></section>
  </>;
}

function StatCard({ label, value, note, icon, color }) {
  return <article className="tars-stat-card"><div className={`tars-stat-icon ${color}`}><Icon name={icon}/></div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><small>{note}</small></article>;
}

function ListPage({ title, subtitle, events, connected, loading, onConnect, onCreate, onEdit, onDelete, onToggleTask, emptyTitle, emptyText }) {
  const pending = events.filter((event) => privateProps(event).tarsStatus !== "done");
  const completed = events.filter((event) => privateProps(event).tarsStatus === "done");
  return <section className="tars-panel tars-list-panel"><div className="tars-panel-heading"><div><span className="tars-eyebrow">ORGANIZAÇÃO PESSOAL</span><h2>{title}</h2><p>{subtitle}</p></div><button className="tars-button primary" onClick={onCreate}><Icon name="plus" size={17}/>Adicionar</button></div>{!connected ? <EmptyState connected={false} onConnect={onConnect} title={emptyTitle} description={emptyText}/> : loading && !events.length ? <div className="tars-inline-empty">Carregando dados da agenda…</div> : !events.length ? <EmptyState connected title={emptyTitle} description={emptyText}/> : <><div className="tars-list-section-title">A fazer <span>{pending.length}</span></div>{pending.length ? pending.map((event) => <EventCard key={event.id} event={event} onEdit={onEdit} onDelete={onDelete} onToggleTask={onToggleTask}/>) : <div className="tars-inline-empty">Tudo concluído. Que bom! ✨</div>}{completed.length > 0 && <><div className="tars-list-section-title completed-heading">Concluídas <span>{completed.length}</span></div>{completed.map((event) => <EventCard key={event.id} event={event} onEdit={onEdit} onDelete={onDelete} onToggleTask={onToggleTask}/>)}</>}</>}</section>;
}
