import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  X,
  Save,
  Trash2,
  Check,
  UserCheck,
  FileText,
  ArrowRight,
  Edit2,
  Filter,
  Users,
  Search
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { normalizeArabic, toEnglishDigits } from '../lib/arabicUtils';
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
  TeacherRecord,
  AdminRecord,
  getAllStaffTeachers,
  getAllStaffAdmins,
  getYearScopedStorageKey
} from '../lib/api';
import {
  loadCloudRecords,
  saveCloudRecord,
  deleteCloudRecord,
  mergeAndBackfillCloudRecords
} from '../lib/cloudPersistence';

interface AbsenceLogScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export type AbsenceExcuseType = 'بعذر' | 'بدون عذر';

export interface AbsenceLogRecord {
  id: string;
  complexName: string;
  academicYear: string;
  track: string;
  section: string;
  stage: string;
  personName: string;
  personRole: 'معلم' | 'إداري';
  absenceType: AbsenceExcuseType;
  absenceDate: string;
  createdAt: string;
}

interface StaffMemberOption {
  name: string;
  role: 'معلم' | 'إداري';
  track: string;
  section: string;
  stage: string;
}

export const AbsenceLogScreen: React.FC<AbsenceLogScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  // خيارات المسار والقسم والمرحلة
  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_ADMIN_SECTIONS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_stages_v2', DEFAULT_UNIFIED_STAGES)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
  }, []);

  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : sectionOptions[0] || 'بنين'
  );

  // عند اختيار القسم بنين لا تظهر في اختيارات المرحلة التمهيدي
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

  // جلب المعلمين والإداريين
  const [teachersList, setTeachersList] = useState<TeacherRecord[]>([]);
  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getAllStaffTeachers(complexName, academicYear).catch(() => [] as TeacherRecord[]),
      getAllStaffAdmins(complexName, academicYear).catch(() => [] as AdminRecord[])
    ]).then(([tList, aList]) => {
      if (!cancelled) {
        setTeachersList(tList);
        setAdminsList(aList);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [complexName, academicYear]);

  // تصفية المعلمين والإداريين حسب القسم والمرحلة والمسار
  const filteredStaffMembers = useMemo(() => {
    const normSec = normalizeArabic(section || '');
    const normStg = normalizeArabic(stage || '');
    const normTrk = normalizeArabic(track || '').replace(/^مسار\s+/, '');

    const allMembers: StaffMemberOption[] = [];

    teachersList.forEach((t) => {
      const name = (t.name || '').trim();
      if (!name) return;
      allMembers.push({
        name,
        role: 'معلم',
        track: t.track || '',
        section: t.section || '',
        stage: t.stage || ''
      });
    });

    adminsList.forEach((a) => {
      const name = (a.name || '').trim();
      if (!name) return;
      allMembers.push({
        name,
        role: 'إداري',
        track: a.track || '',
        section: a.section || '',
        stage: a.stage || ''
      });
    });

    const matchesSection = (m: StaffMemberOption) => {
      const mSec = normalizeArabic(m.section || '');
      const mStg = normalizeArabic(m.stage || '');
      if (normSec === 'بنين') {
        if (mSec.includes('بنات') || mStg.includes('بنات')) return false;
        return mSec.includes('بنين') || mStg.includes('بنين') || !mSec;
      }
      if (normSec === 'بنات') {
        if (mSec.includes('بنين') || mStg.includes('بنين')) return false;
        return mSec.includes('بنات') || mStg.includes('بنات') || !mSec;
      }
      return !mSec || mSec === normSec || mSec.includes(normSec) || normSec.includes(mSec);
    };

    const matchesStage = (m: StaffMemberOption) => {
      if (!normStg || normStg.includes('جميع')) return true;
      const mStg = normalizeArabic(m.stage || '');
      if (!mStg || mStg.includes('جميع') || mStg.includes('اداره')) return true;
      return mStg === normStg || mStg.includes(normStg) || normStg.includes(mStg);
    };

    const matchesTrack = (m: StaffMemberOption) => {
      const mTrk = normalizeArabic(m.track || '').replace(/^مسار\s+/, '');
      if (!mTrk || mTrk === 'عام' || mTrk.includes('جميع')) return true;
      return mTrk === normTrk || mTrk.includes(normTrk) || normTrk.includes(mTrk);
    };

    let matched = allMembers.filter(
      (m) => matchesSection(m) && matchesStage(m) && matchesTrack(m)
    );
    if (matched.length === 0) {
      matched = allMembers.filter((m) => matchesSection(m) && matchesStage(m));
    }
    if (matched.length === 0) {
      matched = allMembers.filter((m) => matchesSection(m));
    }
    if (matched.length === 0) {
      matched = allMembers;
    }

    // إزالة التكرار بالاسم مع الاحتفاظ بالنوع (معلم / إداري)
    const uniqueMap = new Map<string, StaffMemberOption>();
    matched.forEach((m) => {
      const key = normalizeArabic(m.name);
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, m);
      }
    });

    return Array.from(uniqueMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'ar')
    );
  }, [teachersList, adminsList, section, stage, track]);

  // حالات تسجيل الغياب عند الضغط على اسم المعلم أو الإداري
  const [selectedPersonName, setSelectedPersonName] = useState<string>('');
  const [selectedPersonRole, setSelectedPersonRole] = useState<'معلم' | 'إداري'>('معلم');
  const [absenceType, setAbsenceType] = useState<AbsenceExcuseType>('بعذر');
  const [absenceDate, setAbsenceDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [staffSearchQuery, setStaffSearchQuery] = useState<string>('');

  // شاشة السجلات والفلاتر
  const [showRecordsView, setShowRecordsView] = useState<boolean>(false);
  const [filterSection, setFilterSection] = useState<string>('الكل');
  const [filterStage, setFilterStage] = useState<string>('الكل');
  const [filterAbsenceType, setFilterAbsenceType] = useState<string>('الكل');
  const [managingField, setManagingField] = useState<'track' | 'section' | 'stage' | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // تخزين سجلات الغياب
  const storageKey = useMemo(
    () => getYearScopedStorageKey(`absence_log_records_v1_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const loadSavedRecords = (): AbsenceLogRecord[] => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  };

  const [savedRecords, setSavedRecords] = useState<AbsenceLogRecord[]>(() =>
    loadSavedRecords()
  );

  // جلب السجلات الدائمة من Firestore ودمج/رفع أي سجلات محلية قديمة تلقائياً
  useEffect(() => {
    const localList = loadSavedRecords();
    setSavedRecords(localList);

    let cancelled = false;
    loadCloudRecords<AbsenceLogRecord>('absence_log_records', complexName, academicYear)
      .then((remoteList) =>
        mergeAndBackfillCloudRecords('absence_log_records', localList, remoteList)
      )
      .then((merged) => {
        if (cancelled) return;
        setSavedRecords(merged);
        try {
          localStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {}
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [storageKey, complexName, academicYear]);

  const persistRecords = (nextList: AbsenceLogRecord[]) => {
    setSavedRecords(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {}
  };

  // عند الضغط على أي اسم معلم أو إداري
  const handleSelectPerson = (personName: string, role?: 'معلم' | 'إداري') => {
    setSelectedPersonName(personName);
    if (role) {
      setSelectedPersonRole(role);
    } else {
      const found = filteredStaffMembers.find(
        (m) => normalizeArabic(m.name) === normalizeArabic(personName)
      );
      setSelectedPersonRole(found?.role || 'معلم');
    }
    setEditingRecordId(null);
    if (!absenceDate) {
      setAbsenceDate(new Date().toISOString().slice(0, 10));
    }
  };

  // حفظ الغياب في السجلات
  const handleSaveAbsence = () => {
    if (!selectedPersonName.trim()) {
      showToast('يرجى اختيار أو الضغط على اسم المعلم أو الإداري أولاً');
      return;
    }

    const effectiveDate = absenceDate || new Date().toISOString().slice(0, 10);

    const newRecord: AbsenceLogRecord = {
      id: editingRecordId || `absence_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear,
      track,
      section,
      stage,
      personName: selectedPersonName.trim(),
      personRole: selectedPersonRole,
      absenceType,
      absenceDate: effectiveDate,
      createdAt: new Date().toISOString()
    };

    let nextList: AbsenceLogRecord[];
    if (editingRecordId) {
      nextList = savedRecords.map((r) => (r.id === editingRecordId ? newRecord : r));
      showToast(`تم تحديث غياب «${selectedPersonName}» في السجلات بنجاح`);
    } else {
      nextList = [newRecord, ...savedRecords];
      showToast(`تم حفظ غياب «${selectedPersonName}» (${absenceType}) في السجلات بنجاح`);
    }

    persistRecords(nextList);
    saveCloudRecord('absence_log_records', newRecord);
    setEditingRecordId(null);
  };

  const handleEditRecord = (rec: AbsenceLogRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setSelectedPersonName(rec.personName);
    setSelectedPersonRole(rec.personRole);
    setAbsenceType(rec.absenceType);
    setAbsenceDate(rec.absenceDate);
    setEditingRecordId(rec.id);
    setShowRecordsView(false);
  };

  const handleDeleteRecord = (id: string) => {
    const nextList = savedRecords.filter((r) => r.id !== id);
    persistRecords(nextList);
    deleteCloudRecord('absence_log_records', id);
    if (editingRecordId === id) {
      setEditingRecordId(null);
    }
    showToast('تم حذف سجل الغياب');
  };

  const displayedStaffMembers = useMemo(() => {
    if (!staffSearchQuery.trim()) return filteredStaffMembers;
    const normQ = normalizeArabic(staffSearchQuery.trim());
    return filteredStaffMembers.filter((m) =>
      normalizeArabic(m.name).includes(normQ)
    );
  }, [filteredStaffMembers, staffSearchQuery]);

  // سجلات الغياب المفلترة في شاشة السجلات
  const filteredAbsenceRecords = useMemo(() => {
    return savedRecords.filter((r) => {
      if (filterSection !== 'الكل' && r.section !== filterSection) return false;
      if (filterStage !== 'الكل' && r.stage !== filterStage) return false;
      if (filterAbsenceType !== 'الكل' && r.absenceType !== filterAbsenceType) return false;
      return true;
    });
  }, [savedRecords, filterSection, filterStage, filterAbsenceType]);

  // الغيابات المسجلة للشخص المختار حالياً
  const selectedPersonAbsences = useMemo(() => {
    if (!selectedPersonName.trim()) return [];
    const normTarget = normalizeArabic(selectedPersonName.trim());
    return savedRecords.filter(
      (r) => normalizeArabic(r.personName) === normTarget
    );
  }, [savedRecords, selectedPersonName]);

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
              : 'إدارة خيارات المرحلة'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : stageOptions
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
              <Calendar size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة سجل الغياب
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
                {/* 1. اختيار المسار والقسم والمرحلة واسم المعلم أو الإداري */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                    <ManagedSelectField
                      label="المسار"
                      value={track}
                      onChange={(val) => {
                        setTrack(val);
                        setSelectedPersonName('');
                      }}
                      options={trackOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('track')}
                    />

                    <ManagedSelectField
                      label="القسم"
                      value={section}
                      onChange={(val) => {
                        setSection(val);
                        setSelectedPersonName('');
                      }}
                      options={sectionOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('section')}
                    />

                    <ManagedSelectField
                      label="المرحلة"
                      value={stage}
                      onChange={(val) => {
                        setStage(val);
                        setSelectedPersonName('');
                      }}
                      options={visibleStageOptions}
                      isAdmin={isAdmin}
                      onManageClick={() => setManagingField('stage')}
                    />

                    {/* القائمة المنسدلة لاختيار اسم المعلم أو الإداري حسب القسم والمرحلة */}
                    <div className="space-y-1.5">
                      <label className="block text-xs sm:text-sm font-black text-slate-800">
                        اسم المعلم أو الإداري
                      </label>
                      {filteredStaffMembers.length > 0 ? (
                        <select
                          value={selectedPersonName}
                          onChange={(e) => handleSelectPerson(e.target.value)}
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                        >
                          <option value="">-- اختر اسم المعلم أو الإداري --</option>
                          {filteredStaffMembers.map((m) => (
                            <option key={`${m.role}_${m.name}`} value={m.name}>
                              {m.name} ({m.role})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={selectedPersonName}
                          onChange={(e) => handleSelectPerson(e.target.value)}
                          placeholder="اكتب اسم المعلم أو الإداري..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. عند الضغط على أي اسم: يظهر "غياب" وتحتها "بعذر" / "بدون عذر" + تحديد نوع الغياب + تاريخ الغياب + زر حفظ */}
                {selectedPersonName.trim() !== '' && (
                  <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="px-3 py-1 rounded-xl bg-rose-600 text-white font-black text-sm">
                          غياب
                        </span>
                        <h2 className="text-sm sm:text-base font-black text-slate-900">
                          {selectedPersonName}
                        </h2>
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          {selectedPersonRole} • {section} • {stage}
                        </span>
                      </div>

                      {editingRecordId && (
                        <span className="text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                          تعديل سجل غياب محفوظ
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-end">
                      {/* غياب وتحتها بعذر / بدون عذر بعلامة صح */}
                      <div className="md:col-span-6 space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          غياب (حدد نوع الغياب):
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          {(['بعذر', 'بدون عذر'] as AbsenceExcuseType[]).map((typeOpt) => {
                            const isChecked = absenceType === typeOpt;
                            const activeStyle =
                              typeOpt === 'بعذر'
                                ? isChecked
                                  ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                  : 'bg-white hover:bg-amber-50 text-slate-800 border-slate-300'
                                : isChecked
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                : 'bg-white hover:bg-rose-50 text-slate-800 border-slate-300';

                            return (
                              <button
                                key={typeOpt}
                                type="button"
                                onClick={() => setAbsenceType(typeOpt)}
                                className={`py-3 px-4 rounded-xl border-2 font-black text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer ${activeStyle}`}
                              >
                                <span
                                  className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                                    isChecked
                                      ? 'bg-white text-slate-900 border-white'
                                      : 'bg-slate-100 border-slate-300 text-transparent'
                                  }`}
                                >
                                  <Check size={14} strokeWidth={3} />
                                </span>
                                <span>{typeOpt}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* تاريخ الغياب */}
                      <div className="md:col-span-4 space-y-2">
                        <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                          <Calendar size={16} className="text-blue-600" />
                          <span>تاريخ الغياب</span>
                        </label>
                        <input
                          type="date"
                          value={absenceDate}
                          onChange={(e) => setAbsenceDate(e.target.value)}
                          className="w-full py-3 px-3.5 bg-white border-2 border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                        />
                      </div>

                      {/* زر حفظ */}
                      <div className="md:col-span-2">
                        <button
                          type="button"
                          onClick={handleSaveAbsence}
                          className="w-full py-3 px-5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                        >
                          <Save size={18} />
                          <span>حفظ</span>
                        </button>
                      </div>
                    </div>

                    {/* عرض الغيابات المسجلة سابقاً لهذا الاسم إن وجدت */}
                    {selectedPersonAbsences.length > 0 && (
                      <div className="pt-4 border-t border-slate-100 space-y-2">
                        <div className="text-xs font-black text-slate-600">
                          سجل غيابات «{selectedPersonName}» المحفوظة ({toEnglishDigits(selectedPersonAbsences.length)}):
                        </div>
                        <div className="flex flex-col space-y-2">
                          {selectedPersonAbsences.map((rec) => (
                            <div
                              key={rec.id}
                              className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-slate-900">{rec.personName}</span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-lg font-black ${
                                    rec.absenceType === 'بعذر'
                                      ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                      : 'bg-rose-100 text-rose-900 border border-rose-200'
                                  }`}
                                >
                                  غياب {rec.absenceType}
                                </span>
                                <span className="text-slate-600 tabular-nums-clean">
                                  بتاريخ: {rec.absenceDate}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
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
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* ==================== شاشة "السجلات" لعرض كل الغيابات المسجلة ==================== */
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                      <FileText size={20} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        سجلات الغياب المسجلة ({toEnglishDigits(savedRecords.length)})
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        بيان كافة الغيابات المسجلة للمعلمين والإداريين مع نوع الغياب والتاريخ
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowRecordsView(false)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer"
                  >
                    <ArrowRight size={16} />
                    <span>العودة لتسجيل الغياب</span>
                  </button>
                </div>

                {/* شريط الفلترة في السجلات */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-700">
                    <Filter size={15} className="text-indigo-600" />
                    <span>فلترة سجلات الغياب:</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                        نوع الغياب
                      </label>
                      <select
                        value={filterAbsenceType}
                        onChange={(e) => setFilterAbsenceType(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">الكل (بعذر وبدون عذر)</option>
                        <option value="بعذر">بعذر</option>
                        <option value="بدون عذر">بدون عذر</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* قائمة جميع الغيابات المسجلة */}
                {filteredAbsenceRecords.length === 0 ? (
                  <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">
                    لا توجد غيابات مسجلة في السجلات حتى الآن.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs sm:text-sm text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                          <th className="py-2.5 px-3 text-center w-12">#</th>
                          <th className="py-2.5 px-3">اسم المعلم / الإداري</th>
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                          <th className="py-2.5 px-3 text-center">نوع الغياب</th>
                          <th className="py-2.5 px-3 text-center">تاريخ الغياب</th>
                          <th className="py-2.5 px-3 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAbsenceRecords.map((rec, i) => (
                          <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                            <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean">
                              {toEnglishDigits(i + 1)}
                            </td>
                            <td className="py-2.5 px-3 font-black text-slate-900">
                              <div className="flex items-center gap-2">
                                <span>{rec.personName}</span>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-md font-black ${
                                    rec.personRole === 'معلم'
                                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {rec.personRole}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-600 text-xs">
                              {rec.track} • {rec.section} • {rec.stage}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold ${
                                  rec.absenceType === 'بعذر'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                                }`}
                              >
                                <Check size={12} strokeWidth={3} />
                                <span>غياب {rec.absenceType}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-indigo-800 tabular-nums-clean">
                              {rec.absenceDate}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditRecord(rec)}
                                  className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit2 size={13} />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(rec.id)}
                                  className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={13} />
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
