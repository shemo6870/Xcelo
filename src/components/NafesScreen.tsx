import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  X,
  Save,
  Trash2,
  Check,
  FileText,
  ArrowRight,
  Edit2,
  Filter,
  Users,
  CheckCircle2,
  Percent,
  BookOpen
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { toEnglishDigits } from '../lib/arabicUtils';
import { PerformanceTierBadge } from './PerformanceTierBadge';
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
import {
  loadCloudRecords,
  saveCloudRecord,
  deleteCloudRecord,
  mergeAndBackfillCloudRecords
} from '../lib/cloudPersistence';

interface NafesScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export type NafesModeType = 'عام' | 'تفصيلي';

export interface NafesRecord {
  id: string;
  complexName: string;
  academicYear: string;
  testYear: string; // عام الاختبار (مثلاً 2025 أو 2026) — يُربط تلقائياً بالعام المختار قبل فتح بطاقة نافس
  enteredInAcademicYear?: string;
  track: string;
  section: string;
  stage: string;
  grade: string;
  mode: NafesModeType;
  // حقول العام
  totalStudents?: string;
  testedStudents?: string;
  generalPercentage?: string;
  // حقول التفصيلي (ثلاث مواد: رياضيات، علوم، لغة عربية)
  mathPercentage?: string;
  sciencePercentage?: string;
  arabicPercentage?: string;
  createdAt: string;
}

const DEFAULT_TEST_YEAR_OPTIONS = [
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

const testYearToAcademicYear = (ty: string): string => {
  const clean = toEnglishDigits((ty || '').trim());
  if (/^\d{4}\/\d{4}$/.test(clean)) return clean;
  const match = clean.match(/^\d{4}$/);
  if (match) {
    const start = parseInt(match[0], 10);
    return `${start}/${start + 1}`;
  }
  return clean;
};

const DEFAULT_GRADES_BY_STAGE: Record<string, string[]> = {
  تمهيدي: ['التمهيدي'],
  ابتدائي: [
    'الصف الأول الابتدائي',
    'الصف الثاني الابتدائي',
    'الصف الثالث الابتدائي',
    'الصف الرابع الابتدائي',
    'الصف الخامس الابتدائي',
    'الصف السادس الابتدائي'
  ],
  متوسط: ['الصف الأول المتوسط', 'الصف الثاني المتوسط', 'الصف الثالث المتوسط'],
  ثانوي: ['الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي']
};

const ALL_DEFAULT_GRADES = [
  'الصف الأول الابتدائي',
  'الصف الثاني الابتدائي',
  'الصف الثالث الابتدائي',
  'الصف الرابع الابتدائي',
  'الصف الخامس الابتدائي',
  'الصف السادس الابتدائي',
  'الصف الأول المتوسط',
  'الصف الثاني المتوسط',
  'الصف الثالث المتوسط',
  'الصف الأول الثانوي',
  'الصف الثاني الثانوي',
  'الصف الثالث الثانوي'
];

// إنشاء قائمة نسب مئوية تشمل الأعداد الصحيحة والنسب العشرية (مثل 85%، 85.25%، 85.5%، 85.75%...)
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

// مكون إدخال/اختيار النسبة المئوية (يدعم الاختيار من القائمة المنسدلة للنسب العشرية أو كتابة أي نسبة عشرية مباشرة مع تصنيف الأداء التلقائي)
export const DecimalPercentageField: React.FC<{
  label?: string;
  value: string;
  onChange: (val: string) => void;
  options: string[];
  compact?: boolean;
}> = ({ label, value, onChange, options, compact = false }) => {
  // فصل الرقم الصحيح والكسر أو السماح بالاختيار المباشر والكتابة
  const cleanNumeric = value.replace('%', '').trim();
  const [intPart, decPart = ''] = cleanNumeric.split('.');

  const handleIntOrDecChange = (newInt: string, newDec: string) => {
    const cleanInt = toEnglishDigits(newInt).replace(/[^0-9]/g, '');
    const cleanDec = toEnglishDigits(newDec).replace(/[^0-9]/g, '');
    if (!cleanInt && !cleanDec) {
      onChange('');
      return;
    }
    const combined = cleanDec ? `${cleanInt || '0'}.${cleanDec}%` : `${cleanInt}%`;
    onChange(combined);
  };

  return (
    <div className="space-y-1.5">
      {(label || value) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {label ? (
            <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
              <Percent size={14} className="text-blue-600 shrink-0" />
              <span>{label}</span>
            </label>
          ) : (
            <span className="text-[11px] font-extrabold text-slate-500">النسبة المئوية</span>
          )}
          <PerformanceTierBadge value={value} size={compact ? 'xs' : 'sm'} />
        </div>
      )}

      <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-12 gap-2 items-center'}>
        {/* اختيار النسبة من قائمة النسب العشرية */}
        <div className={compact ? 'w-full' : 'sm:col-span-7'}>
          <select
            value={options.includes(value) ? value : ''}
            onChange={(e) => {
              if (e.target.value) onChange(e.target.value);
            }}
            className="w-full py-2 px-2.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs font-bold text-slate-800 outline-none cursor-pointer tabular-nums-clean"
          >
            <option value="">
              {value ? `المختار: ${value}` : '-- اختر النسبة --'}
            </option>
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* مستطيل مقسوم لنسبة صحيحة وكسر عشري لإدخال أي نسبة عشرية بسهولة */}
        <div
          className={`${compact ? 'w-full' : 'sm:col-span-5'} flex items-center bg-slate-50 border border-slate-300 focus-within:border-blue-600 rounded-xl overflow-hidden shadow-2xs`}
          dir="ltr"
        >
          <input
            type="text"
            inputMode="numeric"
            value={intPart || ''}
            onChange={(e) => handleIntOrDecChange(e.target.value, decPart)}
            placeholder="85"
            className="w-1/2 py-2 px-2 text-center text-xs sm:text-sm font-black text-slate-900 bg-white outline-none border-r border-slate-200 tabular-nums-clean"
            title="الرقم الصحيح للنسبة"
          />
          <span className="px-1 font-black text-blue-600 text-sm select-none">.</span>
          <input
            type="text"
            inputMode="numeric"
            value={decPart || ''}
            onChange={(e) => handleIntOrDecChange(intPart || '', e.target.value)}
            placeholder="50"
            className="w-1/2 py-2 px-2 text-center text-xs sm:text-sm font-black text-blue-700 bg-slate-50 outline-none tabular-nums-clean"
            title="الكسر العشري للنسبة"
          />
          <span className="px-2 font-black text-slate-600 text-xs bg-slate-100 h-full flex items-center">
            %
          </span>
        </div>
      </div>
    </div>
  );
};

export const NafesScreen: React.FC<NafesScreenProps> = ({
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
  const [gradeOptions, setGradeOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_nafes_grades_v1', ALL_DEFAULT_GRADES)
  );
  const [testYearOptions, setTestYearOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_nafes_test_years_v1', DEFAULT_TEST_YEAR_OPTIONS)
  );
  const [percentageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_decimal_percentages_v1', DEFAULT_PERCENTAGE_OPTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_nafes_grades_v1', ALL_DEFAULT_GRADES).then(setGradeOptions);
    fetchCustomOptionsFromFirestore('custom_nafes_test_years_v1', DEFAULT_TEST_YEAR_OPTIONS).then(
      setTestYearOptions
    );
  }, []);

  // الاختيارات العليا: المسار، القسم، المرحلة، الصف، ونوع العرض (عام / تفصيلي)
  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : sectionOptions[0] || 'بنين'
  );

  // إخفاء التمهيدي في قسم البنين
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

  // الصفوف المتاحة حسب المرحلة المختارة
  const visibleGradeOptions = useMemo(() => {
    const stageGrades = DEFAULT_GRADES_BY_STAGE[stage];
    if (stageGrades && stageGrades.length > 0) {
      return stageGrades;
    }
    return gradeOptions;
  }, [stage, gradeOptions]);

  const [grade, setGrade] = useState<string>(() => visibleGradeOptions[0] || 'الصف الثالث الابتدائي');

  useEffect(() => {
    if (visibleGradeOptions.length > 0 && !visibleGradeOptions.includes(grade)) {
      setGrade(visibleGradeOptions[0]);
    }
  }, [visibleGradeOptions, grade]);

  // عام الاختبار (يرتبط افتراضياً بالعام الدراسي المختار من الشريط العلوي، مثلاً 2025/2026 -> 2025)
  const activeTopBarTestYear = useMemo(() => extractStartYear(academicYear), [academicYear]);
  const [testYear, setTestYear] = useState<string>(() => activeTopBarTestYear);

  // عام أو تفصيلي
  const [mode, setMode] = useState<NafesModeType>('عام');

  // حالة الضغط على OK
  const [isConfirmed, setIsConfirmed] = useState<boolean>(false);

  // مدخلات الوضع "عام"
  const [totalStudents, setTotalStudents] = useState<string>('');
  const [testedStudents, setTestedStudents] = useState<string>('');
  const [generalPercentage, setGeneralPercentage] = useState<string>('85%');

  // مدخلات الوضع "تفصيلي" (ثلاث مواد فقط سواء ابتدائي أو متوسط: رياضيات، علوم، لغة عربية)
  const [mathPercentage, setMathPercentage] = useState<string>('85%');
  const [sciencePercentage, setSciencePercentage] = useState<string>('85%');
  const [arabicPercentage, setArabicPercentage] = useState<string>('85%');

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  // شاشة السجلات والفلاتر
  const [showRecordsView, setShowRecordsView] = useState<boolean>(false);
  const [filterSection, setFilterSection] = useState<string>('الكل');
  const [filterStage, setFilterStage] = useState<string>('الكل');
  const [filterMode, setFilterMode] = useState<string>('الكل');
  const [filterTestYear, setFilterTestYear] = useState<string>(() => activeTopBarTestYear);

  useEffect(() => {
    if (!editingRecordId) {
      setTestYear(activeTopBarTestYear);
    }
    setFilterTestYear(activeTopBarTestYear);
  }, [activeTopBarTestYear]);

  const [managingField, setManagingField] = useState<
    'track' | 'section' | 'stage' | 'grade' | 'testYear' | null
  >(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // تخزين موحد على مستوى المجمع لكل الأعوام حتى تظهر بيانات عام الاختبار (مثلاً 2025) مباشرة عند اختيار عام 2025 من البداية حتى لو أُضيفت في 2026
  const complexStorageKey = useMemo(
    () => `nafes_records_all_v2_${complexName}`,
    [complexName]
  );

  const firestoreDocId = useMemo(
    () => `nafes_${(complexName || 'default').trim().replace(/[\/\s]+/g, '_')}`,
    [complexName]
  );

  const normalizeNafesRecord = (raw: any, fallbackAcademicYear?: string): NafesRecord => {
    const inferredTestYear = extractStartYear(
      raw.testYear || raw.academicYear || fallbackAcademicYear || academicYear
    );
    return {
      ...raw,
      testYear: inferredTestYear,
      academicYear: raw.academicYear || testYearToAcademicYear(inferredTestYear)
    };
  };

  const loadAllComplexRecords = (): NafesRecord[] => {
    const map = new Map<string, NafesRecord>();
    const addItems = (items: any[], fallbackYr?: string) => {
      if (!Array.isArray(items)) return;
      items.forEach((raw) => {
        if (!raw || !raw.id) return;
        const normalized = normalizeNafesRecord(raw, fallbackYr);
        if (!map.has(normalized.id)) {
          map.set(normalized.id, normalized);
        }
      });
    };

    try {
      const rawAll = localStorage.getItem(complexStorageKey);
      if (rawAll) addItems(JSON.parse(rawAll));
    } catch {}

    // ترحيل كافة السجلات القديمة من مفاتيح الأعوام الدراسية السابقة
    const candidateYears = Array.from(new Set([...KNOWN_ACADEMIC_YEARS, academicYear]));
    candidateYears.forEach((yr) => {
      try {
        const legacyKey = getYearScopedStorageKey(`nafes_records_v1_${complexName}`, yr);
        const rawLegacy = localStorage.getItem(legacyKey);
        if (rawLegacy) addItems(JSON.parse(rawLegacy), yr);
      } catch {}
    });

    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  const [allComplexRecords, setAllComplexRecords] = useState<NafesRecord[]>(() =>
    loadAllComplexRecords()
  );

  useEffect(() => {
    const localList = loadAllComplexRecords();
    setAllComplexRecords(localList);

    let cancelled = false;
    Promise.all([
      loadCloudRecords<NafesRecord>('nafes_items', complexName),
      getDoc(doc(db, 'nafes_records', firestoreDocId))
        .then((snap) =>
          snap.exists() && !snap.data()?.migratedToItems && Array.isArray(snap.data()?.records)
            ? snap.data()?.records
            : []
        )
        .catch(() => [])
    ])
      .then(async ([cloudItems, legacyRemote]) => {
        if (cancelled) return;
        const normalizedCloud = cloudItems.map((r) => normalizeNafesRecord(r));
        const normalizedLegacy = legacyRemote
          .filter((r: any) => r && r.id)
          .map((r: any) => normalizeNafesRecord(r));
        const combinedLocalAndLegacy = [...localList, ...normalizedLegacy];
        const merged = await mergeAndBackfillCloudRecords(
          'nafes_items',
          combinedLocalAndLegacy,
          normalizedCloud
        );
        if (normalizedLegacy.length > 0) {
          setDoc(
            doc(db, 'nafes_records', firestoreDocId),
            sanitizeForFirestore({ migratedToItems: true, migratedAt: new Date().toISOString() }),
            { merge: true }
          ).catch(() => {});
        }
        if (cancelled) return;
        setAllComplexRecords(merged);
        try {
          localStorage.setItem(complexStorageKey, JSON.stringify(merged));
        } catch {}
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [complexStorageKey, firestoreDocId, complexName]);

  const persistAllRecords = (nextList: NafesRecord[]) => {
    setAllComplexRecords(nextList);
    try {
      localStorage.setItem(complexStorageKey, JSON.stringify(nextList));
    } catch {}
  };

  // السجلات المرتبطة بعام الاختبار المختار حالياً في النموذج (تظهر فوراً بعد الحفظ وعند اختيار نفس العام من الشريط العلوي)
  const savedRecords = useMemo(() => {
    const targetYear = extractStartYear(testYear);
    return allComplexRecords.filter(
      (r) => extractStartYear(r.testYear || r.academicYear) === targetYear
    );
  }, [allComplexRecords, testYear]);

  // السجلات المرتبطة بالعام المختار في الشريط العلوي (لعداد زر السجلات)
  const topBarYearRecordsCount = useMemo(() => {
    return allComplexRecords.filter(
      (r) => extractStartYear(r.testYear || r.academicYear) === activeTopBarTestYear
    ).length;
  }, [allComplexRecords, activeTopBarTestYear]);

  const handleConfirmOk = () => {
    setIsConfirmed(true);
  };

  const handleSaveRecord = () => {
    const normalizedTestYear = extractStartYear(testYear);
    const mappedAcademicYear = testYearToAcademicYear(normalizedTestYear);
    const newRecord: NafesRecord = {
      id: editingRecordId || `nafes_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear: mappedAcademicYear,
      testYear: normalizedTestYear,
      enteredInAcademicYear: academicYear,
      track,
      section,
      stage,
      grade,
      mode,
      ...(mode === 'عام'
        ? {
            totalStudents: toEnglishDigits(totalStudents.trim()),
            testedStudents: toEnglishDigits(testedStudents.trim()),
            generalPercentage: generalPercentage || '0%'
          }
        : {
            mathPercentage: mathPercentage || '0%',
            sciencePercentage: sciencePercentage || '0%',
            arabicPercentage: arabicPercentage || '0%'
          }),
      createdAt: new Date().toISOString()
    };

    let nextList: NafesRecord[];
    if (editingRecordId) {
      nextList = allComplexRecords.map((r) => (r.id === editingRecordId ? newRecord : r));
      showToast(`تم تحديث سجل نافس لعام الاختبار ${normalizedTestYear} بنجاح`);
    } else {
      nextList = [newRecord, ...allComplexRecords];
      showToast(
        `تم حفظ سجل نافس (${mode}) لعام الاختبار ${normalizedTestYear} بنجاح — سيظهر تلقائياً عند اختيار عام ${mappedAcademicYear}`
      );
    }

    persistAllRecords(nextList);
    saveCloudRecord('nafes_items', newRecord);
    setEditingRecordId(null);
    if (mode === 'عام') {
      setTotalStudents('');
      setTestedStudents('');
    }
  };

  const handleEditRecord = (rec: NafesRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setGrade(rec.grade);
    setTestYear(extractStartYear(rec.testYear || rec.academicYear));
    setMode(rec.mode);
    if (rec.mode === 'عام') {
      setTotalStudents(rec.totalStudents || '');
      setTestedStudents(rec.testedStudents || '');
      setGeneralPercentage(rec.generalPercentage || '85%');
    } else {
      setMathPercentage(rec.mathPercentage || '85%');
      setSciencePercentage(rec.sciencePercentage || '85%');
      setArabicPercentage(rec.arabicPercentage || '85%');
    }
    setEditingRecordId(rec.id);
    setIsConfirmed(true);
    setShowRecordsView(false);
  };

  const handleDeleteRecord = (id: string) => {
    const nextList = allComplexRecords.filter((r) => r.id !== id);
    persistAllRecords(nextList);
    deleteCloudRecord('nafes_items', id);
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    showToast('تم حذف سجل نافس');
  };

  const filteredRecords = useMemo(() => {
    return allComplexRecords.filter((r) => {
      if (filterSection !== 'الكل' && r.section !== filterSection) return false;
      if (filterStage !== 'الكل' && r.stage !== filterStage) return false;
      if (filterMode !== 'الكل' && r.mode !== filterMode) return false;
      if (
        filterTestYear !== 'الكل' &&
        extractStartYear(r.testYear || r.academicYear) !== extractStartYear(filterTestYear)
      ) {
        return false;
      }
      return true;
    });
  }, [allComplexRecords, filterSection, filterStage, filterMode, filterTestYear]);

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
              : managingField === 'testYear'
              ? 'إدارة خيارات عام الاختبار'
              : 'إدارة خيارات الصف'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : managingField === 'testYear'
              ? testYearOptions
              : gradeOptions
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
            } else if (managingField === 'testYear') {
              setTestYearOptions(newOpts);
              saveCustomOptions('custom_nafes_test_years_v1', newOpts);
              if (!newOpts.includes(testYear)) setTestYear(newOpts[0] || '');
            } else if (managingField === 'grade') {
              setGradeOptions(newOpts);
              saveCustomOptions('custom_nafes_grades_v1', newOpts);
              if (!newOpts.includes(grade)) setGrade(newOpts[0] || '');
            }
          }}
        />
      )}

      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* الشريط العلوي */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <Activity size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة نافس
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
          <div className="max-w-5xl mx-auto space-y-5">
            {!showRecordsView ? (
              <>
                {/* 1. الجزء الأول: المسار، القسم، المرحلة، الصف، عام الاختبار، نوع البيانات (عام / تفصيلي)، وزر OK */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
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

                    <ManagedSelectField
                      label="الصف"
                      value={grade}
                      onChange={setGrade}
                      options={visibleGradeOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('grade')}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end pt-1">
                    {/* عام الاختبار */}
                    <ManagedSelectField
                      label="عام الاختبار"
                      value={testYear}
                      onChange={setTestYear}
                      options={testYearOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('testYear')}
                    />

                    {/* اختيار عام أو تفصيلي */}
                    <div className="space-y-1.5">
                      <label className="block text-xs sm:text-sm font-black text-slate-800">
                        نوع البيانات
                      </label>
                      <select
                        value={mode}
                        onChange={(e) => setMode(e.target.value as NafesModeType)}
                        className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="عام">عام</option>
                        <option value="تفصيلي">تفصيلي</option>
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
                  <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-blue-600 text-white font-black text-xs sm:text-sm">
                          بيانات نافس ({mode})
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          {track} • {section} • {stage} • {grade}
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums-clean">
                          عام الاختبار: {toEnglishDigits(testYear)}
                        </span>
                      </div>

                      {/* أزرار سريعة للتبديل بين عام وتفصيلي */}
                      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                        {(['عام', 'تفصيلي'] as NafesModeType[]).map((mOpt) => (
                          <button
                            key={mOpt}
                            type="button"
                            onClick={() => setMode(mOpt)}
                            className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                              mode === mOpt
                                ? 'bg-blue-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {mOpt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {mode === 'عام' ? (
                      /* ==================== الوضع العام ==================== */
                      <div className="space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* عدد الطلاب الإجمالي (مدخل يدوي) */}
                          <div className="space-y-1.5">
                            <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                              <Users size={15} className="text-blue-600" />
                              <span>عدد الطلاب الإجمالي</span>
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={totalStudents}
                              onChange={(e) => setTotalStudents(toEnglishDigits(e.target.value))}
                              placeholder="أدخل عدد الطلاب الإجمالي..."
                              className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                            />
                          </div>

                          {/* عدد الطلبة المختبرين (مدخل يدوي) */}
                          <div className="space-y-1.5">
                            <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                              <Users size={15} className="text-emerald-600" />
                              <span>عدد الطلبة المختبرين</span>
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={testedStudents}
                              onChange={(e) => setTestedStudents(toEnglishDigits(e.target.value))}
                              placeholder="أدخل عدد الطلبة المختبرين..."
                              className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                          {/* النسبة العامة (اختياري نسبة وفيها نسب عشرية) */}
                          <div className="md:col-span-9">
                            <DecimalPercentageField
                              label="النسبة العامة (تتضمن النسب العشرية)"
                              value={generalPercentage}
                              onChange={setGeneralPercentage}
                              options={percentageOptions}
                            />
                          </div>

                          <div className="md:col-span-3">
                            <button
                              type="button"
                              onClick={handleSaveRecord}
                              className="w-full py-2.5 px-5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                            >
                              <Save size={18} />
                              <span>حفظ</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* ==================== الوضع التفصيلي: 3 مواد فقط (رياضيات، علوم، لغة عربية) ==================== */
                      <div className="space-y-4">
                        <div className="text-xs font-extrabold text-slate-600 bg-blue-50/70 border border-blue-100 rounded-xl px-3.5 py-2.5">
                          المواد المعتمدة في نافس التفصيلي ({stage}): اختر أو حدد النسبة المئوية (أو العشرية) لكل مادة:
                        </div>

                        <div className="grid grid-cols-1 gap-4">
                          {/* 1. رياضيات */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-3 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <BookOpen size={18} className="text-blue-600 shrink-0" />
                              <span>رياضيات</span>
                            </div>
                            <div className="md:col-span-9">
                              <DecimalPercentageField
                                label="نسبة مادة الرياضيات"
                                value={mathPercentage}
                                onChange={setMathPercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>

                          {/* 2. علوم */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-3 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <BookOpen size={18} className="text-emerald-600 shrink-0" />
                              <span>علوم</span>
                            </div>
                            <div className="md:col-span-9">
                              <DecimalPercentageField
                                label="نسبة مادة العلوم"
                                value={sciencePercentage}
                                onChange={setSciencePercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>

                          {/* 3. لغة عربية */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-3 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <BookOpen size={18} className="text-amber-600 shrink-0" />
                              <span>لغة عربية</span>
                            </div>
                            <div className="md:col-span-9">
                              <DecimalPercentageField
                                label="نسبة مادة اللغة العربية"
                                value={arabicPercentage}
                                onChange={setArabicPercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="button"
                            onClick={handleSaveRecord}
                            className="py-2.5 px-8 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                          >
                            <Save size={18} />
                            <span>حفظ</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* جدول السجلات المحفوظة لعام الاختبار المختار أسفل النموذج */}
                {savedRecords.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h3 className="text-sm sm:text-base font-black text-slate-800">
                        سجلات نافس المحفوظة لعام الاختبار {toEnglishDigits(testYear)} ({toEnglishDigits(savedRecords.length)})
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
                            <th className="py-2.5 px-3">المسار / القسم / المرحلة / الصف</th>
                            <th className="py-2.5 px-3 text-center">عام الاختبار</th>
                            <th className="py-2.5 px-3 text-center">النوع</th>
                            <th className="py-2.5 px-3">التفاصيل والنسب</th>
                            <th className="py-2.5 px-3 text-center">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {savedRecords.map((rec, idx) => (
                            <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                              <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean">
                                {toEnglishDigits(idx + 1)}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-800">
                                {rec.track} • {rec.section} • {rec.stage} • {rec.grade}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean">
                                  {toEnglishDigits(rec.testYear || extractStartYear(rec.academicYear))}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                                    rec.mode === 'عام'
                                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                      : 'bg-purple-50 text-purple-800 border border-purple-200'
                                  }`}
                                >
                                  {rec.mode}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-800">
                                {rec.mode === 'عام' ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                                      إجمالي الطلاب: <strong>{rec.totalStudents || '-'}</strong>
                                    </span>
                                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                                      المختبرين: <strong>{rec.testedStudents || '-'}</strong>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                                      <span>النسبة العامة: {rec.generalPercentage}</span>
                                      <PerformanceTierBadge value={rec.generalPercentage} size="xs" />
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200">
                                      <span>رياضيات: <strong>{rec.mathPercentage}</strong></span>
                                      <PerformanceTierBadge value={rec.mathPercentage} size="xs" />
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
                                      <span>علوم: <strong>{rec.sciencePercentage}</strong></span>
                                      <PerformanceTierBadge value={rec.sciencePercentage} size="xs" />
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                                      <span>لغة عربية: <strong>{rec.arabicPercentage}</strong></span>
                                      <PerformanceTierBadge value={rec.arabicPercentage} size="xs" />
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center">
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
                        سجلات بطاقة نافس ({toEnglishDigits(filteredRecords.length)})
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        كافة سجلات نافس المحفوظة مرتبطة تلقائياً بعام الاختبار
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
                      <label className="block text-xs font-extrabold text-slate-600">عام الاختبار</label>
                      <select
                        value={filterTestYear}
                        onChange={(e) => setFilterTestYear(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer tabular-nums-clean"
                      >
                        <option value="الكل">كل الأعوام</option>
                        {testYearOptions.map((yr) => (
                          <option key={yr} value={yr}>
                            {toEnglishDigits(yr)}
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
                      <label className="block text-xs font-extrabold text-slate-600">المرحلة</label>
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

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">النوع</label>
                      <select
                        value={filterMode}
                        onChange={(e) => setFilterMode(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">الكل (عام وتفصيلي)</option>
                        <option value="عام">عام</option>
                        <option value="تفصيلي">تفصيلي</option>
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
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة / الصف</th>
                          <th className="py-2.5 px-3 text-center">عام الاختبار</th>
                          <th className="py-2.5 px-3 text-center">النوع</th>
                          <th className="py-2.5 px-3">التفاصيل والنسب</th>
                          <th className="py-2.5 px-3 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRecords.map((rec, idx) => (
                          <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                            <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean">
                              {toEnglishDigits(idx + 1)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-800">
                              {rec.track} • {rec.section} • {rec.stage} • {rec.grade}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean">
                                {toEnglishDigits(rec.testYear || extractStartYear(rec.academicYear))}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                                  rec.mode === 'عام'
                                    ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                    : 'bg-purple-50 text-purple-800 border border-purple-200'
                                }`}
                              >
                                {rec.mode}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-800">
                              {rec.mode === 'عام' ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                                    إجمالي الطلاب: <strong>{rec.totalStudents || '-'}</strong>
                                  </span>
                                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                                    المختبرين: <strong>{rec.testedStudents || '-'}</strong>
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                                    <span>النسبة العامة: {rec.generalPercentage}</span>
                                    <PerformanceTierBadge value={rec.generalPercentage} size="xs" />
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200">
                                    <span>رياضيات: <strong>{rec.mathPercentage}</strong></span>
                                    <PerformanceTierBadge value={rec.mathPercentage} size="xs" />
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
                                    <span>علوم: <strong>{rec.sciencePercentage}</strong></span>
                                    <PerformanceTierBadge value={rec.sciencePercentage} size="xs" />
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                                    <span>لغة عربية: <strong>{rec.arabicPercentage}</strong></span>
                                    <PerformanceTierBadge value={rec.arabicPercentage} size="xs" />
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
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
