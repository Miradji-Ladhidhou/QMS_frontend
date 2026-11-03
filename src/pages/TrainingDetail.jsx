import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  ClipboardList,
  FileSignature,
  FolderInput,
  History,
  Loader2,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useUsers } from '../lib/useUsers.js';
import { useCurrentUser } from '../lib/useCurrentUser.js';
import { isManagerRole } from '../lib/roles.js';
import { getPdfDownload, getWordDownload } from '../lib/pdfExport.js';
import { CAPA_EFFECTIVENESS_LABELS, CAPA_EFFECTIVENESS_STYLES } from '../lib/capaStatus.js';
import { summarizeAttempts } from '../lib/quizAttempts.js';
import {
  RENEWAL_WINDOW_DAYS,
  TRAINING_STATUS_LABELS,
  TRAINING_STATUS_STYLES,
  isRecordSuperseded,
  isoDateInDays,
  latestRecordsByPerson,
  recordPersonKey,
  renewalStatus,
} from '../lib/trainingStatus.js';
import ShareRecordPanel from '../components/ShareRecordPanel.jsx';
import QuizEditorModal from '../components/trainingQuiz/QuizEditorModal.jsx';
import SendQuizModal from '../components/trainingQuiz/SendQuizModal.jsx';
import QuizHistoryModal from '../components/trainingQuiz/QuizHistoryModal.jsx';
import QuizDownloadButtons from '../components/trainingQuiz/QuizDownloadButtons.jsx';
import {
  AttendanceSheetModal,
  AuditorTrainingBadge,
  EditRecordModal,
  EditTrainingModal,
  QuizAttemptBadge,
  RecordModal,
  formatDate,
  groupRecordsBySession,
  personName,
} from './Trainings.jsx';

// Clé frontend d'une personne de réalisation (format personKey de Trainings.jsx :
// 'user:<id>'/'employee:<id>') — utilisée pour pré-cocher le modal d'enregistrement d'un
// renouvellement, qui attend ce format-là (PersonChecklist), pas celui du backend ('u:'/'e:').
function recordChecklistKey(record) {
  return record.user_id ? `user:${record.user_id}` : `employee:${record.employee_id}`;
}

// Badge de statut de renouvellement d'une réalisation dans l'historique des sessions : une
// réalisation remplacée par un renouvellement plus récent de la même personne n'est JAMAIS "en
// retard" — c'est précisément le bug que ce composant corrige (les anciennes sessions restaient
// marquées en retard alors que la formation avait été renouvelée).
function RecordRenewalBadge({ record, latestByPerson, today, soonThreshold }) {
  if (isRecordSuperseded(record, latestByPerson)) {
    const latest = latestByPerson.get(recordPersonKey(record));
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        <RefreshCw size={11} aria-hidden="true" />
        Renouvelée le {formatDate(latest.completed_at)}
      </span>
    );
  }
  const status = renewalStatus(record, today, soonThreshold);
  if (!status) return null;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${TRAINING_STATUS_STYLES[status]}`}>
      {TRAINING_STATUS_LABELS[status]}
      {status === 'expired' ? ` depuis le ${formatDate(record.next_due_date)}` : ` — échéance ${formatDate(record.next_due_date)}`}
    </span>
  );
}

// Suivi des renouvellements : une ligne par PERSONNE (sa dernière réalisation), jamais par
// réalisation — c'est le renouvellement de la formation qui fait foi, les anciennes sessions
// restent dans l'historique plus bas. Le bouton "Enregistrer un renouvellement" ouvre le modal
// d'enregistrement avec les personnes en retard ou à échéance déjà cochées : le renouvellement
// crée une nouvelle session et remet leur statut à jour.
function RenewalTrackingCard({ training, exemptKeys, today, soonThreshold, canRecord, onRecordRenewal }) {
  const latestByPerson = latestRecordsByPerson(training.records);

  const rows = [...latestByPerson.values()]
    .filter((record) => !exemptKeys.has(recordPersonKey(record)))
    .map((record) => ({ record, status: renewalStatus(record, today, soonThreshold) || 'up_to_date' }));

  const ORDER = { expired: 0, due_soon: 1, up_to_date: 2 };
  rows.sort((a, b) => ORDER[a.status] - ORDER[b.status] || personName(a.record).localeCompare(personName(b.record), 'fr'));

  const toRenew = rows.filter((row) => row.status !== 'up_to_date');

  return (
    <section aria-labelledby="renewal-tracking-title" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="renewal-tracking-title" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <RefreshCw size={16} className="text-slate-400" aria-hidden="true" />
          Suivi des renouvellements
        </h2>
        {canRecord && (
          <button
            type="button"
            onClick={() => onRecordRenewal(toRenew.map((row) => recordChecklistKey(row.record)))}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-700"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Enregistrer un renouvellement{toRenew.length > 0 ? ` (${toRenew.length})` : ''}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Recyclage tous les {training.frequency_months} mois — seule la dernière réalisation de chaque personne compte, les sessions
        précédentes sont automatiquement considérées comme renouvelées.
      </p>

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Personne n'a encore suivi cette formation.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-md border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Personne</th>
                <th className="px-3 py-2">Dernière réalisation</th>
                <th className="px-3 py-2">Prochaine échéance</th>
                <th className="px-3 py-2">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map(({ record, status }) => (
                <tr key={recordPersonKey(record)}>
                  <td className="px-3 py-2 text-slate-700">
                    {personName(record)}
                    {record.employee_id && (
                      <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                        Sans compte
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{formatDate(record.completed_at)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{formatDate(record.next_due_date)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${TRAINING_STATUS_STYLES[status]}`}>
                      {TRAINING_STATUS_LABELS[status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function TrainingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const currentUser = useCurrentUser();
  const canManage = isManagerRole(currentUser?.role);
  const users = useUsers();

  const [training, setTraining] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  // Pré-sélection du modal d'enregistrement quand il est ouvert depuis le suivi des
  // renouvellements (personnes en retard/à échéance déjà cochées).
  const [recordPreselected, setRecordPreselected] = useState(null);
  const [isAttendanceOpen, setIsAttendanceOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [isQuizEditorOpen, setIsQuizEditorOpen] = useState(false);
  const [sendQuizTarget, setSendQuizTarget] = useState(null); // { records, sessionLabel }
  const [quizHistoryTarget, setQuizHistoryTarget] = useState(null); // { record, sessionLabel }
  const [attempts, setAttempts] = useState([]);
  const [quizDownloading, setQuizDownloading] = useState(null); // { id, format }
  const [certificateDownloadingId, setCertificateDownloadingId] = useState(null);
  const [groupingOrphans, setGroupingOrphans] = useState(false);

  const backLink = training?.category_id ? `/trainings?folder=${training.category_id}` : '/trainings';

  async function loadTraining() {
    try {
      const { data } = await api.get(`/trainings/${id}`);
      setTraining(data);
      return data;
    } catch (err) {
      if (err.response?.status === 404) setNotFound(true);
      else setError('Impossible de charger cette formation.');
      return null;
    }
  }

  async function loadQuizAttempts() {
    try {
      const { data } = await api.get(`/trainings/${id}/quiz/attempts`);
      setAttempts(data);
    } catch {
      // Les badges de QCM sont un complément : un échec ne doit pas bloquer la page.
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError('');
    (async () => {
      const [data] = await Promise.all([
        loadTraining(),
        api
          .get('/employees')
          // GET /employees renvoie aussi les inactifs — seuls les actifs sont proposés ici.
          .then(({ data: all }) => {
            if (!cancelled) setEmployees(all.filter((employee) => employee.is_active));
          })
          .catch(() => {}),
      ]);
      // Résultats de QCM : chargés après la formation, seulement si un QCM existe
      // (admin/manager uniquement, comme sur l'ancienne carte dépliée).
      if (!cancelled && data && isManagerRole(currentUser?.role) && data.quiz) {
        loadQuizAttempts();
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, currentUser?.role]);

  const today = new Date().toISOString().slice(0, 10);
  const soonThreshold = isoDateInDays(RENEWAL_WINDOW_DAYS);

  // Personnes exclues du suivi (training_exempt) : jamais listées dans le suivi des
  // renouvellements — même règle que la matrice des compétences.
  const exemptKeys = useMemo(
    () =>
      new Set([
        ...users.filter((user) => user.training_exempt).map((user) => `u:${user.id}`),
        ...employees.filter((employee) => employee.training_exempt).map((employee) => `e:${employee.id}`),
      ]),
    [users, employees]
  );

  const latestByPerson = useMemo(() => latestRecordsByPerson(training?.records || []), [training?.records]);
  const sessionGroups = useMemo(() => groupRecordsBySession(training?.records || []), [training?.records]);
  const sessionCount = sessionGroups.filter((group) => group.sessionId !== null).length;

  // Passage de QCM le plus récent + tous les passages par réalisation (l'API les renvoie du
  // plus récent au plus ancien).
  const { latestAttemptByRecord, attemptsByRecord } = useMemo(() => {
    const latest = new Map();
    const all = new Map();
    for (const attempt of attempts) {
      if (!latest.has(attempt.record_id)) latest.set(attempt.record_id, attempt);
      all.set(attempt.record_id, [...(all.get(attempt.record_id) || []), attempt]);
    }
    return { latestAttemptByRecord: latest, attemptsByRecord: all };
  }, [attempts]);

  function handleRecordCreated(records) {
    setTraining((prev) => ({ ...prev, records: [...prev.records, ...records] }));
    // Un renouvellement (ou toute nouvelle session) doit être revalidé par le QCM : les
    // nouvelles réalisations démarrent sans résultat (les passages sont liés à une réalisation
    // précise, voir trainingQuiz.js#record_id). On enchaîne donc directement sur la fenêtre
    // d'envoi du QCM pour la session qui vient d'être créée — fermable sans envoyer.
    if (canManage && training.quiz && records.length > 0) {
      const sessionDate = records[0].session?.session_date;
      setSendQuizTarget({
        records,
        sessionLabel: sessionDate ? `Session du ${formatDate(sessionDate)}` : 'Nouvelle session',
      });
    }
  }

  function handleRecordUpdated(updated) {
    setTraining((prev) => ({ ...prev, records: prev.records.map((record) => (record.id === updated.id ? updated : record)) }));
    setEditingRecord(null);
  }

  async function handleDeleteRecord(record) {
    if (!window.confirm(`Supprimer la réalisation de ${personName(record)} du ${formatDate(record.completed_at)} ?`)) return;
    try {
      await api.delete(`/trainings/${id}/records/${record.id}`);
      setTraining((prev) => ({ ...prev, records: prev.records.filter((r) => r.id !== record.id) }));
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer cette réalisation.');
    }
  }

  function handleTrainingUpdated(updated) {
    // PATCH renvoie la ligne brute (sans jointures records/category) : fusion pour garder les
    // réalisations déjà chargées — même raison que sur la liste.
    setTraining((prev) => ({ ...prev, ...updated }));
    setIsEditOpen(false);
  }

  async function handleDeleteTraining() {
    if (
      !window.confirm(
        `Supprimer définitivement la formation "${training.title}" ? Les ${training.records.length} réalisation(s) associée(s) seront supprimées avec elle.`
      )
    )
      return;
    try {
      await api.delete(`/trainings/${id}`);
      navigate(backLink, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de supprimer cette formation.');
    }
  }

  async function handleDownloadCertificate(record) {
    setCertificateDownloadingId(record.id);
    try {
      await getPdfDownload(
        `/trainings/${id}/records/${record.id}/certificate/pdf`,
        `certificat-${training.title.toLowerCase().replace(/\s+/g, '-')}-${personName(record).toLowerCase().replace(/\s+/g, '-')}.pdf`
      );
    } catch {
      setError('Impossible de générer le certificat.');
    } finally {
      setCertificateDownloadingId(null);
    }
  }

  async function handleDownloadQuiz(attempt, record, format) {
    setQuizDownloading({ id: attempt.id, format });
    const baseName = `qcm-${training.title.toLowerCase().replace(/\s+/g, '-')}-${personName(record).toLowerCase().replace(/\s+/g, '-')}`;
    try {
      if (format === 'pdf') {
        await getPdfDownload(`/trainings/${id}/quiz/attempts/${attempt.id}/pdf`, `${baseName}.pdf`);
      } else {
        await getWordDownload(`/trainings/${id}/quiz/attempts/${attempt.id}/word`, `${baseName}.docx`);
      }
    } catch {
      setError(`Impossible de générer l'export ${format === 'pdf' ? 'PDF' : 'Word'} du QCM.`);
    } finally {
      setQuizDownloading(null);
    }
  }

  function handleQuizSaved(quizInfo) {
    setTraining((prev) => ({ ...prev, quiz: quizInfo }));
    setIsQuizEditorOpen(false);
  }

  // Range les réalisations "Sans session" en sessions par date de réalisation : une session
  // par date distincte (PATCH new_session_date pour la première réalisation de chaque date,
  // puis session_id pour les suivantes de la même date). Les réalisations créées avant
  // l'existence des sessions restaient orphelines tant qu'on ne les déplaçait pas une à une
  // au crayon — ce bouton les rattache toutes d'un coup.
  async function handleGroupOrphans(orphanRecords) {
    setGroupingOrphans(true);
    setError('');
    try {
      const byDate = new Map();
      for (const record of orphanRecords) {
        byDate.set(record.completed_at, [...(byDate.get(record.completed_at) || []), record]);
      }
      const updatedById = new Map();
      for (const [date, records] of byDate) {
        const { data: first } = await api.patch(`/trainings/${id}/records/${records[0].id}`, { new_session_date: date });
        updatedById.set(first.id, first);
        for (const record of records.slice(1)) {
          const { data } = await api.patch(`/trainings/${id}/records/${record.id}`, { session_id: first.session.id });
          updatedById.set(data.id, data);
        }
      }
      setTraining((prev) => ({ ...prev, records: prev.records.map((r) => updatedById.get(r.id) || r) }));
    } catch (err) {
      setError(err.response?.data?.error || 'Impossible de ranger ces réalisations en sessions.');
      // Recharge pour refléter ce qui a déjà été rattaché avant l'échec.
      loadTraining();
    } finally {
      setGroupingOrphans(false);
    }
  }

  function openRecordModal(preselected) {
    setRecordPreselected(preselected || null);
    setIsRecordModalOpen(true);
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Chargement de la formation">
        <div className="h-9 w-48 animate-pulse rounded-md bg-slate-200" />
        <div className="mt-4 h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="mt-4 h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (notFound || !training) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 py-16 text-center">
        <p className="text-base font-medium text-slate-700">Formation introuvable</p>
        <p className="mt-1 text-sm text-slate-500">Elle a peut-être été supprimée ou déplacée.</p>
        <Link
          to="/trainings"
          className="mt-5 flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Retour aux formations
        </Link>
      </div>
    );
  }

  const sessionLabelOf = (group) => (group.sessionId === null ? 'Sans session' : `Session du ${formatDate(group.sessionDate)}`);

  return (
    <div>
      <nav aria-label="Fil d'Ariane">
        <Link
          to={backLink}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Retour aux formations
        </Link>
      </nav>

      <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
        <h1 className="min-w-0 break-words text-lg font-semibold text-slate-900 sm:text-xl">{training.title}</h1>
        {canManage && (
          <div className="flex shrink-0 items-center gap-1">
            <ShareRecordPanel resourceType="training" resourceId={training.id} compact />
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              aria-label="Modifier la formation"
              className="p-1.5 text-slate-400 hover:text-primary"
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              onClick={handleDeleteTraining}
              aria-label="Supprimer la formation"
              className="p-1.5 text-slate-400 hover:text-red-600"
            >
              <Trash2 size={17} />
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          {training.type && <span className="rounded-full bg-slate-100 px-2 py-0.5">{training.type}</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5">
            {training.frequency_months ? `Recyclage ${training.frequency_months} mois` : 'Ponctuelle'}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5">
            {sessionCount} session{sessionCount > 1 ? 's' : ''} · {training.records.length} réalisation
            {training.records.length > 1 ? 's' : ''}
          </span>
        </div>
        {(training.duration || training.instructor || training.location) && (
          <p className="mt-2 text-xs text-slate-500">
            {[training.duration, training.instructor, training.location].filter(Boolean).join(' · ')}
          </p>
        )}
        {training.description && <p className="mt-2 text-sm leading-6 text-slate-600">{training.description}</p>}
        {training.required_job_titles?.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">Postes concernés : {training.required_job_titles.join(', ')}</p>
        )}
        {training.qualifies_internal_auditor && <AuditorTrainingBadge training={training} />}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => openRecordModal(null)}
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <UserCheck size={16} />
            Enregistrer une réalisation
          </button>
          <button
            type="button"
            onClick={() => setIsAttendanceOpen(true)}
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSignature size={16} />
            Fiche de participation
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setIsQuizEditorOpen(true)}
              className="flex flex-1 items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ClipboardList size={16} />
              {training.quiz ? `QCM (${training.quiz.question_count})` : 'Créer le QCM'}
            </button>
          )}
        </div>
      </div>

      {training.frequency_months ? (
        <div className="mt-4">
          <RenewalTrackingCard
            training={training}
            exemptKeys={exemptKeys}
            today={today}
            soonThreshold={soonThreshold}
            canRecord
            onRecordRenewal={(keys) => openRecordModal(keys)}
          />
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          Formation ponctuelle (pas de fréquence de recyclage) — aucun renouvellement à suivre. Définissez une fréquence via
          "Modifier la formation" pour activer le suivi des renouvellements.
        </p>
      )}

      <section aria-labelledby="sessions-title" className="mt-4">
        <h2 id="sessions-title" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <History size={16} className="text-slate-400" aria-hidden="true" />
          Historique des sessions
        </h2>

        {training.records.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
            Aucune réalisation pour l'instant — enregistrez la première session ci-dessus.
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            {sessionGroups.map((group) => (
              <div key={group.sessionId || 'none'} className="rounded-lg border border-slate-300 bg-slate-50/60 p-2.5 sm:p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-400 pb-2">
                  <p className={`text-xs font-medium ${group.sessionId === null ? 'text-amber-600' : 'text-slate-500'}`}>
                    {sessionLabelOf(group)}
                    {' — '}
                    {group.records.length} réalisation{group.records.length > 1 ? 's' : ''}
                  </p>
                  {canManage && group.sessionId === null && (
                    <button
                      type="button"
                      onClick={() => handleGroupOrphans(group.records)}
                      disabled={groupingOrphans}
                      className="flex items-center gap-1.5 rounded-md border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-60"
                    >
                      {groupingOrphans ? <Loader2 size={12} className="animate-spin" /> : <FolderInput size={12} />}
                      Ranger en sessions (par date)
                    </button>
                  )}
                  {canManage && training.quiz && (
                    <button
                      type="button"
                      onClick={() => setSendQuizTarget({ records: group.records, sessionLabel: sessionLabelOf(group) })}
                      className="flex items-center gap-1.5 rounded-md border border-primary/40 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary-50"
                    >
                      <Send size={12} />
                      Envoyer le QCM
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Personne</th>
                        <th className="px-3 py-2">Réalisation</th>
                        <th className="px-3 py-2">Renouvellement</th>
                        <th className="px-3 py-2">Évaluation / QCM</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {group.records.map((record) => (
                        <tr key={record.id}>
                          <td className="px-3 py-2 text-slate-700">
                            {personName(record)}
                            {record.employee_id && (
                              <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                Sans compte
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{formatDate(record.completed_at)}</td>
                          <td className="px-3 py-2">
                            <RecordRenewalBadge
                              record={record}
                              latestByPerson={latestByPerson}
                              today={today}
                              soonThreshold={soonThreshold}
                            />
                          </td>
                          <td className="px-3 py-2">
                            {record.evaluation_result !== null && (
                              <span
                                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium ${CAPA_EFFECTIVENESS_STYLES[record.evaluation_result]}`}
                              >
                                {CAPA_EFFECTIVENESS_LABELS[record.evaluation_result]}
                              </span>
                            )}
                            {canManage && (
                              <QuizAttemptBadge
                                attempt={latestAttemptByRecord.get(record.id)}
                                attempts={attemptsByRecord.get(record.id) || []}
                              />
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
                              {canManage && (attemptsByRecord.get(record.id) || []).length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setQuizHistoryTarget({ record, sessionLabel: sessionLabelOf(group) })}
                                  className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  <History size={13} />
                                  Essais ({summarizeAttempts(attemptsByRecord.get(record.id)).total})
                                </button>
                              )}
                              {canManage && latestAttemptByRecord.get(record.id)?.completed_at && (
                                <QuizDownloadButtons
                                  attempt={latestAttemptByRecord.get(record.id)}
                                  downloading={quizDownloading}
                                  onDownload={(attempt, format) => handleDownloadQuiz(attempt, record, format)}
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => handleDownloadCertificate(record)}
                                disabled={certificateDownloadingId === record.id}
                                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {certificateDownloadingId === record.id ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Award size={13} />
                                )}
                                Certificat
                              </button>
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRecord(record)}
                                    aria-label="Modifier la réalisation"
                                    className="p-1 text-slate-400 hover:text-primary"
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecord(record)}
                                    aria-label="Supprimer la réalisation"
                                    className="p-1 text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {isRecordModalOpen && (
        <RecordModal
          training={training}
          users={users}
          employees={employees}
          initialSelected={recordPreselected}
          onClose={() => setIsRecordModalOpen(false)}
          onRecorded={handleRecordCreated}
        />
      )}

      {isAttendanceOpen && (
        <AttendanceSheetModal
          training={training}
          users={users}
          employees={employees}
          onClose={() => setIsAttendanceOpen(false)}
        />
      )}

      {isEditOpen && (
        <EditTrainingModal
          training={training}
          users={users}
          employees={employees}
          onClose={() => setIsEditOpen(false)}
          onUpdated={handleTrainingUpdated}
          onSignatureChanged={(hasSignature) => setTraining((prev) => ({ ...prev, has_instructor_signature: hasSignature }))}
        />
      )}

      {editingRecord && (
        <EditRecordModal
          training={training}
          record={editingRecord}
          onClose={() => setEditingRecord(null)}
          onUpdated={handleRecordUpdated}
        />
      )}

      {isQuizEditorOpen && (
        <QuizEditorModal training={training} onClose={() => setIsQuizEditorOpen(false)} onSaved={handleQuizSaved} />
      )}

      {sendQuizTarget && (
        <SendQuizModal
          training={training}
          sessionLabel={sendQuizTarget.sessionLabel}
          records={sendQuizTarget.records}
          employees={employees}
          hasSummary={Boolean(training.summary)}
          onClose={() => setSendQuizTarget(null)}
          onSent={loadQuizAttempts}
        />
      )}

      {quizHistoryTarget && (
        <QuizHistoryModal
          training={training}
          personLabel={personName(quizHistoryTarget.record)}
          sessionLabel={quizHistoryTarget.sessionLabel}
          attempts={attempts.filter((attempt) => attempt.record_id === quizHistoryTarget.record.id)}
          downloading={quizDownloading}
          onDownload={(attempt, format) => handleDownloadQuiz(attempt, quizHistoryTarget.record, format)}
          onClose={() => setQuizHistoryTarget(null)}
        />
      )}
    </div>
  );
}
