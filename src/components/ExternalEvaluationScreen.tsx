import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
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
  Layers
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { DecimalPercentageField } from './NafesScreen';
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
import { getYearScopedStorageKey } from '../lib/api';

interface ExternalEvaluationScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export type ExternalEvalModeType = 'عام' | 'تفصيلي';

export interface ExternalEvalRecord {
  id: string;
  complexName: string;
  academicYear: string;
  track: string;
  section: string;
  stage: string;
  mode: ExternalEvalModeType;
  // حقول العام
  mainElement?: string;
  generalRatingPercentage?: string;
  // حقول التفصيلي (الإدارة المدرسية فقط وتحتها: تخطيط، قيادة العملية التعليمية، المجتمع المدرسي، التطوير المدرسي)
  planningPercentage?: string;
  leadershipPercentage?: string;
  communityPercentage?: string;
  developmentPercentage?: string;
  createdAt: string;
}

const DEFAULT_MAIN_ELEMENTS = [
  'إدارة مدرسية',
  'تعليم وتعلم',
  'نواتج تعلم',
  'بيئة مدرسية'
];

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
  const [mainElementsOptions, setMainElementsOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_ext_eval_main_elements_v1', DEFAULT_MAIN_ELEMENTS)
  );
  const [percentageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_decimal_percentages_v1', DEFAULT_PERCENTAGE_OPTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_ext_eval_main_elements_v1', DEFAULT_MAIN_ELEMENTS).then(
      setMainElementsOptions
    );
  }, []);

  // الاختيارات العليا: المسار، القسم، المرحلة، ونوع العرض (عام أو تفصيلي)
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

  const [mode, setMode] = useState<ExternalEvalModeType>('عام');
  const [isConfirmed, setIsConfirmed] = useState<boolean>(false);

  // حقول الوضع "عام"
  const [mainElement, setMainElement] = useState<string>(
    () => mainElementsOptions[0] || 'إدارة مدرسية'
  );
  const [generalRatingPercentage, setGeneralRatingPercentage] = useState<string>('90%');

  // حقول الوضع "تفصيلي" (الإدارة المدرسية فقط وتحتها: تخطيط، قيادة العملية التعليمية، المجتمع المدرسي، التطوير المدرسي)
  const [planningPercentage, setPlanningPercentage] = useState<string>('90%');
  const [leadershipPercentage, setLeadershipPercentage] = useState<string>('90%');
  const [communityPercentage, setCommunityPercentage] = useState<string>('90%');
  const [developmentPercentage, setDevelopmentPercentage] = useState<string>('90%');

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  // شاشة السجلات والفلاتر
  const [showRecordsView, setShowRecordsView] = useState<boolean>(false);
  const [filterSection, setFilterSection] = useState<string>('الكل');
  const [filterStage, setFilterStage] = useState<string>('الكل');
  const [filterMode, setFilterMode] = useState<string>('الكل');

  const [managingField, setManagingField] = useState<
    'track' | 'section' | 'stage' | 'mainElements' | null
  >(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // تخزين السجلات
  const storageKey = useMemo(
    () => getYearScopedStorageKey(`external_eval_records_v1_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const loadSavedRecords = (): ExternalEvalRecord[] => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  };

  const [savedRecords, setSavedRecords] = useState<ExternalEvalRecord[]>(() =>
    loadSavedRecords()
  );

  useEffect(() => {
    setSavedRecords(loadSavedRecords());
  }, [storageKey]);

  const persistRecords = (nextList: ExternalEvalRecord[]) => {
    setSavedRecords(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {}
  };

  const handleConfirmOk = () => {
    setIsConfirmed(true);
  };

  const handleSaveRecord = () => {
    const newRecord: ExternalEvalRecord = {
      id: editingRecordId || `ext_eval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear,
      track,
      section,
      stage,
      mode,
      ...(mode === 'عام'
        ? {
            mainElement,
            generalRatingPercentage: generalRatingPercentage || '0%'
          }
        : {
            mainElement: 'الإدارة المدرسية',
            planningPercentage: planningPercentage || '0%',
            leadershipPercentage: leadershipPercentage || '0%',
            communityPercentage: communityPercentage || '0%',
            developmentPercentage: developmentPercentage || '0%'
          }),
      createdAt: new Date().toISOString()
    };

    let nextList: ExternalEvalRecord[];
    if (editingRecordId) {
      nextList = savedRecords.map((r) => (r.id === editingRecordId ? newRecord : r));
      showToast('تم تحديث سجل التقويم الخارجي بنجاح');
    } else {
      nextList = [newRecord, ...savedRecords];
      showToast(`تم حفظ سجل التقويم الخارجي (${mode}) في السجلات بنجاح`);
    }

    persistRecords(nextList);
    setEditingRecordId(null);
  };

  const handleEditRecord = (rec: ExternalEvalRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setMode(rec.mode);
    if (rec.mode === 'عام') {
      setMainElement(rec.mainElement || mainElementsOptions[0] || 'إدارة مدرسية');
      setGeneralRatingPercentage(rec.generalRatingPercentage || '90%');
    } else {
      setPlanningPercentage(rec.planningPercentage || '90%');
      setLeadershipPercentage(rec.leadershipPercentage || '90%');
      setCommunityPercentage(rec.communityPercentage || '90%');
      setDevelopmentPercentage(rec.developmentPercentage || '90%');
    }
    setEditingRecordId(rec.id);
    setIsConfirmed(true);
    setShowRecordsView(false);
  };

  const handleDeleteRecord = (id: string) => {
    const nextList = savedRecords.filter((r) => r.id !== id);
    persistRecords(nextList);
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    showToast('تم حذف سجل التقويم الخارجي');
  };

  const filteredRecords = useMemo(() => {
    return savedRecords.filter((r) => {
      if (filterSection !== 'الكل' && r.section !== filterSection) return false;
      if (filterStage !== 'الكل' && r.stage !== filterStage) return false;
      if (filterMode !== 'الكل' && r.mode !== filterMode) return false;
      return true;
    });
  }, [savedRecords, filterSection, filterStage, filterMode]);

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
              : 'إدارة خيارات العناصر الرئيسية'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : mainElementsOptions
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
            } else if (managingField === 'mainElements') {
              setMainElementsOptions(newOpts);
              saveCustomOptions('custom_ext_eval_main_elements_v1', newOpts);
              if (!newOpts.includes(mainElement)) setMainElement(newOpts[0] || '');
            }
          }}
        />
      )}

      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* الشريط العلوي */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <Award size={22} />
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

        {/* المحتوى الرئيسي */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 custom-scrollbar">
          <div className="max-w-5xl mx-auto space-y-5">
            {!showRecordsView ? (
              <>
                {/* 1. الجزء الأول: المسار، القسم، المرحلة، عام أو تفصيلي، وزر OK */}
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

                    {/* عام أو تفصيلي */}
                    <div className="space-y-1.5">
                      <label className="block text-xs sm:text-sm font-black text-slate-800">
                        نوع التقويم
                      </label>
                      <select
                        value={mode}
                        onChange={(e) => setMode(e.target.value as ExternalEvalModeType)}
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
                          بيانات التقويم الخارجي ({mode})
                        </span>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          {track} • {section} • {stage}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                        {(['عام', 'تفصيلي'] as ExternalEvalModeType[]).map((mOpt) => (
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
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                          {/* عناصر رئيسية (إدارة مدرسية / تعليم وتعلم / نواتج تعلم / بيئة مدرسية) */}
                          <div className="md:col-span-4">
                            <ManagedSelectField
                              label="عناصر رئيسية"
                              value={mainElement}
                              onChange={setMainElement}
                              options={mainElementsOptions}
                              isAdmin={isAdmin}
                              onManageClick={() => setManagingField('mainElements')}
                            />
                          </div>

                          {/* التقدير العام (نسبة اختياري وممكن تكون نسبة عشرية) */}
                          <div className="md:col-span-6">
                            <DecimalPercentageField
                              label="التقدير العام (نسبة اختياري وتشمل النسب العشرية)"
                              value={generalRatingPercentage}
                              onChange={setGeneralRatingPercentage}
                              options={percentageOptions}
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
                    ) : (
                      /* ==================== الوضع التفصيلي: الإدارة المدرسية فقط وتحتها الـ 4 بنود ==================== */
                      <div className="space-y-4">
                        {/* عنوان الإدارة المدرسية */}
                        <div className="p-4 rounded-xl bg-gradient-to-l from-blue-600 to-indigo-600 text-white flex items-center gap-3 shadow-xs">
                          <div className="p-2 bg-white/15 rounded-xl">
                            <Building2 size={20} />
                          </div>
                          <div>
                            <h3 className="text-sm sm:text-base font-black">الإدارة المدرسية</h3>
                            <p className="text-xs font-bold text-blue-100">
                              حدد نسب التقييم لبنود الإدارة المدرسية التفصيلية:
                            </p>
                          </div>
                        </div>

                        {/* البنود الأربعة تحت الإدارة المدرسية */}
                        <div className="grid grid-cols-1 gap-4">
                          {/* 1. تخطيط */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-4 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <Layers size={18} className="text-blue-600 shrink-0" />
                              <span>تخطيط</span>
                            </div>
                            <div className="md:col-span-8">
                              <DecimalPercentageField
                                label="تقدير بند التخطيط"
                                value={planningPercentage}
                                onChange={setPlanningPercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>

                          {/* 2. قيادة العملية التعليمية */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-4 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <Layers size={18} className="text-emerald-600 shrink-0" />
                              <span>قيادة العملية التعليمية</span>
                            </div>
                            <div className="md:col-span-8">
                              <DecimalPercentageField
                                label="تقدير بند قيادة العملية التعليمية"
                                value={leadershipPercentage}
                                onChange={setLeadershipPercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>

                          {/* 3. المجتمع المدرسي */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-4 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <Layers size={18} className="text-amber-600 shrink-0" />
                              <span>المجتمع المدرسي</span>
                            </div>
                            <div className="md:col-span-8">
                              <DecimalPercentageField
                                label="تقدير بند المجتمع المدرسي"
                                value={communityPercentage}
                                onChange={setCommunityPercentage}
                                options={percentageOptions}
                              />
                            </div>
                          </div>

                          {/* 4. التطوير المدرسي */}
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-4 flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base">
                              <Layers size={18} className="text-purple-600 shrink-0" />
                              <span>التطوير المدرسي</span>
                            </div>
                            <div className="md:col-span-8">
                              <DecimalPercentageField
                                label="تقدير بند التطوير المدرسي"
                                value={developmentPercentage}
                                onChange={setDevelopmentPercentage}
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

                {/* السجلات المحفوظة أسفل النموذج */}
                {savedRecords.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h3 className="text-sm sm:text-base font-black text-slate-800">
                        سجلات التقويم الخارجي المحفوظة ({toEnglishDigits(savedRecords.length)})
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
                            <th className="py-2.5 px-3 text-center">النوع</th>
                            <th className="py-2.5 px-3">العناصر والتقديرات</th>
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
                                      العنصر الرئيسي: <strong>{rec.mainElement}</strong>
                                    </span>
                                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                                      التقدير العام: {rec.generalRatingPercentage}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    <div className="text-xs font-black text-blue-700">
                                      الإدارة المدرسية:
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-900 border border-blue-200">
                                        تخطيط: <strong>{rec.planningPercentage}</strong>
                                      </span>
                                      <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
                                        قيادة العملية التعليمية: <strong>{rec.leadershipPercentage}</strong>
                                      </span>
                                      <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                                        المجتمع المدرسي: <strong>{rec.communityPercentage}</strong>
                                      </span>
                                      <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-900 border border-purple-200">
                                        التطوير المدرسي: <strong>{rec.developmentPercentage}</strong>
                                      </span>
                                    </div>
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
                        سجلات بطاقة التقويم الخارجي ({toEnglishDigits(savedRecords.length)})
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        كافة سجلات التقويم الخارجي المحفوظة (العامة والتفصيلية)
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
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                          <th className="py-2.5 px-3 text-center">النوع</th>
                          <th className="py-2.5 px-3">العناصر والتقديرات</th>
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
                                    العنصر الرئيسي: <strong>{rec.mainElement}</strong>
                                  </span>
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                                    التقدير العام: {rec.generalRatingPercentage}
                                  </span>
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <div className="text-xs font-black text-blue-700">
                                    الإدارة المدرسية:
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-900 border border-blue-200">
                                      تخطيط: <strong>{rec.planningPercentage}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
                                      قيادة العملية التعليمية: <strong>{rec.leadershipPercentage}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                                      المجتمع المدرسي: <strong>{rec.communityPercentage}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-900 border border-purple-200">
                                      التطوير المدرسي: <strong>{rec.developmentPercentage}</strong>
                                    </span>
                                  </div>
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
