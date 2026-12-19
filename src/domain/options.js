// Option labels: English from metadata (OPTION_LABELS_EN), French/Arabic maps below.
import { OPTION_LABELS_EN } from './ids.js'
import { currentLanguage } from './language.js'

const optFr = {
  hazard: { BIO_AWD: "Diarrhée aqueuse aiguë / choléra suspect", BIO_BLOODY_DIARRHOEA: "Diarrhée sanglante / shigellose", BIO_ARI: "Groupe de cas d’infection respiratoire aiguë", BIO_SARI: "Infection respiratoire aiguë sévère (IRAS)", BIO_VHF: "Fièvre hémorragique virale", BIO_AFP: "Paralysie flasque aiguë", BIO_MEASLES: "Rougeole suspecte / éruption fébrile", BIO_MENINGITIS: "Méningite suspecte", BIO_DIPHTHERIA: "Diphtérie suspecte", BIO_DENGUE: "Dengue / arbovirose", BIO_MALARIA: "Hausse du paludisme", BIO_JAUNDICE: "Syndrome d’ictère aigu", BIO_PLAGUE: "Peste suspecte", BIO_RABIES: "Rage / morsure d’animal", BIO_MPOX: "Mpox suspect", BIO_UNEXPLAINED_DEATHS: "Décès inexpliqués / groupe de cas", BIO_ANIMAL_DEATHS: "Mortalités ou avortements animaux inhabituels", BIO_ZOONOSIS: "Zoonose suspecte (p. ex. FVR, grippe aviaire)", BIO_FOODBORNE: "Toxi-infection alimentaire collective", BIO_VECTOR: "Densité vectorielle inhabituelle", BIO_OTHER: "Autre biologique", CHE_SPILL: "Déversement ou rejet chimique", CHE_POISONING: "Groupe d’intoxications", CHE_WATER: "Contamination de l’eau", CHE_AIR: "Pollution de l’air / fumée toxique", CHE_OTHER: "Autre chimique", RAD_EXPOSURE: "Exposition radiologique", RAD_OTHER: "Autre radiologique / nucléaire", NAT_FLOOD: "Inondation / fortes pluies", NAT_DROUGHT: "Sécheresse / insécurité alimentaire", NAT_HEAT: "Chaleur extrême", NAT_EARTHQUAKE: "Séisme", NAT_STORM: "Tempête / cyclone", NAT_OTHER: "Autre naturel", TEC_INDUSTRIAL: "Accident industriel", TEC_TRANSPORT: "Accident de transport / afflux massif de victimes", TEC_FIRE: "Incendie / explosion", TEC_INFRA: "Défaillance d’infrastructure (électricité, eau)", TEC_OTHER: "Autre technologique", SOC_DISPLACEMENT: "Déplacement de population", SOC_CONFLICT: "Conflit / violence", SOC_MASS_GATHERING: "Rassemblement de masse", SOC_OTHER: "Autre sociétal", UNK_UNKNOWN: "Inconnu / en cours d’évaluation" },
  confidentiality: { OPEN: "Ouvert", RESTRICTED: "Restreint", CONFIDENTIAL: "Confidentiel" },
  stage: { RAW: 'Brut', TRIAGE: 'Tri', VERIFICATION: 'Vérification', RISK_ASSESSMENT: 'Évaluation des risques', EARLY_ACTION: 'Action précoce', MONITORING: 'Suivi', CLOSED: 'Fermé', DISCARDED: 'Rejeté', DUPLICATE: 'Doublon' },
  method: { EBS: 'Surveillance à base d’événements', IBS: 'Surveillance à base d’indicateurs', CONNECTOR: 'Connecteur' },
  hazardGroup: { BIOLOGICAL: 'Biologique', CHEMICAL: 'Chimique', RADIONUCLEAR: 'Radiologique / nucléaire', NATURAL: 'Naturel', TECHNOLOGICAL: 'Technologique', SOCIETAL: 'Sociétal', UNKNOWN: 'Inconnu / en évaluation' },
  sector: { HUMAN: 'Santé humaine', ANIMAL: 'Santé animale', ENVIRONMENT: 'Environnement', FOOD: 'Sécurité alimentaire / agriculture', WASH: 'Eau et assainissement', CIVIL_PROTECTION: 'Protection civile', POE: 'Points d’entrée', OTHER: 'Autre' },
  source: { COMMUNITY: 'Communauté (SBC)', HEALTH_FACILITY: 'Formation sanitaire', HOTLINE: 'Ligne d’urgence', MEDIA: 'Médias / réseaux sociaux', EIOS: 'EIOS', PARTNER: 'Partenaire / ONG', LAB: 'Laboratoire', ANIMAL_HEALTH: 'Services vétérinaires', ENVIRONMENT: 'Services de l’environnement', POE: 'Point d’entrée', IBS_SYSTEM: 'Système à base d’indicateurs', OTHER: 'Autre' },
  reliability: { UNKNOWN: 'Inconnue', UNRELIABLE: 'Peu fiable', FAIRLY_RELIABLE: 'Assez fiable', RELIABLE: 'Fiable' },
  priority: { HIGH: 'Haute', MEDIUM: 'Moyenne', LOW: 'Basse' },
  risk: { LOW: 'Faible', MODERATE: 'Modéré', HIGH: 'Élevé', VERY_HIGH: 'Très élevé' },
  confidence: { LOW: 'Faible', MEDIUM: 'Moyenne', HIGH: 'Élevée' },
  triageOutcome: { ADVANCE: 'Passer à la vérification', DUPLICATE: 'Doublon', NOT_RELEVANT: 'Non pertinent', MORE_INFO: 'Informations supplémentaires', DATA_ERROR: 'Erreur de données (IBS)' },
  verifOutcome: { TRUE: 'Vérifié - vrai', FALSE: 'Faux / fausse alerte', INSUFFICIENT: 'Informations insuffisantes' },
  verifMethod: { PHONE: 'Appel téléphonique', FIELD_VISIT: 'Visite de terrain', LAB: 'Laboratoire', OFFICIAL: 'Confirmation officielle', CROSS_SECTOR: 'Confirmation intersectorielle', DATA_CHECK: 'Contrôle des données (IBS)', OTHER: 'Autre' },
  raTool: { QIRA: 'QIRA', BASIC: 'Outil simple à 3 questions', RRA: 'Évaluation rapide des risques', JRA: 'Évaluation conjointe des risques' },
  decision: { EARLY_ACTION: 'Action précoce', MONITOR: 'Suivi', CLOSE: 'Fermer - aucune action' },
  actionStatus: { PLANNED: 'Planifiée', IN_PROGRESS: 'En cours', COMPLETED: 'Terminée', CANCELLED: 'Annulée' },
  actionType: { INVESTIGATION: 'Investigation', SAMPLING: 'Prélèvement', CASE_MGMT: 'Prise en charge', IPC: 'PCI', VACCINATION: 'Vaccination', VECTOR: 'Lutte antivectorielle', WASH: 'EHA', RISK_COMM: 'Communication sur les risques', ANIMAL: 'Contrôle animal', DECON: 'Décontamination', FOOD_RECALL: 'Rappel alimentaire', EVACUATION: 'Évacuation / abri', COORDINATION: 'Coordination', RRT: 'Déploiement EIR', OTHER: 'Autre' },
  discardReason: { NOT_HEALTH: 'Sans intérêt de santé publique', NOT_TRUE: 'Pas un événement réel', DUPLICATE: 'Doublon', OUT_OF_AREA: 'Hors zone', DATA_ERROR: 'Erreur de saisie', OTHER: 'Autre' },
  closeReason: { CONTROLLED: 'Événement maîtrisé', NO_RISK: 'Plus de risque', TRANSFERRED: 'Transféré à la gestion d’événement', FALSE_ALARM: 'Fausse alerte', DUPLICATE: 'Doublon', DATA_ERROR: 'Erreur de données', HISTORICAL: 'Signal historique', RULE_DISABLED: 'Règle de seuil désactivée', ADMIN: 'Fermeture administrative', OTHER: 'Autre' },
  origin: { MANUAL: 'Saisie manuelle', EIOS: 'EIOS (article épinglé)', IBS: 'Règle de seuil (SBI)', CONNECTOR: 'Autre connecteur', IMPORT: 'Import en masse' },
}
const optAr = {
  actionType: { INVESTIGATION: "تحقيق", SAMPLING: "جمع العينات", CASE_MGMT: "إدارة الحالات", IPC: "الوقاية من العدوى ومكافحتها", VACCINATION: "تطعيم", VECTOR: "مكافحة النواقل", WASH: "المياه والصرف الصحي والنظافة", RISK_COMM: "الإبلاغ عن المخاطر", ANIMAL: "مكافحة الحيوانات", DECON: "إزالة التلوث", FOOD_RECALL: "سحب الأغذية", EVACUATION: "إخلاء / إيواء", COORDINATION: "تنسيق", RRT: "نشر فريق الاستجابة السريعة", OTHER: "أخرى" },
  hazard: { BIO_AWD: "إسهال مائي حاد / اشتباه كوليرا", BIO_BLOODY_DIARRHOEA: "إسهال دموي / داء الشيغيلات", BIO_ARI: "تجمع حالات عدوى تنفسية حادة", BIO_SARI: "عدوى تنفسية حادة وخيمة", BIO_VHF: "حمى نزفية فيروسية", BIO_AFP: "شلل رخو حاد", BIO_MEASLES: "اشتباه حصبة / مرض طفحي", BIO_MENINGITIS: "اشتباه التهاب السحايا", BIO_DIPHTHERIA: "اشتباه خناق", BIO_DENGUE: "ضنك / حمى فيروسية منقولة", BIO_MALARIA: "ارتفاع الملاريا", BIO_JAUNDICE: "متلازمة اليرقان الحاد", BIO_PLAGUE: "اشتباه طاعون", BIO_RABIES: "داء الكلب / عضة حيوان", BIO_MPOX: "اشتباه جدري القردة", BIO_UNEXPLAINED_DEATHS: "وفيات غير مفسرة / تجمع حالات", BIO_ANIMAL_DEATHS: "نفوق أو إجهاض حيواني غير معتاد", BIO_ZOONOSIS: "اشتباه مرض حيواني المنشأ (مثل حمى الوادي المتصدع، إنفلونزا الطيور)", BIO_FOODBORNE: "فاشية مرض منقول بالغذاء", BIO_VECTOR: "كثافة نواقل غير معتادة", BIO_OTHER: "بيولوجي آخر", CHE_SPILL: "انسكاب أو تسرب كيميائي", CHE_POISONING: "تجمع حالات تسمم", CHE_WATER: "تلوث المياه", CHE_AIR: "تلوث الهواء / دخان سام", CHE_OTHER: "كيميائي آخر", RAD_EXPOSURE: "تعرض إشعاعي", RAD_OTHER: "إشعاعي / نووي آخر", NAT_FLOOD: "فيضان / أمطار غزيرة", NAT_DROUGHT: "جفاف / انعدام الأمن الغذائي", NAT_HEAT: "حرارة شديدة", NAT_EARTHQUAKE: "زلزال", NAT_STORM: "عاصفة / إعصار", NAT_OTHER: "طبيعي آخر", TEC_INDUSTRIAL: "حادث صناعي", TEC_TRANSPORT: "حادث نقل / إصابات جماعية", TEC_FIRE: "حريق / انفجار", TEC_INFRA: "انهيار بنية تحتية (كهرباء، مياه)", TEC_OTHER: "تكنولوجي آخر", SOC_DISPLACEMENT: "نزوح سكاني", SOC_CONFLICT: "نزاع / عنف", SOC_MASS_GATHERING: "تجمع جماهيري", SOC_OTHER: "مجتمعي آخر", UNK_UNKNOWN: "غير معروف / قيد التقييم" },
  confidentiality: { OPEN: "مفتوح", RESTRICTED: "مقيد", CONFIDENTIAL: "سري" },
  reliability: { UNKNOWN: "غير معروف", UNRELIABLE: "غير موثوق", FAIRLY_RELIABLE: "موثوق نسبيًا", RELIABLE: "موثوق" },
  verifMethod: { PHONE: "هاتف", FIELD_VISIT: "زيارة ميدانية", LAB: "مختبر", OFFICIAL: "مصدر رسمي", CROSS_SECTOR: "قطاع آخر", DATA_CHECK: "تدقيق البيانات", OTHER: "أخرى" },
  raTool: { BASIC: "أداة أساسية", RRA: "تقييم سريع للمخاطر", JRA: "تقييم مشترك للمخاطر" },
  discardReason: { NOT_HEALTH: "لا يتعلق بالصحة", NOT_TRUE: "غير صحيح", DUPLICATE: "مكرر", OUT_OF_AREA: "خارج النطاق", DATA_ERROR: "خطأ في البيانات", OTHER: "أخرى" },
  stage: { RAW: 'خام', TRIAGE: 'الفرز', VERIFICATION: 'التحقق', RISK_ASSESSMENT: 'تقييم المخاطر', EARLY_ACTION: 'إجراء مبكر', MONITORING: 'المتابعة', CLOSED: 'مغلقة', DISCARDED: 'مستبعدة', DUPLICATE: 'مكررة' },
  method: { EBS: 'الترصد القائم على الأحداث', IBS: 'الترصد القائم على المؤشرات', CONNECTOR: 'رابط آلي' },
  hazardGroup: { BIOLOGICAL: 'بيولوجي', CHEMICAL: 'كيميائي', RADIONUCLEAR: 'إشعاعي / نووي', NATURAL: 'طبيعي', TECHNOLOGICAL: 'تقني', SOCIETAL: 'مجتمعي', UNKNOWN: 'غير معروف' },
  sector: { HUMAN: 'صحة الإنسان', ANIMAL: 'صحة الحيوان', ENVIRONMENT: 'البيئة', FOOD: 'سلامة الغذاء / الزراعة', WASH: 'المياه والصرف الصحي', CIVIL_PROTECTION: 'الحماية المدنية', POE: 'نقاط الدخول', OTHER: 'أخرى' },
  source: { COMMUNITY: 'المجتمع', HEALTH_FACILITY: 'مرفق صحي', HOTLINE: 'الخط الساخن', MEDIA: 'الإعلام', EIOS: 'EIOS', PARTNER: 'شريك / منظمة', LAB: 'المختبر', ANIMAL_HEALTH: 'الخدمات البيطرية', ENVIRONMENT: 'خدمات البيئة', POE: 'نقطة دخول', IBS_SYSTEM: 'نظام المؤشرات', OTHER: 'أخرى' },
  priority: { HIGH: 'عالية', MEDIUM: 'متوسطة', LOW: 'منخفضة' },
  risk: { LOW: 'منخفضة', MODERATE: 'متوسطة', HIGH: 'عالية', VERY_HIGH: 'عالية جدًا' },
  confidence: { LOW: 'منخفضة', MEDIUM: 'متوسطة', HIGH: 'عالية' },
  triageOutcome: { ADVANCE: 'الانتقال إلى التحقق', DUPLICATE: 'مكررة', NOT_RELEVANT: 'غير ذات صلة', MORE_INFO: 'تحتاج معلومات', DATA_ERROR: 'خطأ بيانات' },
  verifOutcome: { TRUE: 'مؤكدة', FALSE: 'غير صحيحة', INSUFFICIENT: 'معلومات غير كافية' },
  decision: { EARLY_ACTION: 'إجراء مبكر', MONITOR: 'متابعة', CLOSE: 'إغلاق' },
  actionStatus: { PLANNED: 'مخطط', IN_PROGRESS: 'قيد التنفيذ', COMPLETED: 'مكتمل', CANCELLED: 'ملغى' },
  closeReason: { CONTROLLED: 'تمت السيطرة', NO_RISK: 'لا خطر', TRANSFERRED: 'أحيلت لإدارة الحدث', FALSE_ALARM: 'إنذار كاذب', DUPLICATE: 'مكررة', DATA_ERROR: 'خطأ بيانات', HISTORICAL: 'تاريخية', RULE_DISABLED: 'قاعدة معطلة', ADMIN: 'إغلاق إداري', OTHER: 'أخرى' },
  origin: { MANUAL: 'إدخال يدوي', EIOS: 'EIOS (مقال مثبت)', IBS: 'قاعدة عتبة', CONNECTOR: 'موصل آخر', IMPORT: 'استيراد جماعي' },
}
const OPT = { fr: optFr, ar: optAr }

let customLabels = {}

/** WHO EWAR vocabulary overlays (Signal → Event → Alert gates). */
const WHO_OVERRIDES = {
    en: {
        stage: {
            EARLY_ACTION: 'Alert (response)',
            MONITORING: 'Monitoring (no alert)',
            DISCARDED: 'Discarded',
        },
        decision: {
            EARLY_ACTION: 'Issue alert — intervention required',
            MONITOR: 'Monitor / re-evaluate (no alert)',
            CLOSE: 'Discard / close — no intervention',
        },
        verifOutcome: {
            TRUE: 'Verified — becomes Event',
            FALSE: 'Discard — not verified',
            INSUFFICIENT: 'Insufficient information — stays in verification',
        },
        triageOutcome: {
            NOT_RELEVANT: 'Discard — not relevant',
            MORE_INFO: 'Seek more info / hold',
            ADVANCE: 'Advance to verification (Signal)',
        },
    },
    fr: {
        stage: {
            EARLY_ACTION: 'Alerte (réponse)',
            MONITORING: 'Suivi (pas d’alerte)',
        },
        decision: {
            EARLY_ACTION: 'Émettre une alerte — intervention requise',
            MONITOR: 'Surveiller / réévaluer (pas d’alerte)',
            CLOSE: 'Rejeter / fermer — pas d’intervention',
        },
        verifOutcome: {
            TRUE: 'Vérifié — devient un événement',
            FALSE: 'Rejeter — non vérifié',
            INSUFFICIENT: 'Informations insuffisantes — reste en vérification',
        },
    },
    ar: {
        stage: {
            EARLY_ACTION: 'تنبيه (استجابة)',
            MONITORING: 'متابعة (بدون تنبيه)',
        },
        decision: {
            EARLY_ACTION: 'إصدار تنبيه — يلزم تدخل',
            MONITOR: 'متابعة / إعادة تقييم (بدون تنبيه)',
            CLOSE: 'استبعاد / إغلاق — لا تدخل',
        },
        verifOutcome: {
            TRUE: 'تم التحقق — يصبح حدثًا',
            FALSE: 'استبعاد — غير مؤكد',
            INSUFFICIENT: 'معلومات غير كافية — يبقى قيد التحقق',
        },
    },
}

export function setCustomLabels(map) {
    customLabels = map || {}
}

/** Resolve an option-set code to a display label. */
export function optLabel(set, code, lang) {
    if (!code) {return ''}
    const l = lang || currentLanguage()
    const c = customLabels[set] && customLabels[set][code]
    if (c && (c[l] || c.en)) {return c[l] || c.en}
    const who = WHO_OVERRIDES[l] && WHO_OVERRIDES[l][set] && WHO_OVERRIDES[l][set][code]
    if (who) {return who}
    const whoEn = WHO_OVERRIDES.en[set] && WHO_OVERRIDES.en[set][code]
    if (whoEn && l === 'en') {return whoEn}
    return (OPT[l] && OPT[l][set] && OPT[l][set][code]) || (OPTION_LABELS_EN[set] && OPTION_LABELS_EN[set][code]) || code
}

export { optFr, optAr }
