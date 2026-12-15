import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  X,
  Save,
  Trash2,
  Check,
  FileText,
  ArrowRight,
  Edit2,
  Filter,
  CheckCircle2,
  Building2,
  BookOpen,
  Award,
  ShieldCheck,
  Hash,
  Users,
  ChevronDown,
  ChevronUp,
  Layers
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { DecimalPercentageField } from './NafesScreen';
import { PerformanceTierBadge } from './PerformanceTierBadge';
import { toEnglishDigits } from '../lib/arabicUtils';
import {
  DEFAULT_TRACKS,
  DEFAULT_ADMIN_SECTIONS,
  DEFAULT_UNIFIED_STAGES,
  filterStagesBySection,
  loadCustomOptions,
  saveCustomOptions,
  fetchCustomOptionsFromFirestore
} from '../lib/customOptions';
import {
  getYearScopedStorageKey,
  db,
  sanitizeForFirestore
} from '../lib/api';
import { doc, getDoc, setDoc } from 'firebase/firestore';

interface ExternalEvaluationScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export type ExternalEvalModeType = 'عام';

export type DomainKey =
  | 'schoolAdmin'
  | 'teachingLearning'
  | 'learningOutcomes'
  | 'schoolEnvironment';

export interface ExternalEvalRecord {
  id: string;
  complexName: string;
  academicYear: string;
  evaluationCycle: string; // دورة التقويم (دورة أولى، دورة ثانية، دورة ثالثة، ...، زيارة خارجية)
  evaluationYear: string; // عام التقييم (مثلاً 2025، 2026)
  enteredInAcademicYear?: string;
  track: string;
  section: string;
  stage: string;
  mode: ExternalEvalModeType;
  // المدخلات الأساسية بعد OK
  ministryCode: string;
  totalStudents: string;
  overallSchoolPerformance: string;
  // المجالات الأربعة الرئيسية
  schoolAdminPercentage: string;
  teachingLearningPercentage: string;
  learningOutcomesPercentage: string;
  schoolEnvironmentPercentage: string;
  // تفصيلي: الإدارة المدرسية
  planningPercentage?: string;
  leadershipPercentage?: string;
  communityPercentage?: string;
  institutionalDevPercentage?: string;
  // تفصيلي: التعليم والتعلم
  buildingLearningExpPercentage?: string;
  learningAssessmentPercentage?: string;
  // تفصيلي: نواتج التعلم
  educationalAchievementPercentage?: string;
  personalHealthSocialPercentage?: string;
  // تفصيلي: البيئة المدرسية
  schoolBuildingPercentage?: string;
  safetySecurityPercentage?: string;
  // حقول توافق للسجلات القديمة
  mainElement?: string;
  generalRatingPercentage?: string;
  developmentPercentage?: string;
  createdAt: string;
}

const DEFAULT_EVALUATION_CYCLES = [
  'دورة أولى',
  'دورة ثانية',
  'دورة ثالثة',
  'دورة رابعة',
  'زيارة خارجية'
];

const DEFAULT_EVALUATION_YEARS = [
  '2022',
  '2023',
  '2024',
  '2025',
  '2026',
  '2027',
  '2028',
  '2029',
  '2030'
];

const KNOWN_ACADEMIC_YEARS = [
  '2024/2025',
  '2025/2026',
  '2026/2027',
  '2027/2028',
  '2028/2029',
  '2029/2030'
];

const extractStartYear = (yr?: string): string => {
  const clean = toEnglishDigits((yr || '').trim());
  const match = clean.match(/\d{4}/);
  return match ? match[0] : '2026';
};

const yearToAcademicYear = (ey: string): string => {
  const clean = toEnglishDigits((ey || '').trim());
  if (/^\d{4}\/\d{4}$/.test(clean)) return clean;
  const match = clean.match(/^\d{4}$/);
  if (match) {
    const start = parseInt(match[0], 10);
    return `${start}/${start + 1}`;
  }
  return clean;
};

const buildDecimalPercentageOptions = (): string[] => {
  const list: string[] = [];
  for (let i = 100; i >= 0; i--) {
    list.push(`${i}%`);
    if (i > 0) {
      list.push(`${i - 1}.75%`);
      list.push(`${i - 1}.50%`);
      list.push(`${i - 1}.25%`);
    }
  }
  return list;
};

const DEFAULT_PERCENTAGE_OPTIONS = buildDecimalPercentageOptions();

interface DomainConfig {
  key: DomainKey;
  title: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  activeBorder: string;
  icon: React.ReactNode;
  subItems: { key: keyof ExternalEvalRecord; label: string }[];
}

const DOMAIN_CONFIGS: DomainConfig[] = [
  {
    key: 'schoolAdmin',
    title: 'إدارة مدرسية',
    accentBg: 'bg-blue-50/70',
    accentBorder: 'border-blue-200',
    accentText: 'text-blue-800',
    activeBorder: 'ring-2 ring-blue-500 border-blue-500 bg-blue-50/90',
    icon: <Building2 size={17} className="text-blue-600 shrink-0" />,
    subItems: [
      { key: 'planningPercentage', label: 'التخطيط' },
      { key: 'leadershipPercentage', label: 'قيادة العملية التعليمية' },
      { key: 'communityPercentage', label: 'المجتمع المدرسي' },
      { key: 'institutionalDevPercentage', label: 'التطوير المؤسسي' }
    ]
  },
  {
    key: 'teachingLearning',
    title: 'تعليم وتعلم',
    accentBg: 'bg-indigo-50/70',
    accentBorder: 'border-indigo-200',
    accentText: 'text-indigo-800',
    activeBorder: 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/90',
    icon: <BookOpen size={17} className="text-indigo-600 shrink-0" />,
    subItems: [
      { key: 'buildingLearningExpPercentage', label: 'بناء خبرات التعلم' },
      { key: 'learningAssessmentPercentage', label: 'تقويم التعلم' }
    ]
  },
  {
    key: 'learningOutcomes',
    title: 'نواتج التعلم',
    accentBg: 'bg-emerald-50/70',
    accentBorder: 'border-emerald-200',
    accentText: 'text-emerald-800',
    activeBorder: 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/90',
    icon: <Award size={17} className="text-emerald-600 shrink-0" />,
    subItems: [
      { key: 'educationalAchievementPercentage', label: 'التحصيل التعليمي' },
      {
        key: 'personalHealthSocialPercentage',
        label: 'التطور الشخصي والصحي والاجتماعي'
      }
    ]
  },
  {
    key: 'schoolEnvironment',
    title: 'بيئة مدرسية',
    accentBg: 'bg-amber-50/70',
    accentBorder: 'border-amber-200',
    accentText: 'text-amber-800',
    activeBorder: 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/90',
    icon: <ShieldCheck size={17} className="text-amber-600 shrink-0" />,
    subItems: [
      { key: 'schoolBuildingPercentage', label: 'المبنى المدرسي' },
      { key: 'safetySecurityPercentage', label: 'الأمن والسلامة' }
    ]
  }
];

export const ExternalEvaluationScreen: React.FC<ExternalEvaluationScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_ADMIN_SECTIONS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_stages_v2', DEFAULT_UNIFIED_STAGES)
  );
  const [cycleOptions, setCycleOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_ext_eval_cycles_v1', DEFAULT_EVALUATION_CYCLES)
  );
  const [evalYearOptions, setEvalYearOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_ext_eval_years_v1', DEFAULT_EVALUATION_YEARS)
  );
  const [percentageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_decimal_percentages_v1', DEFAULT_PERCENTAGE_OPTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(
      setSectionOptions
    );
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(
      setStageOptions
    );
    fetchCustomOptionsFromFirestore('custom_ext_eval_cycles_v1', DEFAULT_EVALUATION_CYCLES).then(
      setCycleOptions
    );
    fetchCustomOptionsFromFirestore('custom_ext_eval_years_v1', DEFAULT_EVALUATION_YEARS).then(
      setEvalYearOptions
    );
  }, []);

  // الاختيارات العليا قبل الضغط على OK
  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : sectionOptions[0] || 'بنين'
  );

  const visibleStageOptions = useMemo(
    () => filterStagesBySection(stageOptions, section),
    [stageOptions, section]
  );

  const [stage, setStage] = useState<string>(() =>
    visibleStageOptions.includes('ابتدائي')
      ? 'ابتدائي'
      : visibleStageOptions[0] || 'ابتدائي'
  );

  useEffect(() => {
    if (visibleStageOptions.length > 0 && !visibleStageOptions.includes(stage)) {
      setStage(
        visibleStageOptions.includes('ابتدائي') ? 'ابتدائي' : visibleStageOptions[0]
      );
    }
  }, [visibleStageOptions, stage]);

  const activeTopBarEvalYear = useMemo(() => extractStartYear(academicYear), [academicYear]);
  const [evaluationCycle, setEvaluationCycle] = useState<string>(
    () => cycleOptions[0] || 'دورة أولى'
  );
  const [evaluationYear, setEvaluationYear] = useState<string>(() => activeTopBarEvalYear);

  // نوع التقويم: عام فقط
  const [mode] = useState<ExternalEvalModeType>('عام');

  const [isConfirmed, setIsConfirmed] = useState<boolean>(false);

  // الحقول الأساسية بعد الضغط على OK
  const [ministryCode, setMinistryCode] = useState<string>('');
  const [totalStudents, setTotalStudents] = useState<string>('');
  const [overallSchoolPerformance, setOverallSchoolPerformance] = useState<string>('');

  // المجالات الأربعة الرئيسية (بجانب بعض)
  const [schoolAdminPercentage, setSchoolAdminPercentage] = useState<string>('');
  const [teachingLearningPercentage, setTeachingLearningPercentage] = useState<string>('');
  const [learningOutcomesPercentage, setLearningOutcomesPercentage] = useState<string>('');
  const [schoolEnvironmentPercentage, setSchoolEnvironmentPercentage] = useState<string>('');

  // الحقول التفصيلية لكل مجال
  const [subPercentages, setSubPercentages] = useState<Record<string, string>>({
    planningPercentage: '',
    leadershipPercentage: '',
    communityPercentage: '',
    institutionalDevPercentage: '',
    buildingLearningExpPercentage: '',
    learningAssessmentPercentage: '',
    educationalAchievementPercentage: '',
    personalHealthSocialPercentage: '',
    schoolBuildingPercentage: '',
    safetySecurityPercentage: ''
  });

  // القسم التفصيلي المفتوح حالياً (فتح أحدها يُغلق الآخر تلقائياً)
  const [activeDetailDomain, setActiveDetailDomain] = useState<DomainKey | null>(null);

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  // شاشة السجلات والفلاتر
  const [showRecordsView, setShowRecordsView] = useState<boolean>(false);
  const [filterEvalYear, setFilterEvalYear] = useState<string>(() => activeTopBarEvalYear);
  const [filterCycle, setFilterCycle] = useState<string>('الكل');
  const [filterSection, setFilterSection] = useState<string>('الكل');
  const [filterStage, setFilterStage] = useState<string>('الكل');

  useEffect(() => {
    if (!editingRecordId) {
      setEvaluationYear(activeTopBarEvalYear);
    }
    setFilterEvalYear(activeTopBarEvalYear);
  }, [activeTopBarEvalYear]);

  const [managingField, setManagingField] = useState<
    'track' | 'section' | 'stage' | 'cycle' | 'evalYear' | null
  >(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // تخزين موحد على مستوى المجمع + تزامن Firestore
  const complexStorageKey = useMemo(
    () => `external_eval_records_all_v2_${complexName}`,
    [complexName]
  );

  const firestoreDocId = useMemo(
    () => `ext_eval_${(complexName || 'default').trim().replace(/[\/\s]+/g, '_')}`,
    [complexName]
  );

  const normalizeRecord = (raw: any, fallbackAcademicYear?: string): ExternalEvalRecord => {
    const inferredYear = extractStartYear(
      raw.evaluationYear || raw.academicYear || fallbackAcademicYear || academicYear
    );
    return {
      ...raw,
      evaluationCycle: raw.evaluationCycle || 'دورة أولى',
      evaluationYear: inferredYear,
      academicYear: raw.academicYear || yearToAcademicYear(inferredYear),
      mode: 'عام',
      ministryCode: raw.ministryCode || '',
      totalStudents: raw.totalStudents || '',
      overallSchoolPerformance:
        raw.overallSchoolPerformance || raw.generalRatingPercentage || '',
      schoolAdminPercentage:
        raw.schoolAdminPercentage ||
        (raw.mainElement === 'إدارة مدرسية' ? raw.generalRatingPercentage || '' : ''),
      teachingLearningPercentage:
        raw.teachingLearningPercentage ||
        (raw.mainElement === 'تعليم وتعلم' ? raw.generalRatingPercentage || '' : ''),
      learningOutcomesPercentage:
        raw.learningOutcomesPercentage ||
        (raw.mainElement === 'نواتج تعلم' || raw.mainElement === 'نواتج التعلم'
          ? raw.generalRatingPercentage || ''
          : ''),
      schoolEnvironmentPercentage:
        raw.schoolEnvironmentPercentage ||
        (raw.mainElement === 'بيئة مدرسية' ? raw.generalRatingPercentage || '' : ''),
      institutionalDevPercentage:
        raw.institutionalDevPercentage || raw.developmentPercentage || ''
    };
  };

  const loadAllComplexRecords = (): ExternalEvalRecord[] => {
    const map = new Map<string, ExternalEvalRecord>();
    const addItems = (items: any[], fallbackYr?: string) => {
      if (!Array.isArray(items)) return;
      items.forEach((raw) => {
        if (!raw || !raw.id) return;
        const normalized = normalizeRecord(raw, fallbackYr);
        if (!map.has(normalized.id)) {
          map.set(normalized.id, normalized);
        }
      });
    };

    try {
      const rawAll = localStorage.getItem(complexStorageKey);
      if (rawAll) addItems(JSON.parse(rawAll));
    } catch {}

    // ترحيل السجلات القديمة المحفوظة بمفاتيح الأعوام السابقة
    const candidateYears = Array.from(new Set([...KNOWN_ACADEMIC_YEARS, academicYear]));
    candidateYears.forEach((yr) => {
      try {
        const legacyKey = getYearScopedStorageKey(
          `external_eval_records_v1_${complexName}`,
          yr
        );
        const rawLegacy = localStorage.getItem(legacyKey);
        if (rawLegacy) addItems(JSON.parse(rawLegacy), yr);
      } catch {}
    });

    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  const [allComplexRecords, setAllComplexRecords] = useState<ExternalEvalRecord[]>(() =>
    loadAllComplexRecords()
  );

  useEffect(() => {
    const localList = loadAllComplexRecords();
    setAllComplexRecords(localList);

    let cancelled = false;
    getDoc(doc(db, 'external_eval_records', firestoreDocId))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const remoteRecords = snap.data()?.records;
        if (!Array.isArray(remoteRecords)) return;
        const map = new Map<string, ExternalEvalRecord>();
        localList.forEach((r) => map.set(r.id, r));
        remoteRecords.forEach((r: any) => {
          if (r && r.id) {
            map.set(r.id, normalizeRecord(r));
          }
        });
        const merged = Array.from(map.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
        setAllComplexRecords(merged);
        try {
          localStorage.setItem(complexStorageKey, JSON.stringify(merged));
        } catch {}
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [complexStorageKey, firestoreDocId]);

  const persistAllRecords = (nextList: ExternalEvalRecord[]) => {
    setAllComplexRecords(nextList);
    try {
      localStorage.setItem(complexStorageKey, JSON.stringify(nextList));
    } catch {}
    setDoc(
      doc(db, 'external_eval_records', firestoreDocId),
      sanitizeForFirestore({
        complexName,
        records: nextList,
        updatedAt: new Date().toISOString()
      }),
      { merge: true }
    ).catch(() => {});
  };

  // السجلات المرتبطة بعام التقييم المختار حالياً
  const savedRecords = useMemo(() => {
    const targetYear = extractStartYear(evaluationYear);
    return allComplexRecords.filter(
      (r) => extractStartYear(r.evaluationYear || r.academicYear) === targetYear
    );
  }, [allComplexRecords, evaluationYear]);

  const topBarYearRecordsCount = useMemo(() => {
    return allComplexRecords.filter(
      (r) => extractStartYear(r.evaluationYear || r.academicYear) === activeTopBarEvalYear
    ).length;
  }, [allComplexRecords, activeTopBarEvalYear]);

  const handleConfirmOk = () => {
    setIsConfirmed(true);
  };

  const resetDetailInputs = () => {
    setMinistryCode('');
    setTotalStudents('');
    setOverallSchoolPerformance('');
    setSchoolAdminPercentage('');
    setTeachingLearningPercentage('');
    setLearningOutcomesPercentage('');
    setSchoolEnvironmentPercentage('');
    setSubPercentages({
      planningPercentage: '',
      leadershipPercentage: '',
      communityPercentage: '',
      institutionalDevPercentage: '',
      buildingLearningExpPercentage: '',
      learningAssessmentPercentage: '',
      educationalAchievementPercentage: '',
      personalHealthSocialPercentage: '',
      schoolBuildingPercentage: '',
      safetySecurityPercentage: ''
    });
    setActiveDetailDomain(null);
  };

  const handleSaveRecord = () => {
    const normalizedEvalYear = extractStartYear(evaluationYear);
    const mappedAcademicYear = yearToAcademicYear(normalizedEvalYear);

    const newRecord: ExternalEvalRecord = {
      id: editingRecordId || `ext_eval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear: mappedAcademicYear,
      evaluationCycle,
      evaluationYear: normalizedEvalYear,
      enteredInAcademicYear: academicYear,
      track,
      section,
      stage,
      mode: 'عام',
      ministryCode: toEnglishDigits(ministryCode.trim()),
      totalStudents: toEnglishDigits(totalStudents.trim()),
      overallSchoolPerformance: overallSchoolPerformance.trim(),
      schoolAdminPercentage: schoolAdminPercentage.trim(),
      teachingLearningPercentage: teachingLearningPercentage.trim(),
      learningOutcomesPercentage: learningOutcomesPercentage.trim(),
      schoolEnvironmentPercentage: schoolEnvironmentPercentage.trim(),
      planningPercentage: (subPercentages.planningPercentage || '').trim(),
      leadershipPercentage: (subPercentages.leadershipPercentage || '').trim(),
      communityPercentage: (subPercentages.communityPercentage || '').trim(),
      institutionalDevPercentage: (subPercentages.institutionalDevPercentage || '').trim(),
      buildingLearningExpPercentage: (subPercentages.buildingLearningExpPercentage || '').trim(),
      learningAssessmentPercentage: (subPercentages.learningAssessmentPercentage || '').trim(),
      educationalAchievementPercentage: (
        subPercentages.educationalAchievementPercentage || ''
      ).trim(),
      personalHealthSocialPercentage: (subPercentages.personalHealthSocialPercentage || '').trim(),
      schoolBuildingPercentage: (subPercentages.schoolBuildingPercentage || '').trim(),
      safetySecurityPercentage: (subPercentages.safetySecurityPercentage || '').trim(),
      createdAt: new Date().toISOString()
    };

    let nextList: ExternalEvalRecord[];
    if (editingRecordId) {
      nextList = allComplexRecords.map((r) => (r.id === editingRecordId ? newRecord : r));
      showToast(`تم تحديث سجل التقويم الخارجي (${evaluationCycle} - ${normalizedEvalYear}) بنجاح`);
    } else {
      nextList = [newRecord, ...allComplexRecords];
      showToast(`تم حفظ سجل التقويم الخارجي (${evaluationCycle} - ${normalizedEvalYear}) بنجاح`);
    }

    persistAllRecords(nextList);
    setEditingRecordId(null);
    resetDetailInputs();
  };

  const handleEditRecord = (rec: ExternalEvalRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setEvaluationCycle(rec.evaluationCycle || cycleOptions[0] || 'دورة أولى');
    setEvaluationYear(extractStartYear(rec.evaluationYear || rec.academicYear));
    setMinistryCode(rec.ministryCode || '');
    setTotalStudents(rec.totalStudents || '');
    setOverallSchoolPerformance(rec.overallSchoolPerformance || '');
    setSchoolAdminPercentage(rec.schoolAdminPercentage || '');
    setTeachingLearningPercentage(rec.teachingLearningPercentage || '');
    setLearningOutcomesPercentage(rec.learningOutcomesPercentage || '');
    setSchoolEnvironmentPercentage(rec.schoolEnvironmentPercentage || '');
    setSubPercentages({
      planningPercentage: rec.planningPercentage || '',
      leadershipPercentage: rec.leadershipPercentage || '',
      communityPercentage: rec.communityPercentage || '',
      institutionalDevPercentage: rec.institutionalDevPercentage || rec.developmentPercentage || '',
      buildingLearningExpPercentage: rec.buildingLearningExpPercentage || '',
      learningAssessmentPercentage: rec.learningAssessmentPercentage || '',
      educationalAchievementPercentage: rec.educationalAchievementPercentage || '',
      personalHealthSocialPercentage: rec.personalHealthSocialPercentage || '',
      schoolBuildingPercentage: rec.schoolBuildingPercentage || '',
      safetySecurityPercentage: rec.safetySecurityPercentage || ''
    });
    setActiveDetailDomain(null);
    setEditingRecordId(rec.id);
    setIsConfirmed(true);
    setShowRecordsView(false);
  };

  const handleDeleteRecord = (id: string) => {
    const nextList = allComplexRecords.filter((r) => r.id !== id);
    persistAllRecords(nextList);
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    showToast('تم حذف سجل التقويم الخارجي');
  };

  const getDomainValue = (key: DomainKey): string => {
    switch (key) {
      case 'schoolAdmin':
        return schoolAdminPercentage;
      case 'teachingLearning':
        return teachingLearningPercentage;
      case 'learningOutcomes':
        return learningOutcomesPercentage;
      case 'schoolEnvironment':
        return schoolEnvironmentPercentage;
    }
  };

  const setDomainValue = (key: DomainKey, val: string) => {
    switch (key) {
      case 'schoolAdmin':
        setSchoolAdminPercentage(val);
        break;
      case 'teachingLearning':
        setTeachingLearningPercentage(val);
        break;
      case 'learningOutcomes':
        setLearningOutcomesPercentage(val);
        break;
      case 'schoolEnvironment':
        setSchoolEnvironmentPercentage(val);
        break;
    }
  };

  const activeDomainConfig = useMemo(
    () => DOMAIN_CONFIGS.find((d) => d.key === activeDetailDomain) || null,
    [activeDetailDomain]
  );

  const filteredRecords = useMemo(() => {
    return allComplexRecords.filter((r) => {
      if (
        filterEvalYear !== 'الكل' &&
        extractStartYear(r.evaluationYear || r.academicYear) !== extractStartYear(filterEvalYear)
      ) {
        return false;
      }
      if (filterCycle !== 'الكل' && (r.evaluationCycle || 'دورة أولى') !== filterCycle) {
        return false;
      }
      if (filterSection !== 'الكل' && r.section !== filterSection) return false;
      if (filterStage !== 'الكل' && r.stage !== filterStage) return false;
      return true;
    });
  }, [allComplexRecords, filterEvalYear, filterCycle, filterSection, filterStage]);

  const renderRecordDetails = (rec: ExternalEvalRecord) => {
    const mainDomains = [
      { label: 'إدارة مدرسية', value: rec.schoolAdminPercentage, cls: 'bg-blue-50 text-blue-900 border-blue-200' },
      { label: 'تعليم وتعلم', value: rec.teachingLearningPercentage, cls: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
      { label: 'نواتج التعلم', value: rec.learningOutcomesPercentage, cls: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
      { label: 'بيئة مدرسية', value: rec.schoolEnvironmentPercentage, cls: 'bg-amber-50 text-amber-900 border-amber-200' }
    ].filter((item) => item.value);

    const detailedItems = [
      { label: 'التخطيط', value: rec.planningPercentage },
      { label: 'قيادة العملية التعليمية', value: rec.leadershipPercentage },
      { label: 'المجتمع المدرسي', value: rec.communityPercentage },
      { label: 'التطوير المؤسسي', value: rec.institutionalDevPercentage || rec.developmentPercentage },
      { label: 'بناء خبرات التعلم', value: rec.buildingLearningExpPercentage },
      { label: 'تقويم التعلم', value: rec.learningAssessmentPercentage },
      { label: 'التحصيل التعليمي', value: rec.educationalAchievementPercentage },
      { label: 'التطور الشخصي والصحي والاجتماعي', value: rec.personalHealthSocialPercentage },
      { label: 'المبنى المدرسي', value: rec.schoolBuildingPercentage },
      { label: 'الأمن والسلامة', value: rec.safetySecurityPercentage }
    ].filter((item) => item.value);

    return (
      <div className="space-y-2">
        {/* البيانات الأساسية + الأداء العام */}
        <div className="flex flex-wrap items-center gap-1.5">
          {rec.ministryCode && (
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-extrabold tabular-nums-clean">
              الرقم الوزاري: <strong>{rec.ministryCode}</strong>
            </span>
          )}
          {rec.totalStudents && (
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-extrabold tabular-nums-clean">
              الطلبة: <strong>{rec.totalStudents}</strong>
            </span>
          )}
          {rec.overallSchoolPerformance && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-[11px] font-black tabular-nums-clean">
              <span>الأداء العام: {rec.overallSchoolPerformance}</span>
              <PerformanceTierBadge value={rec.overallSchoolPerformance} size="xs" />
            </span>
          )}
        </div>

        {/* المجالات الأربعة */}
        {mainDomains.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {mainDomains.map((d) => (
              <span
                key={d.label}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${d.cls}`}
              >
                <span>
                  {d.label}: <strong className="tabular-nums-clean">{d.value}</strong>
                </span>
                <PerformanceTierBadge value={d.value} size="xs" />
              </span>
            ))}
          </div>
        )}

        {/* المؤشرات التفصيلية المدخلة */}
        {detailedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            {detailedItems.map((sub) => (
              <span
                key={sub.label}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-bold"
              >
                <span>
                  {sub.label}: <strong className="tabular-nums-clean">{sub.value}</strong>
                </span>
                <PerformanceTierBadge value={sub.value} size="xs" />
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center overflow-hidden"
      dir="rtl"
    >
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10020] bg-slate-900 text-white px-5 py-2.5 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2 text-xs sm:text-sm font-bold animate-in fade-in slide-in-from-top-3 duration-200">
          <Check size={16} className="text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {managingField && (
        <OptionManagerModal
          isOpen={Boolean(managingField)}
          onClose={() => setManagingField(null)}
          title={
            managingField === 'track'
              ? 'إدارة خيارات المسار'
              : managingField === 'section'
              ? 'إدارة خيارات القسم'
              : managingField === 'stage'
              ? 'إدارة خيارات المرحلة'
              : managingField === 'cycle'
              ? 'إدارة خيارات دورة التقويم'
              : 'إدارة خيارات عام التقييم'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : managingField === 'cycle'
              ? cycleOptions
              : evalYearOptions
          }
          onSave={(newOpts) => {
            if (managingField === 'track') {
              setTrackOptions(newOpts);
              saveCustomOptions('custom_tracks_v2', newOpts);
              if (!newOpts.includes(track)) setTrack(newOpts[0] || '');
            } else if (managingField === 'section') {
              setSectionOptions(newOpts);
              saveCustomOptions('custom_sections_v2', newOpts);
              if (!newOpts.includes(section)) setSection(newOpts[0] || '');
            } else if (managingField === 'stage') {
              setStageOptions(newOpts);
              saveCustomOptions('custom_stages_v2', newOpts);
              const filteredNew = filterStagesBySection(newOpts, section);
              if (!filteredNew.includes(stage)) setStage(filteredNew[0] || '');
            } else if (managingField === 'cycle') {
              setCycleOptions(newOpts);
              saveCustomOptions('custom_ext_eval_cycles_v1', newOpts);
              if (!newOpts.includes(evaluationCycle)) setEvaluationCycle(newOpts[0] || '');
            } else if (managingField === 'evalYear') {
              setEvalYearOptions(newOpts);
              saveCustomOptions('custom_ext_eval_years_v1', newOpts);
              if (!newOpts.includes(evaluationYear)) setEvaluationYear(newOpts[0] || '');
            }
          }}
        />
      )}

      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* الشريط العلوي */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <CheckSquare size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة تقويم خارجي
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold mt-0.5">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {toEnglishDigits(academicYear)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowRecordsView((prev) => !prev)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer border shadow-2xs ${
                showRecordsView
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
              }`}
            >
              <FileText size={16} />
              <span>السجلات</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums-clean ${
                  showRecordsView ? 'bg-white/25 text-white' : 'bg-indigo-600 text-white'
                }`}
              >
                {toEnglishDigits(topBarYearRecordsCount)}
              </span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1.5 px-3.5 py-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-xl font-bold text-xs transition-all cursor-pointer"
              title="إغلاق"
            >
              <span>رجوع</span>
              <X size={17} />
            </button>
          </div>
        </div>

        {/* المحتوى الرئيسي */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 custom-scrollbar">
          <div className="max-w-6xl mx-auto space-y-5">
            {!showRecordsView ? (
              <>
                {/* 1. الجزء الأول: المسار، القسم، المرحلة، دورة التقويم، عام التقييم، نوع التقويم (عام فقط)، وزر OK */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                    <ManagedSelectField
                      label="المسار"
                      value={track}
                      onChange={setTrack}
                      options={trackOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('track')}
                    />

                    <ManagedSelectField
                      label="القسم"
                      value={section}
                      onChange={setSection}
                      options={sectionOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('section')}
                    />

                    <ManagedSelectField
                      label="المرحلة"
                      value={stage}
                      onChange={setStage}
                      options={visibleStageOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('stage')}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end pt-1">
                    {/* دورة التقويم (مرتبطة بعام التقييم وآخر خيار زيارة خارجية) */}
                    <ManagedSelectField
                      label="دورة التقويم"
                      value={evaluationCycle}
                      onChange={setEvaluationCycle}
                      options={cycleOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('cycle')}
                    />

                    {/* عام التقييم */}
                    <ManagedSelectField
                      label="عام التقييم"
                      value={evaluationYear}
                      onChange={setEvaluationYear}
                      options={evalYearOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('evalYear')}
                    />

                    {/* نوع التقويم: عام فقط */}
                    <div className="space-y-1.5">
                      <label className="block text-xs sm:text-sm font-black text-slate-800">
                        نوع التقويم
                      </label>
                      <select
                        value={mode}
                        onChange={() => {}}
                        className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="عام">عام</option>
                      </select>
                    </div>

                    {/* زر OK */}
                    <div>
                      <button
                        type="button"
                        onClick={handleConfirmOk}
                        className="w-full py-2.5 px-5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                      >
                        <CheckCircle2 size={18} />
                        <span>OK</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. الجزء الثاني بعد الضغط على OK */}
                {isConfirmed && (
                  <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm p-5 sm:p-6 space-y-6 animate-in fade-in duration-150">
                    {/* شريط ملخص الاختيارات */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-blue-600 text-white font-black text-xs sm:text-sm">
                          التقويم الخارجي ({mode})
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          {track} • {section} • {stage}
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums-clean">
                          {evaluationCycle} — {toEnglishDigits(evaluationYear)}
                        </span>
                      </div>

                      {editingRecordId && (
                        <span className="text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                          تعديل سجل محفوظ
                        </span>
                      )}
                    </div>

                    {/* الصف الأول: الرقم الوزاري + عدد الطلبة الإجمالي + الأداء العام للمدرسة */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start bg-slate-50/80 border border-slate-200 rounded-2xl p-4">
                      {/* الرقم الوزاري */}
                      <div className="lg:col-span-3 space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                          <Hash size={15} className="text-blue-600" />
                          <span>الرقم الوزاري</span>
                        </label>
                        <input
                          type="text"
                          value={ministryCode}
                          onChange={(e) => setMinistryCode(toEnglishDigits(e.target.value))}
                          placeholder="أدخل الرقم الوزاري..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      {/* عدد الطلبة الإجمالي */}
                      <div className="lg:col-span-3 space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                          <Users size={15} className="text-emerald-600" />
                          <span>عدد الطلبة الإجمالي</span>
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={totalStudents}
                          onChange={(e) => setTotalStudents(toEnglishDigits(e.target.value))}
                          placeholder="أدخل عدد الطلبة..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      {/* الأداء العام للمدرسة */}
                      <div className="lg:col-span-6">
                        <DecimalPercentageField
                          label="الأداء العام للمدرسة"
                          value={overallSchoolPerformance}
                          onChange={setOverallSchoolPerformance}
                          options={percentageOptions}
                        />
                      </div>
                    </div>

                    {/* الصف الثاني: المجالات الأربعة الرئيسية بجانب بعض */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-slate-800">
                        <Layers size={16} className="text-blue-600" />
                        <span>مجالات التقويم الخارجي الأربعة:</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        {DOMAIN_CONFIGS.map((domain) => {
                          const isOpen = activeDetailDomain === domain.key;
                          const filledSubCount = domain.subItems.filter(
                            (s) => Boolean((subPercentages[s.key as string] || '').trim())
                          ).length;

                          return (
                            <div
                              key={domain.key}
                              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                                isOpen
                                  ? domain.activeBorder
                                  : `${domain.accentBg} ${domain.accentBorder}`
                              }`}
                            >
                              <div className="space-y-3">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-200/80">
                                  {domain.icon}
                                  <h3 className={`text-sm font-black ${domain.accentText}`}>
                                    {domain.title}
                                  </h3>
                                </div>

                                <DecimalPercentageField
                                  value={getDomainValue(domain.key)}
                                  onChange={(val) => setDomainValue(domain.key, val)}
                                  options={percentageOptions}
                                  compact
                                />
                              </div>

                              {/* زر تفصيلي أسفل كل مجال — فتح مجال يغلق المفتوح سابقاً */}
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveDetailDomain((prev) =>
                                    prev === domain.key ? null : domain.key
                                  )
                                }
                                className={`w-full py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                                  isOpen
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                                }`}
                              >
                                <span>تفصيلي</span>
                                {filledSubCount > 0 && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums-clean ${
                                      isOpen
                                        ? 'bg-white/25 text-white'
                                        : 'bg-blue-100 text-blue-800'
                                    }`}
                                  >
                                    {toEnglishDigits(filledSubCount)}
                                  </span>
                                )}
                                {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* لوحة "تفصيلي" للمجال المختار فقط */}
                    {activeDomainConfig && (
                      <div className="rounded-2xl border-2 border-slate-300 bg-slate-50/90 p-5 space-y-4 animate-in fade-in duration-150">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                          <div className="flex items-center gap-2">
                            {activeDomainConfig.icon}
                            <h4 className="text-sm sm:text-base font-black text-slate-900">
                              تفصيلي — {activeDomainConfig.title}
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveDetailDomain(null)}
                            className="text-xs font-extrabold text-slate-500 hover:text-slate-900 bg-white px-3 py-1 rounded-lg border border-slate-200 cursor-pointer"
                          >
                            إخفاء التفصيلي
                          </button>
                        </div>

                        <div
                          className={`grid grid-cols-1 ${
                            activeDomainConfig.subItems.length >= 4
                              ? 'md:grid-cols-2'
                              : 'md:grid-cols-2'
                          } gap-4`}
                        >
                          {activeDomainConfig.subItems.map((sub) => (
                            <div
                              key={sub.key as string}
                              className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs"
                            >
                              <DecimalPercentageField
                                label={sub.label}
                                value={subPercentages[sub.key as string] || ''}
                                onChange={(val) =>
                                  setSubPercentages((prev) => ({
                                    ...prev,
                                    [sub.key as string]: val
                                  }))
                                }
                                options={percentageOptions}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* زر الحفظ */}
                    <div className="flex justify-end pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleSaveRecord}
                        className="py-2.5 px-8 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                      >
                        <Save size={18} />
                        <span>{editingRecordId ? 'حفظ التعديلات' : 'حفظ'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* السجلات المحفوظة لعام التقييم المختار أسفل النموذج */}
                {savedRecords.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h3 className="text-sm sm:text-base font-black text-slate-800">
                        سجلات التقويم الخارجي لعام {toEnglishDigits(evaluationYear)} (
                        {toEnglishDigits(savedRecords.length)})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowRecordsView(true)}
                        className="text-xs font-extrabold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        عرض كل السجلات والفلاتر ←
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-xs sm:text-sm text-right border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                            <th className="py-2.5 px-3 text-center">#</th>
                            <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                            <th className="py-2.5 px-3 text-center">الدورة والعام</th>
                            <th className="py-2.5 px-3">النتائج والمجالات وتصنيف الأداء</th>
                            <th className="py-2.5 px-3 text-center">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {savedRecords.map((rec, idx) => (
                            <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                              <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean align-top">
                                {toEnglishDigits(idx + 1)}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-800 align-top">
                                {rec.track} • {rec.section} • {rec.stage}
                              </td>
                              <td className="py-2.5 px-3 text-center align-top">
                                <span className="inline-block px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean whitespace-nowrap">
                                  {rec.evaluationCycle} — {toEnglishDigits(rec.evaluationYear)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                {renderRecordDetails(rec)}
                              </td>
                              <td className="py-2.5 px-3 text-center align-top">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditRecord(rec)}
                                    className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 size={12} />
                                    <span>تعديل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecord(rec.id)}
                                    className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 size={12} />
                                    <span>حذف</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* شاشة السجلات الكاملة */
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                      <FileText size={20} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        سجلات التقويم الخارجي ({toEnglishDigits(filteredRecords.length)})
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        جميع السجلات المحفوظة لدورات وأعوام التقويم الخارجي
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowRecordsView(false)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer"
                  >
                    <ArrowRight size={16} />
                    <span>العودة للإدخال</span>
                  </button>
                </div>

                {/* الفلاتر */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-700">
                    <Filter size={15} className="text-indigo-600" />
                    <span>فلترة السجلات:</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        عام التقييم
                      </label>
                      <select
                        value={filterEvalYear}
                        onChange={(e) => setFilterEvalYear(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer tabular-nums-clean"
                      >
                        <option value="الكل">كل الأعوام</option>
                        {evalYearOptions.map((yr) => (
                          <option key={yr} value={yr}>
                            {toEnglishDigits(yr)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        دورة التقويم
                      </label>
                      <select
                        value={filterCycle}
                        onChange={(e) => setFilterCycle(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل الدورات</option>
                        {cycleOptions.map((cyc) => (
                          <option key={cyc} value={cyc}>
                            {cyc}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">القسم</label>
                      <select
                        value={filterSection}
                        onChange={(e) => setFilterSection(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل الأقسام</option>
                        {sectionOptions.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        المرحلة
                      </label>
                      <select
                        value={filterStage}
                        onChange={(e) => setFilterStage(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل المراحل</option>
                        {filterStagesBySection(stageOptions, filterSection).map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {filteredRecords.length === 0 ? (
                  <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">
                    لا توجد سجلات مطابقة.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs sm:text-sm text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                          <th className="py-2.5 px-3 text-center">#</th>
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                          <th className="py-2.5 px-3 text-center">الدورة والعام</th>
                          <th className="py-2.5 px-3">النتائج والمجالات وتصنيف الأداء</th>
                          <th className="py-2.5 px-3 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRecords.map((rec, idx) => (
                          <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                            <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean align-top">
                              {toEnglishDigits(idx + 1)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-800 align-top">
                              {rec.track} • {rec.section} • {rec.stage}
                            </td>
                            <td className="py-2.5 px-3 text-center align-top">
                              <span className="inline-block px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean whitespace-nowrap">
                                {rec.evaluationCycle} — {toEnglishDigits(rec.evaluationYear)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 align-top">{renderRecordDetails(rec)}</td>
                            <td className="py-2.5 px-3 text-center align-top">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditRecord(rec)}
                                  className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit2 size={12} />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(rec.id)}
                                  className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
