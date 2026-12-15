import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Gamepad2,
  X,
  Plus,
  Save,
  Trash2,
  Calendar,
  ExternalLink,
  Check,
  Users,
  Trophy,
  MapPin,
  Target,
  Link2,
  UserCheck,
  Award,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileText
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
import {
  ClassStatsRecord,
  TeacherRecord,
  getAllClassStatsForYear,
  getAllStaffTeachers,
  getYearScopedStorageKey
} from '../lib/api';
import {
  loadCloudRecords,
  saveCloudRecord,
  deleteCloudRecord,
  mergeAndBackfillCloudRecords
} from '../lib/cloudPersistence';

interface ActivityScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export const ACTIVITY_PROGRAM_OPTIONS = [
  'برامج والفعاليات الداخلية',
  'برامج وفعاليات خارجية',
  'الشراكات المجتمعية',
  'مبادرات',
  'مسابقات الشركة',
  'الانجازات والمراكز'
];

export const COMPETITION_AFFILIATION_OPTIONS = [
  'الشركة',
  'محلية',
  'إقليمية',
  'دولية'
];

export const RANK_OPTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));

export interface ActivityProgramItem {
  id: string;
  complexName: string;
  academicYear: string;
  track: string;
  section: string;
  stage: string;
  programType: string;
  // حقول البرامج العامة
  eventTitle: string;
  goal: string;
  targetAudienceType: 'جميع الطلاب' | 'مجموعة من الطلاب';
  manualTargetCount: string;
  participantsCount: string;
  dates: string[];
  location: string;
  documentationUrl: string;
  // حقول برنامج الانجازات والمراكز
  achievementEvent: string;
  responsibleTeacher: string;
  competitionAffiliation: string;
  rank: string;
  createdAt: string;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
];

const ARABIC_WEEKDAYS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

const isAchievementProgramType = (progName: string): boolean => {
  const norm = normalizeArabic(progName || '');
  return norm.includes('انجازات') || norm.includes('مراكز');
};

const makeScopeKey = (trk: string, sec: string, stg: string, prog: string): string =>
  `${(trk || '').trim()}__${(sec || '').trim()}__${(stg || '').trim()}__${(prog || '').trim()}`;

const createBlankProgramItem = (
  complexName: string,
  academicYear: string,
  track: string,
  section: string,
  stage: string,
  programType: string,
  defaultTeacher = ''
): ActivityProgramItem => ({
  id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  complexName,
  academicYear,
  track,
  section,
  stage,
  programType,
  eventTitle: '',
  goal: '',
  targetAudienceType: 'جميع الطلاب',
  manualTargetCount: '',
  participantsCount: '',
  dates: [],
  location: '',
  documentationUrl: '',
  achievementEvent: '',
  responsibleTeacher: defaultTeacher,
  competitionAffiliation: 'الشركة',
  rank: '1',
  createdAt: new Date().toISOString()
});

const isItemFilled = (item: ActivityProgramItem): boolean => {
  if (isAchievementProgramType(item.programType)) {
    return (
      (item.achievementEvent || '').trim() !== '' ||
      (item.documentationUrl || '').trim() !== ''
    );
  }
  return (
    (item.eventTitle || '').trim() !== '' ||
    (item.goal || '').trim() !== '' ||
    (item.location || '').trim() !== '' ||
    (item.participantsCount || '').trim() !== '' ||
    (item.manualTargetCount || '').trim() !== '' ||
    (Array.isArray(item.dates) && item.dates.length > 0) ||
    (item.documentationUrl || '').trim() !== ''
  );
};

// مكون تقويم تفاعلي لاختيار التاريخ وإضافته أسفل خانة التاريخ مباشرة
const InteractiveCalendarField: React.FC<{
  selectedDates: string[];
  onAddDate: (dateStr: string) => void;
  onRemoveDate: (dateStr: string) => void;
}> = ({ selectedDates, onAddDate, onRemoveDate }) => {
  const [isOpen, setIsOpen] = useState(false);
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();

  const handleSelectDay = (day: number) => {
    const yyyy = String(viewYear);
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const formatted = `${yyyy}-${mm}-${dd}`;
    onAddDate(formatted);
    setIsOpen(false);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="w-full py-2.5 px-3.5 bg-white hover:bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 flex items-center justify-between transition-all shadow-2xs cursor-pointer"
        >
          <span className="flex items-center gap-2 text-slate-700">
            <Calendar size={16} className="text-blue-600 shrink-0" />
            <span>اختر التاريخ من التقويم</span>
          </span>
          <ChevronDown
            size={16}
            className={`text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <label
          className="relative flex items-center justify-center p-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl cursor-pointer transition-all shrink-0"
          title="اختيار سريع من التقويم"
        >
          <Calendar size={17} />
          <input
            type="date"
            onChange={(e) => {
              if (e.target.value) {
                onAddDate(e.target.value);
                e.target.value = '';
              }
            }}
            className="sr-only"
          />
        </label>
      </div>

      {isOpen && (
        <div className="absolute top-full mt-1.5 right-0 left-0 sm:w-72 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <div className="text-xs sm:text-sm font-black text-slate-800">
              {ARABIC_MONTHS[viewMonth]} {toEnglishDigits(viewYear)}
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {ARABIC_WEEKDAYS.map((d, i) => (
              <div key={i} className="text-[11px] font-black text-slate-400 py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayOfWeek }, (_, i) => (
              <div key={`empty_${i}`} className="h-8" />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const dayNum = i + 1;
              const dateIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const isSelected = selectedDates.includes(dateIso);
              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() => handleSelectDay(dayNum)}
                  className={`h-8 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center cursor-pointer tabular-nums-clean ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'hover:bg-blue-50 text-slate-700 hover:text-blue-700'
                  }`}
                >
                  {toEnglishDigits(dayNum)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* عرض التاريخ المختار تحت خانة التاريخ مباشرة */}
      <div className="min-h-[38px] p-2 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center gap-1.5">
        {selectedDates.length === 0 ? (
          <span className="text-[11px] font-semibold text-slate-400 px-1">
            يظهر التاريخ المختار هنا تحت التقويم...
          </span>
        ) : (
          selectedDates.map((dStr) => (
            <span
              key={dStr}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 text-xs font-extrabold tabular-nums-clean"
            >
              <Calendar size={12} className="text-blue-600" />
              <span dir="ltr">{toEnglishDigits(dStr)}</span>
              <button
                type="button"
                onClick={() => onRemoveDate(dStr)}
                className="text-blue-400 hover:text-rose-600 transition-colors cursor-pointer"
                title="إزالة التاريخ"
              >
                <X size={13} />
              </button>
            </span>
          ))
        )}
      </div>
    </div>
  );
};

export const ActivityScreen: React.FC<ActivityScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  // 1. خيارات المسار والقسم والمرحلة والبرنامج
  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_STUDENT_SECTIONS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_stages_v2', DEFAULT_UNIFIED_STAGES)
  );
  const [programOptions, setProgramOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_activity_programs_v1', ACTIVITY_PROGRAM_OPTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_STUDENT_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_UNIFIED_STAGES).then(setStageOptions);
  }, []);

  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : (sectionOptions[0] || 'بنين')
  );
  const visibleStageOptions = useMemo(
    () => filterStagesBySection(stageOptions, section),
    [stageOptions, section]
  );
  const [stage, setStage] = useState<string>(() =>
    visibleStageOptions.includes('ابتدائي') ? 'ابتدائي' : (visibleStageOptions[0] || 'ابتدائي')
  );
  useEffect(() => {
    if (visibleStageOptions.length > 0 && !visibleStageOptions.includes(stage)) {
      setStage(visibleStageOptions.includes('ابتدائي') ? 'ابتدائي' : visibleStageOptions[0]);
    }
  }, [visibleStageOptions, stage]);
  const [selectedProgram, setSelectedProgram] = useState<string>(() => ACTIVITY_PROGRAM_OPTIONS[0]);

  const [managingField, setManagingField] = useState<'track' | 'section' | 'stage' | 'program' | null>(null);

  // 2. جلب بيانات إحصاء الفصول والطلاب لحساب عدد طلاب المرحلة تلقائياً
  const [classStatsRecords, setClassStatsRecords] = useState<ClassStatsRecord[]>([]);
  // 3. جلب بيانات معلمي المرحلة لاختيار "المسؤول" في برنامج "الانجازات والمراكز"
  const [staffTeachers, setStaffTeachers] = useState<TeacherRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    getAllClassStatsForYear(complexName, academicYear)
      .then((records) => {
        if (!cancelled) setClassStatsRecords(records);
      })
      .catch(() => {
        if (!cancelled) setClassStatsRecords([]);
      });

    getAllStaffTeachers(complexName, academicYear)
      .then((teachers) => {
        if (!cancelled) setStaffTeachers(teachers);
      })
      .catch(() => {
        if (!cancelled) setStaffTeachers([]);
      });

    return () => {
      cancelled = true;
    };
  }, [complexName, academicYear]);

  // دوال تطبيع النصوص لمطابقة المرحلة والمسار والقسم
  const normalizeAr = (val?: string): string =>
    (val || '')
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');

  const normalizeTrack = (val?: string): string =>
    normalizeAr(val).replace(/^مسار\s+/, '');

  const normalizeBaseStage = (val?: string): string => {
    const clean = normalizeAr(val);
    if (clean.includes('تمهيدي') || clean.includes('روض') || clean.includes('kg') || clean.includes('طفوله')) return 'تمهيدي';
    if (clean.includes('ابتدائي') || clean.includes('ابتداءي') || clean.includes('صفوف اوليه') || clean.includes('صفوف عليا')) return 'ابتدائي';
    if (clean.includes('متوسط')) return 'متوسط';
    if (clean.includes('ثانوي')) return 'ثانوي';
    return clean;
  };

  // حساب إجمالي طلاب المرحلة المختارة تلقائياً من شاشة إحصاء الفصول والطلاب
  const stageTotalStudentsCount = useMemo(() => {
    const targetStage = normalizeBaseStage(stage);
    const targetTrack = normalizeTrack(track);
    const targetSec = normalizeAr(section);

    const stageMatches = classStatsRecords.filter(
      (r) => normalizeBaseStage(r.stage) === targetStage
    );
    if (stageMatches.length === 0) return 0;

    const trackMatches = stageMatches.filter(
      (r) => normalizeTrack(r.track) === targetTrack
    );
    const poolAfterTrack = trackMatches.length > 0 ? trackMatches : stageMatches;

    if (targetStage === 'تمهيدي') {
      return poolAfterTrack.reduce((sum, r) => {
        const hasKgSplit =
          (Number(r.kgBoysSaudi) || 0) +
            (Number(r.kgBoysNonSaudi) || 0) +
            (Number(r.kgGirlsSaudi) || 0) +
            (Number(r.kgGirlsNonSaudi) || 0) >
          0;
        if (hasKgSplit) {
          if (targetSec === 'بنين') {
            return sum + (Number(r.kgBoysSaudi) || 0) + (Number(r.kgBoysNonSaudi) || 0);
          }
          if (targetSec === 'بنات') {
            return sum + (Number(r.kgGirlsSaudi) || 0) + (Number(r.kgGirlsNonSaudi) || 0);
          }
        }
        return sum + (Number(r.totalStudents) || (Number(r.saudiCount) || 0) + (Number(r.nonSaudiCount) || 0));
      }, 0);
    }

    const sectionMatches = poolAfterTrack.filter((r) => {
      const rSec = normalizeAr(r.section);
      const rType = normalizeAr(r.studentType);
      const rStg = normalizeAr(r.stage);
      if (targetSec === 'بنين') {
        if (rStg.includes('بنات') || (rSec === 'بنات' && rType !== 'بنين')) return false;
        return rSec === 'بنين' || rType === 'بنين' || rStg.includes('بنين');
      }
      if (targetSec === 'بنات') {
        if (rStg.includes('بنين') || (rSec === 'بنين' && rType !== 'بنات')) return false;
        return rSec === 'بنات' || rType === 'بنات' || rStg.includes('بنات');
      }
      return rSec === targetSec;
    });

    const finalRecords = sectionMatches.length > 0 ? sectionMatches : poolAfterTrack;
    return finalRecords.reduce(
      (sum, r) =>
        sum + (Number(r.totalStudents) || (Number(r.saudiCount) || 0) + (Number(r.nonSaudiCount) || 0)),
      0
    );
  }, [classStatsRecords, stage, track, section]);

  // قائمة معلمي المرحلة المختارة لحقل "المسؤول" في برنامج الإنجازات والمراكز
  const stageTeachersList = useMemo(() => {
    const targetStage = normalizeBaseStage(stage);
    const targetSec = normalizeAr(section);
    const targetTrack = normalizeTrack(track);

    const matchesStage = (t: TeacherRecord) => {
      const tStg = normalizeBaseStage(t.stage);
      if (!tStg || tStg.includes('جميع')) return true;
      return tStg === targetStage || normalizeAr(t.stage).includes(targetStage);
    };

    const matchesSec = (t: TeacherRecord) => {
      const tSec = normalizeAr(t.section);
      const tStg = normalizeAr(t.stage);
      if (targetSec === 'بنين') {
        if (tStg.includes('بنات') || tSec === 'بنات') return false;
        return true;
      }
      if (targetSec === 'بنات') {
        if (tStg.includes('بنين') || tSec === 'بنين') return false;
        return true;
      }
      return !tSec || tSec === targetSec;
    };

    const matchesTrk = (t: TeacherRecord) => {
      const tTrk = normalizeTrack(t.track);
      if (!tTrk || tTrk === 'عام' || tTrk.includes('جميع')) return true;
      return tTrk === targetTrack || tTrk.includes(targetTrack) || targetTrack.includes(tTrk);
    };

    let filtered = staffTeachers.filter((t) => t.name && matchesStage(t) && matchesSec(t) && matchesTrk(t));
    if (filtered.length === 0) {
      filtered = staffTeachers.filter((t) => t.name && matchesStage(t) && matchesSec(t));
    }
    if (filtered.length === 0) {
      filtered = staffTeachers.filter((t) => t.name && matchesStage(t));
    }
    if (filtered.length === 0) {
      filtered = staffTeachers.filter((t) => Boolean(t.name));
    }

    const uniqueNames: string[] = Array.from(
      new Set<string>(filtered.map((t) => (t.name || '').trim()).filter(Boolean))
    );
    return uniqueNames.sort((a, b) => a.localeCompare(b, 'ar'));
  }, [staffTeachers, stage, section, track]);

  const isAchievementsProgram = useMemo(
    () => isAchievementProgramType(selectedProgram),
    [selectedProgram]
  );

  // ============================================================================
  // تخزين مستقل تماماً لكل برنامج (المسار + القسم + المرحلة + البرنامج)
  // بحيث عند إضافة أو كتابة أي بيانات في "مبادرات" تُخزن في "مبادرات" فقط،
  // وعند الانتقال إلى "مسابقات الشركة" يظهر فقط ما يخص "مسابقات الشركة"،
  // وعند الرجوع لأي برنامج تظهر كل البرامج المخزنة فيه كما هي.
  // ============================================================================
  const scopedStorageKey = useMemo(
    () => getYearScopedStorageKey(`activity_scoped_programs_v2_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const legacyStorageKey = useMemo(
    () => getYearScopedStorageKey(`activity_programs_records_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const loadInitialScopedMap = (): Record<string, ActivityProgramItem[]> => {
    try {
      const rawScoped = localStorage.getItem(scopedStorageKey);
      if (rawScoped) {
        const parsed = JSON.parse(rawScoped);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
      // ترحيل أي سجلات سابقة إن وجدت إلى خريطة البرامج المستقلة
      const rawLegacy = localStorage.getItem(legacyStorageKey);
      if (rawLegacy) {
        const legacyList = JSON.parse(rawLegacy);
        if (Array.isArray(legacyList) && legacyList.length > 0) {
          const migrated: Record<string, ActivityProgramItem[]> = {};
          legacyList.forEach((rec: any) => {
            if (!rec || !rec.programType) return;
            const sKey = makeScopeKey(
              rec.track || 'مسار أهلي',
              rec.section || 'بنين',
              rec.stage || 'ابتدائي',
              rec.programType
            );
            const item: ActivityProgramItem = {
              id: rec.id || `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              complexName: rec.complexName || complexName,
              academicYear: rec.academicYear || academicYear,
              track: rec.track || 'مسار أهلي',
              section: rec.section || 'بنين',
              stage: rec.stage || 'ابتدائي',
              programType: rec.programType,
              eventTitle: rec.eventTitle || '',
              goal: rec.goal || '',
              targetAudienceType: rec.targetAudienceType || 'جميع الطلاب',
              manualTargetCount:
                rec.targetAudienceType === 'مجموعة من الطلاب'
                  ? rec.targetAudienceCount || ''
                  : '',
              participantsCount: rec.participantsCount || '',
              dates: Array.isArray(rec.dates) ? rec.dates : [],
              location: rec.location || '',
              documentationUrl: rec.documentationUrl || '',
              achievementEvent: rec.achievementEvent || '',
              responsibleTeacher: rec.responsibleTeacher || '',
              competitionAffiliation: rec.competitionAffiliation || 'الشركة',
              rank: rec.rank || '1',
              createdAt: rec.createdAt || new Date().toISOString()
            };
            if (!migrated[sKey]) migrated[sKey] = [];
            migrated[sKey].push(item);
          });
          localStorage.setItem(scopedStorageKey, JSON.stringify(migrated));
          return migrated;
        }
      }
    } catch {}
    return {};
  };

  const [programsByScope, setProgramsByScope] = useState<Record<string, ActivityProgramItem[]>>(
    () => loadInitialScopedMap()
  );
  const debounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const scheduleCloudItemSave = (item: ActivityProgramItem) => {
    if (!isItemFilled(item)) return;
    const prevTimer = debounceTimersRef.current.get(item.id);
    if (prevTimer) clearTimeout(prevTimer);
    const timer = setTimeout(() => {
      saveCloudRecord('activity_programs_records', {
        ...item,
        complexName: item.complexName || complexName,
        academicYear: item.academicYear || academicYear
      });
      debounceTimersRef.current.delete(item.id);
    }, 1000);
    debounceTimersRef.current.set(item.id, timer);
  };

  useEffect(() => {
    return () => {
      debounceTimersRef.current.forEach((t) => clearTimeout(t));
      debounceTimersRef.current.clear();
    };
  }, []);

  // إعادة التحميل والدمج الدائم من Firestore عند تغير المجمع أو العام الدراسي
  useEffect(() => {
    const localMap = loadInitialScopedMap();
    setProgramsByScope(localMap);

    const localFilled: ActivityProgramItem[] = [];
    Object.values(localMap).forEach((arr) => {
      if (Array.isArray(arr)) {
        arr.forEach((it) => {
          if (it && it.id && isItemFilled(it)) {
            localFilled.push({
              ...it,
              complexName: it.complexName || complexName,
              academicYear: it.academicYear || academicYear
            });
          }
        });
      }
    });

    let cancelled = false;
    loadCloudRecords<ActivityProgramItem>('activity_programs_records', complexName, academicYear)
      .then((remoteList) =>
        mergeAndBackfillCloudRecords('activity_programs_records', localFilled, remoteList)
      )
      .then((mergedItems) => {
        if (cancelled) return;
        const rebuilt: Record<string, ActivityProgramItem[]> = {};
        mergedItems.forEach((it) => {
          const sKey = makeScopeKey(it.track, it.section, it.stage, it.programType);
          if (!rebuilt[sKey]) rebuilt[sKey] = [];
          rebuilt[sKey].push(it);
        });
        setProgramsByScope((prev) => {
          // الحفاظ على أي بطاقات فارغة مفتوحة حالياً في الواجهة مع دمج كافة السجلات السحابية الدائمة
          const combined: Record<string, ActivityProgramItem[]> = { ...rebuilt };
          (Object.entries(prev) as [string, ActivityProgramItem[]][]).forEach(([k, arr]) => {
            if ((!combined[k] || combined[k].length === 0) && Array.isArray(arr)) {
              combined[k] = arr;
            }
          });
          try {
            localStorage.setItem(scopedStorageKey, JSON.stringify(combined));
          } catch {}
          return combined;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [scopedStorageKey, complexName, academicYear]);

  // حفظ فوري في localStorage عند أي تعديل في أي برنامج
  const persistScopedMap = (nextMap: Record<string, ActivityProgramItem[]>) => {
    setProgramsByScope(nextMap);
    try {
      localStorage.setItem(scopedStorageKey, JSON.stringify(nextMap));
    } catch {}
  };

  // المفتاح الخاص بالبرنامج المختار حالياً (المسار + القسم + المرحلة + البرنامج)
  const currentScopeKey = useMemo(
    () => makeScopeKey(track, section, stage, selectedProgram),
    [track, section, stage, selectedProgram]
  );

  // التأكد من وجود بطاقة إدخال واحدة على الأقل للبرنامج المختار حالياً دون المساس بأي برنامج آخر
  useEffect(() => {
    setProgramsByScope((prev) => {
      const existing = prev[currentScopeKey];
      if (existing && existing.length > 0) {
        return prev;
      }
      const initialCard = createBlankProgramItem(
        complexName,
        academicYear,
        track,
        section,
        stage,
        selectedProgram,
        stageTeachersList[0] || ''
      );
      const next = {
        ...prev,
        [currentScopeKey]: [initialCard]
      };
      try {
        localStorage.setItem(scopedStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [currentScopeKey, complexName, academicYear, track, section, stage, selectedProgram, stageTeachersList, scopedStorageKey]);

  // قائمة بطاقات البرامج الخاصة بالبرنامج المختار حالياً فقط
  const currentProgramItems: ActivityProgramItem[] = useMemo(() => {
    const list = programsByScope[currentScopeKey];
    if (list && list.length > 0) return list;
    return [
      createBlankProgramItem(
        complexName,
        academicYear,
        track,
        section,
        stage,
        selectedProgram,
        stageTeachersList[0] || ''
      )
    ];
  }, [programsByScope, currentScopeKey, complexName, academicYear, track, section, stage, selectedProgram, stageTeachersList]);

  // قائمة البرامج المعبأة/المخزنة في هذا البرنامج فقط
  const filledCurrentProgramItems = useMemo(
    () => currentProgramItems.filter(isItemFilled),
    [currentProgramItems]
  );

  // حساب عدد البرامج المخزنة داخل كل نوع برنامج لعرضها على أزرار البرامج
  const countByProgramOption = useMemo(() => {
    const counts: Record<string, number> = {};
    programOptions.forEach((prog) => {
      const sKey = makeScopeKey(track, section, stage, prog);
      const list = programsByScope[sKey] || [];
      counts[prog] = list.filter(isItemFilled).length;
    });
    return counts;
  }, [programsByScope, programOptions, track, section, stage]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // تحديث بطاقة معينة داخل البرنامج الحالي فقط (مع حفظ فوري محلياً وسحابياً بتأخير بسيط)
  const updateCurrentProgramItem = (
    itemId: string,
    patch: Partial<ActivityProgramItem>
  ) => {
    setProgramsByScope((prev) => {
      const currentList = prev[currentScopeKey] || currentProgramItems;
      let updatedTarget: ActivityProgramItem | null = null;
      const updatedList = currentList.map((item) => {
        if (item.id === itemId) {
          updatedTarget = { ...item, ...patch };
          return updatedTarget;
        }
        return item;
      });
      if (updatedTarget) {
        scheduleCloudItemSave(updatedTarget);
      }
      const next = {
        ...prev,
        [currentScopeKey]: updatedList
      };
      try {
        localStorage.setItem(scopedStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // إضافة بطاقة برنامج جديد داخل البرنامج المختار حالياً فقط
  const handleAddNewProgramCard = () => {
    const newCard = createBlankProgramItem(
      complexName,
      academicYear,
      track,
      section,
      stage,
      selectedProgram,
      stageTeachersList[0] || ''
    );
    const currentList = programsByScope[currentScopeKey] || currentProgramItems;
    const nextMap = {
      ...programsByScope,
      [currentScopeKey]: [...currentList, newCard]
    };
    persistScopedMap(nextMap);
    showToast(`تمت إضافة برنامج جديد في «${selectedProgram}»`);
  };

  // حذف بطاقة من البرنامج المختار حالياً فقط (حذف نهائي عند ضغط المستخدم صراحةً)
  const handleDeleteProgramCard = (itemId: string) => {
    const pendingTimer = debounceTimersRef.current.get(itemId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      debounceTimersRef.current.delete(itemId);
    }
    deleteCloudRecord('activity_programs_records', itemId);

    const currentList = programsByScope[currentScopeKey] || currentProgramItems;
    const remaining = currentList.filter((item) => item.id !== itemId);
    const nextList =
      remaining.length > 0
        ? remaining
        : [
            createBlankProgramItem(
              complexName,
              academicYear,
              track,
              section,
              stage,
              selectedProgram,
              stageTeachersList[0] || ''
            )
          ];
    const nextMap = {
      ...programsByScope,
      [currentScopeKey]: nextList
    };
    persistScopedMap(nextMap);
    showToast(`تم حذف البرنامج من «${selectedProgram}»`);
  };

  // تأكيد حفظ جميع البرامج الخاصة بالبرنامج المختار حالياً بشكل دائم في Firestore
  const handleSaveCurrentProgram = async () => {
    persistScopedMap({
      ...programsByScope,
      [currentScopeKey]: currentProgramItems
    });
    const filled = currentProgramItems.filter(isItemFilled);
    await Promise.all(
      filled.map((item) =>
        saveCloudRecord('activity_programs_records', {
          ...item,
          complexName: item.complexName || complexName,
          academicYear: item.academicYear || academicYear
        })
      )
    );
    showToast(`تم حفظ البيانات في «${selectedProgram}» بشكل دائم بنجاح`);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center overflow-hidden"
      dir="rtl"
    >
      {/* إشعار Toast عائم */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10020] bg-slate-900 text-white px-5 py-2.5 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2 text-xs sm:text-sm font-bold animate-in fade-in slide-in-from-top-3 duration-200">
          <Check size={16} className="text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* نافذة إدارة الخيارات للأدمن */}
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
              : 'إدارة خيارات البرنامج'
          }
          options={
            managingField === 'track'
              ? trackOptions
              : managingField === 'section'
              ? sectionOptions
              : managingField === 'stage'
              ? stageOptions
              : programOptions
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
              if (!newOpts.includes(stage)) setStage(newOpts[0] || '');
            } else if (managingField === 'program') {
              setProgramOptions(newOpts);
              saveCustomOptions('custom_activity_programs_v1', newOpts);
              if (!newOpts.includes(selectedProgram)) setSelectedProgram(newOpts[0] || '');
            }
          }}
        />
      )}

      {/* الحاوية الرئيسية ملء الشاشة */}
      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* 1. الشريط العلوي */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <Gamepad2 size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-800">
                  بطاقة النشاط والبرامج الطلابية
                </h1>
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {selectedProgram}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold mt-0.5">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {toEnglishDigits(academicYear)}</span>
                <span>•</span>
                <span className="text-blue-700 font-extrabold">
                  إجمالي طلاب المرحلة ({stage} - {section}): {toEnglishDigits(stageTotalStudentsCount)} طالب
                </span>
              </div>
            </div>
          </div>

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

        {/* 2. المحتوى الرئيسي القابل للتمرير */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 custom-scrollbar">
          <div className="max-w-6xl mx-auto space-y-5">
            {/* البطاقة العلوية: المسار، القسم، المرحلة، البرنامج */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-blue-600" />
                  <h2 className="text-sm sm:text-base font-black text-slate-800">
                    بيانات المرحلة ونوع البرنامج
                  </h2>
                </div>
                <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-lg">
                  كل برنامج يحتفظ ببرامجه الخاصة بشكل مستقل تماماً
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. المسار */}
                <ManagedSelectField
                  label="المسار"
                  value={track}
                  onChange={setTrack}
                  options={trackOptions}
                  isAdmin={isAdmin}
                  onManageClick={() => setManagingField('track')}
                />

                {/* 2. القسم */}
                <ManagedSelectField
                  label="القسم"
                  value={section}
                  onChange={setSection}
                  options={sectionOptions}
                  isAdmin={isAdmin}
                  onManageClick={() => setManagingField('section')}
                />

                {/* 3. المرحلة (بدون تمهيدي عند اختيار قسم بنين) */}
                <ManagedSelectField
                  label="المرحلة"
                  value={stage}
                  onChange={setStage}
                  options={visibleStageOptions}
                  isAdmin={isAdmin}
                  onManageClick={() => setManagingField('stage')}
                />

                {/* 4. البرنامج */}
                <ManagedSelectField
                  label="البرنامج"
                  value={selectedProgram}
                  onChange={(val) => setSelectedProgram(val)}
                  options={programOptions}
                  isAdmin={isAdmin}
                  onManageClick={() => setManagingField('program')}
                />
              </div>

              {/* أزرار سريعة للتنقل بين البرامج مع عداد البرامج المخزنة داخل كل برنامج */}
              <div className="pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-500 mb-2">
                  اختر البرنامج لعرض وإضافة البرامج الخاصة به فقط:
                </div>
                <div className="flex flex-wrap gap-2">
                  {programOptions.map((prog) => {
                    const isActive = selectedProgram === prog;
                    const isAch = isAchievementProgramType(prog);
                    const savedCount = countByProgramOption[prog] || 0;
                    return (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => setSelectedProgram(prog)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer border ${
                          isActive
                            ? isAch
                              ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                              : 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {isAch ? <Trophy size={14} /> : <FileText size={14} />}
                        <span>{prog}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums-clean ${
                            isActive
                              ? 'bg-white/25 text-white'
                              : savedCount > 0
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-200/80 text-slate-600'
                          }`}
                        >
                          {toEnglishDigits(savedCount)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* شريط عنوان البرنامج الحالي مع أيقونة إضافة برنامج جديد داخل هذا البرنامج فقط */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl border ${
                    isAchievementsProgram
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  {isAchievementsProgram ? <Trophy size={18} /> : <FileText size={18} />}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                    <span>برامج قسم: {selectedProgram}</span>
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums-clean">
                      {toEnglishDigits(currentProgramItems.length)} بطاقة
                    </span>
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    جميع البرامج المضافة هنا تُحفظ في «{selectedProgram}» فقط ({track} • {section} • {stage})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddNewProgramCard}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
                  title="إضافة برنامج جديد في هذا القسم"
                >
                  <Plus size={17} />
                  <span>إضافة برنامج جديد</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveCurrentProgram}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
                >
                  <Save size={16} />
                  <span>حفظ</span>
                </button>
              </div>
            </div>

            {/* ==================== قائمة بطاقات البرامج الخاصة بالبرنامج المختار فقط ==================== */}
            {!isAchievementsProgram ? (
              /* 1. بطاقات البرامج العامة الخاصة بالبرنامج المختار فقط */
              <div className="space-y-4">
                {currentProgramItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center font-black text-sm tabular-nums-clean">
                          {toEnglishDigits(idx + 1)}
                        </div>
                        <div>
                          <h4 className="text-sm sm:text-base font-black text-slate-900">
                            {selectedProgram} — برنامج رقم {toEnglishDigits(idx + 1)}
                          </h4>
                          <p className="text-xs font-semibold text-slate-500">
                            {track} • {section} • المرحلة: {stage}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteProgramCard(item.id)}
                          className="flex items-center gap-1 px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
                          title="حذف هذا البرنامج"
                        >
                          <Trash2 size={15} />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>

                    {/* شبكة الحقول المطلوبة */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* 1. عنوان الفعالية */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          عنوان الفعالية
                        </label>
                        <input
                          type="text"
                          value={item.eventTitle}
                          onChange={(e) =>
                            updateCurrentProgramItem(item.id, {
                              eventTitle: e.target.value
                            })
                          }
                          placeholder="اكتب عنوان الفعالية هنا..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all"
                        />
                      </div>

                      {/* 2. الهدف */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Target size={15} className="text-blue-600" />
                          <span>الهدف</span>
                        </label>
                        <input
                          type="text"
                          value={item.goal}
                          onChange={(e) =>
                            updateCurrentProgramItem(item.id, { goal: e.target.value })
                          }
                          placeholder="اكتب الهدف من الفعالية هنا..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all"
                        />
                      </div>

                      {/* 3. المستهدفون */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Users size={15} className="text-blue-600" />
                          <span>المستهدفون</span>
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          {(['جميع الطلاب', 'مجموعة من الطلاب'] as const).map((audOption) => {
                            const isSelected = item.targetAudienceType === audOption;
                            return (
                              <button
                                key={audOption}
                                type="button"
                                onClick={() =>
                                  updateCurrentProgramItem(item.id, {
                                    targetAudienceType: audOption
                                  })
                                }
                                className={`py-2.5 px-3 rounded-xl font-extrabold text-xs border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                  isSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                              >
                                <span>{audOption}</span>
                              </button>
                            );
                          })}
                        </div>

                        {item.targetAudienceType === 'جميع الطلاب' ? (
                          <div className="p-2.5 px-3.5 bg-blue-50/80 border border-blue-200 rounded-xl flex items-center justify-between">
                            <span className="text-xs font-bold text-blue-900">
                              عدد طلاب المرحلة ({stage} - {section}) من إحصاء الفصول والطلاب:
                            </span>
                            <span className="text-sm font-black text-blue-700 bg-white px-3 py-0.5 rounded-lg border border-blue-200 tabular-nums-clean">
                              {toEnglishDigits(stageTotalStudentsCount)} طالب
                            </span>
                          </div>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={item.manualTargetCount}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                manualTargetCount: e.target.value
                              })
                            }
                            placeholder="اكتب عدد الطلاب المستهدفين يدوياً..."
                            className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all tabular-nums-clean"
                          />
                        )}
                      </div>

                      {/* 4. عدد المشاركين */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          عدد المشاركين
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={item.participantsCount}
                          onChange={(e) =>
                            updateCurrentProgramItem(item.id, {
                              participantsCount: e.target.value
                            })
                          }
                          placeholder="اكتب عدد المشاركين هنا..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all tabular-nums-clean"
                        />
                      </div>

                      {/* 5. التاريخ (بأسلوب التقويم يضاف تحت التاريخ) */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Calendar size={15} className="text-blue-600" />
                          <span>التاريخ</span>
                        </label>
                        <InteractiveCalendarField
                          selectedDates={Array.isArray(item.dates) ? item.dates : []}
                          onAddDate={(dateStr) => {
                            const curDates = Array.isArray(item.dates) ? item.dates : [];
                            if (!curDates.includes(dateStr)) {
                              updateCurrentProgramItem(item.id, {
                                dates: [...curDates, dateStr]
                              });
                            }
                          }}
                          onRemoveDate={(dateStr) => {
                            const curDates = Array.isArray(item.dates) ? item.dates : [];
                            updateCurrentProgramItem(item.id, {
                              dates: curDates.filter((d) => d !== dateStr)
                            });
                          }}
                        />
                      </div>

                      {/* 6. المكان */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <MapPin size={15} className="text-blue-600" />
                          <span>المكان</span>
                        </label>
                        <input
                          type="text"
                          value={item.location}
                          onChange={(e) =>
                            updateCurrentProgramItem(item.id, { location: e.target.value })
                          }
                          placeholder="اكتب مكان إقامة الفعالية هنا..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all"
                        />
                      </div>

                      {/* 7. رابط التوثيق */}
                      <div className="space-y-2 md:col-span-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Link2 size={15} className="text-blue-600" />
                          <span>رابط التوثيق</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="url"
                            dir="ltr"
                            value={item.documentationUrl}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                documentationUrl: e.target.value
                              })
                            }
                            placeholder="https://..."
                            className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 text-right focus:outline-none focus:ring-2 focus:ring-blue-500/15 transition-all"
                          />
                          {item.documentationUrl && (
                            <a
                              href={item.documentationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition-colors"
                            >
                              <ExternalLink size={15} />
                              <span>فتح</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* 2. بطاقات برنامج "الانجازات والمراكز" الخاصة به فقط */
              <div className="space-y-4">
                {currentProgramItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-amber-200 shadow-xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 pb-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-black text-sm">
                          <Trophy size={18} />
                        </div>
                        <div>
                          <h4 className="text-sm sm:text-base font-black text-slate-900">
                            الانجازات والمراكز — إنجاز رقم {toEnglishDigits(idx + 1)}
                          </h4>
                          <p className="text-xs font-semibold text-slate-500">
                            {track} • {section} • المرحلة: {stage}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteProgramCard(item.id)}
                          className="flex items-center gap-1 px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
                          title="حذف هذا الإنجاز"
                        >
                          <Trash2 size={15} />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* 1. الفعالية */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          الفعالية
                        </label>
                        <input
                          type="text"
                          value={item.achievementEvent}
                          onChange={(e) =>
                            updateCurrentProgramItem(item.id, {
                              achievementEvent: e.target.value
                            })
                          }
                          placeholder="اكتب اسم الفعالية أو المسابقة هنا..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all"
                        />
                      </div>

                      {/* 2. المسؤول (اختيار اسم معلم من معلمي المرحلة) */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <UserCheck size={15} className="text-amber-600" />
                          <span>المسؤول (معلمو المرحلة: {stage})</span>
                        </label>
                        {stageTeachersList.length > 0 ? (
                          <div className="relative">
                            <select
                              value={item.responsibleTeacher || stageTeachersList[0] || ''}
                              onChange={(e) =>
                                updateCurrentProgramItem(item.id, {
                                  responsibleTeacher: e.target.value
                                })
                              }
                              className="w-full py-2.5 pr-3.5 pl-9 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 appearance-none focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all cursor-pointer"
                            >
                              <option value="">-- اختر المعلم المسؤول من معلمي المرحلة --</option>
                              {stageTeachersList.map((tName) => (
                                <option key={tName} value={tName}>
                                  {tName}
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              size={16}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={item.responsibleTeacher}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                responsibleTeacher: e.target.value
                              })
                            }
                            placeholder="اكتب اسم المعلم المسؤول..."
                            className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all"
                          />
                        )}
                      </div>

                      {/* 3. تبعية المسابقة (الشركة، محلية، إقليمية، دولية) */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          تبعية المسابقة
                        </label>
                        <div className="relative">
                          <select
                            value={item.competitionAffiliation || 'الشركة'}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                competitionAffiliation: e.target.value
                              })
                            }
                            className="w-full py-2.5 pr-3.5 pl-9 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 appearance-none focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all cursor-pointer"
                          >
                            {COMPETITION_AFFILIATION_OPTIONS.map((aff) => (
                              <option key={aff} value={aff}>
                                {aff}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          />
                        </div>
                      </div>

                      {/* 4. المركز (من 1 إلى 10) */}
                      <div className="space-y-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Award size={15} className="text-amber-600" />
                          <span>المركز</span>
                        </label>
                        <div className="relative">
                          <select
                            value={item.rank || '1'}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                rank: e.target.value
                              })
                            }
                            className="w-full py-2.5 pr-3.5 pl-9 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 appearance-none focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all cursor-pointer tabular-nums-clean"
                          >
                            {RANK_OPTIONS.map((rNum) => (
                              <option key={rNum} value={rNum}>
                                {toEnglishDigits(rNum)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          />
                        </div>
                      </div>

                      {/* 5. رابط التوثيق */}
                      <div className="space-y-2 md:col-span-2">
                        <label className="block text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                          <Link2 size={15} className="text-amber-600" />
                          <span>رابط التوثيق</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="url"
                            dir="ltr"
                            value={item.documentationUrl}
                            onChange={(e) =>
                              updateCurrentProgramItem(item.id, {
                                documentationUrl: e.target.value
                              })
                            }
                            placeholder="https://..."
                            className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-amber-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 text-right focus:outline-none focus:ring-2 focus:ring-amber-500/15 transition-all"
                          />
                          {item.documentationUrl && (
                            <a
                              href={item.documentationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition-colors"
                            >
                              <ExternalLink size={15} />
                              <span>فتح</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* زر سفلي سريع لإضافة برنامج جديد آخر في نفس القسم */}
            <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <button
                type="button"
                onClick={handleAddNewProgramCard}
                className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
              >
                <Plus size={18} />
                <span>إضافة برنامج جديد في «{selectedProgram}»</span>
              </button>

              <button
                type="button"
                onClick={handleSaveCurrentProgram}
                className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
              >
                <Save size={17} />
                <span>حفظ برامج «{selectedProgram}»</span>
              </button>
            </div>

            {/* ==================== جدول ملخص البرامج المخزنة الخاصة بهذا البرنامج فقط ==================== */}
            {filledCurrentProgramItems.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText size={17} className="text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-black text-slate-800">
                      سجل البرامج المخزنة في «{selectedProgram}» ({stage} — {section})
                    </h3>
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 tabular-nums-clean">
                      {toEnglishDigits(filledCurrentProgramItems.length)}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  {!isAchievementsProgram ? (
                    <table className="w-full text-right border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-100/80 text-slate-700 border-b border-slate-200 font-black">
                          <th className="p-3 w-12 text-center">#</th>
                          <th className="p-3">عنوان الفعالية</th>
                          <th className="p-3">الهدف</th>
                          <th className="p-3 text-center">المستهدفون</th>
                          <th className="p-3 text-center">عدد المشاركين</th>
                          <th className="p-3">التاريخ</th>
                          <th className="p-3">المكان</th>
                          <th className="p-3 text-center">رابط التوثيق</th>
                          <th className="p-3 text-center w-20">حذف</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filledCurrentProgramItems.map((rec, index) => {
                          const targetCountDisplay =
                            rec.targetAudienceType === 'جميع الطلاب'
                              ? String(stageTotalStudentsCount)
                              : rec.manualTargetCount;
                          return (
                            <tr
                              key={rec.id}
                              className="border-b border-slate-100 hover:bg-blue-50/30 transition-colors"
                            >
                              <td className="p-3 text-center font-black text-slate-500 tabular-nums-clean">
                                {toEnglishDigits(index + 1)}
                              </td>
                              <td className="p-3 font-extrabold text-slate-900">
                                {rec.eventTitle || '—'}
                              </td>
                              <td className="p-3 font-semibold text-slate-700">
                                {rec.goal || '—'}
                              </td>
                              <td className="p-3 text-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-xs font-extrabold tabular-nums-clean">
                                  <span>{rec.targetAudienceType}</span>
                                  {targetCountDisplay && (
                                    <span>({toEnglishDigits(targetCountDisplay)})</span>
                                  )}
                                </span>
                              </td>
                              <td className="p-3 text-center font-extrabold text-slate-800 tabular-nums-clean">
                                {rec.participantsCount ? toEnglishDigits(rec.participantsCount) : '—'}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1">
                                  {rec.dates && rec.dates.length > 0 ? (
                                    rec.dates.map((dt) => (
                                      <span
                                        key={dt}
                                        dir="ltr"
                                        className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold tabular-nums-clean"
                                      >
                                        {toEnglishDigits(dt)}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </div>
                              </td>
                              <td className="p-3 font-semibold text-slate-700">
                                {rec.location || '—'}
                              </td>
                              <td className="p-3 text-center">
                                {rec.documentationUrl ? (
                                  <a
                                    href={rec.documentationUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-extrabold transition-colors"
                                  >
                                    <ExternalLink size={13} />
                                    <span>فتح الرابط</span>
                                  </a>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProgramCard(rec.id)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-right border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-amber-50/70 text-slate-800 border-b border-amber-200 font-black">
                          <th className="p-3 w-12 text-center">#</th>
                          <th className="p-3">الفعالية</th>
                          <th className="p-3">المسؤول</th>
                          <th className="p-3 text-center">تبعية المسابقة</th>
                          <th className="p-3 text-center">المركز</th>
                          <th className="p-3 text-center">رابط التوثيق</th>
                          <th className="p-3 text-center w-20">حذف</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filledCurrentProgramItems.map((rec, index) => (
                          <tr
                            key={rec.id}
                            className="border-b border-slate-100 hover:bg-amber-50/30 transition-colors"
                          >
                            <td className="p-3 text-center font-black text-slate-500 tabular-nums-clean">
                              {toEnglishDigits(index + 1)}
                            </td>
                            <td className="p-3 font-extrabold text-slate-900">
                              {rec.achievementEvent || '—'}
                            </td>
                            <td className="p-3 font-bold text-slate-800">
                              {rec.responsibleTeacher || stageTeachersList[0] || '—'}
                            </td>
                            <td className="p-3 text-center">
                              <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-xs font-extrabold">
                                {rec.competitionAffiliation || 'الشركة'}
                              </span>
                            </td>
                            <td className="p-3 text-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black tabular-nums-clean">
                                <Trophy size={12} />
                                <span>المركز {toEnglishDigits(rec.rank || '1')}</span>
                              </span>
                            </td>
                            <td className="p-3 text-center">
                              {rec.documentationUrl ? (
                                <a
                                  href={rec.documentationUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-extrabold transition-colors"
                                >
                                  <ExternalLink size={13} />
                                  <span>فتح الرابط</span>
                                </a>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteProgramCard(rec.id)}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};
