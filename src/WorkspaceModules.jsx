import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db, firebaseReady } from "./firebase.js";

const STORAGE_KEY = "tars-workspace-data-v1";
const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const EMPTY_NOTE = { type: "doc", content: [{ type: "paragraph" }] };
const TarsRichTextEditor = lazy(() => import("./TarsRichTextEditor.jsx"));
const ASSESSMENT_KINDS = { Prova: "EXAM", Trabalho: "WORK", Exercício: "EXERCISE", Projeto: "PROJECT", Leitura: "READING", Outro: "OTHER" };
const ASSESSMENT_STATUSES = { Planejada: "PLANNED", "Em andamento": "IN_PROGRESS", Concluída: "COMPLETED", Cancelada: "CANCELLED" };
const ASSESSMENT_PRIORITIES = { Baixa: "LOW", "Média": "MEDIUM", Alta: "HIGH" };
const assessmentFromApi = (row) => ({ id: row.id, name: row.title, kind: Object.keys(ASSESSMENT_KINDS).find((key) => ASSESSMENT_KINDS[key] === row.kind) || "Outro", subject: row.disciplineName || "", disciplineId: row.disciplineId || "", description: row.description || "", date: row.dueDate || "", time: row.dueTime || "", weight: row.weight ?? "", grade: row.grade ?? "", gradeScale: row.gradeScale ?? "", contents: row.contents || "", status: Object.keys(ASSESSMENT_STATUSES).find((key) => ASSESSMENT_STATUSES[key] === row.status) || "Planejada", priority: Object.keys(ASSESSMENT_PRIORITIES).find((key) => ASSESSMENT_PRIORITIES[key] === row.priority) || "Média", archived: row.archived, updatedAt: row.updatedAt });
const MODULES = {
  academics: { title: "Visão acadêmica", subtitle: "Resumo da sua rotina universitária.", kind: "overview" },
  disciplines: { title: "Disciplinas", subtitle: "Cadastre disciplinas, docentes e carga horária.", fields: [["name", "Disciplina", "text", true], ["professor", "Professor(a)", "text"], ["workload", "Carga horária (h)", "number"], ["color", "Cor", "color"]] },
  notes: { title: "Anotações", subtitle: "Registre conteúdos e ideias por disciplina.", fields: [["name", "Título", "text", true], ["subject", "Disciplina", "select"], ["text", "Conteúdo", "textarea", true]] },
  materials: { title: "Materiais", subtitle: "Organize links e arquivos de estudo neste navegador.", fields: [["name", "Título", "text", true], ["subject", "Disciplina", "select"], ["url", "Link (opcional)", "url"], ["file", "Arquivo (até 1,5 MB)", "file"]] },
  assessments: { title: "Provas e trabalhos", subtitle: "Acompanhe prazos, conteúdos e resultados das atividades.", fields: [["name", "Atividade", "text", true], ["kind", "Tipo", "select", true, ["Prova", "Trabalho", "Exercício", "Projeto", "Leitura", "Outro"]], ["subject", "Disciplina", "select"], ["date", "Prazo", "date"], ["time", "Horário", "time"], ["contents", "Conteúdos cobrados", "textarea"], ["weight", "Peso (%)", "number"], ["grade", "Nota", "number"], ["gradeScale", "Nota máxima", "number"], ["priority", "Prioridade", "select", true, ["Baixa", "Média", "Alta"]], ["status", "Situação", "select", true, ["Planejada", "Em andamento", "Concluída", "Cancelada"]]] },
  timetable: { title: "Grade de aulas", subtitle: "Monte sua grade semanal de aulas.", fields: [["name", "Aula", "text", true], ["subject", "Disciplina", "select", true], ["day", "Dia", "select", true, ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]], ["start", "Início", "time"], ["end", "Término", "time"], ["location", "Local", "text"]] },
  study: { title: "Estudos e revisões", subtitle: "Registre sessões de estudo e revisões.", fields: [["name", "Tema estudado", "text", true], ["subject", "Disciplina", "select"], ["date", "Data", "date"], ["minutes", "Duração (minutos)", "number", true], ["status", "Tipo", "select", false, ["Estudo", "Revisão", "Exercícios"]]] },
  grades: { title: "Boletim", subtitle: "Acompanhe suas notas por disciplina e controle suas faltas.", fields: [["subject", "Disciplina", "select", true], ["name", "Avaliação", "text"], ["grade", "Nota (0 a 10)", "number"]] },
  notifications: { title: "Notificações", subtitle: "Crie lembretes locais para seus prazos.", fields: [["name", "Lembrete", "text", true], ["date", "Data", "datetime-local"], ["text", "Detalhes", "textarea"]] },
};

const emptyStore = { disciplines: [], notes: [], materials: [], assessments: [], timetable: [], study: [], grades: [], attendance: [], notifications: [], profile: { name: "Estudante" } };
function readStore() {
  try { return { ...emptyStore, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
  catch { return emptyStore; }
}
const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function Field({ field, value, onChange, subjectOptions = [] }) {
  const [key, label, type, required, options] = field;
  if (type === "textarea") return <label className="workspace-field">{label}<textarea required={required} rows={5} value={value || ""} onChange={(event) => onChange(key, event.target.value)} /></label>;
  if (type === "select") { const values = options || (key === "subject" ? subjectOptions : []); return <label className="workspace-field">{label}<select required={required} value={value || ""} onChange={(event) => onChange(key, event.target.value)}><option value="">{key === "subject" ? values.length ? "Selecione a disciplina" : "Cadastre uma disciplina primeiro" : "Selecione"}</option>{values.map((option) => <option key={option}>{option}</option>)}</select></label>; }
  if (type === "file") return <label className="workspace-field">{label}<input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg" onChange={(event) => onChange(key, event.target.files?.[0] || null)} /></label>;
  return <label className="workspace-field">{label}<input type={type} required={required} min={key === "gradeScale" ? 0.01 : type === "number" ? 0 : undefined} max={key === "attendance" || key === "weight" ? 100 : undefined} step={type === "number" ? "any" : undefined} value={value || ""} onChange={(event) => onChange(key, event.target.value)} /></label>;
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
  const [remoteAssessments, setRemoteAssessments] = useState([]);
  const [assessmentsArchived, setAssessmentsArchived] = useState(false);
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
  const [selectedDisciplineId, setSelectedDisciplineId] = useState(null);
  const [detailTab, setDetailTab] = useState("notes");
  const [detailCollection, setDetailCollection] = useState(null);
  const localMode = import.meta.env.VITE_LOCAL_DEMO_MODE === "true";

  useEffect(() => {
    try {
      const localData = localMode ? store : { ...store, disciplines: [], notes: [] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localData));
    }
    catch { setMessage("O armazenamento do navegador está cheio. Remova arquivos grandes em Materiais e tente novamente."); }
  }, [store, localMode]);

  useEffect(() => {
    if (localMode) { setAuthPending(false); return undefined; }
    let active = true;
    fetch(`${API_ROOT}/api/auth/refresh`, { method: "POST", credentials: "include" })
      .then(async (response) => response.ok && response.headers.get("content-type")?.includes("application/json") ? response.json() : null)
      .then((session) => session?.accessToken ? session : null)
      .then((session) => { if (active && session) { setApiToken(session.accessToken); setApiUser(session.user); } })
      .catch(() => { if (active) setAuthError("A API do TARS ainda não está conectada ou está indisponível."); })
      .finally(() => { if (active) setAuthPending(false); });
    return () => { active = false; };
  }, [localMode]);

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
    if (response.status === 204) return null;
    if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("A API do TARS ainda não está conectada a este site.");
    return response.json();
  }, [apiToken]);

  useEffect(() => {
    if (!apiToken) return undefined;
    let active = true;
    Promise.all([apiRequest("/api/university/semesters"), apiRequest("/api/university/disciplines?includeArchived=true")])
      .then(([semesters, disciplines]) => { if (active) { setRemoteSemesters(semesters); setRemoteDisciplines(disciplines); setSemesterId((current) => semesters.some((item) => item.id === current) ? current : semesters.find((item) => item.status === "ACTIVE")?.id || semesters[0]?.id || ""); } })
      .catch((error) => { if (active) setRemoteError(error.message); });
    return () => { active = false; };
  }, [apiToken, apiRequest]);

  useEffect(() => {
    if (!apiToken || !(page === "assessments" || (page === "disciplines" && selectedDisciplineId))) return undefined;
    let active = true;
    setRemoteLoading(true); setRemoteError("");
    const query = page === "assessments" ? "?includeArchived=true" : `?disciplineId=${encodeURIComponent(selectedDisciplineId)}&includeArchived=true`;
    apiRequest(`/api/assessments${query}`)
      .then((rows) => { if (active) setRemoteAssessments(rows.map(assessmentFromApi)); })
      .catch((error) => { if (active) setRemoteError(error.message); })
      .finally(() => { if (active) setRemoteLoading(false); });
    return () => { active = false; };
  }, [apiToken, apiRequest, page, selectedDisciplineId]);

  useEffect(() => {
    if (!apiToken || !(page === "notes" || (page === "disciplines" && selectedDisciplineId))) return undefined;
    let active = true;
    setRemoteLoading(true); setRemoteError("");
    const query = page === "notes" ? `?archived=${notesArchived}` : `?disciplineId=${encodeURIComponent(selectedDisciplineId)}`;
    apiRequest(`/api/notes${query}`).then((notes) => { if (active) setRemoteNotes(notes); })
      .catch((error) => { if (active) setRemoteError(error.message); })
      .finally(() => { if (active) setRemoteLoading(false); });
    return () => { active = false; };
  }, [apiToken, apiRequest, page, notesArchived, selectedDisciplineId]);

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

  const storedDisciplines = store.disciplines || [];
  const disciplines = localMode || !apiToken ? storedDisciplines : remoteDisciplines.filter((item) => !item.archived || item.id === selectedDisciplineId);
  const subjectOptions = disciplines.map((item) => item.name).filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const selectedDiscipline = disciplines.find((item) => item.id === selectedDisciplineId) || null;
  const allItems = ["notes", "materials", "assessments", "timetable", "study", "grades", "attendance", "notifications"].flatMap((key) => (store[key] || []).map((item) => ({ ...item, _kind: key })));
  const totalStudyMinutes = (store.study || []).reduce((sum, item) => sum + (Number(item.minutes) || 0), 0);
  const gradeRows = (store.grades || []).filter((item) => item.grade !== "");
  const attendanceRows = store.attendance || [];
  const average = gradeRows.length ? gradeRows.reduce((sum, item) => sum + Number(item.grade), 0) / gradeRows.length : null;
  const attendanceClasses = attendanceRows.reduce((sum, item) => sum + (Number(item.classesHeld) || 0), 0);
  const attendanceAbsences = attendanceRows.reduce((sum, item) => sum + (Number(item.absences) || 0), 0);
  const averageAttendance = attendanceClasses ? Math.max(0, (attendanceClasses - attendanceAbsences) / attendanceClasses * 100) : null;
  const pageTitle = MODULES[page]?.title;

  const openNew = () => {
    setEditing(null);
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, page === "notifications" ? 16 : 10);
    setForm({ date: localDate, status: "Planejada", kind: "Prova", priority: "Média", color: "#a78bfa" }); setMessage("");
  };
  const openEdit = (item) => { setEditing(item.id); setForm(Object.fromEntries(Object.entries(item).filter(([key]) => !key.startsWith("_")))); setMessage(""); };
  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const save = async (event, targetPage = page) => {
    event.preventDefault();
    if (targetPage === "assessments" && !localMode) {
      const discipline = remoteDisciplines.find((item) => item.id === form.disciplineId || item.name === form.subject);
      const payload = {
        title: form.name,
        kind: ASSESSMENT_KINDS[form.kind] || "OTHER",
        description: form.description || null,
        dueDate: form.date || null,
        dueTime: form.time || null,
        weight: form.weight === "" || form.weight == null ? null : Number(form.weight),
        grade: form.grade === "" || form.grade == null ? null : Number(form.grade),
        gradeScale: form.gradeScale === "" || form.gradeScale == null ? null : Number(form.gradeScale),
        contents: form.contents || null,
        status: ASSESSMENT_STATUSES[form.status] || "PLANNED",
        priority: ASSESSMENT_PRIORITIES[form.priority] || "MEDIUM",
        disciplineId: discipline?.id || null,
      };
      setRemoteError("");
      try {
        const row = await apiRequest(editing ? `/api/assessments/${editing}` : "/api/assessments", { method: editing ? "PUT" : "POST", body: JSON.stringify(payload) });
        const mapped = assessmentFromApi(row);
        setRemoteAssessments((current) => editing ? current.map((item) => item.id === mapped.id ? mapped : item) : [...current, mapped].sort((a, b) => (a.date || "").localeCompare(b.date || "")));
        setForm({}); setEditing(null); setMessage("Avaliação salva na sua conta.");
      } catch (error) { setRemoteError(error.message); }
      return;
    }
    const payload = { ...form, id: editing || id(), updatedAt: new Date().toISOString() };
    const file = form.file;
    if (file instanceof File) {
      if (file.size > 256 * 1024) { setMessage("Para manter os anexos leves, escolha um arquivo de até 256 KB."); return; }
      payload.fileName = file.name;
      payload.fileType = file.type;
      payload.fileData = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      delete payload.file;
    } else if (typeof file === "string") delete payload.file;
    const rows = store[targetPage] || [];
    setStore((current) => ({ ...current, [targetPage]: editing ? rows.map((row) => row.id === editing ? payload : row) : [payload, ...rows] }));
    setForm({}); setEditing(null); setMessage("Salvo neste dispositivo.");
  };
  const remove = async (key, item) => {
    if (!window.confirm(`Excluir “${item.name || item.title || "este registro"}”?`)) return;
    if (key === "assessments" && !localMode) {
      try { await apiRequest(`/api/assessments/${item.id}`, { method: "DELETE" }); setRemoteAssessments((current) => current.filter((row) => row.id !== item.id)); }
      catch (error) { setRemoteError(error.message); }
      return;
    }
    setStore((current) => ({ ...current, [key]: (current[key] || []).filter((row) => row.id !== item.id) }));
  };
  const archiveAssessment = async (item) => {
    try {
      const updated = await apiRequest(`/api/assessments/${item.id}/archive?value=${!item.archived}`, { method: "PATCH" });
      setRemoteAssessments((current) => current.map((row) => row.id === updated.id ? assessmentFromApi(updated) : row));
    } catch (error) { setRemoteError(error.message); }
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
  const openNewNote = (disciplineId = "") => {
    const draft = { id: null, title: "", content: EMPTY_NOTE, disciplineId, tags: [], archived: false, dirty: true };
    noteEditorRef.current = draft; setNoteEditor(draft); setNoteSaveState("saving"); setRemoteError("");
    window.clearTimeout(noteSaveTimer.current); noteSaveTimer.current = window.setTimeout(() => saveNoteDraft(), 850);
  };
  const openNewAssessmentFor = (discipline) => {
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    setEditing(null);
    setForm({ name: "", subject: discipline.name, disciplineId: discipline.id, date, kind: "Prova", priority: "Média", status: "Planejada" });
    setDetailTab("assessments");
  };
  const openNote = (note) => { const draft = { ...note, dirty: false }; noteEditorRef.current = draft; setNoteEditor(draft); setNoteSaveState("saved"); };
  const saveLocalNote = () => {
    if (!noteEditor) return;
    const saved = { ...noteEditor, id: noteEditor.id || id(), title: noteEditor.title.trim() || "Anotação sem título", updatedAt: new Date().toISOString(), dirty: false };
    setStore((current) => ({ ...current, notes: current.notes.some((item) => item.id === saved.id) ? current.notes.map((item) => item.id === saved.id ? saved : item) : [saved, ...current.notes] }));
    setNoteEditor(null); setMessage("Anotação salva neste dispositivo.");
  };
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

  if (!localMode && ["disciplines", "notes", "assessments"].includes(page) && !apiToken) return <section className="workspace-page">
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

  if (page === "disciplines" && localMode) return <LocalDisciplineArea disciplines={disciplines} store={store} setStore={setStore} selectedId={selectedDisciplineId} setSelectedId={setSelectedDisciplineId} />;
  if (page === "notes" && localMode) return <LocalNotesPage store={store} setStore={setStore} disciplines={disciplines} />;

  if (page === "disciplines" && !localMode) {
    const currentDisciplines = remoteDisciplines.filter((item) => item.semesterId === semesterId);
    const selected = remoteDisciplines.find((item) => item.id === selectedDisciplineId) || null;
    const disciplineNotes = remoteNotes.filter((note) => !note.archived && note.disciplineId === selectedDisciplineId);
    const disciplineAssessments = remoteAssessments.filter((item) => item.disciplineId === selectedDisciplineId);
    if (selected) return <section className="workspace-page">
      <header className="workspace-heading discipline-detail-heading"><div className="discipline-detail-title"><span className="workspace-discipline-large-mark" style={{ background: selected.color || "#BA74EB" }} /><div><span className="workspace-eyebrow">{remoteSemesters.find((item) => item.id === selected.semesterId)?.name || "SEMESTRE"}</span><h2>{selected.name}</h2><p>{selected.professor || "Professor não informado"}{selected.workloadHours ? ` · ${selected.workloadHours}h` : ""}{selected.location ? ` · ${selected.location}` : ""}</p></div></div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => setSelectedDisciplineId(null)}>← Todas as disciplinas</button><button className="tars-button subtle" onClick={() => { setRemoteEditing(selected.id); setRemoteFormOpen(true); setRemoteForm({ ...selected, workloadHours: selected.workloadHours || "" }); }}>Editar</button><button className="tars-button subtle" onClick={() => archiveDiscipline(selected)}>{selected.archived ? "Restaurar" : "Arquivar"}</button></div></header>
      {remoteError && <p className="workspace-message error" role="alert">{remoteError}</p>}
      <nav className="workspace-discipline-tabs" aria-label="Conteúdo da disciplina"><button className={detailTab === "overview" ? "active" : ""} onClick={() => setDetailTab("overview")}>Visão geral</button><button className={detailTab === "notes" ? "active" : ""} onClick={() => setDetailTab("notes")}>Anotações <small>{disciplineNotes.length}</small></button><button className={detailTab === "assessments" ? "active" : ""} onClick={() => setDetailTab("assessments")}>Avaliações <small>{disciplineAssessments.length}</small></button></nav>
      {remoteFormOpen && <DisciplineForm form={remoteForm} semesters={remoteSemesters.filter((item) => item.status === "ACTIVE")} onChange={(key, value) => setRemoteForm((current) => ({ ...current, [key]: value }))} onSubmit={submitDiscipline} onCancel={() => { setRemoteEditing(null); setRemoteFormOpen(false); setRemoteForm({}); }} editing={Boolean(remoteEditing)} />}
      {detailTab === "overview" ? <div className="workspace-grid"><article className="workspace-card"><span className="workspace-eyebrow">SOBRE A DISCIPLINA</span><h3>{selected.name}</h3><p>{selected.description || "Adicione uma descrição para guardar as informações importantes desta matéria."}</p>{selected.objectives && <p><strong>Objetivos:</strong> {selected.objectives}</p>}<div className="workspace-record-meta">{selected.professor && <span>Professora(o): {selected.professor}</span>}{selected.workloadHours && <span>Carga horária: {selected.workloadHours} horas</span>}{selected.location && <span>Sala: {selected.location}</span>}</div></article><article className="workspace-card"><span className="workspace-eyebrow">CADERNO</span><h3>{disciplineNotes.length} {disciplineNotes.length === 1 ? "anotação" : "anotações"}</h3><p>As anotações desta matéria ficam sincronizadas com sua conta TARS.</p><button className="tars-button primary" onClick={() => { setDetailTab("notes"); openNewNote(selected.id); }}>＋ Nova anotação</button></article></div> : detailTab === "notes" ? <>
        <div className="workspace-section-heading"><div><h3>Anotações</h3><p>Notas vinculadas a {selected.name}.</p></div>{!noteEditor && <button className="tars-button primary" onClick={() => openNewNote(selected.id)}>＋ Nova anotação</button>}</div>
        {noteEditor ? <article className="workspace-card workspace-note-editor"><div className="workspace-note-top"><label className="workspace-field">Título<input autoFocus maxLength={200} value={noteEditor.title} onChange={(event) => updateNoteDraft({ title: event.target.value })} placeholder="Título da anotação" /></label><div className={`workspace-save-state ${noteSaveState}`}>{noteSaveState === "saving" ? "Salvando…" : noteSaveState === "error" ? "Erro ao salvar" : "Salvo na sua conta"}</div></div><label className="workspace-field">Tags<input value={(noteEditor.tags || []).join(", ")} onChange={(event) => updateNoteDraft({ tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 30) })} placeholder="Ex.: prova, revisão" /></label><Suspense fallback={<div className="workspace-card">Abrindo o editor…</div>}><TarsRichTextEditor content={noteEditor.content || EMPTY_NOTE} onChange={(content) => updateNoteDraft({ content })} /></Suspense><div className="workspace-actions"><button className="tars-button primary" onClick={closeNote}>Concluir</button>{noteEditor.id && <button className="tars-button subtle" onClick={() => noteAction(noteEditor, "pin", !noteEditor.pinned)}>{noteEditor.pinned ? "Desafixar" : "Fixar"}</button>}<button className="tars-button subtle" onClick={closeNote}>Voltar às anotações</button></div></article> : remoteLoading ? <p className="workspace-hint">Carregando anotações…</p> : disciplineNotes.length ? <div className="workspace-note-grid">{disciplineNotes.map((note) => <article className="workspace-card workspace-note-card" key={note.id}><div className="workspace-note-card-head"><div><span className="workspace-eyebrow">{note.pinned ? "FIXADA" : "ANOTAÇÃO"}</span><h3>{note.title}</h3></div><button className="workspace-icon-action" aria-label={note.pinned ? "Desafixar" : "Fixar"} onClick={() => noteAction(note, "pin", !note.pinned)}>{note.pinned ? "★" : "☆"}</button></div><p>{note.content?.content?.map((block) => block.content?.map((part) => part.text || "").join("") || "").join(" · ").slice(0, 180) || "Anotação vazia"}</p><div className="workspace-record-meta"><span>Atualizada {new Date(note.updatedAt).toLocaleDateString("pt-BR")}</span></div><div className="workspace-actions"><button className="tars-button subtle" onClick={() => openNote(note)}>Abrir</button><button className="tars-button subtle" onClick={() => noteAction(note, "duplicate")}>Duplicar</button><button className="tars-button subtle" onClick={() => noteAction(note, "archive", true)}>Arquivar</button></div></article>)}</div> : <div className="workspace-empty">Esta disciplina ainda não tem anotações. Comece seu caderno com os conceitos da primeira aula.</div>}
        </> : <><div className="workspace-section-heading"><div><h3>Avaliações</h3><p>Provas, trabalhos e notas desta disciplina.</p></div>{!editing && !Object.keys(form).length && <button className="tars-button primary" onClick={() => openNewAssessmentFor(selected)}>＋ Nova avaliação</button>}</div>{(editing || Object.keys(form).length > 0) && <ModuleForm config={MODULES.assessments} form={form} editing={Boolean(editing)} onChange={updateField} subjectOptions={subjectOptions} onSave={(event) => save(event, "assessments")} onCancel={() => { setEditing(null); setForm({}); }} />}{remoteLoading ? <p className="workspace-hint">Carregando avaliações…</p> : <Records items={disciplineAssessments.filter((item) => !item.archived)} kind="assessments" onEdit={openEdit} onRemove={remove} onArchive={archiveAssessment} />}</>}
    </section>;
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
      {!remoteSemesters.length && !remoteLoading ? <div className="workspace-empty">Crie seu primeiro semestre para cadastrar disciplinas.</div> : currentDisciplines.length ? <div className="workspace-discipline-grid">{currentDisciplines.map((item) => <article className={`workspace-card workspace-discipline ${item.archived ? "archived" : ""}`} key={item.id} style={{ "--discipline-color": item.color }}><span className="workspace-discipline-mark"/><div className="workspace-record-copy"><button className="workspace-discipline-open" onClick={() => { setSelectedDisciplineId(item.id); setDetailTab("overview"); }}>{item.name}</button><div className="workspace-record-meta">{item.professor && <span>{item.professor}</span>}{item.workloadHours && <span>{item.workloadHours}h</span>}{item.location && <span>{item.location}</span>}{item.archived && <span>Arquivada</span>}</div>{item.description && <p>{item.description}</p>}{item.objectives && <p><b>Objetivos:</b> {item.objectives}</p>}</div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => { setRemoteEditing(item.id); setRemoteFormOpen(true); setRemoteForm({ ...item, workloadHours: item.workloadHours || "" }); }}>Editar</button><button className="tars-button subtle" onClick={() => archiveDiscipline(item)}>{item.archived ? "Restaurar" : "Arquivar"}</button></div></article>)}</div> : !remoteLoading && remoteSemesters.length ? <div className="workspace-empty">Nenhuma disciplina neste semestre ainda.</div> : null}
    </section>;
  }

  if (page === "notes" && !localMode) {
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

  if (page === "performance") return <section className="workspace-page"><header className="workspace-heading"><div><h2>Desempenho</h2><p>Indicadores calculados a partir dos seus registros acadêmicos.</p></div></header><div className="workspace-metrics"><Metric label="Média registrada" value={average === null ? "—" : average.toFixed(1).replace(".", ",")} note="de 10"/><Metric label="Frequência média" value={averageAttendance === null ? "—" : `${averageAttendance.toFixed(0)}%`} note="por aulas registradas"/><Metric label="Faltas registradas" value={attendanceAbsences} note={`em ${attendanceClasses} aula(s)`}/><Metric label="Tempo de estudo" value={`${Math.floor(totalStudyMinutes / 60)}h ${totalStudyMinutes % 60}m`} note="total registrado"/></div><p className="workspace-hint">Notas e presenças são registradas no Boletim ou dentro de cada disciplina.</p></section>;

  if (page === "gamification") {
    const xp = (store.study || []).reduce((sum, item) => sum + Math.max(0, Number(item.minutes) || 0), 0) + (store.assessments || []).filter((item) => item.status === "Concluída").length * 25;
    const level = Math.floor(xp / 300) + 1;
    return <section className="workspace-page"><header className="workspace-heading"><div><h2>Gamificação</h2><p>Seu progresso cresce com cada sessão registrada.</p></div></header><article className="workspace-card gamification-card"><span className="gamification-star">✦</span><span className="workspace-eyebrow">NÍVEL {level}</span><h3>{xp} pontos de estudo</h3><p>{xp % 300} / 300 pontos para o próximo nível</p><div className="xp-track"><span style={{ width: `${(xp % 300) / 3}%` }} /></div><div className="workspace-badges"><Badge earned={totalStudyMinutes >= 60} title="Primeira hora"/><Badge earned={totalStudyMinutes >= 300} title="5 horas focadas"/><Badge earned={(store.assessments || []).some((item) => item.status === "Concluída")} title="Prazo concluído"/></div></article></section>;
  }

  if (page === "grades") return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>Boletim</h2><p>Notas e frequência organizadas por disciplina.</p></div></header>
    <AttendanceManager store={store} setStore={setStore} subjectOptions={subjectOptions} />
    <div className="workspace-section-heading"><div><h3>Notas por disciplina</h3><p>Registre avaliações e acompanhe suas médias.</p></div>{!editing && <button className="tars-button primary" onClick={openNew}>＋ Registrar nota</button>}</div>
    {message && <p className="workspace-message" role="status">{message}</p>}
    {page === "assessments" && remoteError && <p className="workspace-message error" role="alert">{remoteError}</p>}
    {page === "assessments" && remoteLoading && <p className="workspace-hint">Carregando suas avaliações…</p>}
    {(editing || form.id === undefined && Object.keys(form).length > 0) && <ModuleForm config={MODULES.grades} form={form} editing={editing} onChange={updateField} subjectOptions={subjectOptions} onSave={save} onCancel={() => { setEditing(null); setForm({}); }} />}
    <Records items={store.grades || []} kind="grades" onEdit={openEdit} onRemove={remove}/>
  </section>;

  if (page === "academics") return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>Visão acadêmica</h2><p>Grade semanal, frequência e prazos em um só lugar.</p></div></header>
    <div className="workspace-metrics"><Metric label="Disciplinas" value={disciplines.length} note="cadastradas"/><Metric label="Média atual" value={average === null ? "—" : average.toFixed(1).replace(".", ",")} note="de 10"/><Metric label="Faltas registradas" value={attendanceAbsences} note={`em ${attendanceClasses} aula(s)`}/><Metric label="Frequência geral" value={averageAttendance === null ? "—" : `${averageAttendance.toFixed(0)}%`} note="nas aulas registradas"/></div>
    <div className="workspace-grid academic-overview-grid">
      <article className="workspace-card academic-timetable-card"><div className="workspace-section-heading"><div><h3>Grade de aulas</h3><p>Resumo semanal das aulas cadastradas.</p></div></div><TimetableOverview items={store.timetable || []} disciplines={disciplines}/></article>
      <article className="workspace-card"><h3>Frequência por matéria</h3><AttendanceSummary items={attendanceRows} disciplines={disciplines} subjectOptions={disciplines.map((item) => item.name)}/></article>
      <article className="workspace-card"><h3>Próximos prazos</h3><Records items={(store.assessments || []).filter((item) => item.date >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)} kind="assessments" onEdit={openEdit} onRemove={remove}/></article>
      <article className="workspace-card"><h3>Estudos registrados</h3><p><strong>{Math.floor(totalStudyMinutes / 60)}h {totalStudyMinutes % 60}min</strong> de estudo em {store.study?.length || 0} sessão(ões).</p><p>Abra uma disciplina para organizar notas, atividades, materiais e revisões.</p></article>
    </div>
  </section>;

  if (page === "notifications") return <section className="workspace-page"><header className="workspace-heading"><div><h2>Notificações</h2><p>Os lembretes são armazenados neste navegador e aparecem enquanto o site estiver aberto.</p></div><button className="tars-button secondary" onClick={async () => { if (!("Notification" in window)) { setMessage("Este navegador não oferece notificações."); return; } const result = await Notification.requestPermission(); setMessage(result === "granted" ? "Permissão de notificações concedida." : "Permissão de notificações não concedida."); }}>Ativar notificações</button></header><ModuleForm config={MODULES.notifications} form={form} editing={editing} onChange={updateField} onSave={save} onCancel={() => { setEditing(null); setForm({}); }} /><Records items={store.notifications || []} kind="notifications" onEdit={openEdit} onRemove={remove} /></section>;

  const config = MODULES[page];
  if (!config) return null;
  const records = page === "assessments" && !localMode ? remoteAssessments.filter((item) => Boolean(item.archived) === assessmentsArchived) : store[page] || [];
  return <section className="workspace-page">
    <header className="workspace-heading"><div><h2>{pageTitle}</h2><p>{config.subtitle}</p></div><div className="workspace-actions compact-actions">{page === "assessments" && !localMode && <><span className="workspace-user-chip">{apiUser?.displayName}</span><button className="tars-button subtle" onClick={() => setAssessmentsArchived(!assessmentsArchived)}>{assessmentsArchived ? "Ver ativas" : "Ver arquivadas"}</button><button className="tars-button subtle" onClick={signOut}>Sair</button></>}{!editing && <button className="tars-button primary" onClick={openNew}>＋ Adicionar</button>}</div></header>
    {message && <p className="workspace-message" role="status">{message}</p>}
    {page === "assessments" && remoteError && <p className="workspace-message error" role="alert">{remoteError}</p>}
    {page === "assessments" && remoteLoading && <p className="workspace-hint">Carregando suas avaliações…</p>}
    {(editing || form.id === undefined && Object.keys(form).length > 0) && <ModuleForm config={config} form={form} editing={editing} onChange={updateField} subjectOptions={subjectOptions} onSave={save} onCancel={() => { setEditing(null); setForm({}); }} />}
    {page === "study" && <div className="workspace-study-summary">Total estudado: <strong>{Math.floor(totalStudyMinutes / 60)}h {totalStudyMinutes % 60}min</strong></div>}
    {page === "timetable" ? <Timetable items={records} onEdit={openEdit} onRemove={remove} /> : <Records items={records} kind={page} onEdit={openEdit} onRemove={remove} onArchive={page === "assessments" && !localMode ? archiveAssessment : null} />}
  </section>;
}

function LocalDisciplineArea({ disciplines, store, setStore, selectedId, setSelectedId }) {
  const [disciplineForm, setDisciplineForm] = useState(null);
  const [editingDiscipline, setEditingDiscipline] = useState(null);
  const [section, setSection] = useState("notes");
  const [recordForm, setRecordForm] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [noteDraft, setNoteDraft] = useState(null);
  const [error, setError] = useState("");
  const selected = disciplines.find((item) => item.id === selectedId);
  const subjectOptions = disciplines.map((item) => item.name).filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const sections = [{ id: "notes", label: "Anotações" }, { id: "materials", label: "Materiais" }, { id: "assessments", label: "Provas e trabalhos" }, { id: "timetable", label: "Grade de aulas" }, { id: "study", label: "Estudos e revisões" }, { id: "grades", label: "Boletim e faltas" }];

  const saveDiscipline = (event) => {
    event.preventDefault();
    const row = { ...disciplineForm, id: editingDiscipline || id(), name: disciplineForm.name.trim() };
    setStore((current) => ({ ...current, disciplines: editingDiscipline ? current.disciplines.map((item) => item.id === editingDiscipline ? row : item) : [...current.disciplines, row].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) }));
    setDisciplineForm(null); setEditingDiscipline(null); setError("");
  };
  const startRecord = () => {
    const now = new Date(); const date = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    setEditingRecord(null); setRecordForm({ subject: selected.name, date, status: "Planejada" }); setError("");
  };
  const saveRecord = async (event) => {
    event.preventDefault();
    const row = { ...recordForm, id: editingRecord || id(), updatedAt: new Date().toISOString() };
    if (row.file instanceof File) {
      if (row.file.size > 256 * 1024) { setError("Escolha um arquivo de até 256 KB."); return; }
      row.fileName = row.file.name;
      row.fileData = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(row.file); });
      delete row.file;
    }
    setStore((current) => ({ ...current, [section]: editingRecord ? current[section].map((item) => item.id === editingRecord ? row : item) : [row, ...current[section]] }));
    setRecordForm(null); setEditingRecord(null); setError("");
  };
  const saveNote = () => {
    if (!noteDraft) return;
    const row = { ...noteDraft, id: noteDraft.id || id(), disciplineId: selected.id, title: noteDraft.title.trim() || "Anotação sem título", updatedAt: new Date().toISOString() };
    setStore((current) => ({ ...current, notes: row.id && current.notes.some((item) => item.id === row.id) ? current.notes.map((item) => item.id === row.id ? row : item) : [row, ...current.notes] }));
    setNoteDraft(null);
  };
  const removeRow = (collection, row) => {
    if (!window.confirm(`Excluir “${row.name || row.title || "este registro"}”?`)) return;
    setStore((current) => ({ ...current, [collection]: current[collection].filter((item) => item.id !== row.id) }));
  };

  if (!selected) return <section className="workspace-page">
    <header className="workspace-heading"><div><span className="workspace-eyebrow">CENTRAL UNIVERSITÁRIA</span><h2>Disciplinas</h2><p>Escolha uma cor para cada matéria. Abra uma disciplina para ver suas anotações, aulas e avaliações.</p></div>{!disciplineForm && <button className="tars-button primary" onClick={() => { setEditingDiscipline(null); setDisciplineForm({ name: "", professor: "", workload: "", color: "#BA74EB" }); }}>＋ Nova disciplina</button>}</header>
    {error && <p className="workspace-message error" role="alert">{error}</p>}
    {disciplineForm && <form className="workspace-form" onSubmit={saveDiscipline}><h3>{editingDiscipline ? "Editar disciplina" : "Nova disciplina"}</h3><div className="workspace-form-grid"><label className="workspace-field">Nome<input autoFocus required maxLength={140} value={disciplineForm.name || ""} onChange={(event) => setDisciplineForm({ ...disciplineForm, name: event.target.value })} /></label><label className="workspace-field">Professor(a)<input maxLength={140} value={disciplineForm.professor || ""} onChange={(event) => setDisciplineForm({ ...disciplineForm, professor: event.target.value })} /></label><label className="workspace-field">Carga horária (h)<input type="number" min="1" max="2000" value={disciplineForm.workload || ""} onChange={(event) => setDisciplineForm({ ...disciplineForm, workload: event.target.value })} /></label><label className="workspace-field workspace-color-field">Cor da disciplina<input type="color" value={disciplineForm.color || "#BA74EB"} onChange={(event) => setDisciplineForm({ ...disciplineForm, color: event.target.value })} /><span className="workspace-color-preview" style={{ background: disciplineForm.color || "#BA74EB" }}>Prévia</span></label></div><div className="workspace-actions"><button className="tars-button primary">{editingDiscipline ? "Salvar alterações" : "Adicionar disciplina"}</button><button type="button" className="tars-button subtle" onClick={() => { setDisciplineForm(null); setEditingDiscipline(null); }}>Cancelar</button></div></form>}
    {disciplines.length ? <div className="workspace-discipline-grid">{disciplines.map((item) => <article className="workspace-card workspace-discipline" key={item.id} style={{ "--discipline-color": item.color || "#BA74EB" }}><span className="workspace-discipline-mark"/><div className="workspace-record-copy"><button className="workspace-discipline-open" onClick={() => { setSelectedId(item.id); setSection("notes"); }}>{item.name}</button><div className="workspace-record-meta">{item.professor && <span>{item.professor}</span>}{item.workload && <span>{item.workload}h</span>}<span>{(store.notes || []).filter((note) => note.disciplineId === item.id && !note.archived).length} anotações</span></div></div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => { setEditingDiscipline(item.id); setDisciplineForm({ ...item }); }}>Editar</button><button className="tars-button subtle" onClick={() => removeRow("disciplines", item)}>Excluir</button></div></article>)}</div> : <div className="workspace-empty">Cadastre sua primeira disciplina para organizar tudo em um só lugar.</div>}
  </section>;

  const notes = (store.notes || []).filter((item) => item.disciplineId === selected.id && !item.archived);
  const records = (store[section] || []).filter((item) => item.subject === selected.name);
  const counts = (key) => key === "notes" ? notes.length : (store[key] || []).filter((item) => item.subject === selected.name).length;
  return <section className="workspace-page">
    <header className="workspace-heading discipline-detail-heading"><div className="discipline-detail-title"><span className="workspace-discipline-large-mark" style={{ background: selected.color || "#BA74EB" }} /><div><span className="workspace-eyebrow">DISCIPLINA</span><h2>{selected.name}</h2><p>{selected.professor || "Seu espaço de aula"}{selected.workload ? ` · ${selected.workload}h` : ""}</p></div></div><button className="tars-button subtle" onClick={() => { setSelectedId(null); setNoteDraft(null); setRecordForm(null); }}>← Todas as disciplinas</button></header>
    <nav className="workspace-discipline-tabs" aria-label="Conteúdo da disciplina">{sections.map((item) => <button key={item.id} className={section === item.id ? "active" : ""} onClick={() => { setSection(item.id); setRecordForm(null); setNoteDraft(null); }}><span>{item.label}</span><small>{counts(item.id)}</small></button>)}</nav>
    {error && <p className="workspace-message error" role="alert">{error}</p>}
    {section === "notes" ? noteDraft ? <article className="workspace-card workspace-note-editor"><div className="workspace-note-top"><label className="workspace-field">Título<input autoFocus maxLength={200} value={noteDraft.title} onChange={(event) => setNoteDraft({ ...noteDraft, title: event.target.value })} placeholder="Título da anotação" /></label><span className="workspace-save-state saved">Salvo neste dispositivo</span></div><Suspense fallback={<div className="workspace-card">Abrindo o editor…</div>}><TarsRichTextEditor content={noteDraft.content || EMPTY_NOTE} onChange={(content) => setNoteDraft((current) => ({ ...current, content }))} /></Suspense><div className="workspace-actions"><button className="tars-button primary" onClick={saveNote}>Salvar anotação</button><button className="tars-button subtle" onClick={() => setNoteDraft(null)}>Cancelar</button></div></article> : <><div className="workspace-section-heading"><div><h3>Anotações</h3><p>Anotações vinculadas a {selected.name}.</p></div><button className="tars-button primary" onClick={() => setNoteDraft({ id: null, title: "", content: EMPTY_NOTE, tags: [], archived: false })}>＋ Nova anotação</button></div>{notes.length ? <div className="workspace-note-grid">{notes.map((note) => <article className="workspace-card workspace-note-card" key={note.id}><span className="workspace-eyebrow">ANOTAÇÃO</span><h3>{note.title}</h3><p>{note.content?.content?.map((block) => block.content?.map((part) => part.text || "").join("") || "").join(" · ").slice(0, 180) || "Anotação vazia"}</p><div className="workspace-actions"><button className="tars-button subtle" onClick={() => setNoteDraft(note)}>Abrir</button><button className="tars-button subtle" onClick={() => removeRow("notes", note)}>Excluir</button></div></article>)}</div> : <div className="workspace-empty">Ainda não há anotações para esta disciplina.</div>}</> : <>
      <div className="workspace-section-heading"><div><h3>{sections.find((item) => item.id === section)?.label}</h3><p>Registros organizados por disciplina.</p></div>{!recordForm && <button className="tars-button primary" onClick={startRecord}>＋ Adicionar</button>}</div>
      {recordForm && <>{error && <p className="workspace-message error">{error}</p>}<ModuleForm config={MODULES[section]} form={recordForm} editing={editingRecord} subjectOptions={subjectOptions} onChange={(key, value) => setRecordForm((current) => ({ ...current, [key]: value }))} onSave={saveRecord} onCancel={() => { setRecordForm(null); setEditingRecord(null); }} /></>}
      {section === "grades" && <AttendanceManager store={store} setStore={setStore} subjectOptions={subjectOptions} selectedSubject={selected.name}/>}
      {section === "timetable" ? <Timetable items={records} onEdit={(item) => { setEditingRecord(item.id); setRecordForm({ ...item }); }} onRemove={removeRow} /> : <Records items={records} kind={section} onEdit={(item) => { setEditingRecord(item.id); setRecordForm({ ...item }); }} onRemove={removeRow} />}
    </>}
  </section>;
}

function LocalNotesPage({ store, setStore, disciplines }) {
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const rows = (store.notes || []).filter((note) => Boolean(note.archived) === archived && `${note.title} ${note.tags?.join(" ") || ""} ${note.content?.content?.map((block) => block.content?.map((part) => part.text || "").join("") || "").join(" ") || ""}`.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const save = () => {
    if (!draft) return;
    const note = { ...draft, id: draft.id || id(), title: draft.title.trim() || "Anotação sem título", updatedAt: new Date().toISOString() };
    setStore((current) => ({ ...current, notes: current.notes.some((item) => item.id === note.id) ? current.notes.map((item) => item.id === note.id ? note : item) : [note, ...current.notes] })); setDraft(null);
  };
  const remove = (note) => { if (window.confirm(`Excluir “${note.title}”?`)) setStore((current) => ({ ...current, notes: current.notes.filter((item) => item.id !== note.id) })); };
  return <section className="workspace-page"><header className="workspace-heading"><div><span className="workspace-eyebrow">CADERNO DIGITAL</span><h2>Anotações</h2><p>Notas vinculadas às suas disciplinas.</p></div>{!draft && <div className="workspace-actions"><button className="tars-button subtle" onClick={() => setArchived(!archived)}>{archived ? "Ver ativas" : "Ver arquivadas"}</button><button className="tars-button primary" onClick={() => setDraft({ title: "", content: EMPTY_NOTE, disciplineId: "", tags: [], archived: false })}>＋ Nova anotação</button></div>}</header>
    {draft ? <article className="workspace-card workspace-note-editor"><label className="workspace-field">Título<input autoFocus maxLength={200} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label><div className="workspace-form-grid"><label className="workspace-field">Disciplina<select value={draft.disciplineId || ""} onChange={(event) => setDraft({ ...draft, disciplineId: event.target.value })}><option value="">Anotação geral</option>{disciplines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="workspace-field">Tags<input value={(draft.tags || []).join(", ")} onChange={(event) => setDraft({ ...draft, tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean) })} /></label></div><Suspense fallback={<div className="workspace-card">Abrindo o editor…</div>}><TarsRichTextEditor content={draft.content || EMPTY_NOTE} onChange={(content) => setDraft((current) => ({ ...current, content }))} /></Suspense><div className="workspace-actions"><button className="tars-button primary" onClick={save}>Salvar anotação</button><button className="tars-button subtle" onClick={() => setDraft(null)}>Cancelar</button></div></article> : <><label className="workspace-field workspace-note-search">Pesquisar anotações<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Título, conteúdo ou tag" /></label>{rows.length ? <div className="workspace-note-grid">{rows.map((note) => <article className="workspace-card workspace-note-card" key={note.id}><div className="workspace-note-card-head"><div><span className="workspace-eyebrow">{note.pinned ? "FIXADA" : note.disciplineId ? "DISCIPLINA" : "GERAL"}</span><h3>{note.title}</h3></div></div><div className="workspace-record-meta">{note.disciplineId && <span>{disciplines.find((item) => item.id === note.disciplineId)?.name || "Disciplina"}</span>}{(note.tags || []).map((tag) => <span key={tag}>{tag}</span>)}</div><div className="workspace-actions"><button className="tars-button subtle" onClick={() => setDraft(note)}>Abrir</button><button className="tars-button subtle" onClick={() => setStore((current) => ({ ...current, notes: current.notes.map((item) => item.id === note.id ? { ...item, archived: !item.archived } : item) }))}>{archived ? "Restaurar" : "Arquivar"}</button><button className="tars-button subtle" onClick={() => remove(note)}>Excluir</button></div></article>)}</div> : <div className="workspace-empty">{archived ? "Nenhuma anotação arquivada." : "Seu caderno começa com uma nova anotação."}</div>}</>}
  </section>;
}

function ModuleForm({ config, form, editing, onChange, onSave, onCancel, subjectOptions = [] }) {
  return <form className="workspace-form" onSubmit={onSave}><div className="workspace-form-grid">{config.fields.map((field) => <Field key={field[0]} field={field} value={form[field[0]]} onChange={onChange} subjectOptions={subjectOptions} />)}</div><div className="workspace-actions"><button className="tars-button primary">{editing ? "Salvar alterações" : "Salvar"}</button><button type="button" className="tars-button subtle" onClick={onCancel}>Cancelar</button></div></form>;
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

function Records({ items, kind, onEdit, onRemove, onArchive }) {
  if (!items.length) return <div className="workspace-empty">Nenhum registro ainda. Use “Adicionar” para começar.</div>;
  return <div className="workspace-records">{items.map((item) => <article className="workspace-record" key={item.id}><div className="workspace-record-copy"><strong>{item.name || item.subject || "Registro"}</strong><div className="workspace-record-meta">{item.kind && <span>{item.kind}</span>}{item.subject && <span>{item.subject}</span>}{item.date && <span>{new Date(`${item.date.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR")}</span>}{item.time && <span>{item.time}</span>}{item.status && <span>{item.status}</span>}{item.priority && <span>Prioridade {item.priority.toLocaleLowerCase("pt-BR")}</span>}{item.minutes && <span>{item.minutes} min</span>}{item.grade !== undefined && item.grade !== "" && <span>Nota: {item.grade}{item.gradeScale ? `/${item.gradeScale}` : ""}</span>}{item.attendance !== undefined && item.attendance !== "" && <span>Frequência: {item.attendance}%</span>}</div>{item.contents && <p className="workspace-record-text"><strong>Conteúdos:</strong> {item.contents}</p>}{item.description && <p className="workspace-record-text">{item.description}</p>}{item.text && <p className="workspace-record-text">{item.text}</p>}{item.fileName && <p className="workspace-record-meta">Arquivo: {item.fileData ? <a download={item.fileName} href={item.fileData}>{item.fileName}</a> : item.fileName}</p>}{item.url && <a href={item.url} target="_blank" rel="noreferrer">Abrir link ↗</a>}</div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => onEdit(item)}>Editar</button>{onArchive && <button className="tars-button subtle" onClick={() => onArchive(item)}>{item.archived ? "Restaurar" : "Arquivar"}</button>}<button className="tars-button subtle" onClick={() => onRemove(kind, item)}>Excluir</button></div></article>)}</div>;
}

function AttendanceManager({ store, setStore, subjectOptions, selectedSubject }) {
  const [draft, setDraft] = useState(null);
  const rows = (store.attendance || []).filter((item) => !selectedSubject || item.subject === selectedSubject).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const start = (item = null) => setDraft(item ? { ...item, classesHeld: String(item.classesHeld), absences: String(item.absences) } : {
    id: "", subject: selectedSubject || subjectOptions[0] || "", date: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10), classesHeld: "1", absences: "0",
  });
  const save = (event) => {
    event.preventDefault();
    if (!draft?.subject || !Number.isInteger(Number(draft.classesHeld)) || Number(draft.classesHeld) < 1 || !Number.isInteger(Number(draft.absences)) || Number(draft.absences) < 0 || Number(draft.absences) > Number(draft.classesHeld)) return;
    const row = { ...draft, id: draft.id || id(), classesHeld: Number(draft.classesHeld), absences: Number(draft.absences), updatedAt: new Date().toISOString() };
    setStore((current) => ({ ...current, attendance: row.id && current.attendance?.some((item) => item.id === row.id) ? current.attendance.map((item) => item.id === row.id ? row : item) : [row, ...(current.attendance || [])] }));
    setDraft(null);
  };
  const remove = (item) => {
    if (!window.confirm(`Excluir o registro de frequência de ${item.subject}?`)) return;
    setStore((current) => ({ ...current, attendance: (current.attendance || []).filter((row) => row.id !== item.id) }));
  };
  return <section className="workspace-attendance-manager">
    <div className="workspace-section-heading"><div><h3>Faltas e frequência</h3><p>{selectedSubject ? `Controle de aulas de ${selectedSubject}.` : "Registre aulas dadas e faltas na matéria correspondente."}</p></div><button className="tars-button secondary" disabled={!subjectOptions.length} onClick={() => start()}>＋ Registrar aulas</button></div>
    {!subjectOptions.length && <p className="workspace-hint">Cadastre uma disciplina antes de registrar a frequência.</p>}
    <AttendanceSummary items={rows} disciplines={store.disciplines || []} subjectOptions={subjectOptions} selectedSubject={selectedSubject}/>
    {draft && <form className="workspace-form attendance-form" onSubmit={save}><div className="workspace-form-grid">
      {!selectedSubject && <label className="workspace-field">Disciplina<select required value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })}><option value="">Selecione uma disciplina</option>{subjectOptions.map((subject) => <option key={subject}>{subject}</option>)}</select></label>}
      <label className="workspace-field">Data<input type="date" required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })}/></label>
      <label className="workspace-field">Aulas dadas<input type="number" required min="1" step="1" value={draft.classesHeld} onChange={(event) => setDraft({ ...draft, classesHeld: event.target.value })}/></label>
      <label className="workspace-field">Faltas<input type="number" required min="0" step="1" max={draft.classesHeld || undefined} value={draft.absences} onChange={(event) => setDraft({ ...draft, absences: event.target.value })}/></label>
    </div><div className="workspace-actions"><button className="tars-button primary">{draft.id ? "Salvar frequência" : "Adicionar registro"}</button><button type="button" className="tars-button subtle" onClick={() => setDraft(null)}>Cancelar</button></div></form>}
    {rows.length > 0 && <div className="workspace-records attendance-records">{rows.map((item) => <article className="workspace-record" key={item.id}><div className="workspace-record-copy"><strong>{item.subject}</strong><div className="workspace-record-meta"><span>{new Date(`${item.date}T12:00:00`).toLocaleDateString("pt-BR")}</span><span>{item.absences} falta(s)</span><span>{item.classesHeld} aula(s) dadas</span></div></div><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => start(item)}>Editar</button><button className="tars-button subtle" onClick={() => remove(item)}>Excluir</button></div></article>)}</div>}
  </section>;
}

function AttendanceSummary({ items, disciplines, subjectOptions = [], selectedSubject }) {
  const subjects = selectedSubject ? [selectedSubject] : [...new Set([...subjectOptions, ...items.map((item) => item.subject)])].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (!subjects.length) return <p className="workspace-empty attendance-empty">Cadastre uma disciplina para acompanhar a frequência.</p>;
  return <div className="workspace-attendance-summary">{subjects.map((subject) => {
    const rows = items.filter((item) => item.subject === subject);
    const classes = rows.reduce((sum, item) => sum + (Number(item.classesHeld) || 0), 0);
    const absences = rows.reduce((sum, item) => sum + (Number(item.absences) || 0), 0);
    const rate = classes ? Math.max(0, (classes - absences) / classes * 100) : null;
    const color = disciplines.find((item) => item.name === subject)?.color || "#ba74eb";
    return <article className={`workspace-attendance-row ${rate === null ? "unrecorded" : ""}`} key={subject}><span className="workspace-discipline-large-mark" style={{ background: color }}/><div className="workspace-attendance-copy"><strong>{subject}</strong><span>{rate === null ? "Sem registros de aulas" : `${absences} falta(s) · ${classes} aula(s) registrada(s)`}</span><div className="workspace-attendance-track"><span style={{ width: `${rate ?? 0}%`, background: color }}/></div></div><b>{rate === null ? "—" : `${rate.toFixed(0)}%`}</b></article>;
  })}</div>;
}

function TimetableOverview({ items, disciplines }) {
  const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  return <div className="workspace-timetable-overview">{days.map((day) => <div className="workspace-timetable-day" key={day}><strong>{day.slice(0, 3)}</strong>{items.filter((item) => item.day === day).sort((a, b) => (a.start || "").localeCompare(b.start || "")).map((item) => <div className="workspace-timetable-class" key={item.id} style={{ "--discipline-color": disciplines.find((discipline) => discipline.name === item.subject)?.color || "#ba74eb" }}><b>{item.start || "--:--"}</b><span>{item.subject || item.name}</span></div>)}{!items.some((item) => item.day === day) && <small>—</small>}</div>)}</div>;
}

function Timetable({ items, onEdit, onRemove }) {
  const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  return <div className="workspace-timetable">{days.map((day) => <article className="workspace-day" key={day}><h3>{day}</h3>{items.filter((item) => item.day === day).sort((a, b) => (a.start || "").localeCompare(b.start || "")).map((item) => <div className="workspace-class" key={item.id}><strong>{item.name}</strong><span>{item.start || "--:--"} – {item.end || "--:--"}</span><small>{item.subject}{item.location ? ` · ${item.location}` : ""}</small><div className="workspace-actions compact-actions"><button className="tars-button subtle" onClick={() => onEdit(item)}>Editar</button><button className="tars-button subtle" onClick={() => onRemove("timetable", item)}>Excluir</button></div></div>)}</article>)}</div>;
}
function Metric({ label, value, note }) { return <article className="workspace-metric"><span>{label}</span><strong>{value}</strong><small>{note}</small></article>; }
function Badge({ earned, title }) { return <span className={`workspace-badge ${earned ? "earned" : ""}`}>{earned ? "✦" : "☆"} {title}</span>; }
