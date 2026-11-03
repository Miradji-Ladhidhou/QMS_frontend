export const TRAINING_STATUS_LABELS = {
  up_to_date: 'À jour',
  due_soon: 'À renouveler bientôt',
  expired: 'Expiré',
  never_done: 'Jamais fait',
  // Poste non concerné par cette formation (required_job_titles) — distinct de "Jamais fait",
  // qui doit rester réservé à un vrai manque pour un poste qui en a besoin.
  not_applicable: 'Non concerné',
};

export const TRAINING_STATUS_STYLES = {
  up_to_date: 'bg-emerald-100 text-emerald-700',
  due_soon: 'bg-amber-100 text-amber-700',
  expired: 'bg-red-100 text-red-700',
  never_done: 'bg-slate-100 text-slate-500',
  not_applicable: 'bg-slate-50 text-slate-300',
};

// Même fenêtre que le backend (routes/trainings.js#RENEWAL_WINDOW_DAYS) : une échéance sous 60
// jours est "à renouveler bientôt" partout, jamais un seuil différent selon la page.
export const RENEWAL_WINDOW_DAYS = 60;

// Clé stable de la personne d'une réalisation : un compte (user_id) ou un salarié sans compte
// (employee_id), jamais les deux — même convention que routes/trainings.js#personKey.
export function recordPersonKey(record) {
  return record.user_id ? `u:${record.user_id}` : `e:${record.employee_id}`;
}

// Dernière réalisation par personne : c'est elle (et elle seule) qui porte le statut de
// renouvellement. Une réalisation plus ancienne de la même personne est "remplacée" par le
// renouvellement — elle reste dans l'historique des sessions mais ne doit plus jamais compter
// comme "en retard" (même logique que la matrice des compétences, le dashboard et le planning
// côté serveur, qui ne regardaient déjà que la plus récente).
export function latestRecordsByPerson(records) {
  const latest = new Map();
  for (const record of records) {
    const key = recordPersonKey(record);
    const existing = latest.get(key);
    if (!existing || record.completed_at > existing.completed_at) {
      latest.set(key, record);
    }
  }
  return latest;
}

// Une réalisation est "remplacée" si la même personne en a une plus récente pour cette
// formation (renouvellement déjà effectué).
export function isRecordSuperseded(record, latestByPerson) {
  return latestRecordOf(latestByPerson, record)?.id !== record.id;
}

function latestRecordOf(latestByPerson, record) {
  return latestByPerson.get(recordPersonKey(record));
}

// Statut de renouvellement d'une réalisation COURANTE (la plus récente de la personne) :
// up_to_date / due_soon / expired. null si la formation est ponctuelle (pas de next_due_date).
export function renewalStatus(record, today, soonThreshold) {
  if (!record.next_due_date) return null;
  if (record.next_due_date < today) return 'expired';
  if (soonThreshold && record.next_due_date <= soonThreshold) return 'due_soon';
  return 'up_to_date';
}

// Nombre de personnes réellement en retard de recyclage pour une formation : seules comptent
// la dernière réalisation de chaque personne (les anciennes sessions sont renouvelées, pas en
// retard) et les personnes non exclues du suivi (training_exempt).
export function countOverduePeople(records, today, exemptKeys = new Set()) {
  let count = 0;
  for (const [key, record] of latestRecordsByPerson(records)) {
    if (exemptKeys.has(key)) continue;
    if (record.next_due_date && record.next_due_date < today) count += 1;
  }
  return count;
}

export function isoDateInDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}
