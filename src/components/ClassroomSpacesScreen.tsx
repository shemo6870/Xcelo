import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Maximize,
  X,
  Plus,
  Save,
  Trash2,
  Check,
  Building2,
  Layers,
  Hash,
  Ruler,
  Armchair,
  Droplets,
  FileText,
  Filter,
  Edit2,
  ArrowRight
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { normalizeArabic, toEnglishDigits } from '../lib/arabicUtils';
import {
  DEFAULT_TRACKS,
  DEFAULT_STUDENT_SECTIONS,
  DEFAULT_UNIFIED_STAGES,
  filterStagesBySection,
  loadCustomOptions,
  saveCustomOptions,
  fetchCustomOptionsFromFirestore
} from '../lib/customOptions';
import { getYearScopedStorageKey } from '../lib/api';
import {
  loadCloudRecords,
  saveCloudRecord,
  deleteCloudRecord,
  mergeAndBackfillCloudRecords
} from '../lib/cloudPersistence';

interface ClassroomSpacesScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export const FLOOR_OPTIONS = ['الأرضي', 'الأول', 'الثاني'];

export const CODE_LETTER_OPTIONS = ['G', 'F', 'S'];

export const DEFAULT_FACILITY_TYPE_OPTIONS = [
  'فصل',
  'غرفه تحكم',
  'مكتب مدير',
  'مكتب سكرتير',
  'مكتب مشرف مقيم',
  'مصادر تعلم',
  'معمل حاسب',
  'معمل كيمياء',
  'معمل احياء',
  'معمل فيزياء',
  'مكتب وكيل',
  'مكتب رائد نشاط',
  'مكتب موجه طلابي',
  'مسبح',
  'مسرح',
  'قاعة الاجتماعات',
  'دورة المياه',
  'مكتب منسق خدمات مسانده',
  'دوره مياه',
  'مكتب مدير مجمع',
  'مكتب قبول وتسجيل',
  'غرفه حراسه',
  'غرفه اجتماعات',
  'مستودع',
  'غرفه اداريه'
];

export type FacilityStatusType = 'متاح' | 'قيد الصيانة' | 'مغلق';

export const FACILITY_STATUS_OPTIONS: FacilityStatusType[] = [
  'متاح',
  'قيد الصيانة',
  'مغلق'
];

export interface ClassroomSpaceItem {
  id: string;
  complexName: string;
  academicYear: string;
  track: string;
  section: string;
  stage: string;
  floor: string;
  codeLetter: string;
  codeNumber: string;
  facilityType: string;
  roomLength: string;
  roomWidth: string;
  chairsCount: string;
  stallsCount?: string; // عدد العيون لدورة المياه
  status: FacilityStatusType;
  createdAt: string;
}

export const getAutoCodeLetterForFloor = (floor: string): string => {
  const norm = normalizeArabic(floor || '');
  if (norm.includes('ارضي')) return 'G';
  if (norm.includes('اول')) return 'F';
  if (norm.includes('ثاني')) return 'S';
  return 'G';
};

export const isClassroomFacility = (facilityType: string): boolean => {
  const norm = normalizeArabic(facilityType || '');
  return norm === 'فصل' || norm.startsWith('فصل ');
};

// المسرح وقاعة الاجتماعات يعطيان خيار عدد الكراسي
export const isChairsFacility = (facilityType: string): boolean => {
  const norm = normalizeArabic(facilityType || '');
  return norm.includes('مسرح') || norm.includes('اجتماعات');
};

// دورة المياه تعطي خيار عدد العيون
export const isRestroomFacility = (facilityType: string): boolean => {
  const norm = normalizeArabic(facilityType || '');
  return norm.includes('مياه') || norm.includes('حمام');
};

const ensureRequiredFacilities = (opts: string[]): string[] => {
  const result = [...opts];
  const hasMeetingHall = result.some(
    (item) => normalizeArabic(item) === normalizeArabic('قاعة الاجتماعات')
  );
  if (!hasMeetingHall) {
    result.push('قاعة الاجتماعات');
  }
  const hasRestroom = result.some(
    (item) =>
      normalizeArabic(item) === normalizeArabic('دورة المياه') ||
      normalizeArabic(item) === normalizeArabic('دوره مياه')
  );
  if (!hasRestroom) {
    result.push('دورة المياه');
  } else if (!result.includes('دورة المياه')) {
    result.push('دورة المياه');
  }
  return result;
};

export const ClassroomSpacesScreen: React.FC<ClassroomSpacesScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  // خيارات القوائم
  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_STUDENT_SECTIONS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_stages_v2', DEFAULT_UNIFIED_STAGES)
  );
  const [facilityTypeOptions, setFacilityTypeOptions] = useState<string[]>(() =>
    ensureRequiredFacilities(
      loadCustomOptions('custom_facility_types_v1', DEFAULT_FACILITY_TYPE_OPTIONS)
    )
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_STUDENT_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_facility_types_v1', DEFAULT_FACILITY_TYPE_OPTIONS).then(
      (opts) => setFacilityTypeOptions(ensureRequiredFacilities(opts))
    );
  }, []);

  // حقول النموذج البسيط لإضافة أو تعديل مرفق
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

  const [floor, setFloor] = useState<string>('الأرضي');
  const [codeLetter, setCodeLetter] = useState<string>('G');
  const [codeNumber, setCodeNumber] = useState<string>('');
  const [facilityType, setFacilityType] = useState<string>('فصل');
  const [roomLength, setRoomLength] = useState<string>('');
  const [roomWidth, setRoomWidth] = useState<string>('');
  const [chairsCount, setChairsCount] = useState<string>('');
  const [stallsCount, setStallsCount] = useState<string>('');
  const [status, setStatus] = useState<FacilityStatusType>('متاح');
  const [editingId, setEditingId] = useState<string | null>(null);

  // التبديل بين شاشة الإضافة وشاشة "السجل"
  const [showLogView, setShowLogView] = useState<boolean>(false);
  // فلتر نوع المرفق داخل شاشة "السجل"
  const [logFacilityFilter, setLogFacilityFilter] = useState<string>('الكل');
  const [logStageFilter, setLogStageFilter] = useState<string>('الكل');
  const [logStatusFilter, setLogStatusFilter] = useState<string>('الكل');

  // نافذة إضافة اختيار جديد لنوع المرفق
  const [showAddFacilityModal, setShowAddFacilityModal] = useState<boolean>(false);
  const [newFacilityName, setNewFacilityName] = useState<string>('');

  // نافذة إدارة الخيارات
  const [managingField, setManagingField] = useState<
    'track' | 'section' | 'stage' | 'facilityType' | null
  >(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // مفتاح التخزين الموحد للمجمع والعام الدراسي
  const storageKey = useMemo(
    () => getYearScopedStorageKey(`classroom_spaces_records_v3_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const legacyKeyV2 = useMemo(
    () => getYearScopedStorageKey(`classroom_spaces_by_facility_v2_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const legacyKeyV1 = useMemo(
    () => getYearScopedStorageKey(`classroom_spaces_scoped_v1_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  // تحميل السجلات المحفوظة (مع ترحيل أي بيانات سابقة إن وجدت)
  const loadInitialSavedRecords = (): ClassroomSpaceItem[] => {
    try {
      const rawV3 = localStorage.getItem(storageKey);
      if (rawV3) {
        const parsed = JSON.parse(rawV3);
        if (Array.isArray(parsed)) return parsed;
      }

      // ترحيل من v2 أو v1 إن وجدت بيانات فعلية
      const migrated: ClassroomSpaceItem[] = [];
      const rawV2 = localStorage.getItem(legacyKeyV2) || localStorage.getItem(legacyKeyV1);
      if (rawV2) {
        const parsedMap = JSON.parse(rawV2);
        if (parsedMap && typeof parsedMap === 'object') {
          Object.values(parsedMap).forEach((arr: any) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((it: any) => {
              if (!it || !it.facilityType) return;
              const hasData =
                (it.codeNumber || '').trim() !== '' ||
                (it.roomLength || '').trim() !== '' ||
                (it.roomWidth || '').trim() !== '' ||
                (it.chairsCount || '').trim() !== '' ||
                (it.stallsCount || '').trim() !== '';
              if (hasData) {
                migrated.push({
                  id: it.id || `space_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  complexName: it.complexName || complexName,
                  academicYear: it.academicYear || academicYear,
                  track: it.track || 'مسار أهلي',
                  section: it.section || 'بنين',
                  stage: it.stage || 'ابتدائي',
                  floor: it.floor || 'الأرضي',
                  codeLetter: it.codeLetter || getAutoCodeLetterForFloor(it.floor || 'الأرضي'),
                  codeNumber: it.codeNumber || '',
                  facilityType: it.facilityType,
                  roomLength: it.roomLength || '',
                  roomWidth: it.roomWidth || '',
                  chairsCount: it.chairsCount || '',
                  stallsCount: it.stallsCount || '',
                  status: it.status || 'متاح',
                  createdAt: it.createdAt || new Date().toISOString()
                });
              }
            });
          });
        }
      }
      if (migrated.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(migrated));
        return migrated;
      }
    } catch {}
    return [];
  };

  const [savedRecords, setSavedRecords] = useState<ClassroomSpaceItem[]>(() =>
    loadInitialSavedRecords()
  );

  // جلب الفراغات الدراسية الدائمة من Firestore ودمج/رفع أي سجلات محلية قديمة تلقائياً
  useEffect(() => {
    const localList = loadInitialSavedRecords();
    setSavedRecords(localList);

    let cancelled = false;
    loadCloudRecords<ClassroomSpaceItem>('classroom_spaces_records', complexName, academicYear)
      .then((remoteList) =>
        mergeAndBackfillCloudRecords('classroom_spaces_records', localList, remoteList)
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

  const persistRecords = (nextRecords: ClassroomSpaceItem[]) => {
    setSavedRecords(nextRecords);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextRecords));
    } catch {}
  };

  // عند تغيير الدور يتغير الرمز تلقائياً (الأرضي -> G، الأول -> F، الثاني -> S)
  const handleSelectFloor = (newFloor: string) => {
    setFloor(newFloor);
    setCodeLetter(getAutoCodeLetterForFloor(newFloor));
  };

  // حساب المساحة تلقائياً
  const calculateArea = (lengthStr: string, widthStr: string): string => {
    const l = parseFloat(toEnglishDigits(lengthStr || ''));
    const w = parseFloat(toEnglishDigits(widthStr || ''));
    if (!isNaN(l) && !isNaN(w) && l > 0 && w > 0) {
      const area = l * w;
      return Number.isInteger(area) ? String(area) : area.toFixed(2);
    }
    return '';
  };

  const isClassroom = isClassroomFacility(facilityType);
  const isChairs = isChairsFacility(facilityType);
  const isRestroom = isRestroomFacility(facilityType);
  const currentArea = calculateArea(roomLength, roomWidth);

  // حفظ المرفق الحالي (إضافة جديد أو تحديث موجود)
  const handleSaveFacility = () => {
    const newItem: ClassroomSpaceItem = {
      id: editingId || `space_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      complexName,
      academicYear,
      track,
      section,
      stage,
      floor,
      codeLetter,
      codeNumber: toEnglishDigits(codeNumber.trim()),
      facilityType,
      roomLength: isClassroom ? toEnglishDigits(roomLength.trim()) : '',
      roomWidth: isClassroom ? toEnglishDigits(roomWidth.trim()) : '',
      chairsCount: isChairs ? toEnglishDigits(chairsCount.trim()) : '',
      stallsCount: isRestroom ? toEnglishDigits(stallsCount.trim()) : '',
      status,
      createdAt: new Date().toISOString()
    };

    let nextList: ClassroomSpaceItem[];
    if (editingId) {
      nextList = savedRecords.map((r) => (r.id === editingId ? newItem : r));
      showToast(`تم تحديث «${facilityType}» بنجاح`);
    } else {
      nextList = [...savedRecords, newItem];
      showToast(`تم حفظ وإضافة «${facilityType}» بنجاح`);
    }

    persistRecords(nextList);
    saveCloudRecord('classroom_spaces_records', newItem);

    // تفريغ حقول الإدخال الرقمية استعداداً لإضافة مرفق آخر بسهولة
    setEditingId(null);
    setCodeNumber('');
    setRoomLength('');
    setRoomWidth('');
    setChairsCount('');
    setStallsCount('');
  };

  // تحميل سجل للتعديل
  const handleEditRecord = (rec: ClassroomSpaceItem) => {
    setTrack(rec.track);
    setSection(rec.section);
    setStage(rec.stage);
    setFloor(rec.floor);
    setCodeLetter(rec.codeLetter);
    setCodeNumber(rec.codeNumber);
    setFacilityType(rec.facilityType);
    setRoomLength(rec.roomLength || '');
    setRoomWidth(rec.roomWidth || '');
    setChairsCount(rec.chairsCount || '');
    setStallsCount(rec.stallsCount || '');
    setStatus(rec.status);
    setEditingId(rec.id);
    setShowLogView(false);
  };

  // حذف سجل
  const handleDeleteRecord = (id: string) => {
    const nextList = savedRecords.filter((r) => r.id !== id);
    persistRecords(nextList);
    deleteCloudRecord('classroom_spaces_records', id);
    if (editingId === id) {
      setEditingId(null);
      setCodeNumber('');
      setRoomLength('');
      setRoomWidth('');
      setChairsCount('');
      setStallsCount('');
    }
    showToast('تم حذف المرفق من السجل');
  };

  // إضافة نوع مرفق جديد للقائمة
  const handleAddCustomFacilityOption = () => {
    const trimmed = newFacilityName.trim();
    if (!trimmed) return;
    if (!facilityTypeOptions.includes(trimmed)) {
      const updated = [...facilityTypeOptions, trimmed];
      setFacilityTypeOptions(updated);
      saveCustomOptions('custom_facility_types_v1', updated);
    }
    setFacilityType(trimmed);
    setNewFacilityName('');
    setShowAddFacilityModal(false);
    showToast(`تمت إضافة «${trimmed}» إلى أنواع المرافق`);
  };

  // حذف نوع مرفق من قائمة أنواع المرافق
  const handleDeleteFacilityOption = (targetFacility: string) => {
    if (facilityTypeOptions.length <= 1) {
      showToast('يجب الإبقاء على نوع مرفق واحد على الأقل');
      return;
    }
    const updatedOptions = facilityTypeOptions.filter((f) => f !== targetFacility);
    setFacilityTypeOptions(updatedOptions);
    saveCustomOptions('custom_facility_types_v1', updatedOptions);

    // حذف السجلات المرتبطة بهذا المرفق أيضاً
    const remainingRecords = savedRecords.filter((r) => r.facilityType !== targetFacility);
    if (remainingRecords.length !== savedRecords.length) {
      persistRecords(remainingRecords);
    }

    if (facilityType === targetFacility) {
      setFacilityType(updatedOptions[0] || 'فصل');
    }
    if (logFacilityFilter === targetFacility) {
      setLogFacilityFilter('الكل');
    }
    showToast(`تم حذف المرفق «${targetFacility}» بنجاح`);
  };

  // حذف جميع السجلات المحفوظة داخل المرفق المختار حالياً في المرحلة الحالية
  const handleDeleteAllInCurrentFacility = () => {
    const nextList = savedRecords.filter(
      (r) =>
        !(
          r.track === track &&
          r.section === section &&
          r.stage === stage &&
          r.facilityType === facilityType
        )
    );
    persistRecords(nextList);
    showToast(`تم حذف جميع السجلات المحفوظة في «${facilityType}»`);
  };

  // المرفقات المحفوظة الخاصة بنوع المرفق المختار حالياً (في المسار والقسم والمرحلة الحالية)
  const currentFacilitySavedList = useMemo(
    () =>
      savedRecords.filter(
        (r) =>
          r.track === track &&
          r.section === section &&
          r.stage === stage &&
          r.facilityType === facilityType
      ),
    [savedRecords, track, section, stage, facilityType]
  );

  // عدد المحفوظ داخل كل نوع مرفق في المرحلة الحالية
  const countsByFacilityInStage = useMemo(() => {
    const map: Record<string, number> = {};
    savedRecords.forEach((r) => {
      if (r.track === track && r.section === section && r.stage === stage) {
        map[r.facilityType] = (map[r.facilityType] || 0) + 1;
      }
    });
    return map;
  }, [savedRecords, track, section, stage]);

  // السجلات المفلترة في شاشة "السجل"
  const filteredLogRecords = useMemo(() => {
    return savedRecords.filter((r) => {
      if (logFacilityFilter !== 'الكل' && r.facilityType !== logFacilityFilter) return false;
      if (logStageFilter !== 'الكل' && r.stage !== logStageFilter) return false;
      if (logStatusFilter !== 'الكل' && r.status !== logStatusFilter) return false;
      return true;
    });
  }, [savedRecords, logFacilityFilter, logStageFilter, logStatusFilter]);

  // قائمة أنواع المرافق التي لها سجلات مضافة فعلياً لتسهيل الفلترة السريعة في السجل
  const activeFacilityTypesInLog = useMemo(() => {
    const counts: Record<string, number> = {};
    savedRecords.forEach((r) => {
      counts[r.facilityType] = (counts[r.facilityType] || 0) + 1;
    });
    return counts;
  }, [savedRecords]);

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

      {/* نافذة إضافة نوع مرفق جديد */}
      {showAddFacilityModal && (
        <div className="fixed inset-0 z-[10015] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <Plus size={18} />
                </div>
                <h3 className="text-sm sm:text-base font-black text-slate-800">
                  إضافة نوع مرفق جديد
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddFacilityModal(false);
                  setNewFacilityName('');
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-slate-700">
                اسم المرفق الجديد
              </label>
              <input
                type="text"
                autoFocus
                value={newFacilityName}
                onChange={(e) => setNewFacilityName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomFacilityOption();
                  }
                }}
                placeholder="اكتب اسم المرفق الجديد هنا..."
                className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none transition-all"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddFacilityModal(false);
                  setNewFacilityName('');
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAddCustomFacilityOption}
                className="px-5 py-2 rounded-xl text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Plus size={15} />
                <span>إضافة</span>
              </button>
            </div>
          </div>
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
              : 'إدارة وحذف أنواع المرافق'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : facilityTypeOptions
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
            } else if (managingField === 'facilityType') {
              setFacilityTypeOptions(newOpts);
              saveCustomOptions('custom_facility_types_v1', newOpts);
              if (!newOpts.includes(facilityType)) setFacilityType(newOpts[0] || 'فصل');
            }
          }}
        />
      )}

      {/* الحاوية الرئيسية ملء الشاشة */}
      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* 1. الشريط العلوي مع زر "السجل" وزر "رجوع" */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <Maximize size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة المرافق
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold mt-0.5">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {toEnglishDigits(academicYear)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* زر السجل */}
            <button
              type="button"
              onClick={() => setShowLogView((prev) => !prev)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer border shadow-2xs ${
                showLogView
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
              }`}
            >
              <FileText size={16} />
              <span>السجل</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums-clean ${
                  showLogView ? 'bg-white/25 text-white' : 'bg-indigo-600 text-white'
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
            {!showLogView ? (
              /* ==================== الواجهة البسيطة لإضافة المرفق وعرض المحفوظ بداخله ==================== */
              <>
                {/* بطاقة إدخال المرفق */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
                  {/* الصف الأول: المسار - القسم - المرحلة */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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

                  {/* الصف الثاني: الدور - الرمز والرقم - نوع المرفق */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-slate-100">
                    {/* 1. الدور */}
                    <div className="md:col-span-3 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                        <Layers size={15} className="text-blue-600" />
                        <span>الدور</span>
                      </label>
                      <select
                        value={floor}
                        onChange={(e) => handleSelectFloor(e.target.value)}
                        className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none transition-all cursor-pointer"
                      >
                        {FLOOR_OPTIONS.map((fl) => (
                          <option key={fl} value={fl}>
                            {fl}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 2. الرمز (G / F / S) + كتابة الرقم بجانبه */}
                    <div className="md:col-span-4 space-y-1.5">
                      <label className="flex items-center justify-between text-xs sm:text-sm font-black text-slate-800">
                        <span className="flex items-center gap-1.5">
                          <Hash size={15} className="text-indigo-600" />
                          <span>الرمز والرقم</span>
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                          الأرضي G • الأول F • الثاني S
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={codeLetter}
                          onChange={(e) => setCodeLetter(e.target.value)}
                          dir="ltr"
                          className="w-20 py-2.5 px-2.5 bg-indigo-50 border border-indigo-300 focus:border-indigo-600 rounded-xl text-sm font-black text-indigo-900 text-center outline-none cursor-pointer"
                        >
                          {CODE_LETTER_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={codeNumber}
                          onChange={(e) => setCodeNumber(toEnglishDigits(e.target.value))}
                          placeholder={`رقم بجانب ${codeLetter}`}
                          className="flex-1 py-2.5 px-3 bg-white border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none text-center tabular-nums-clean"
                        />

                        <div
                          dir="ltr"
                          className="px-3 py-2.5 rounded-xl bg-slate-900 text-white font-black text-sm min-w-[58px] text-center tabular-nums-clean"
                        >
                          {codeLetter}
                          {codeNumber ? toEnglishDigits(codeNumber) : ''}
                        </div>
                      </div>
                    </div>

                    {/* 3. نوع المرفق + زر إضافة اختيار جديد + زر حذف مرفق */}
                    <div className="md:col-span-5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                          <Building2 size={15} className="text-blue-600" />
                          <span>نوع المرفق</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setShowAddFacilityModal(true);
                              setNewFacilityName('');
                            }}
                            className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-lg transition-all cursor-pointer"
                            title="إضافة مرفق جديد للقائمة"
                          >
                            <Plus size={12} />
                            <span>إضافة مرفق</span>
                          </button>

                          {facilityTypeOptions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteFacilityOption(facilityType)}
                              className="flex items-center gap-1 text-[11px] font-extrabold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-lg transition-all cursor-pointer"
                              title={`حذف المرفق «${facilityType}» من القائمة`}
                            >
                              <Trash2 size={12} />
                              <span>حذف المرفق</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setManagingField('facilityType')}
                            className="flex items-center gap-1 text-[11px] font-extrabold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-lg transition-all cursor-pointer"
                            title="إدارة وحذف المرافق"
                          >
                            <span>إدارة الكل</span>
                          </button>
                        </div>
                      </div>

                      <select
                        value={facilityType}
                        onChange={(e) => setFacilityType(e.target.value)}
                        className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none transition-all cursor-pointer"
                      >
                        {facilityTypeOptions.map((fac) => (
                          <option key={fac} value={fac}>
                            {fac}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* الحقول الشرطية البسيطة:
                      1) عند اختيار "فصل" يظهر الطول والعرض
                      2) عند اختيار "مسرح" أو "قاعة الاجتماعات" يظهر عدد الكراسي
                      3) عند اختيار "دورة المياه" يظهر عدد العيون */}
                  {isClassroom && (
                    <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs font-extrabold text-blue-950">
                          <Ruler size={14} className="text-blue-600" />
                          <span>طول الفصل (متر)</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={roomLength}
                          onChange={(e) => setRoomLength(toEnglishDigits(e.target.value))}
                          placeholder="اكتب طول الفصل..."
                          className="w-full py-2.5 px-3.5 bg-white border border-blue-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs font-extrabold text-blue-950">
                          <Ruler size={14} className="text-blue-600" />
                          <span>عرض الفصل (متر)</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={roomWidth}
                          onChange={(e) => setRoomWidth(toEnglishDigits(e.target.value))}
                          placeholder="اكتب عرض الفصل..."
                          className="w-full py-2.5 px-3.5 bg-white border border-blue-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-extrabold text-blue-950">
                          المساحة (الطول × العرض)
                        </label>
                        <div className="w-full py-2.5 px-3.5 bg-white border border-blue-200 rounded-xl text-xs sm:text-sm font-black text-blue-700 tabular-nums-clean">
                          {currentArea ? `${toEnglishDigits(currentArea)} م²` : 'تُحسب تلقائياً'}
                        </div>
                      </div>
                    </div>
                  )}

                  {isChairs && (
                    <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/90 max-w-sm space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                        <Armchair size={15} className="text-amber-600" />
                        <span>عدد الكراسي ({facilityType})</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={chairsCount}
                        onChange={(e) => setChairsCount(toEnglishDigits(e.target.value))}
                        placeholder={`اكتب عدد كراسي ${facilityType}...`}
                        className="w-full py-2.5 px-3.5 bg-white border border-amber-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                      />
                    </div>
                  )}

                  {isRestroom && (
                    <div className="p-4 rounded-xl bg-cyan-50/80 border border-cyan-200/90 max-w-sm space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-extrabold text-cyan-950">
                        <Droplets size={15} className="text-cyan-600" />
                        <span>عدد العيون ({facilityType})</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={stallsCount}
                        onChange={(e) => setStallsCount(toEnglishDigits(e.target.value))}
                        placeholder="اكتب عدد العيون..."
                        className="w-full py-2.5 px-3.5 bg-white border border-cyan-300 focus:border-cyan-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none tabular-nums-clean"
                      />
                    </div>
                  )}

                  {/* الصف الثالث: الحالة (متاح / قيد الصيانة / مغلق) بعلامة صح + زر حفظ وإضافة المرفق */}
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs sm:text-sm font-black text-slate-800">
                        الحالة:
                      </span>
                      {FACILITY_STATUS_OPTIONS.map((statusOpt) => {
                        const isChecked = status === statusOpt;
                        const btnStyle =
                          statusOpt === 'متاح'
                            ? isChecked
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white hover:bg-emerald-50 text-slate-700 border-slate-300'
                            : statusOpt === 'قيد الصيانة'
                            ? isChecked
                              ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                              : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
                            : isChecked
                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                            : 'bg-white hover:bg-rose-50 text-slate-700 border-slate-300';

                        return (
                          <button
                            key={statusOpt}
                            type="button"
                            onClick={() => setStatus(statusOpt)}
                            className={`py-2 px-3.5 rounded-xl border font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${btnStyle}`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border ${
                                isChecked
                                  ? 'bg-white text-slate-900 border-white'
                                  : 'bg-slate-100 border-slate-300 text-transparent'
                              }`}
                            >
                              <Check size={12} strokeWidth={3} />
                            </span>
                            <span>{statusOpt}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      {editingId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setCodeNumber('');
                            setRoomLength('');
                            setRoomWidth('');
                            setChairsCount('');
                            setStallsCount('');
                          }}
                          className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer"
                        >
                          إلغاء التعديل
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleSaveFacility}
                        className="flex items-center justify-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                      >
                        <Save size={17} />
                        <span>{editingId ? 'تحديث المرفق' : 'حفظ وإضافة المرفق'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* شريط أزرار المرافق: الضغط على أي مرفق (مثل فصل أو مسرح أو قاعة الاجتماعات أو دورة المياه) يعرض كل المحفوظ بداخله تحت مباشرة */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs sm:text-sm font-black text-slate-800">
                      اضغط على أي مرفق لعرض المحفوظ بداخله (أو احذف أي مرفق من أيقونة الحذف):
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowLogView(true)}
                      className="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer"
                    >
                      <FileText size={14} />
                      <span>فتح السجل الكامل ({toEnglishDigits(savedRecords.length)})</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {facilityTypeOptions.map((fac) => {
                      const active = facilityType === fac;
                      const count = countsByFacilityInStage[fac] || 0;
                      return (
                        <div
                          key={fac}
                          className={`inline-flex items-center rounded-xl text-xs font-extrabold transition-all border overflow-hidden ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : count > 0
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setFacilityType(fac)}
                            className="px-3 py-1.5 flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>{fac}</span>
                            {count > 0 && (
                              <span
                                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums-clean ${
                                  active
                                    ? 'bg-white/25 text-white'
                                    : 'bg-emerald-600 text-white'
                                }`}
                              >
                                {toEnglishDigits(count)}
                              </span>
                            )}
                          </button>
                          {facilityTypeOptions.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteFacilityOption(fac);
                              }}
                              className={`px-2 py-1.5 border-r transition-colors cursor-pointer ${
                                active
                                  ? 'border-blue-500 text-blue-100 hover:bg-rose-600 hover:text-white'
                                  : 'border-slate-200/80 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                              }`}
                              title={`حذف المرفق «${fac}»`}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* جدول المحفوظ داخل المرفق المختار حالياً */}
                  <div className="pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                        <span>المحفوظ في «{facilityType}»</span>
                        <span className="text-xs font-bold text-slate-500">
                          ({track} • {section} • {stage})
                        </span>
                      </h3>
                      <div className="flex items-center gap-2">
                        {currentFacilitySavedList.length > 0 && (
                          <button
                            type="button"
                            onClick={handleDeleteAllInCurrentFacility}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold transition-all cursor-pointer"
                          >
                            <Trash2 size={13} />
                            <span>حذف كل المحفوظ في «{facilityType}»</span>
                          </button>
                        )}
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 tabular-nums-clean">
                          {toEnglishDigits(currentFacilitySavedList.length)}
                        </span>
                      </div>
                    </div>

                    {currentFacilitySavedList.length === 0 ? (
                      <div className="py-8 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200 text-xs sm:text-sm font-bold text-slate-400">
                        لا توجد سجلات محفوظة في «{facilityType}» لهذه المرحلة حتى الآن. اضغط «حفظ وإضافة المرفق» بالأعلى لإضافته.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-xs sm:text-sm text-right border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                              <th className="py-2.5 px-3 text-center w-12">#</th>
                              <th className="py-2.5 px-3">نوع المرفق</th>
                              <th className="py-2.5 px-3">الدور</th>
                              <th className="py-2.5 px-3 text-center">الرمز</th>
                              {isClassroom && (
                                <>
                                  <th className="py-2.5 px-3 text-center">الطول</th>
                                  <th className="py-2.5 px-3 text-center">العرض</th>
                                  <th className="py-2.5 px-3 text-center">المساحة</th>
                                </>
                              )}
                              {isChairs && (
                                <th className="py-2.5 px-3 text-center">عدد الكراسي</th>
                              )}
                              {isRestroom && (
                                <th className="py-2.5 px-3 text-center">عدد العيون</th>
                              )}
                              <th className="py-2.5 px-3 text-center">الحالة</th>
                              <th className="py-2.5 px-3 text-center">حذف / تعديل</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {currentFacilitySavedList.map((rec, i) => {
                              const area = calculateArea(rec.roomLength, rec.roomWidth);
                              return (
                                <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                                  <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean">
                                    {toEnglishDigits(i + 1)}
                                  </td>
                                  <td className="py-2.5 px-3 font-black text-slate-900">
                                    {rec.facilityType}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-slate-800">
                                    {rec.floor}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      dir="ltr"
                                      className="inline-block px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-xs tabular-nums-clean"
                                    >
                                      {rec.codeLetter}
                                      {rec.codeNumber ? toEnglishDigits(rec.codeNumber) : ''}
                                    </span>
                                  </td>
                                  {isClassroom && (
                                    <>
                                      <td className="py-2.5 px-3 text-center font-bold text-slate-700 tabular-nums-clean">
                                        {rec.roomLength ? `${toEnglishDigits(rec.roomLength)} م` : '—'}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-bold text-slate-700 tabular-nums-clean">
                                        {rec.roomWidth ? `${toEnglishDigits(rec.roomWidth)} م` : '—'}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-black text-blue-700 tabular-nums-clean">
                                        {area ? `${toEnglishDigits(area)} م²` : '—'}
                                      </td>
                                    </>
                                  )}
                                  {isChairs && (
                                    <td className="py-2.5 px-3 text-center font-black text-amber-800 tabular-nums-clean">
                                      {rec.chairsCount ? `${toEnglishDigits(rec.chairsCount)} كرسي` : '—'}
                                    </td>
                                  )}
                                  {isRestroom && (
                                    <td className="py-2.5 px-3 text-center font-black text-cyan-800 tabular-nums-clean">
                                      {rec.stallsCount ? `${toEnglishDigits(rec.stallsCount)} عين` : '—'}
                                    </td>
                                  )}
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${
                                        rec.status === 'متاح'
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : rec.status === 'قيد الصيانة'
                                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                                      }`}
                                    >
                                      <Check size={12} strokeWidth={3} />
                                      <span>{rec.status}</span>
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleEditRecord(rec)}
                                        className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                        title="تعديل"
                                      >
                                        <Edit2 size={13} />
                                        <span>تعديل</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRecord(rec.id)}
                                        className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                        title="حذف المرفق"
                                      >
                                        <Trash2 size={13} />
                                        <span>حذف</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* ==================== شاشة "السجل" لعرض كل المرفقات المضافة مع فلتر لعرض مرفقات معينة ==================== */
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                      <FileText size={20} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        سجل جميع المرفقات المضافة
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        يمكنك فلترة السجل لعرض مرفقات معينة أو عرض كافة المرفقات المضافة
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLogView(false)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer shadow-2xs"
                  >
                    <ArrowRight size={16} />
                    <span>العودة لإضافة مرفق</span>
                  </button>
                </div>

                {/* شريط الفلترة داخل السجل */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-700">
                    <Filter size={15} className="text-indigo-600" />
                    <span>فلترة المرفقات في السجل:</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* فلتر نوع المرفق */}
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        عرض مرفق معين (نوع المرفق)
                      </label>
                      <select
                        value={logFacilityFilter}
                        onChange={(e) => setLogFacilityFilter(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 focus:border-indigo-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل المرفقات ({toEnglishDigits(savedRecords.length)})</option>
                        {facilityTypeOptions.map((fac) => (
                          <option key={fac} value={fac}>
                            {fac}
                            {activeFacilityTypesInLog[fac]
                              ? ` (${toEnglishDigits(activeFacilityTypesInLog[fac])})`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* فلتر المرحلة */}
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        المرحلة
                      </label>
                      <select
                        value={logStageFilter}
                        onChange={(e) => setLogStageFilter(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 focus:border-indigo-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل المراحل</option>
                        {stageOptions.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* فلتر الحالة */}
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-slate-600">
                        حالة المرفق
                      </label>
                      <select
                        value={logStatusFilter}
                        onChange={(e) => setLogStatusFilter(e.target.value)}
                        className="w-full py-2 px-3 bg-white border border-slate-300 focus:border-indigo-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="الكل">كل الحالات</option>
                        {FACILITY_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* أزرار فلترة سريعة للمرفقات المضافة */}
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setLogFacilityFilter('الكل')}
                      className={`px-3 py-1 rounded-lg text-xs font-extrabold border transition-all cursor-pointer ${
                        logFacilityFilter === 'الكل'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      الكل ({toEnglishDigits(savedRecords.length)})
                    </button>
                    {facilityTypeOptions
                      .filter((fac) => (activeFacilityTypesInLog[fac] || 0) > 0)
                      .map((fac) => (
                        <button
                          key={fac}
                          type="button"
                          onClick={() => setLogFacilityFilter(fac)}
                          className={`px-3 py-1 rounded-lg text-xs font-extrabold border transition-all cursor-pointer ${
                            logFacilityFilter === fac
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {fac} ({toEnglishDigits(activeFacilityTypesInLog[fac])})
                        </button>
                      ))}
                  </div>
                </div>

                {/* جدول السجل */}
                {filteredLogRecords.length === 0 ? (
                  <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">
                    لا توجد مرفقات مطابقة للفلتر المختار في السجل.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs sm:text-sm text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                          <th className="py-2.5 px-3 text-center w-12">#</th>
                          <th className="py-2.5 px-3">المسار / القسم / المرحلة</th>
                          <th className="py-2.5 px-3">نوع المرفق</th>
                          <th className="py-2.5 px-3">الدور</th>
                          <th className="py-2.5 px-3 text-center">الرمز</th>
                          <th className="py-2.5 px-3">التفاصيل (المساحة / الكراسي / العيون)</th>
                          <th className="py-2.5 px-3 text-center">الحالة</th>
                          <th className="py-2.5 px-3 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLogRecords.map((rec, i) => {
                          const isCls = isClassroomFacility(rec.facilityType);
                          const isChr = isChairsFacility(rec.facilityType);
                          const isRst = isRestroomFacility(rec.facilityType);
                          const area = calculateArea(rec.roomLength, rec.roomWidth);
                          return (
                            <tr key={rec.id} className="hover:bg-blue-50/30 transition-colors">
                              <td className="py-2.5 px-3 text-center font-black text-slate-500 tabular-nums-clean">
                                {toEnglishDigits(i + 1)}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-600 text-xs">
                                {rec.track} • {rec.section} • {rec.stage}
                              </td>
                              <td className="py-2.5 px-3 font-black text-slate-900">
                                {rec.facilityType}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-800">{rec.floor}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  dir="ltr"
                                  className="inline-block px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-xs tabular-nums-clean"
                                >
                                  {rec.codeLetter}
                                  {rec.codeNumber ? toEnglishDigits(rec.codeNumber) : ''}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-700 tabular-nums-clean">
                                {isCls ? (
                                  rec.roomLength || rec.roomWidth ? (
                                    <span>
                                      الطول: {toEnglishDigits(rec.roomLength || '0')} م × العرض:{' '}
                                      {toEnglishDigits(rec.roomWidth || '0')} م
                                      {area ? ` (المساحة: ${toEnglishDigits(area)} م²)` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )
                                ) : isChr ? (
                                  rec.chairsCount ? (
                                    <span>عدد الكراسي: {toEnglishDigits(rec.chairsCount)} كرسي</span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )
                                ) : isRst ? (
                                  rec.stallsCount ? (
                                    <span>عدد العيون: {toEnglishDigits(rec.stallsCount)} عين</span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${
                                    rec.status === 'متاح'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : rec.status === 'قيد الصيانة'
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  <Check size={12} strokeWidth={3} />
                                  <span>{rec.status}</span>
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditRecord(rec)}
                                    className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                    title="تعديل"
                                  >
                                    <Edit2 size={13} />
                                    <span>تعديل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecord(rec.id)}
                                    className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                    title="حذف المرفق"
                                  >
                                    <Trash2 size={13} />
                                    <span>حذف</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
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
