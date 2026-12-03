import { isDocumentedControlDecision, isOperationalCcp } from './haccpStatus.js';

export const HACCP_DOSSIER_FIELDS = [
  ['product_characteristics', 'Caractéristiques du produit', 'Indiquez les ingrédients et allergènes, l’emballage, la durée de conservation et les conditions de stockage.'],
  ['intended_use', 'Usage prévu', 'Comment le produit est-il préparé et consommé ?'],
  ['consumer_groups', 'Consommateurs concernés', 'Qui va consommer le produit ? Précisez les publics sensibles si nécessaire.'],
  ['prerequisites', 'Programmes prérequis', 'Décrivez les règles déjà appliquées : nettoyage, hygiène du personnel, nuisibles, équipements, fournisseurs et formation.'],
  ['flow_diagram_reference', 'Diagramme du procédé', 'Indiquez le nom et la version du schéma qui présente les étapes de fabrication.'],
  ['flow_diagram_verification', 'Confirmation du diagramme sur site', 'Qui a vérifié sur place que le schéma correspond à la réalité, et quand ?'],
  ['validation_review_notes', 'Validation des mesures de maîtrise', 'Ajoutez les éléments montrant que les contrôles choisis peuvent réduire les risques : essais, études ou règles applicables.'],
  ['verification_review_notes', 'Vérification du système', 'Résumez comment l’équipe vérifie que les règles sont suivies : contrôles, audits ou revue des relevés.'],
  ['no_ccp_justification', 'Conclusion si aucun CCP identifié', 'Si aucun point critique (CCP) n’est retenu, expliquez pourquoi les autres mesures suffisent. Ne créez pas de CCP artificiel.'],
];

export const HACCP_WORKFLOW_STAGES = [
  { id: 'dossier', title: 'Préparer le dossier', description: 'Présentez le produit, les étapes de fabrication et les règles d’hygiène.' },
  { id: 'analysis', title: 'Identifier les risques', description: 'Repérez ce qui pourrait poser problème à chaque étape et indiquez comment le maîtriser.' },
  { id: 'ccps', title: 'Définir les contrôles', description: 'Pour les points critiques (CCP), précisez quoi contrôler et faites valider les consignes.' },
  { id: 'surveillance', title: 'Suivre les contrôles', description: 'Notez les résultats des contrôles et réagissez en cas de problème.' },
];

export const HACCP_METHOD_PRINCIPLES = [
  { number: 1, title: 'Procéder à une analyse des risques à tous les stades de la production alimentaire', steps: [1, 2, 3, 4, 5, 6] },
  { number: 2, title: 'Déterminer les points critiques pour la maîtrise (CCP)', steps: [7] },
  { number: 3, title: 'Fixer le ou les seuils critiques', steps: [8] },
  { number: 4, title: 'Mettre en place un système de surveillance permettant de maîtriser les CCP', steps: [9] },
  { number: 5, title: 'Déterminer les mesures correctives à prendre lorsque la surveillance révèle qu’un CCP donné n’est pas maîtrisé', steps: [10] },
  { number: 6, title: 'Appliquer des procédures de vérification afin de confirmer que le système HACCP fonctionne efficacement', steps: [11] },
  { number: 7, title: 'Constituer un dossier dans lequel figureront toutes les procédures et tous les relevés concernant ces principes et leur mise en application', steps: [12] },
];

export const HACCP_METHOD_STEPS = [
  { number: 1, principle: 1, title: 'Constituer l’équipe HACCP' },
  { number: 2, principle: 1, title: 'Rassembler les données relatives au produit' },
  { number: 3, principle: 1, title: 'Identifier l’utilisation attendue' },
  { number: 4, principle: 1, title: 'Construire un diagramme de fabrication' },
  { number: 5, principle: 1, title: 'Confirmer le diagramme de fabrication' },
  { number: 6, principle: 1, title: 'Lister les dangers et les mesures préventives' },
  { number: 7, principle: 2, title: 'Déterminer le CCP' },
  { number: 8, principle: 3, title: 'Établir les limites critiques aux CCP' },
  { number: 9, principle: 4, title: 'Établir le système de surveillance des CCP' },
  { number: 10, principle: 5, title: 'Établir un plan d’actions correctives' },
  { number: 11, principle: 6, title: 'Vérifier' },
  { number: 12, principle: 7, title: 'Documenter' },
];

export const HACCP_METHOD_STATUS_LABELS = {
  not_started: 'Non commencée',
  in_progress: 'En cours',
  completed: 'Terminée',
  validated: 'Validée',
};

const hasText = (value) => typeof value === 'string' && Boolean(value.trim());

export function hasHaccpTeam(plan) {
  return hasText(plan.team) || (Array.isArray(plan.team_members) && plan.team_members.some((member) =>
    hasText(member.name) && hasText(member.role) && hasText(member.competencies) && member.is_responsible
  ));
}

export function hasProductCharacteristics(plan) {
  return hasText(plan.product_characteristics) || [
    'product_composition',
    'product_packaging',
    'product_shelf_life',
    'product_storage_conditions',
  ].every((field) => hasText(plan[field]));
}

export function hasFlowDiagramConfirmation(plan) {
  return hasText(plan.flow_diagram_verification) || (
    hasText(plan.flow_diagram_confirmed_at) &&
    hasText(plan.flow_diagram_confirmation_participants) &&
    hasText(plan.flow_diagram_deviations)
  );
}

function isDossierFieldComplete(plan, field) {
  if (field === 'product_characteristics') return hasProductCharacteristics(plan);
  if (field === 'flow_diagram_verification') return hasFlowDiagramConfirmation(plan);
  return hasText(plan[field]);
}

export function getHaccpWorkflow(plan) {
  const hazards = plan.steps.flatMap((step) => step.hazards);
  const ccps = hazards.flatMap((hazard) => hazard.ccp ? [hazard.ccp] : []);
  const operationalCcps = ccps.filter(isOperationalCcp);
  const pendingCcps = ccps.length - operationalCcps.length;
  const dossierFields = HACCP_DOSSIER_FIELDS.slice(0, -1);
  const dossierCompleted = dossierFields.filter(([field]) => isDossierFieldComplete(plan, field)).length;
  const undecided = hazards.filter((hazard) => !isDocumentedControlDecision(hazard)).length;

  let next;
  if (plan.status === 'archived') {
    next = { stage: 'dossier', label: 'Consulter le dossier', message: 'Ce plan est archivé. Vous pouvez consulter les informations et les relevés conservés.' };
  } else if (!hasText(plan.product_description) || !hasText(plan.scope) || !hasHaccpTeam(plan) || dossierFields.slice(0, 6).some(([field]) => !isDossierFieldComplete(plan, field))) {
    next = { stage: 'dossier', label: 'Compléter le dossier', message: 'Commencez par décrire le produit, les étapes de fabrication et les règles d’hygiène.' };
  } else if (!plan.steps.length || plan.steps.some((step) => !step.hazards.length) || undecided || hazards.some((hazard) => hazard.control_type === 'process_change')) {
    next = { stage: 'analysis', label: 'Identifier les risques', message: 'Repérez les risques à chaque étape et indiquez comment les maîtriser. Si le procédé doit changer, faites-le avant de continuer.' };
  } else if (pendingCcps || hazards.some((hazard) => hazard.control_type === 'ccp' && !hazard.ccp) || ccps.some((ccp) => ccp.status === 'legacy')) {
    next = { stage: 'ccps', label: 'Définir les contrôles', message: 'Complétez les consignes des points critiques (CCP) et faites-les approuver avant de les suivre.' };
  } else if (dossierCompleted < dossierFields.length || (!ccps.length && !hasText(plan.no_ccp_justification))) {
    next = { stage: 'dossier', label: 'Finaliser le dossier', message: 'Ajoutez les preuves de validation et de vérification. Si aucun point critique (CCP) n’est nécessaire, expliquez pourquoi.' };
  } else if (plan.status !== 'active') {
    next = { stage: 'dossier', label: 'Revoir le dossier', message: 'Relisez le dossier avec l’équipe. Un responsable pourra ensuite activer le plan.' };
  } else if (!ccps.length) {
    next = { stage: 'dossier', label: 'Consulter le dossier', message: 'Aucun point critique (CCP) n’a été retenu. Appliquez les mesures prévues et vérifiez régulièrement le plan.' };
  } else {
    next = { stage: 'surveillance', label: 'Suivre les contrôles', message: 'Les points critiques (CCP) prêts à surveiller apparaissent dans le suivi quotidien.' };
  }

  return { hazards: hazards.length, ccps: ccps.length, operationalCcps: operationalCcps.length, pendingCcps, undecided, dossierCompleted, dossierTotal: dossierFields.length, next };
}
