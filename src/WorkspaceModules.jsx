import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db, firebaseReady } from "./firebase.js";

const STORAGE_KEY = "tars-workspace-data-v1";
const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const EMPTY_NOTE = { type: "doc", content: [{ type: "paragraph" }] };
const TarsRichTextEditor = lazy(() => import("./TarsRichTextEditor.jsx"));
const MODULES = {
  academics: { title: "Visão acadêmica", subtitle: "Resumo da sua rotina universitária.", kind: "overview" },
  disciplines: { title: "Disciplinas", subtitle: "Cadastre disciplinas, docentes e carga horária.", fields: [["name", "Disciplina", "text", true], ["professor", "Professor(a)", "text"], ["workload", "Carga horária (h)", "number"], ["color", "Cor", "color"]] },
  notes: { title: "Anotações", subtitle: "Registre conteúdos e ideias por disciplina.", fields: [["name", "Título", "text", true], ["subject", "Disciplina", "text"], ["text", "Conteúdo", "textarea", true]] },
  materials: { title: "Materiais", subtitle: "Organize links e arquivos de estudo neste navegador.", fields: [["name", "Título", "text", true], ["subject", "Disciplina", "text"], ["url", "Link (opcional)", "url"], ["file", "Arquivo (até 1,5 MB)", "file"]] },
  assessments: { title: "Provas e trabalhos", subtitle: "Acompanhe prazos e entregas acadêmicas.", fields: [["name", "Atividade", "text", true], ["subject", "Disciplina", "text"], ["date", "Prazo", "date"], ["status", "Situação", "select", false, ["Planejada", "Em andamento", "Concluída"]], ["weight", "Peso (%)", "number"]] },
  timetable: { title: "Grade de aulas", subtitle: "Monte sua grade semanal de aulas.", fields: [["name", "Aula", "text", true], ["subject", "Disciplina", "text"], ["day", "Dia", "select", true, ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]], ["start", "Início", "time"], ["end", "Término", "time"], ["location", "Local", "text"]] },
  study: { title: "Estudos e revisões", subtitle: "Registre sessões de estudo e revisões.", fields: [["name", "Tema estudado", "text", true], ["subject", "Disciplina", "text"], ["date", "Data", "date"], ["minutes", "Duração (minutos)", "number", true], ["status", "Tipo", "select", false, ["Estudo", "Revisão", "Exercícios"]]] },
  grades: { title: "Notas e frequência", subtitle: "Acompanhe suas notas e presença por disciplina.", fields: [["subject", "Disciplina", "text", true], ["name", "Avaliação", "text"], ["grade", "Nota (0 a 10)", "number"], ["attendance", "Frequência (%)", "number"]] },
  notifications: { title: "Notificações", subtitle: "Crie lembretes locais para seus prazos.", fields: [["name", "Lembrete", "text", true], ["date", "Data", "datetime-local"], ["text", "Detalhes", "textarea"]] },
};

const emptyStore = { disciplines: [], notes: [], materials: [], assessments: [], timetable: [], study: [], grades: [], notifications: [], profile: { name: "Estudante" } };
function readStore() {
  try { return { ...emptyStore, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
  catch { return emptyStore; }
}
const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function Field({ field, value, onChange }) {
  const [key, label, type, required, options] = field;
  if (type === "textarea") return <label className="workspace-field">{label}<textarea required={required} rows={5} value={value || ""} onChange={(event) => onChange(key, event.target.value)} /></label>;
  if (type === "select") return <label className="workspace-field">{label}<select required={required} value={value || ""} onChange={(event) => onChange(key, event.target.value)}><option value="">Selecione</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>;
  if (type === "file") return <label className="workspace-field">{label}<input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg" onChange={(event) => onChange(key, event.target.files?.[0] || null)} /></label>;
  return <label className="workspace-field">{label}<input type={type} required={required} min={type === "number" ? 0 : undefined} max={key === "grade" ? 10 : key === "attendance" ? 100 : undefined} step={type === "number" ? "any" : undefined} value={value || ""} onChange={(event) => onChange(key, event.target.value)} /></label>;
}

export default function WorkspaceModule({ page, theme, onThemeChange, calendarConnected, onConnectCalendar }) {
  const [store, setStore] = useState(readStore);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [message, setMessage] = useState("");
  const [prompt, setPrompt] = useState("");
  const [assistantAnswer, setAssistantAnswer] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [apiUser, setApiUser] = useState(null);
  const [authPending, setAuthPending] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ email: "", password: "", displayName: "" });
  const [authError, setAuthError] = useState("");
  const [remoteError, setRemoteError] = useState("");
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteDisciplines, setRemoteDisciplines] = useState([]);
  const [remoteSemesters, setRemoteSemesters] = useState([]);
  const [remoteNotes, setRemoteNotes] = useState([]);
  const [semesterId, setSemesterId] = useState("");
  const [remoteEditing, setRemoteEditing] = useState(null);
  const [remoteFormOpen, setRemoteFormOpen] = useState(false);
  const [remoteForm, setRemoteForm] = useState({});
  const [noteEditor, setNoteEditor] = useState(null);
  const [noteSearch, setNoteSearch] = useState("");
  const [notesArchived, setNotesArchived] = useState(false);
  const [noteSaveState, setNoteSaveState] = useState("saved");
  const [semesterDraft, setSemesterDraft] = useState({ name: "", startsOn: "", endsOn: "" });
  const [semesterSavePending, setSemesterSavePending] = useState(false);
  const noteSaveTimer = useRef(null);
  const noteSaveQueue = useRef(Promise.resolve());
  const noteEditorRef = useRef(noteEditor);

  useEffect(() => { noteEditorRef.current = noteEditor; }, [noteEditor]);
  const [user, setUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudStatus, setCloudStatus] = useState("Dados salvos neste navegador.");

  useEffect(() => {
    try {
      const localData = { ...store, disciplines: [], notes: [] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localData));
    }
    catch { setMessage("O armazenamento do navegador está cheio. Remova arquivos grandes em Materiais e tente novamente."); }
  }, [store]);

  useEffect(() => {
    let active = true;
    fetch(`${API_ROOT}/api/auth/refresh`, { method: "POST", credentials: "include" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((session) => session?.accessToken ? session : null)
      .then((session) => { if (active && session) { setApiToken(session.accessToken); setApiUser(session.user); } })
      .catch(() => { if (active) setAuthError("Não foi possível acessar o servidor do TARS."); })
      .finally(() => { if (active) setAuthPending(false); });
    return () => { active = false; };
  }, []);

  const apiRequest = useCallback(async (path, options = {}) => {
    const send = (token) => fetch(`${API_ROOT}${path}`, {
      ...options,
      credentials: "include",
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
    let response = await send(apiToken);
    if (response.status === 401) {
      const refresh = await fetch(`${API_ROOT}/api/auth/refresh`, { method: "POST", credentials: "include" }).catch(() => null);
      const session = refresh?.ok ? await refresh.json() : null;
      if (!session) { setApiToken(""); setApiUser(null); throw new Error("Sua sessão expirou. Entre novamente."); }
      setApiToken(session.accessToken); setApiUser(session.user);
      response = await send(session.accessToken);
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.detail || detail.message || "Não foi possível salvar seus dados.");
    }
    return response.status === 204 ? null : response.json();
  }, [apiToken]);

  useEffect(() => {
    if (!apiToken || !["disciplines", "notes"].includes(page)) return undefined;
    let active = true;
    setRemoteLoading(true); setRemoteError("");
    const load = page === "disciplines"
      ? Promise.all([apiRequest("/api/university/semesters"), apiRequest("/api/university/disciplines?includeArchived=true")])
          .then(([semesters, disciplines]) => { if (active) { setRemoteSemesters(semesters); setRemoteDisciplines(disciplines); setSemesterId((current) => semesters.some((item) => item.id === current) ? current : semesters.find((item) => item.status === "ACTIVE")?.id || semesters[0]?.id || ""); } })
      : apiRequest(`/api/notes?archived=${notesArchived}`)
          .then((notes) => { if (active) setRemoteNotes(notes); });
    load.catch((error) => { if (active) setRemoteError(error.message); }).finally(() => { if (active) setRemoteLoading(false); });
    return () => { active = false; };
  }, [apiToken, apiRequest, page, notesArchived]);

  useEffect(() => () => window.clearTimeout(noteSaveTimer.current), []);

  useEffect(() => {
    if (!auth) return undefined;
    return onAuthStateChanged(auth, (currentUser) => { setUser(currentUser); setCloudReady(false); });
  }, []);

  useEffect(() => {
    if (!user || !db) { setCloudReady(false); return undefined; }
    const reference = doc(db, "users", user.uid, "workspace", "main");
    return onSnapshot(reference, (snapshot) => {
      if (snapshot.exists() && snapshot.data().content) {
        const remote = { ...emptyStore, ...snapshot.data().content };
        setStore((current) => JSON.stringify(current) === JSON.stringify(remote) ? current : remote);
      }
      setCloudReady(true);
      setCloudStatus(`Sincronização ativa: ${user.email || user.displayName || "sua conta Google"}.`);
    }, (error) => {
      setCloudReady(true);
      setCloudStatus(error.code === "permission-denied" ? "Ative o Firestore e publique as regras para sincronizar." : "Firebase indisponível; seus dados continuam salvos neste navegador.");
    });
  }, [user]);

  useEffect(() => {
    if (!user || !db || !cloudReady) return;
    const reference = doc(db, "users", user.uid, "workspace", "main");
    setDoc(reference, { content: store, updatedAt: serverTimestamp() }).catch((error) => {
      setCloudStatus(error.code === "permission-denied" ? "O Firestore precisa estar ativo e com as regras do TARS publicadas." : "Não foi possível sincronizar agora; seus dados seguem no navegador.");
    });
  }, [store, user, cloudReady]);

  useEffect(() => {
    if (!("Notification" in window) || Notification.permission !== "granted") return undefined;
    const checkReminders = () => {
      let notified = [];
      try { notified = JSON.parse(localStorage.getItem("tars-notified-reminders-v1") || "[]"); } catch { /* Ignora estado de lembretes inválido. */ }
      const due = (store.notifications || []).filter((item) => item.date && new Date(item.date).getTime() <= Date.now() && !notified.includes(item.id));
      due.forEach((item) => new Notification(item.name || "Lembrete TARS", { body: item.text || "Seu lembrete está vencendo." }));
      if (due.length) localStorage.setItem("tars-notified-reminders-v1", JSON.stringify([...notified, ...due.map((item) => item.id)]));
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(timer);
  }, [store.notifications]);

  const disciplines = store.disciplines || [];
  const allItems = ["notes", "materials", "assessments", "timetable", "study", "grades", "notifications"].flatMap((key) => (store[key] || []).map((item) => ({ ...item, _kind: key })));
  const totalStudyMinutes = (store.study || []).reduce((sum, item) => sum + (Number(item.minutes) || 0), 0);
  const gradeRows = (store.grades || []).filter((item) => item.grade !== "");
  const attendanceRows = (store.grades || []).filter((item) => item.attendance !== "");
  const average = gradeRows.length ? gradeRows.reduce((sum, item) => sum + Number(item.grade), 0) / gradeRows.length : null;
  const averageAttendance = attendanceRows.length ? attendanceRows.reduce((sum, item) => sum + Number(item.attendance), 0) / attendanceRows.length : null;
  const pageTitle = MODULES[page]?.title;

  const openNew = () => {
    setEditing(null);
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, page === "notifications" ? 16 : 10);
    setForm({ date: localDate, status: "Planejada", color: "#a78bfa" }); setMessage("");
  };
  const openEdit = (item) => { setEditing(item.id); setForm(Object.fromEntries(Object.entries(item).filter(([key]) => !key.startsWith("_")))); setMessage(""); };
  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const save = async (event) => {
    event.preventDefault();
    const config = MODULES[page];
    const payload = { ...form, id: editing || id(), updatedAt: new Date().toISOString() };
    const file = form.file;
    if (file instanceof File) {
      if (file.size > 256 * 1024) { setMessage("Para manter os anexos leves, escolha um arquivo de até 256 KB."); return; }
      payload.fileName = file.name;
      payload.fileType = file.type;
      payload.fileData = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      delete payload.file;
    } else if (typeof file === "string") delete payload.file;
    const rows = store[page] || [];
    setStore((current) => ({ ...current, [page]: editing ? rows.map((row) => row.id === editing ? payload : row) : [payload, ...rows] }));
    setForm({}); setEditing(null); setMessage("Salvo neste dispositivo.");
  };
  const remove = (key, item) => {
    if (!window.confirm(`Excluir “${item.name || item.title || "este registro"}”?`)) return;
    setStore((current) => ({ ...current, [key]: (current[key] || []).filter((row) => row.id !== item.id) }));
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "tars-meus-dados.json"; link.click(); URL.revokeObjectURL(link.href);
  };
  const importData = async (file) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      setStore({ ...emptyStore, ...data }); setMessage("Dados importados com sucesso.");
    } catch { setMessage("Esse arquivo não parece ser um backup TARS válido."); }
  };
  const submitAuth = async (event) => {
    event.preventDefault(); setAuthError(""); setAuthPending(true);
    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const response = await fetch(`${API_ROOT}${endpoint}`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authMode === "register" ? authForm : { email: authForm.email, password: authForm.password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.accessToken || !data.user) throw new Error(data.detail || data.message || "O servidor do TARS ainda não está disponível. Tente novamente mais tarde.");
      setApiToken(data.accessToken); setApiUser(data.user); setAuthForm({ email: "", password: "", displayName: "" });
    } catch (error) { setAuthError(error.message); }
    finally { setAuthPending(false); }
  };
  const signOut = async () => {
    await fetch(`${API_ROOT}/api/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
    setApiToken(""); setApiUser(null); setRemoteNotes([]); setRemoteDisciplines([]); setRemoteSemesters([]);
  };
  const saveSemester = async (event) => {
    event.preventDefault(); setSemesterSavePending(true); setRemoteError("");
    try {
      const semester = await apiRequest("/api/university/semesters", { method: "POST", body: JSON.stringify(semesterDraft) });
      setRemoteSemesters((current) => [semester, ...current]); setSemesterId(semester.id); setSemesterDraft({ name: "", startsOn: "", endsOn: "" });
    } catch (error) { setRemoteError(error.message); }
    finally { setSemesterSavePending(false); }
  };
  const submitDiscipline = async (event) => {
    event.preventDefault(); setRemoteError("");
    const payload = { ...remoteForm, semesterId: remoteForm.semesterId || semesterId, workloadHours: remoteForm.workloadHours ? Number(remoteForm.workloadHours) : null };
    try {
      const row = await apiRequest(remoteEditing ? `/api/university/disciplines/${remoteEditing}` : "/api/university/disciplines", {
        method: remoteEditing ? "PUT" : "POST", body: JSON.stringify(payload),
      });
      setRemoteDisciplines((current) => remoteEditing ? current.map((item) => item.id === row.id ? row : item) : [...current, row].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setRemoteEditing(null); setRemoteFormOpen(false); setRemoteForm({});
    } catch (error) { setRemoteError(error.message); }
  };
  const archiveDiscipline = async (row) => {
    const action = row.archived ? "restore" : "archive";
    try {
      const updated = await apiRequest(`/api/university/disciplines/${row.id}/${action}`, { method: "PATCH" });
      setRemoteDisciplines((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) { setRemoteError(error.message); }
  };
  const saveNoteDraft = useCallback(() => {
    window.clearTimeout(noteSaveTimer.current);
    noteSaveQueue.current = noteSaveQueue.current.catch(() => {}).then(async () => {
      const draft = noteEditorRef.current;
      if (!draft?.dirty || !apiToken) return;
      setNoteSaveState("saving");
      const payload = { title: draft.title.trim() || "Anotação sem título", content: draft.content || EMPTY_NOTE, disciplineId: draft.disciplineId || null, tags: draft.tags || [], ...(draft.id ? { version: draft.version } : {}) };
      try {
        const saved = await apiRequest(draft.id ? `/api/notes/${draft.id}` : "/api/notes", { method: draft.id ? "PUT" : "POST", body: JSON.stringify(payload) });
        const next = { ...saved, dirty: false };
        noteEditorRef.current = next; setNoteEditor(next); setNoteSaveState("saved");
        setRemoteNotes((current) => current.some((note) => note.id === saved.id) ? current.map((note) => note.id === saved.id ? saved : note) : [saved, ...current]);
      } catch (error) { setRemoteError(error.message); setNoteSaveState("error"); }
    });
    return noteSaveQueue.current;
  }, [apiRequest, apiToken]);
  const updateNoteDraft = (changes) => {
    setNoteEditor((current) => {
      const next = { ...current, ...changes, dirty: true };
      noteEditorRef.current = next;
      return next;
    });
    setNoteSaveState("saving"); setRemoteError("");
    window.clearTimeout(noteSaveTimer.current);
    noteSaveTimer.current = window.setTimeout(() => saveNoteDraft(), 850);
  };
  const openNewNote = () => {
    const draft = { id: null, title: "", content: EMPTY_NOTE, disciplineId: "", tags: [], archived: false, dirty: true };
    noteEditorRef.current = draft; setNoteEditor(draft); setNoteSaveState("saving"); setRemoteError("");
    window.clearTimeout(noteSaveTimer.current); noteSaveTimer.current = window.setTimeout(() => saveNoteDraft(), 850);
  };
  const openNote = (note) => { const draft = { ...note, dirty: false }; noteEditorRef.current = draft; setNoteEditor(draft); setNoteSaveState("saved"); };
  const closeNote = async () => { await saveNoteDraft(); setNoteEditor(null); noteEditorRef.current = null; };
  const noteAction = async (note, action, value) => {
    try {
      const query = action === "pin" || action === "archive" ? `?value=${value}` : "";
      const result = await apiRequest(action === "duplicate" ? `/api/notes/${note.id}/duplicate` : `/api/notes/${note.id}/${action}${query}`, { method: action === "duplicate" ? "POST" : "PATCH" });
      if (action === "duplicate") setRemoteNotes((current) => [result, ...current]);
      else {
        setRemoteNotes((current) => value && action === "archive" ? current.filter((item) => item.id !== note.id) : current.map((item) => item.id === result.id ? result : item));
        if (action === "pin" && noteEditorRef.current?.id === result.id) {
          const updatedDraft = { ...noteEditorRef.current, pinned: result.pinned, version: result.version };
          noteEditorRef.current = updatedDraft; setNoteEditor(updatedDraft);
        }
      }
      if (action === "archive" && noteEditor?.id === note.id) await closeNote();
    } catch (error) { setRemoteError(error.message); }
  };
  const askAssistant = () => {
    const topic = prompt.trim();
    if (!topic) { setAssistantAnswer("Escreva uma disciplina, tema ou dúvida para eu montar um roteiro."); return; }
    const related = allItems.filter((item) => `${item.name || ""} ${item.subject || ""} ${item.text || ""}`.toLocaleLowerCase("pt-BR").includes(topic.toLocaleLowerCase("pt-BR"))).slice(0, 4);
    const upcoming = (store.assessments || []).filter((item) => item.date && item.date >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.date.localeCompare(b.date))[0];
    setAssistantAnswer(`Roteiro para “${topic}”:\n1. Separe 25 minutos para revisar os conceitos principais.\n2. Faça 5 exercícios ou perguntas sem consultar o material.\n3. Anote suas dúvidas e revise novamente amanhã.\n\n${related.length ? `Encontrei ${related.length} anotação(ões), material(is) ou atividade(s) relacionada(s) nos seus dados.` : "Ainda não encontrei conteúdo relacionado nos seus registros."}${upcoming ? `\n\nSeu próximo prazo é “${upcoming.name}”, em ${upcoming.date}.` : ""}`);
  };

  if (["disciplines", "notes"].includes(page) && !apiToken) return <section className="workspace-page">
    <header className="workspace-heading"><div><span className="workspace-eyebrow">CONTA TARS</span><h2>{authMode === "register" ? "Crie seu espaço" : "Entre no TARS"}</h2><p>Use sua conta para manter disciplinas e anotações sincronizadas com segurança.</p></div></header>
    {authPending ? <div className="workspace-card"><p>Verificando sua sessão…</p></div> : <form className="workspace-form tars-auth-form" onSubmit={submitAuth}>
      {authMode === "register" && <label className="workspace-field">Seu nome<input autoComplete="name" required minLength={2} maxLength={120} value={authForm.displayName} onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })} /></label>}
      <label className="workspace-field">E-mail<input autoComplete="email" type="email" required value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} /></label>
      <label className="workspace-field">Senha<input autoComplete={authMode === "register" ? "new-password" : "current-password"} type="password" required minLength={authMode === "register" ? 10 : 1} maxLength={72} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} />{authMode === "register" && <small>Use pelo menos 10 caracteres.</small>}</label>
      {authError && <p className="workspace-message error" role="alert">{authError}</p>}
      <div className="workspace-actions"><button className="tars-button primary" disabled={authPending}>{authPending ? "Aguarde…" : authMode === "register" ? "Criar conta" : "Entrar"}</button><button type="button" className="tars-button subtle" onClick={() => { setAuthMode(authMode === "register" ? "login" : "register"); setAuthError(""); }}>{authMode === "register" ? "Já tenho uma conta" : "Criar conta"}</button></div>
      <p className="workspace-hint">A senha é protegida no servidor. O TARS não usa o login do Google Calendar como senha da conta.</p>
    </form>}
  </section>;

  if (page === "disciplines") {
    const currentDisciplines = remoteDisciplines.filter((item) => item.semesterId === semesterId);
    return <section className="workspace-page">
      <header className="workspace-heading"><div><span className="workspace-eyebrow">CENTRAL UNIVERSITÁRIA</span><h2>Disciplinas</h2><p>Dados associados à sua conta e salvos no banco do TARS.</p></div><div className="workspace-actions compact-actions">{apiUser && <span className="workspace-user-chip">{apiUser.displayName}</span>}<button className="tars-button subtle" onClick={signOut}>Sair</button>{semesterId && <button className="tars-button primary" onClick={() => { setRemoteEditing(null); setRemoteFormOpen(true); setRemoteForm({ semesterId, color: "#BA74EB" }); }}>＋ Nova disciplina</button>}</div></header>
      {remoteError && <p className="workspace-message error" role="alert">{remoteError}</p>}
      {remoteLoading && <p className="workspace-hint">Carregando sua universidade…</p>}
      <div className="workspace-grid">
        <article className="workspace-card"><h3>Semestres</h3><p>Comece criando o período letivo que reúne suas matérias.</p>
          <form className="workspace-semester-form" onSubmit={saveSemester}><label className="workspace-field">Nome do período<input required maxLength={100} value={semesterDraft.name} onChange={(event) => setSemesterDraft({ ...semesterDraft, name: event.target.value })} placeholder="Ex.: 2026/2" /></label><div className="workspace-form-grid"><label className="workspace-field">Início<input type="date" required value={semesterDraft.startsOn} onChange={(event) => setSemesterDraft({ ...semesterDraft, startsOn: event.target.value })} /></label><label className="workspace-field">Término<input type="date" required value={semesterDraft.endsOn} onChange={(event) => setSemesterDraft({ ...semesterDraft, endsOn: event.target.value })} /></label></div><button className="tars-button secondary" disabled={semesterSavePending}>{semesterSavePending ? "Salvando…" : "Adicionar semestre"}</button></form>
          {remoteSemesters.length > 0 && <label className="workspace-field">Período selecionado<select value={semesterId} onChange={(event) => setSemesterId(event.target.value)}>{remoteSemesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name}{semester.status === "ARCHIVED" ? " · arquivado" : ""}</option>)}</select></label>}
        </article>
        <article className="workspace-card"><h3>Sobre seus dados</h3><p>Arquivar uma disciplina preserva as anotações e materiais relacionados. Você pode restaurá-la a qualquer momento.</p><div className="workspace-record-meta">{apiUser?.course && <span>{apiUser.course}</span>}{apiUser?.institution && <span>{apiUser.institution}</span>}</div></article>
      </div>
      {remoteFormOpen && <DisciplineForm form={remoteForm} semesters={remoteSemesters.filter((item) => item.status === "ACTIVE")} onChange={(key, value) => setRemoteForm((current) => ({ ...current, [key]: value }))} onSubmit={submitDiscipline} onCancel={() => { setRemoteEditing(null); setRemoteFormOpen(false); setRemoteForm({}); }} editing={Boolean(remoteEditing)} />}
      {!remoteSemesters.length && !remoteLoading ? <div className="workspace-empty">Crie seu primeiro semestre para cadastrar disciplinas.</div> : currentDisciplines.length ? <div className="workspace-discipline-grid">{currentDisciplines.map((item) => <article className={`workspace-card workspace-discipline ${item.archived ? "archived" : ""}`} key={item.id} style={{ "--discipline-color": item.color }}><span className="workspace-discipline-mark"/><div className="workspace-record-copy"><strong>{item.name}</strong><div className="workspace-record-meta">{item.professor && <span>{item.professor}</span>}{item.workloadHours && <span>{item.workloadHours}h</span>}{item.location && <span>{item.location}</span>}{item.archived && <span>Arquivada</span>}</div>{item.description && <p>{item.description}</p>}{item.objectives && <p><b>Objetivos:</b> {item.objectives}</p>}</div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => { setRemoteEditing(item.id); setRemoteFormOpen(true); setRemoteForm({ ...item, workloadHours: item.workloadHours || "" }); }}>Editar</button><button className="tars-button subtle" onClick={() => archiveDiscipline(item)}>{item.archived ? "Restaurar" : "Arquivar"}</button></div></article>)}</div> : !remoteLoading && remoteSemesters.length ? <div className="workspace-empty">Nenhuma disciplina neste semestre ainda.</div> : null}
    </section>;
  }

  if (page === "notes") {
    const filtered = remoteNotes.filter((note) => !noteSearch.trim() || `${note.title} ${note.tags.join(" ")} ${JSON.stringify(note.content)}`.toLocaleLowerCase("pt-BR").includes(noteSearch.trim().toLocaleLowerCase("pt-BR")));
    return <section className="workspace-page">
      <header className="workspace-heading"><div><span className="workspace-eyebrow">CADERNO DIGITAL</span><h2>Anotações</h2><p>Editor rico, vínculo com disciplinas e salvamento automático na sua conta.</p></div><div className="workspace-actions compact-actions">{apiUser && <span className="workspace-user-chip">{apiUser.displayName}</span>}{!noteEditor && <><button className="tars-button subtle" onClick={() => setNotesArchived(!notesArchived)}>{notesArchived ? "Ver ativas" : "Ver arquivadas"}</button><button className="tars-button primary" onClick={openNewNote}>＋ Nova anotação</button></>}<button className="tars-button subtle" onClick={signOut}>Sair</button></div></header>
      {remoteError && <p className="workspace-message error" role="alert">{remoteError}</p>}
      {noteEditor ? <article className="workspace-card workspace-note-editor"><div className="workspace-note-top"><label className="workspace-field">Título<input autoFocus maxLength={200} value={noteEditor.title} onChange={(event) => updateNoteDraft({ title: event.target.value })} placeholder="Título da anotação" /></label><div className={`workspace-save-state ${noteSaveState}`}>{noteSaveState === "saving" ? "Salvando…" : noteSaveState === "error" ? "Erro ao salvar" : "Salvo na sua conta"}</div></div><div className="workspace-form-grid"><label className="workspace-field">Disciplina<select value={noteEditor.disciplineId || ""} onChange={(event) => updateNoteDraft({ disciplineId: event.target.value })}><option value="">Anotação geral</option>{remoteDisciplines.filter((item) => !item.archived).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="workspace-field">Tags<input value={(noteEditor.tags || []).join(", ")} onChange={(event) => updateNoteDraft({ tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 30) })} placeholder="Ex.: prova, revisão" /></label></div><Suspense fallback={<div className="workspace-card">Abrindo o editor…</div>}><TarsRichTextEditor content={noteEditor.content || EMPTY_NOTE} onChange={(content) => updateNoteDraft({ content })} /></Suspense><div className="workspace-actions"><button className="tars-button primary" onClick={closeNote}>Concluir</button>{noteEditor.id && <><button className="tars-button subtle" onClick={() => noteAction(noteEditor, "pin", !noteEditor.pinned)}>{noteEditor.pinned ? "Desafixar" : "Fixar"}</button><button className="tars-button subtle" onClick={() => noteAction(noteEditor, "duplicate")}>Duplicar</button></>}<button className="tars-button subtle" onClick={closeNote}>Voltar às anotações</button></div></article> : <><label className="workspace-field workspace-note-search">Pesquisar anotações<input type="search" value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} placeholder="Título, conteúdo ou tag" /></label>{remoteLoading ? <p className="workspace-hint">Carregando seu caderno…</p> : filtered.length ? <div className="workspace-note-grid">{filtered.map((note) => <article className="workspace-card workspace-note-card" key={note.id}><div className="workspace-note-card-head"><div><span className="workspace-eyebrow">{note.pinned ? "FIXADA" : note.disciplineId ? "DISCIPLINA" : "GERAL"}</span><h3>{note.title}</h3></div><button className="workspace-icon-action" aria-label={note.pinned ? "Desafixar" : "Fixar"} onClick={() => noteAction(note, "pin", !note.pinned)}>{note.pinned ? "★" : "☆"}</button></div><p>{note.content?.content?.map((block) => block.content?.map((part) => part.text || "").join("") || "").join(" · ").slice(0, 180) || "Anotação vazia"}</p><div className="workspace-note-tags">{note.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><div className="workspace-record-meta"><span>Atualizada {new Date(note.updatedAt).toLocaleDateString("pt-BR")}</span>{note.disciplineId && <span>{remoteDisciplines.find((item) => item.id === note.disciplineId)?.name || "Disciplina arquivada"}</span>}</div><div className="workspace-actions"><button className="tars-button subtle" onClick={() => openNote(note)}>Abrir</button><button className="tars-button subtle" onClick={() => noteAction(note, "duplicate")}>Duplicar</button><button className="tars-button subtle" onClick={() => noteAction(note, "archive", !note.archived)}>{notesArchived ? "Restaurar" : "Arquivar"}</button></div></article>)}</div> : !remoteLoading ? <div className="workspace-empty">{notesArchived ? "Nenhuma anotação arquivada." : "Seu caderno começa com uma nova anotação."}</div> : null}</>}
    </section>;
  }

  if (page === "settings") return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>Configurações</h2><p>Preferências, agenda e cópia dos seus dados.</p></div></header>
    <div className="workspace-grid">
      <article className="workspace-card"><h3>Perfil</h3><label className="workspace-field">Como quer ser chamada(o)?<input value={store.profile?.name || ""} onChange={(event) => setStore((current) => ({ ...current, profile: { ...current.profile, name: event.target.value } }))} /></label></article>
      <article className="workspace-card"><h3>Aparência</h3><p>Escolha o tema do seu espaço.</p><button className="tars-button secondary" onClick={() => onThemeChange(theme === "light" ? "dark" : "light")}>Ativar tema {theme === "light" ? "escuro" : "claro"}</button></article>
      <article className="workspace-card"><h3>Google Calendar</h3><p>{calendarConnected ? "Agenda conectada nesta sessão." : "Conecte sua agenda para sincronizar tarefas, metas e eventos."}</p><button className="tars-button primary" onClick={onConnectCalendar}>{calendarConnected ? "Reconectar agenda" : "Conectar Google Calendar"}</button></article>
      <article className="workspace-card"><h3>Sincronização Firebase</h3><p>{user ? `Conectada como ${user.email || user.displayName || "conta Google"}. ${cloudStatus}` : cloudStatus}</p>{!firebaseReady ? <p>Falta configurar o app web Firebase.</p> : user ? <button className="tars-button subtle" onClick={() => signOut(auth)}>Desconectar conta</button> : <button className="tars-button primary" onClick={async () => { try { await signInWithPopup(auth, new GoogleAuthProvider()); setMessage("Conta Google conectada."); } catch { setMessage("Não foi possível entrar. Ative o provedor Google no Firebase Authentication e tente novamente."); } }}>Entrar com Google para sincronizar</button>}</article>
      <article className="workspace-card"><h3>Backup dos dados</h3><p>Os registros acadêmicos ficam neste navegador. Exporte um backup para guardar ou transferir seus dados.</p><div className="workspace-actions"><button className="tars-button secondary" onClick={exportData}>Baixar backup</button><label className="tars-button subtle workspace-upload">Importar backup<input type="file" accept="application/json" onChange={(event) => importData(event.target.files?.[0])} /></label></div></article>
    </div>{message && <p className="workspace-message">{message}</p>}
  </section>;

  if (page === "ai") return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>IA Assistente</h2><p>Assistente local para estruturar seus estudos usando seus registros e prazos.</p></div></header>
    <article className="workspace-card"><label className="workspace-field">Qual tema ou disciplina você quer estudar?<textarea rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ex.: preparar revisão de cálculo para a prova" /></label><button className="tars-button primary" onClick={askAssistant}>Montar roteiro de estudo</button>
      {assistantAnswer && <div className="workspace-answer"><strong>Seu plano</strong><p>{assistantAnswer.split("\n").map((line, index) => <span key={index}>{line}<br /></span>)}</p></div>}
    </article><p className="workspace-hint">Este assistente organiza um roteiro no próprio navegador; ele ainda não usa um modelo de IA conectado à internet.</p>
  </section>;

  if (page === "performance") return <section className="workspace-page"><header className="workspace-heading"><div><h2>Desempenho</h2><p>Indicadores calculados a partir dos seus registros acadêmicos.</p></div></header><div className="workspace-metrics"><Metric label="Média registrada" value={average === null ? "—" : average.toFixed(1).replace(".", ",")} note="de 10"/><Metric label="Frequência média" value={averageAttendance === null ? "—" : `${averageAttendance.toFixed(0)}%`} note="das disciplinas registradas"/><Metric label="Tempo de estudo" value={`${Math.floor(totalStudyMinutes / 60)}h ${totalStudyMinutes % 60}m`} note="total registrado"/><Metric label="Prazos próximos" value={(store.assessments || []).filter((item) => item.date >= new Date().toISOString().slice(0, 10) && item.status !== "Concluída").length} note="provas e trabalhos"/></div><p className="workspace-hint">Registre suas notas e frequência em “Notas e frequência” para atualizar esses indicadores.</p></section>;

  if (page === "gamification") {
    const xp = (store.study || []).reduce((sum, item) => sum + Math.max(0, Number(item.minutes) || 0), 0) + (store.assessments || []).filter((item) => item.status === "Concluída").length * 25;
    const level = Math.floor(xp / 300) + 1;
    return <section className="workspace-page"><header className="workspace-heading"><div><h2>Gamificação</h2><p>Seu progresso cresce com cada sessão registrada.</p></div></header><article className="workspace-card gamification-card"><span className="gamification-star">✦</span><span className="workspace-eyebrow">NÍVEL {level}</span><h3>{xp} pontos de estudo</h3><p>{xp % 300} / 300 pontos para o próximo nível</p><div className="xp-track"><span style={{ width: `${(xp % 300) / 3}%` }} /></div><div className="workspace-badges"><Badge earned={totalStudyMinutes >= 60} title="Primeira hora"/><Badge earned={totalStudyMinutes >= 300} title="5 horas focadas"/><Badge earned={(store.assessments || []).some((item) => item.status === "Concluída")} title="Prazo concluído"/></div></article></section>;
  }

  if (page === "academics") return <section className="workspace-page"><header className="workspace-heading"><div><h2>Visão acadêmica</h2><p>Um panorama da sua organização universitária.</p></div></header><div className="workspace-metrics"><Metric label="Disciplinas" value={disciplines.length} note="cadastradas"/><Metric label="Provas e trabalhos" value={(store.assessments || []).filter((item) => item.status !== "Concluída").length} note="em aberto"/><Metric label="Sessões de estudo" value={(store.study || []).length} note="registradas"/><Metric label="Média atual" value={average === null ? "—" : average.toFixed(1).replace(".", ",")} note="de 10"/></div><div className="workspace-grid"><article className="workspace-card"><h3>Próximos prazos</h3><Records items={(store.assessments || []).filter((item) => item.date >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)} kind="assessments" onEdit={openEdit} onRemove={remove}/></article><article className="workspace-card"><h3>Comece por aqui</h3><p>Cadastre suas disciplinas, adicione provas e trabalhos e registre suas sessões para acompanhar sua evolução.</p><p><strong>{Math.floor(totalStudyMinutes / 60)}h {totalStudyMinutes % 60}min</strong> de estudo anotadas.</p></article></div></section>;

  if (page === "notifications") return <section className="workspace-page"><header className="workspace-heading"><div><h2>Notificações</h2><p>Os lembretes são armazenados neste navegador e aparecem enquanto o site estiver aberto.</p></div><button className="tars-button secondary" onClick={async () => { if (!("Notification" in window)) { setMessage("Este navegador não oferece notificações."); return; } const result = await Notification.requestPermission(); setMessage(result === "granted" ? "Permissão de notificações concedida." : "Permissão de notificações não concedida."); }}>Ativar notificações</button></header><ModuleForm config={MODULES.notifications} form={form} editing={editing} onChange={updateField} onSave={save} onCancel={() => { setEditing(null); setForm({}); }} /><Records items={store.notifications || []} kind="notifications" onEdit={openEdit} onRemove={remove} /></section>;

  const config = MODULES[page];
  if (!config) return null;
  const records = store[page] || [];
  return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>{pageTitle}</h2><p>{config.subtitle}</p></div>{!editing && <button className="tars-button primary" onClick={openNew}>＋ Adicionar</button>}</header>
    {message && <p className="workspace-message" role="status">{message}</p>}
    {(editing || form.id === undefined && Object.keys(form).length > 0) && <ModuleForm config={config} form={form} editing={editing} onChange={updateField} onSave={save} onCancel={() => { setEditing(null); setForm({}); }} />}
    {page === "study" && <div className="workspace-study-summary">Total estudado: <strong>{Math.floor(totalStudyMinutes / 60)}h {totalStudyMinutes % 60}min</strong></div>}
    {page === "timetable" ? <Timetable items={records} onEdit={openEdit} onRemove={remove} /> : <Records items={records} kind={page} onEdit={openEdit} onRemove={remove} />}
  </section>;
}

function ModuleForm({ config, form, editing, onChange, onSave, onCancel }) {
  return <form className="workspace-form" onSubmit={onSave}><div className="workspace-form-grid">{config.fields.map((field) => <Field key={field[0]} field={field} value={form[field[0]]} onChange={onChange} />)}</div><div className="workspace-actions"><button className="tars-button primary">{editing ? "Salvar alterações" : "Salvar"}</button><button type="button" className="tars-button subtle" onClick={onCancel}>Cancelar</button></div></form>;
}

function DisciplineForm({ form, semesters, onChange, onSubmit, onCancel, editing }) {
  return <form className="workspace-form" onSubmit={onSubmit}>
    <h3>{editing ? "Editar disciplina" : "Nova disciplina"}</h3>
    <div className="workspace-form-grid">
      <label className="workspace-field">Nome<input required maxLength={140} value={form.name || ""} onChange={(event) => onChange("name", event.target.value)} /></label>
      <label className="workspace-field">Semestre<select required value={form.semesterId || ""} onChange={(event) => onChange("semesterId", event.target.value)}>{semesters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="workspace-field">Professor(a)<input maxLength={140} value={form.professor || ""} onChange={(event) => onChange("professor", event.target.value)} /></label>
      <label className="workspace-field">Carga horária (h)<input type="number" min="1" max="2000" value={form.workloadHours || ""} onChange={(event) => onChange("workloadHours", event.target.value)} /></label>
      <label className="workspace-field">Sala ou local<input maxLength={120} value={form.location || ""} onChange={(event) => onChange("location", event.target.value)} /></label>
      <label className="workspace-field">Cor<input type="color" value={form.color || "#BA74EB"} onChange={(event) => onChange("color", event.target.value)} /></label>
      <label className="workspace-field">Descrição<textarea rows={3} maxLength={10000} value={form.description || ""} onChange={(event) => onChange("description", event.target.value)} /></label>
      <label className="workspace-field">Objetivos<textarea rows={3} maxLength={10000} value={form.objectives || ""} onChange={(event) => onChange("objectives", event.target.value)} /></label>
    </div>
    <div className="workspace-actions"><button className="tars-button primary">{editing ? "Salvar alterações" : "Adicionar disciplina"}</button><button type="button" className="tars-button subtle" onClick={onCancel}>Cancelar</button></div>
  </form>;
}

function Records({ items, kind, onEdit, onRemove }) {
  if (!items.length) return <div className="workspace-empty">Nenhum registro ainda. Use “Adicionar” para começar.</div>;
  return <div className="workspace-records">{items.map((item) => <article className="workspace-record" key={item.id}><div className="workspace-record-copy"><strong>{item.name || item.subject || "Registro"}</strong><div className="workspace-record-meta">{item.subject && <span>{item.subject}</span>}{item.date && <span>{new Date(`${item.date.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR")}</span>}{item.status && <span>{item.status}</span>}{item.minutes && <span>{item.minutes} min</span>}{item.grade !== undefined && item.grade !== "" && <span>Nota: {item.grade}/10</span>}{item.attendance !== undefined && item.attendance !== "" && <span>Frequência: {item.attendance}%</span>}</div>{item.text && <p className="workspace-record-text">{item.text}</p>}{item.fileName && <p className="workspace-record-meta">Arquivo: {item.fileData ? <a download={item.fileName} href={item.fileData}>{item.fileName}</a> : item.fileName}</p>}{item.url && <a href={item.url} target="_blank" rel="noreferrer">Abrir link ↗</a>}</div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => onEdit(item)}>Editar</button><button className="tars-button subtle" onClick={() => onRemove(kind, item)}>Excluir</button></div></article>)}</div>;
}

function Timetable({ items, onEdit, onRemove }) {
  const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  return <div className="workspace-timetable">{days.map((day) => <article className="workspace-day" key={day}><h3>{day}</h3>{items.filter((item) => item.day === day).sort((a, b) => (a.start || "").localeCompare(b.start || "")).map((item) => <div className="workspace-class" key={item.id}><strong>{item.name}</strong><span>{item.start || "--:--"} – {item.end || "--:--"}</span><small>{item.subject}{item.location ? ` · ${item.location}` : ""}</small><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => onEdit(item)}>Editar</button><button className="tars-button subtle" onClick={() => onRemove("timetable", item)}>Excluir</button></div></div>)}</article>)}</div>;
}
function Metric({ label, value, note }) { return <article className="workspace-metric"><span>{label}</span><strong>{value}</strong><small>{note}</small></article>; }
function Badge({ earned, title }) { return <span className={`workspace-badge ${earned ? "earned" : ""}`}>{earned ? "✦" : "☆"} {title}</span>; }
