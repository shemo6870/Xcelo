import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  TrendingUp,
  X,
  Save,
  Trash2,
  Check,
  FileText,
  ArrowRight,
  Edit2,
  Filter,
  Hash,
  Award,
  CheckCircle2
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

interface QudratTahsiliScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export interface QudratTahsiliRecord {
  id: string;
  complexName: string;
  academicYear: string;
  resultEntryYear: string;
  track: string;
  section: string;
  stage: string;
  ministryCode: string;
  testType: string;
  score: string;
  educationDeptRank: string;
  kingdomRank: string;
  topSchoolsListStatus: string;
  // حقول قديمة للتوافق في حال وجود سجلات سابقة
  companyRankStatus?: string;
  kingdomRankStatus?: string;
  createdAt: string;
}

const DEFAULT_RESULT_ENTRY_YEAR_OPTIONS = [
  '2024/2025',
  '2025/2026',
  '2026/2027',
  '2027/2028',
  '2028/2029',
  '2029/2030'
];

const DEFAULT_TOP_SCHOOLS_OPTIONS = [
  'داخل قائمة المدارس الأعلى أداء',
  'خارج قائمة المدارس الأعلى أداء'
];

const DEFAULT_TEST_TYPE_OPTIONS = ['قدرات', 'تحصيلي'];

export const QudratTahsiliScreen: React.FC<QudratTahsiliScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  // خيارات المسار والقسم والمرحلة ونوع الاختبار وقائمة المدارس الأعلى أداء
  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_ADMIN_SECTIONS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_stages_v2', DEFAULT_UNIFIED_STAGES)
  );
  const [testTypeOptions, setTestTypeOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_qudrat_test_types_v1', DEFAULT_TEST_TYPE_OPTIONS)
  );
  const [topSchoolsOptions, setTopSchoolsOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_qudrat_top_schools_v1', DEFAULT_TOP_SCHOOLS_OPTIONS)
  );
  const [resultEntryYearOptions, setResultEntryYearOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_qudrat_result_years_v1', DEFAULT_RESULT_ENTRY_YEAR_OPTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_qudrat_test_types_v1', DEFAULT_TEST_TYPE_OPTIONS).then(
      setTestTypeOptions
    );
    fetchCustomOptionsFromFirestore('custom_qudrat_top_schools_v1', DEFAULT_TOP_SCHOOLS_OPTIONS).then(
      setTopSchoolsOptions
    );
    fetchCustomOptionsFromFirestore(
      'custom_qudrat_result_years_v1',
      DEFAULT_RESULT_ENTRY_YEAR_OPTIONS
    ).then(setResultEntryYearOptions);
  }, []);

  // الاختيارات العليا قبل الضغط على OK: المسار، القسم، المرحلة فقط
  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : sectionOptions[0] || 'بنين'
  );

  // إخفاء مرحلة التمهيدي عند اختيار القسم بنين
  const visibleStageOptions = useMemo(
    () => filterStagesBySection(stageOptions, section),
    [stageOptions, section]
  );

  const [stage, setStage] = useState<string>(() =>
    visibleStageOptions.includes('ثانوي')
      ? 'ثانوي'
      : visibleStageOptions.includes('ابتدائي')
      ? 'ابتدائي'
      : visibleStageOptions[0] || 'ثانوي'
  );

  useEffect(() => {
    if (visibleStageOptions.length > 0 && !visibleStageOptions.includes(stage)) {
      setStage(
        visibleStageOptions.includes('ثانوي')
          ? 'ثانوي'
          : visibleStageOptions.includes('ابتدائي')
          ? 'ابتدائي'
          : visibleStageOptions[0]
      );
    }
  }, [visibleStageOptions, stage]);

  // عام إدخال النتيجة (بعد المرحلة)
  const [resultEntryYear, setResultEntryYear] = useState<string>(() =>
    resultEntryYearOptions.includes(academicYear)
      ? academicYear
      : resultEntryYearOptions[0] || '2025/2026'
  );

  useEffect(() => {
    if (!editingRecordId && resultEntryYearOptions.includes(academicYear)) {
      setResultEntryYear(academicYear);
    }
  }, [academicYear, resultEntryYearOptions]);

  // حالة الضغط على زر OK لإظهار حقول الإدخال التفصيلية بالأسفل
  const [isConfirmed, setIsConfirmed] = useState<boolean>(false);

  // الحقول التي تظهر بعد الضغط على OK:
  // 1. الرقم الوزاري (مدخل يدوي)
  // 2. نوع الاختبار (قدرات أو تحصيلي)
  // 3. الدرجة (مدخل يدوي)
  // 4. ترتيب المدرسة على مستوى إدارة التعليم (مدخل يدوي)
  // 5. ترتيب المدرسة على مستوى إدارة المملكة (مدخل يدوي)
  // 6. قائمة المدارس الأعلى أداء (اختيارات: داخل قائمة المدارس الأعلى أداء / خارج قائمة المدارس الأعلى أداء)
  const [ministryCode, setMinistryCode] = useState<string>('');
  const [testType, setTestType] = useState<string>(() => testTypeOptions[0] || 'قدرات');
  const [score, setScore] = useState<string>('');
  const [educationDeptRank, setEducationDeptRank] = useState<string>('');
  const [kingdomRank, setKingdomRank] = useState<string>('');
  const [topSchoolsListStatus, setTopSchoolsListStatus] = useState<string>(
    () => topSchoolsOptions[0] || 'داخل قائمة المدارس الأعلى أداء'
  );

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  // شاشة السجلات والفلاتر
  const [showRecordsView, setShowRecordsView] = useState<boolean>(false);
  const [filterSection, setFilterSection] = useState<string>('الكل');
  const [filterStage, setFilterStage] = useState<string>('الكل');
  const [filterTestType, setFilterTestType] = useState<string>('الكل');
  const [filterResultYear, setFilterResultYear] = useState<string>('الكل');

  const [managingField, setManagingField] = useState<
    'track' | 'section' | 'stage' | 'resultEntryYear' | 'testType' | 'topSchools' | null
  >(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // تخزين موحد على مستوى المجمع مع دعم الترحيل من المفاتيح القديمة المرتبطة بالعام
  const complexStorageKey = useMemo(
    () => `qudrat_tahsili_records_all_v2_${complexName}`,
    [complexName]
  );

  const firestoreDocId = useMemo(
    () => `qudrat_${(complexName || 'default').trim().replace(/[\/\s]+/g, '_')}`,
    [complexName]
  );

  const loadAllComplexRecords = (): QudratTahsiliRecord[] => {
    const map = new Map<string, QudratTahsiliRecord>();
    const addItems = (items: any[], fallbackYear?: string) => {
      if (!Array.isArray(items)) return;
      items.forEach((raw) => {
        if (!raw || !raw.id) return;
        const normalized: QudratTahsiliRecord = {
          ...raw,
          resultEntryYear: raw.resultEntryYear || raw.academicYear || fallbackYear || academicYear
        };
        if (!map.has(normalized.id)) {
          map.set(normalized.id, normalized);
        }
      });
    };

    try {
      const rawAll = localStorage.getItem(complexStorageKey);
      if (rawAll) addItems(JSON.parse(rawAll));
    } catch {}

    // ترحيل السجلات القديمة المحفوظة بمفاتيح سنوية منفصلة
    const candidateYears = Array.from(
      new Set([...DEFAULT_RESULT_ENTRY_YEAR_OPTIONS, academicYear])
    );
    candidateYears.forEach((yr) => {
      try {
        const legacyKey = getYearScopedStorageKey(`qudrat_tahsili_records_v1_${complexName}`, yr);
        const rawLegacy = localStorage.getItem(legacyKey);
        if (rawLegacy) addItems(JSON.parse(rawLegacy), yr);
      } catch {}
    });

    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  const [allComplexRecords, setAllComplexRecords] = useState<QudratTahsiliRecord[]>(() =>
    loadAllComplexRecords()
  );

  useEffect(() => {
    const localList = loadAllComplexRecords();
    setAllComplexRecords(localList);

    let cancelled = false;
    Promise.all([
      loadCloudRecords<QudratTahsiliRecord>('qudrat_tahsili_items', complexName),
      getDoc(doc(db, 'qudrat_tahsili_records', firestoreDocId))
        .then((snap) =>
          snap.exists() && !snap.data()?.migratedToItems && Array.isArray(snap.data()?.records)
            ? snap.data()?.records
            : []
        )
        .catch(() => [])
    ])
      .then(async ([cloudItems, legacyRemote]) => {
        if (cancelled) return;
        const normalizedCloud = cloudItems.map((r) => ({
          ...r,
          resultEntryYear: r.resultEntryYear || r.academicYear || academicYear
        }));
        const normalizedLegacy = legacyRemote
          .filter((r: any) => r && r.id)
          .map((r: any) => ({
            ...r,
            resultEntryYear: r.resultEntryYear || r.academicYear || academicYear
          }));
        const merged = await mergeAndBackfillCloudRecords(
          'qudrat_tahsili_items',
          [...localList, ...normalizedLegacy],
          normalizedCloud
        );
        if (normalizedLegacy.length > 0) {
          setDoc(
            doc(db, 'qudrat_tahsili_records', firestoreDocId),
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

  const persistAllRecords = (nextList: QudratTahsiliRecord[]) => {
    setAllComplexRecords(nextList);
    try {
      localStorage.setItem(complexStorageKey, JSON.stringify(nextList));
    } catch {}
  };

  // السجلات الظاهرة للعام الدراسي المحدد في الشريط العلوي (تشمل السجلات التي عام إدخال نتيجتها يطابق العام أو أُضيفت فيه)
  const savedRecords = useMemo(() => {
    return allComplexRecords.filter(
      (r) =>
        (r.resultEntryYear || r.academicYear) === academicYear ||
        r.academicYear === academicYear
    );
  }, [allComplexRecords, academicYear]);

  // عند الضغط على OK
  const handleConfirmOk = () => {
    setIsConfirmed(true);
  };

  // عند الضغط على حفظ
  const handleSaveRecord = () => {
    const newRecord: QudratTahsiliRecord = {
      id: editingRecordId || `qudrat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear,
      resultEntryYear: resultEntryYear || academicYear,
      track,
      section,
      stage,
      ministryCode: toEnglishDigits(ministryCode.trim()),
      testType,
      score: toEnglishDigits(score.trim()),
      educationDeptRank: toEnglishDigits(educationDeptRank.trim()),
      kingdomRank: toEnglishDigits(kingdomRank.trim()),
      topSchoolsListStatus,
      createdAt: new Date().toISOString()
    };

    let nextList: QudratTahsiliRecord[];
    if (editingRecordId) {
      nextList = allComplexRecords.map((r) => (r.id === editingRecordId ? newRecord : r));
      showToast('تم تحديث السجل في السجلات بنجاح');
    } else {
      nextList = [newRecord, ...allComplexRecords];
      showToast(`تم حفظ وتسجيل البيانات (عام ${toEnglishDigits(newRecord.resultEntryYear)}) في السجلات بنجاح`);
    }

    persistAllRecords(nextList);
    saveCloudRecord('qudrat_tahsili_items', newRecord);
    setEditingRecordId(null);
    setMinistryCode('');
    setScore('');
    setEducationDeptRank('');
    setKingdomRank('');
  };

  const handleEditRecord = (rec: QudratTahsiliRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setResultEntryYear(rec.resultEntryYear || rec.academicYear || resultEntryYearOptions[0] || '2025/2026');
    setMinistryCode(rec.ministryCode || '');
    setTestType(rec.testType || testTypeOptions[0] || 'قدرات');
    setScore(rec.score || '');
    setEducationDeptRank(rec.educationDeptRank || rec.companyRankStatus || '');
    setKingdomRank(rec.kingdomRank || rec.kingdomRankStatus || '');
    setTopSchoolsListStatus(
      rec.topSchoolsListStatus || topSchoolsOptions[0] || 'داخل قائمة المدارس الأعلى أداء'
    );
    setEditingRecordId(rec.id);
    setIsConfirmed(true);
    setShowRecordsView(false);
  };

  const handleDeleteRecord = (id: string) => {
    const nextList = allComplexRecords.filter((r) => r.id !== id);
    persistAllRecords(nextList);
    deleteCloudRecord('qudrat_tahsili_items', id);
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    showToast('تم حذف السجل من السجلات');
  };

  // السجلات المفلترة في شاشة السجلات
  const filteredRecords = useMemo(() => {
    const sourceList = filterResultYear === 'الكل' ? savedRecords : allComplexRecords;
    return sourceList.filter((r) => {
      if (filterSection !== 'الكل' && r.section !== filterSection) return false;
      if (filterStage !== 'الكل' && r.stage !== filterStage) return false;
      if (filterTestType !== 'الكل' && r.testType !== filterTestType) return false;
      if (
        filterResultYear !== 'الكل' &&
        (r.resultEntryYear || r.academicYear) !== filterResultYear
      ) {
        return false;
      }
      return true;
    });
  }, [savedRecords, allComplexRecords, filterSection, filterStage, filterTestType, filterResultYear]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center overflow-hidden"
      dir="rtl"
    >
      {/* إشعار عائم */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10020] bg-slate-900 text-white px-5 py-2.5 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2 text-xs sm:text-sm font-bold animate-in fade-in slide-in-from-top-3 duration-200">
          <Check size={16} className="text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* نافذة إدارة الخيارات */}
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
              : managingField === 'resultEntryYear'
              ? 'إدارة خيارات عام إدخال النتيجة'
              : managingField === 'testType'
              ? 'إدارة خيارات نوع الاختبار'
              : 'إدارة خيارات قائمة المدارس الأعلى أداء'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : managingField === 'resultEntryYear'
              ? resultEntryYearOptions
              : managingField === 'testType'
              ? testTypeOptions
              : topSchoolsOptions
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
            } else if (managingField === 'resultEntryYear') {
              setResultEntryYearOptions(newOpts);
              saveCustomOptions('custom_qudrat_result_years_v1', newOpts);
              if (!newOpts.includes(resultEntryYear)) setResultEntryYear(newOpts[0] || '');
            } else if (managingField === 'testType') {
              setTestTypeOptions(newOpts);
              saveCustomOptions('custom_qudrat_test_types_v1', newOpts);
              if (!newOpts.includes(testType)) setTestType(newOpts[0] || '');
            } else if (managingField === 'topSchools') {
              setTopSchoolsOptions(newOpts);
              saveCustomOptions('custom_qudrat_top_schools_v1', newOpts);
              if (!newOpts.includes(topSchoolsListStatus)) setTopSchoolsListStatus(newOpts[0] || '');
            }
          }}
        />
      )}

      {/* الحاوية الرئيسية ملء الشاشة */}
      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* 1. الشريط العلوي مع زر "السجلات" وزر "رجوع" */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <TrendingUp size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة قدرات وتحصيلي
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold mt-0.5">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {toEnglishDigits(academicYear)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* زر السجلات */}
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
                {toEnglishDigits(savedRecords.length)}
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

        {/* 2. المحتوى الرئيسي */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 custom-scrollbar">
          <div className="max-w-5xl mx-auto space-y-5">
            {!showRecordsView ? (
              <>
                {/* 1. الجزء الأول: المسار، القسم، المرحلة، عام إدخال النتيجة + زر OK */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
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
                      label="عام إدخال النتيجة"
                      value={resultEntryYear}
                      onChange={setResultEntryYear}
                      options={resultEntryYearOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('resultEntryYear')}
                    />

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

                {/* 2. الجزء الثاني: يظهر عند الضغط على OK */}
                {isConfirmed && (
                  <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-blue-600 text-white font-black text-xs sm:text-sm">
                          إدخال بيانات القدرات والتحصيلي
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          {track} • {section} • {stage}
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums-clean">
                          عام إدخال النتيجة: {toEnglishDigits(resultEntryYear)}
                        </span>
                      </div>

                      {editingRecordId && (
                        <span className="text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                          تعديل سجل محفوظ
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* 1. الرقم الوزاري (مدخل يدوي) */}
                      <div className="space-y-1.5">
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

                      {/* 2. نوع الاختبار (قدرات أو تحصيلي) */}
                      <ManagedSelectField
                        label="نوع الاختبار"
                        value={testType}
                        onChange={setTestType}
                        options={testTypeOptions}
                        isAdmin={isAdmin}
                        onManageClick={() => setManagingField('testType')}
                      />

                      {/* 3. الدرجة (مدخل يدوي مع تصنيف الأداء التلقائي) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                            <Award size={15} className="text-blue-600" />
                            <span>الدرجة</span>
                          </label>
                          <PerformanceTierBadge value={score} />
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={score}
                          onChange={(e) => setScore(toEnglishDigits(e.target.value))}
                          placeholder="أدخل الدرجة..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                      {/* 4. ترتيب المدرسة على مستوى إدارة التعليم (مدخل يدوي) */}
                      <div className="md:col-span-3 space-y-1.5">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          ترتيب المدرسة على مستوى إدارة التعليم
                        </label>
                        <input
                          type="text"
                          value={educationDeptRank}
                          onChange={(e) => setEducationDeptRank(toEnglishDigits(e.target.value))}
                          placeholder="أدخل ترتيب المدرسة..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      {/* 5. ترتيب المدرسة على مستوى إدارة المملكة (مدخل يدوي) */}
                      <div className="md:col-span-3 space-y-1.5">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          ترتيب المدرسة على مستوى إدارة المملكة
                        </label>
                        <input
                          type="text"
                          value={kingdomRank}
                          onChange={(e) => setKingdomRank(toEnglishDigits(e.target.value))}
                          placeholder="أدخل ترتيب المدرسة..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      {/* 6. قائمة المدارس الأعلى أداء (اختيارات: داخل قائمة المدارس الأعلى أداء / خارج قائمة المدارس الأعلى أداء) */}
                      <div className="md:col-span-4">
                        <ManagedSelectField
                          label="قائمة المدارس الأعلى أداء"
                          value={topSchoolsListStatus}
                          onChange={setTopSchoolsListStatus}
                          options={topSchoolsOptions}
                          isAdmin={isAdmin}
                          onManageClick={() => setManagingField('topSchools')}
                        />
                      </div>

                      {/* زر حفظ */}
                      <div className="md:col-span-2">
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
                )}

                {/* عرض سريع للسجلات المضافة أسفل نموذج الإدخال */}
                {savedRecords.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h3 className="text-sm sm:text-base font-black text-slate-800">
                        السجلات المحفوظة ({toEnglishDigits(savedRecords.length)})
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
                            <th className="py-2.5 px-3 text-center">عام إدخال النتيجة</th>
                            <th className="py-2.5 px-3 text-center">الرقم الوزاري</th>
                            <th className="py-2.5 px-3 text-center">نوع الاختبار</th>
                            <th className="py-2.5 px-3 text-center">الدرجة</th>
                            <th className="py-2.5 px-3 text-center">ترتيب إدارة التعليم</th>
                            <th className="py-2.5 px-3 text-center">ترتيب إدارة المملكة</th>
                            <th className="py-2.5 px-3">قائمة المدارس الأعلى أداء</th>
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
                                {rec.track} • {rec.section} • {rec.stage}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean">
                                  {toEnglishDigits(rec.resultEntryYear || rec.academicYear || '-')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-black text-slate-900 tabular-nums-clean">
                                {rec.ministryCode || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                                    rec.testType === 'قدرات'
                                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                      : 'bg-purple-50 text-purple-800 border border-purple-200'
                                  }`}
                                >
                                  {rec.testType}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-black text-emerald-700 tabular-nums-clean">
                                <div className="flex flex-col items-center gap-1">
                                  <span>{rec.score || '-'}</span>
                                  <PerformanceTierBadge value={rec.score} size="xs" />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center font-black text-slate-800 tabular-nums-clean">
                                {rec.educationDeptRank || rec.companyRankStatus || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-black text-slate-800 tabular-nums-clean">
                                {rec.kingdomRank || rec.kingdomRankStatus || '-'}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-700">
                                {rec.topSchoolsListStatus}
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
              /* ==================== شاشة "السجلات" الكاملة ==================== */
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                      <FileText size={20} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        سجلات القدرات والتحصيلي ({toEnglishDigits(savedRecords.length)})
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        جميع السجلات المحفوظة لنتائج وترتيب القدرات والتحصيلي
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

                {/* شريط الفلترة في السجلات */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-700">
                    <Filter size={15} className="text-indigo-600" />
                    <span>فلترة السجلات:</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        القسم
                      </label>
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

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        نوع الاختبار
                      </label>
                      <select
                        value={filterTestType}
                        onChange={(e) => setFilterTestType(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">الكل (قدرات وتحصيلي)</option>
                        {testTypeOptions.map((tt) => (
                          <option key={tt} value={tt}>
                            {tt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        عام إدخال النتيجة
                      </label>
                      <select
                        value={filterResultYear}
                        onChange={(e) => setFilterResultYear(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer tabular-nums-clean"
                      >
                        <option value="الكل">العام الحالي ({toEnglishDigits(academicYear)})</option>
                        {resultEntryYearOptions.map((yr) => (
                          <option key={yr} value={yr}>
                            {toEnglishDigits(yr)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* جدول جميع السجلات */}
                {filteredRecords.length === 0 ? (
                  <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">
                    لا توجد سجلات محفوظة حتى الآن.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs sm:text-sm text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                          <th className="py-2.5 px-3 text-center">#</th>
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                          <th className="py-2.5 px-3 text-center">عام إدخال النتيجة</th>
                          <th className="py-2.5 px-3 text-center">الرقم الوزاري</th>
                          <th className="py-2.5 px-3 text-center">نوع الاختبار</th>
                          <th className="py-2.5 px-3 text-center">الدرجة</th>
                          <th className="py-2.5 px-3 text-center">ترتيب إدارة التعليم</th>
                          <th className="py-2.5 px-3 text-center">ترتيب إدارة المملكة</th>
                          <th className="py-2.5 px-3">قائمة المدارس الأعلى أداء</th>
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
                              {rec.track} • {rec.section} • {rec.stage}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-black tabular-nums-clean">
                                {toEnglishDigits(rec.resultEntryYear || rec.academicYear || '-')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-slate-900 tabular-nums-clean">
                              {rec.ministryCode || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                                  rec.testType === 'قدرات'
                                    ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                    : 'bg-purple-50 text-purple-800 border border-purple-200'
                                }`}
                              >
                                {rec.testType}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-emerald-700 tabular-nums-clean">
                              <div className="flex flex-col items-center gap-1">
                                <span>{rec.score || '-'}</span>
                                <PerformanceTierBadge value={rec.score} size="xs" />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-slate-800 tabular-nums-clean">
                              {rec.educationDeptRank || rec.companyRankStatus || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-slate-800 tabular-nums-clean">
                              {rec.kingdomRank || rec.kingdomRankStatus || '-'}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-700">
                              {rec.topSchoolsListStatus}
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
