import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Wallet,
  X,
  Plus,
  Save,
  Trash2,
  Check,
  Calendar,
  UserCheck,
  FileText,
  ArrowRight,
  Edit2,
  Eye,
  EyeOff,
  RotateCcw
} from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { normalizeArabic, toEnglishDigits } from '../lib/arabicUtils';
import {
  DEFAULT_TRACKS,
  DEFAULT_ADMIN_SECTIONS,
  loadCustomOptions,
  saveCustomOptions,
  fetchCustomOptionsFromFirestore
} from '../lib/customOptions';
import {
  AdminRecord,
  getAllStaffAdmins,
  getYearScopedStorageKey
} from '../lib/api';

interface FinancialCustodyScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

export interface AdditionalReceiptEntry {
  id: string;
  amountWhole: string;
  amountFraction: string;
  date: string;
}

export interface SettlementEntry {
  id: string;
  amountWhole: string;
  amountFraction: string;
  date: string;
  receiptsAfter?: AdditionalReceiptEntry[];
}

export interface FinancialCustodyRecord {
  id: string;
  complexName: string;
  academicYear: string;
  track: string;
  section: string;
  responsibleName: string;
  receivedWhole: string;
  receivedFraction: string;
  receivedDate: string;
  settlements: SettlementEntry[];
  receivedAmount: number;
  additionalReceivedAmount?: number;
  totalReceivedAmount?: number;
  totalSettledAmount: number;
  remainingAmount: number;
  lastDate: string;
  createdAt: string;
}

const ARABIC_ORDINALS = [
  'أولى',
  'ثانية',
  'ثالثة',
  'رابعة',
  'خامسة',
  'سادسة',
  'سابعة',
  'ثامنة',
  'تاسعة',
  'عاشرة'
];

export const getSettlementTitle = (index: number): string => {
  if (index < ARABIC_ORDINALS.length) {
    return `تسوية ${ARABIC_ORDINALS[index]}`;
  }
  return `تسوية رقم ${index + 1}`;
};

export const getNextSettlementButtonTitle = (currentCount: number): string => {
  if (currentCount < ARABIC_ORDINALS.length) {
    return `إضافة تسوية ${ARABIC_ORDINALS[currentCount]}`;
  }
  return `إضافة تسوية رقم ${currentCount + 1}`;
};

// تحويل النصف الأيسر (العدد الصحيح) والنصف الثاني (الكسر) إلى رقم عشري
export const parseSplitAmount = (wholeStr: string, fractionStr: string): number => {
  const cleanWhole = toEnglishDigits(wholeStr || '').replace(/[^\d]/g, '');
  const cleanFrac = toEnglishDigits(fractionStr || '').replace(/[^\d]/g, '');
  if (!cleanWhole && !cleanFrac) return 0;
  const w = cleanWhole ? parseInt(cleanWhole, 10) : 0;
  if (!cleanFrac) return isNaN(w) ? 0 : w;
  const combined = parseFloat(`${isNaN(w) ? 0 : w}.${cleanFrac}`);
  return isNaN(combined) ? 0 : combined;
};

export const formatSplitAmountPreview = (wholeStr: string, fractionStr: string): string => {
  const cleanWhole = toEnglishDigits(wholeStr || '').replace(/[^\d]/g, '');
  const cleanFrac = toEnglishDigits(fractionStr || '').replace(/[^\d]/g, '');
  if (!cleanWhole && !cleanFrac) return '0';
  const w = cleanWhole || '0';
  if (!cleanFrac) return w;
  return `${w}.${cleanFrac}`;
};

export const formatComputedAmount = (val: number): string => {
  if (!isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2);
};

// مستطيل مقسوم نصفين بسيط وواضح: النصف الأيسر للرقم والنصف الثاني للكسر (مثال 150 و 70 -> 150.70)
const SimpleSplitAmountBox: React.FC<{
  wholeValue: string;
  fractionValue: string;
  onWholeChange: (val: string) => void;
  onFractionChange: (val: string) => void;
}> = ({ wholeValue, fractionValue, onWholeChange, onFractionChange }) => {
  const preview = formatSplitAmountPreview(wholeValue, fractionValue);
  const hasAny =
    (wholeValue || '').trim() !== '' || (fractionValue || '').trim() !== '';

  return (
    <div className="flex items-center gap-2">
      <div
        dir="ltr"
        className="flex-1 flex items-center bg-white border-2 border-slate-300 focus-within:border-blue-600 rounded-xl overflow-hidden"
      >
        {/* النصف اللي ع اليسار: الرقم الصحيح */}
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          value={wholeValue}
          onChange={(e) =>
            onWholeChange(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
          }
          placeholder="150"
          className="w-1/2 py-2.5 px-3 text-center font-black text-sm sm:text-base text-slate-900 outline-none bg-transparent border-r border-slate-300 tabular-nums-clean"
        />

        <span className="px-1.5 font-black text-slate-500 text-lg select-none">.</span>

        {/* النصف الثاني: الكسر */}
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          maxLength={2}
          value={fractionValue}
          onChange={(e) =>
            onFractionChange(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
          }
          placeholder="70"
          className="w-1/2 py-2.5 px-3 text-center font-black text-sm sm:text-base text-blue-700 outline-none bg-transparent border-l border-slate-300 tabular-nums-clean"
        />
      </div>

      {/* المبلغ النهائي الواضح (مثال: 150.70) */}
      <div
        dir="ltr"
        className={`px-3.5 py-2.5 rounded-xl font-black text-sm sm:text-base min-w-[84px] text-center tabular-nums-clean border ${
          hasAny
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-slate-100 text-slate-400 border-slate-200'
        }`}
      >
        {hasAny ? preview : '150.70'}
      </div>
    </div>
  );
};

const createBlankSettlement = (): SettlementEntry => ({
  id: `settle_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  amountWhole: '',
  amountFraction: '',
  date: '',
  receiptsAfter: []
});

const createBlankAdditionalReceipt = (): AdditionalReceiptEntry => ({
  id: `receipt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  amountWhole: '',
  amountFraction: '',
  date: ''
});

export const FinancialCustodyScreen: React.FC<FinancialCustodyScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  useBodyScrollLock(true);

  // خيارات المسار والقسم
  const [trackOptions, setTrackOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() =>
    loadCustomOptions('custom_sections_v2', DEFAULT_ADMIN_SECTIONS)
  );

  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
  }, []);

  const [track, setTrack] = useState<string>(() => trackOptions[0] || 'مسار أهلي');
  const [section, setSection] = useState<string>(() =>
    sectionOptions.includes('بنين') ? 'بنين' : sectionOptions[0] || 'بنين'
  );

  // جلب الإداريين الموجودين في القسم
  const [staffAdmins, setStaffAdmins] = useState<AdminRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    getAllStaffAdmins(complexName, academicYear)
      .then((admins) => {
        if (!cancelled) setStaffAdmins(admins);
      })
      .catch(() => {
        if (!cancelled) setStaffAdmins([]);
      });
    return () => {
      cancelled = true;
    };
  }, [complexName, academicYear]);

  // تخزين سجل العهد المحفوظة
  const storageKey = useMemo(
    () => getYearScopedStorageKey(`financial_custody_log_v2_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const legacyKeyV1 = useMemo(
    () => getYearScopedStorageKey(`financial_custody_records_v1_${complexName}`, academicYear),
    [complexName, academicYear]
  );

  const loadInitialLog = (): FinancialCustodyRecord[] => {
    try {
      const rawV2 = localStorage.getItem(storageKey);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (Array.isArray(parsed)) return parsed;
      }
      // ترحيل أي بيانات سابقة إن وجدت
      const rawV1 = localStorage.getItem(legacyKeyV1);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        if (parsedV1 && typeof parsedV1 === 'object' && !Array.isArray(parsedV1)) {
          const migrated: FinancialCustodyRecord[] = [];
          Object.values(parsedV1).forEach((r: any) => {
            if (!r || !r.responsibleName) return;
            const recAmt = parseSplitAmount(r.receivedWhole, r.receivedFraction);
            const setSum = (r.settlements || []).reduce(
              (acc: number, s: any) => acc + parseSplitAmount(s.amountWhole, s.amountFraction),
              0
            );
            if (recAmt > 0 || setSum > 0) {
              const lastSettleDate =
                [...(r.settlements || [])]
                  .reverse()
                  .find((s: any) => (s.date || '').trim() !== '')?.date ||
                r.receivedDate ||
                '';
              migrated.push({
                id: r.id || `custody_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                complexName: r.complexName || complexName,
                academicYear: r.academicYear || academicYear,
                track: r.track || 'مسار أهلي',
                section: r.section || 'بنين',
                responsibleName: r.responsibleName,
                receivedWhole: r.receivedWhole || '',
                receivedFraction: r.receivedFraction || '',
                receivedDate: r.receivedDate || '',
                settlements: Array.isArray(r.settlements) ? r.settlements : [createBlankSettlement()],
                receivedAmount: recAmt,
                totalSettledAmount: setSum,
                remainingAmount: Math.round((recAmt - setSum) * 100) / 100,
                lastDate: lastSettleDate,
                createdAt: r.updatedAt || new Date().toISOString()
              });
            }
          });
          if (migrated.length > 0) {
            localStorage.setItem(storageKey, JSON.stringify(migrated));
            return migrated;
          }
        }
      }
    } catch {}
    return [];
  };

  const [savedLog, setSavedLog] = useState<FinancialCustodyRecord[]>(() => loadInitialLog());

  useEffect(() => {
    setSavedLog(loadInitialLog());
  }, [storageKey]);

  const persistLog = (nextList: FinancialCustodyRecord[]) => {
    setSavedLog(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {}
  };

  const sectionAdminsList = useMemo(() => {
    const normSec = normalizeArabic(section || '');
    const normTrk = normalizeArabic(track || '').replace(/^مسار\s+/, '');

    const matchesSection = (a: AdminRecord) => {
      const aSec = normalizeArabic(a.section || '');
      const aStg = normalizeArabic(a.stage || '');
      if (normSec === 'بنين') {
        if (aSec.includes('بنات') || aStg.includes('بنات')) return false;
        return aSec.includes('بنين') || aStg.includes('بنين') || !aSec;
      }
      if (normSec === 'بنات') {
        if (aSec.includes('بنين') || aStg.includes('بنين')) return false;
        return aSec.includes('بنات') || aStg.includes('بنات') || !aSec;
      }
      return !aSec || aSec === normSec || aSec.includes(normSec);
    };

    const matchesTrack = (a: AdminRecord) => {
      const aTrk = normalizeArabic(a.track || '').replace(/^مسار\s+/, '');
      if (!aTrk || aTrk === 'عام' || aTrk.includes('جميع')) return true;
      return aTrk === normTrk || aTrk.includes(normTrk) || normTrk.includes(aTrk);
    };

    let filtered = staffAdmins.filter((a) => a.name && matchesSection(a) && matchesTrack(a));
    if (filtered.length === 0) {
      filtered = staffAdmins.filter((a) => a.name && matchesSection(a));
    }
    if (filtered.length === 0) {
      filtered = staffAdmins.filter((a) => Boolean(a.name));
    }

    // تضمين أي مسؤول أو معلم محفوظ مسبقاً في السجل لهذا القسم لسهولة اختياره وتعديله مباشرة
    const savedNamesForSection = savedLog
      .filter((r) => {
        const rSec = normalizeArabic(r.section || '');
        return !rSec || rSec === normSec;
      })
      .map((r) => (r.responsibleName || '').trim())
      .filter(Boolean);

    const uniqueNames = Array.from(
      new Set<string>([
        ...filtered.map((a) => (a.name || '').trim()).filter(Boolean),
        ...savedNamesForSection
      ])
    );
    return uniqueNames.sort((a, b) => a.localeCompare(b, 'ar'));
  }, [staffAdmins, savedLog, section, track]);

  const [responsibleName, setResponsibleName] = useState<string>('');

  // إظهار نموذج العهدة بعد الضغط على OK أو عند وجود سجل محفوظ للمسؤول المختار
  const [isConfirmedOk, setIsConfirmedOk] = useState<boolean>(false);

  // حقول النموذج
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [receivedWhole, setReceivedWhole] = useState<string>('');
  const [receivedFraction, setReceivedFraction] = useState<string>('');
  const [receivedDate, setReceivedDate] = useState<string>('');
  const [settlements, setSettlements] = useState<SettlementEntry[]>(() => [
    createBlankSettlement()
  ]);

  // عرض السجل (إظهار أو إخفاء السجل)
  const [showLogView, setShowLogView] = useState<boolean>(false);
  const [showInlineLog, setShowInlineLog] = useState<boolean>(true);
  const [managingField, setManagingField] = useState<'track' | 'section' | null>(null);

  // دالة تفريغ الأرقام والبدء من جديد
  const resetFormFields = () => {
    setEditingRecordId(null);
    setReceivedWhole('');
    setReceivedFraction('');
    setReceivedDate('');
    setSettlements([createBlankSettlement()]);
  };

  // البحث عن سجل محفوظ للمسؤول / المعلم المختار
  const findExistingRecordForPerson = (
    personName: string,
    targetTrack: string,
    targetSection: string,
    logList: FinancialCustodyRecord[]
  ): FinancialCustodyRecord | undefined => {
    const normPerson = normalizeArabic((personName || '').trim());
    if (!normPerson) return undefined;
    const normTrk = normalizeArabic(targetTrack || '');
    const normSec = normalizeArabic(targetSection || '');

    // الأولوية لنفس المسار والقسم، ثم لنفس الاسم في أي مسار/قسم
    return (
      logList.find(
        (r) =>
          normalizeArabic((r.responsibleName || '').trim()) === normPerson &&
          normalizeArabic(r.track || '') === normTrk &&
          normalizeArabic(r.section || '') === normSec
      ) ||
      logList.find(
        (r) => normalizeArabic((r.responsibleName || '').trim()) === normPerson
      )
    );
  };

  // تحميل بيانات السجل المحفوظ للمسؤول مباشرة للتعديل عليها دون الحاجة للضغط على "تعديل" من السجل
  const applyRecordToForm = (rec: FinancialCustodyRecord) => {
    setEditingRecordId(rec.id);
    setReceivedWhole(rec.receivedWhole || '');
    setReceivedFraction(rec.receivedFraction || '');
    setReceivedDate(rec.receivedDate || '');
    setSettlements(
      Array.isArray(rec.settlements) && rec.settlements.length > 0
        ? rec.settlements.map((s) => ({
            ...s,
            receiptsAfter: Array.isArray(s.receiptsAfter) ? s.receiptsAfter : []
          }))
        : [createBlankSettlement()]
    );
    setIsConfirmedOk(true);
  };

  // عند اختيار اسم المسؤول/المعلم: إذا كان له سجل محفوظ يظهر التعديل على سجله مباشرة، وإلا يفرغ الحقول ويبدأ من جديد
  const handleResponsibleChange = (
    newResp: string,
    currentTrack = track,
    currentSection = section
  ) => {
    setResponsibleName(newResp);
    const existing = findExistingRecordForPerson(
      newResp,
      currentTrack,
      currentSection,
      savedLog
    );
    if (existing) {
      applyRecordToForm(existing);
    } else {
      resetFormFields();
    }
  };

  useEffect(() => {
    if (sectionAdminsList.length > 0) {
      if (!responsibleName || !sectionAdminsList.includes(responsibleName)) {
        const defaultResp = sectionAdminsList[0];
        setResponsibleName(defaultResp);
        const existing = findExistingRecordForPerson(
          defaultResp,
          track,
          section,
          savedLog
        );
        if (existing) {
          applyRecordToForm(existing);
        } else {
          resetFormFields();
        }
      }
    }
  }, [sectionAdminsList]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // حساب المبلغ المستلم الأولي + التسويات + الاستلامات الإضافية بين التسويات + المتبقي النهائي
  const receivedNumeric = useMemo(
    () => parseSplitAmount(receivedWhole, receivedFraction),
    [receivedWhole, receivedFraction]
  );

  const settlementsComputed = useMemo(() => {
    let runningBalance = receivedNumeric;

    return settlements.map((s, idx) => {
      const balanceBeforeSettlement = runningBalance;
      const amt = parseSplitAmount(s.amountWhole, s.amountFraction);
      const remainingAfterSettlement = Math.round((balanceBeforeSettlement - amt) * 100) / 100;
      runningBalance = remainingAfterSettlement;

      const receiptsList = Array.isArray(s.receiptsAfter) ? s.receiptsAfter : [];
      const computedReceipts = receiptsList.map((r, rIdx) => {
        const balanceBeforeReceipt = runningBalance;
        const receiptAmt = parseSplitAmount(r.amountWhole, r.amountFraction);
        const totalAfterReceipt = Math.round((balanceBeforeReceipt + receiptAmt) * 100) / 100;
        runningBalance = totalAfterReceipt;
        return {
          ...r,
          receiptIndex: rIdx,
          numericAmount: receiptAmt,
          balanceBeforeReceipt,
          totalAfterReceipt
        };
      });

      return {
        ...s,
        index: idx,
        title: getSettlementTitle(idx),
        balanceBeforeSettlement,
        numericAmount: amt,
        remainingAfterSettlement,
        computedReceipts,
        balanceAfterAllReceipts: runningBalance
      };
    });
  }, [settlements, receivedNumeric]);

  const totalAdditionalReceivedNumeric = useMemo(
    () =>
      settlementsComputed.reduce(
        (acc, s) =>
          acc + s.computedReceipts.reduce((rAcc, r) => rAcc + r.numericAmount, 0),
        0
      ),
    [settlementsComputed]
  );

  const totalAllReceivedNumeric = useMemo(
    () => Math.round((receivedNumeric + totalAdditionalReceivedNumeric) * 100) / 100,
    [receivedNumeric, totalAdditionalReceivedNumeric]
  );

  const totalSettledNumeric = useMemo(
    () =>
      Math.round(
        settlementsComputed.reduce((acc, s) => acc + s.numericAmount, 0) * 100
      ) / 100,
    [settlementsComputed]
  );

  const finalRemainingNumeric = useMemo(() => {
    if (settlementsComputed.length === 0) return receivedNumeric;
    return settlementsComputed[settlementsComputed.length - 1].balanceAfterAllReceipts;
  }, [settlementsComputed, receivedNumeric]);

  // تحديث تسوية
  const updateSettlementField = (id: string, patch: Partial<SettlementEntry>) => {
    setSettlements((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  };

  // إضافة تسوية ثانية وهكذا
  const handleAddSettlement = () => {
    setSettlements((prev) => [...prev, createBlankSettlement()]);
  };

  // حذف تسوية
  const handleDeleteSettlement = (id: string) => {
    setSettlements((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      return remaining.length > 0 ? remaining : [createBlankSettlement()];
    });
  };

  // إضافة "استلام" (مبلغ إضافي جديد يضاف مع المبلغ المتبقي بعد التسوية وقبل التسوية التالية)
  const handleAddReceiptAfterSettlement = (settlementId: string) => {
    setSettlements((prev) =>
      prev.map((s) => {
        if (s.id !== settlementId) return s;
        const existingReceipts = Array.isArray(s.receiptsAfter) ? s.receiptsAfter : [];
        return {
          ...s,
          receiptsAfter: [...existingReceipts, createBlankAdditionalReceipt()]
        };
      })
    );
  };

  // تحديث بيانات "استلام" إضافي بعد تسوية معينة
  const updateReceiptAfterSettlement = (
    settlementId: string,
    receiptId: string,
    patch: Partial<AdditionalReceiptEntry>
  ) => {
    setSettlements((prev) =>
      prev.map((s) => {
        if (s.id !== settlementId) return s;
        const existingReceipts = Array.isArray(s.receiptsAfter) ? s.receiptsAfter : [];
        return {
          ...s,
          receiptsAfter: existingReceipts.map((r) =>
            r.id === receiptId ? { ...r, ...patch } : r
          )
        };
      })
    );
  };

  // حذف "استلام" إضافي بعد تسوية معينة
  const handleDeleteReceiptAfterSettlement = (
    settlementId: string,
    receiptId: string
  ) => {
    setSettlements((prev) =>
      prev.map((s) => {
        if (s.id !== settlementId) return s;
        const existingReceipts = Array.isArray(s.receiptsAfter) ? s.receiptsAfter : [];
        return {
          ...s,
          receiptsAfter: existingReceipts.filter((r) => r.id !== receiptId)
        };
      })
    );
  };

  // عند الضغط على OK: يفتح سجل المسؤول إن كان موجوداً للتعديل عليه، أو يفتح نموذجاً جديداً إن لم يكن له سجل
  const handleClickOk = () => {
    if (!responsibleName.trim()) {
      showToast('يرجى اختيار المسؤول أولاً');
      return;
    }
    const existing = findExistingRecordForPerson(
      responsibleName,
      track,
      section,
      savedLog
    );
    if (existing) {
      applyRecordToForm(existing);
    } else {
      resetFormFields();
      setIsConfirmedOk(true);
    }
    setShowLogView(false);
  };

  // عند الضغط على حفظ: تحفظ في السجل أن فلان استلم كذا وتبقى كذا بتاريخ كذا
  const handleSaveToLog = () => {
    if (!responsibleName.trim()) {
      showToast('يرجى اختيار المسؤول أولاً');
      return;
    }

    // تحديد التاريخ المعتمد للعملية (تاريخ آخر تسوية/استلام أو تاريخ الاستلام الأول أو تاريخ اليوم)
    let latestDate = receivedDate || '';
    settlements.forEach((s) => {
      if ((s.date || '').trim() !== '') latestDate = s.date;
      (s.receiptsAfter || []).forEach((r) => {
        if ((r.date || '').trim() !== '') latestDate = r.date;
      });
    });
    const effectiveDate = latestDate || new Date().toISOString().slice(0, 10);

    // إذا كان للمسؤول سجل محفوظ مسبقاً، نقوم بتحديثه مباشرة
    const matchingExisting = findExistingRecordForPerson(
      responsibleName,
      track,
      section,
      savedLog
    );
    const targetRecordId =
      editingRecordId ||
      matchingExisting?.id ||
      `custody_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const record: FinancialCustodyRecord = {
      id: targetRecordId,
      complexName,
      academicYear,
      track,
      section,
      responsibleName: responsibleName.trim(),
      receivedWhole,
      receivedFraction,
      receivedDate: receivedDate || effectiveDate,
      settlements,
      receivedAmount: receivedNumeric,
      additionalReceivedAmount: totalAdditionalReceivedNumeric,
      totalReceivedAmount: totalAllReceivedNumeric,
      totalSettledAmount: totalSettledNumeric,
      remainingAmount: finalRemainingNumeric,
      lastDate: effectiveDate,
      createdAt: new Date().toISOString()
    };

    const existsInLog = savedLog.some((r) => r.id === targetRecordId);
    let nextList: FinancialCustodyRecord[];
    if (existsInLog) {
      nextList = savedLog.map((r) => (r.id === targetRecordId ? record : r));
      showToast(`تم تحديث سجل عهدة «${responsibleName}» بنجاح`);
    } else {
      nextList = [record, ...savedLog];
      showToast(`تم حفظ عهدة «${responsibleName}» في السجل بنجاح`);
    }

    persistLog(nextList);
    setEditingRecordId(targetRecordId);
  };

  // تعديل عهدة من السجل
  const handleEditFromLog = (rec: FinancialCustodyRecord) => {
    setTrack(rec.track);
    setSection(rec.section);
    setResponsibleName(rec.responsibleName);
    applyRecordToForm(rec);
    setShowLogView(false);
  };

  // حذف عهدة من السجل
  const handleDeleteFromLog = (id: string) => {
    const nextList = savedLog.filter((r) => r.id !== id);
    persistLog(nextList);
    if (editingRecordId === id) {
      resetFormFields();
    }
    showToast('تم حذف العهدة من السجل');
  };

  // عرض تفاصيل التسويات والاستلامات الإضافية داخل السجل مرتبة كلها تحت بعضها عمودياً
  const renderRecordSettlementsVerticalList = (rec: FinancialCustodyRecord) => {
    if (!Array.isArray(rec.settlements) || rec.settlements.length === 0) {
      return null;
    }

    let runningRem = rec.receivedAmount;

    return (
      <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
        <div className="text-xs font-black text-slate-700">
          تفاصيل التسويات والاستلامات (مرتبة تحت بعضها):
        </div>
        <div className="flex flex-col space-y-2">
          {rec.settlements.map((st, idx) => {
            const balanceBeforeSt = runningRem;
            const stAmt = parseSplitAmount(st.amountWhole, st.amountFraction);
            const remAfterSt = Math.round((balanceBeforeSt - stAmt) * 100) / 100;
            runningRem = remAfterSt;

            const receiptsList = Array.isArray(st.receiptsAfter)
              ? st.receiptsAfter
              : [];

            return (
              <React.Fragment key={st.id || idx}>
                {/* سطر التسوية */}
                <div className="w-full p-3 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-indigo-700">
                      {getSettlementTitle(idx)}:
                    </span>
                    <span
                      dir="ltr"
                      className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-black tabular-nums-clean"
                    >
                      {formatComputedAmount(stAmt)}
                    </span>
                    {st.date && (
                      <span className="text-xs text-slate-500 font-bold tabular-nums-clean">
                        بتاريخ {st.date}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-700">
                    <span>المتبقي:</span>
                    <span
                      dir="ltr"
                      className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 tabular-nums-clean"
                    >
                      {formatComputedAmount(remAfterSt)}
                    </span>
                  </div>
                </div>

                {/* أي مبالغ "استلام" إضافية تمت بعد هذه التسوية وقبل التسوية التالية تظهر تحتها مباشرة */}
                {receiptsList.map((rcp, rIdx) => {
                  const prevRem = runningRem;
                  const rcpAmt = parseSplitAmount(
                    rcp.amountWhole,
                    rcp.amountFraction
                  );
                  const newTotalRem = Math.round((prevRem + rcpAmt) * 100) / 100;
                  runningRem = newTotalRem;

                  return (
                    <div
                      key={rcp.id || `${idx}_rcp_${rIdx}`}
                      className="w-full p-3 rounded-xl bg-sky-50/90 border border-sky-200 text-xs sm:text-sm font-bold text-sky-950 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-sky-700">
                          + استلام (مبلغ مضاف):
                        </span>
                        <span
                          dir="ltr"
                          className="px-2.5 py-0.5 rounded-lg bg-white text-sky-900 border border-sky-300 font-black tabular-nums-clean"
                        >
                          {formatComputedAmount(rcpAmt)}
                        </span>
                        {rcp.date && (
                          <span className="text-xs text-sky-700 font-bold tabular-nums-clean">
                            بتاريخ {rcp.date}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-blue-800">
                        <span>المبلغ الإجمالي بعد الاستلام:</span>
                        <span
                          dir="ltr"
                          className="px-2.5 py-0.5 rounded-lg bg-blue-600 text-white tabular-nums-clean"
                        >
                          {formatComputedAmount(newTotalRem)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  };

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
            managingField === 'track' ? 'إدارة خيارات المسار' : 'إدارة خيارات القسم'
          }
          options={managingField === 'track' ? trackOptions : sectionOptions}
          onSave={(newOpts) => {
            if (managingField === 'track') {
              setTrackOptions(newOpts);
              saveCustomOptions('custom_tracks_v2', newOpts);
              if (!newOpts.includes(track)) setTrack(newOpts[0] || '');
            } else if (managingField === 'section') {
              setSectionOptions(newOpts);
              saveCustomOptions('custom_sections_v2', newOpts);
              if (!newOpts.includes(section)) setSection(newOpts[0] || '');
            }
          }}
        />
      )}

      {/* الحاوية الرئيسية ملء الشاشة */}
      <div className="relative w-full h-full bg-slate-50 overflow-hidden flex flex-col justify-between animate-in fade-in duration-150">
        {/* 1. الشريط العلوي مع زر السجل وزر رجوع */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-2xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <Wallet size={22} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-800">
                بطاقة العهدة المالية
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold mt-0.5">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {toEnglishDigits(academicYear)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* زر إظهار / إخفاء السجل */}
            <button
              type="button"
              onClick={() => setShowInlineLog((prev) => !prev)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer border shadow-2xs ${
                showInlineLog
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
            >
              {showInlineLog ? <EyeOff size={16} /> : <Eye size={16} />}
              <span>{showInlineLog ? 'إخفاء السجل' : 'إظهار السجل'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums-clean ${
                  showInlineLog ? 'bg-emerald-600 text-white' : 'bg-slate-600 text-white'
                }`}
              >
                {toEnglishDigits(savedLog.length)}
              </span>
            </button>

            {/* زر فتح شاشة السجل الكاملة */}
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
              <span>شاشة السجل</span>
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

        {/* 2. المحتوى الرئيسي البسيط */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-5">
            {!showLogView ? (
              <>
                {/* 1. اختيار المسار والقسم والمسؤول + زر OK */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                    <div className="sm:col-span-3">
                      <ManagedSelectField
                        label="المسار"
                        value={track}
                        onChange={(val) => {
                          setTrack(val);
                          const existing = findExistingRecordForPerson(
                            responsibleName,
                            val,
                            section,
                            savedLog
                          );
                          if (existing) {
                            applyRecordToForm(existing);
                          } else {
                            resetFormFields();
                          }
                        }}
                        options={trackOptions}
                        isAdmin={isAdmin}
                        onManageClick={() => setManagingField('track')}
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <ManagedSelectField
                        label="القسم"
                        value={section}
                        onChange={(val) => {
                          setSection(val);
                          const existing = findExistingRecordForPerson(
                            responsibleName,
                            track,
                            val,
                            savedLog
                          );
                          if (existing) {
                            applyRecordToForm(existing);
                          } else {
                            resetFormFields();
                          }
                        }}
                        options={sectionOptions}
                        isAdmin={isAdmin}
                        onManageClick={() => setManagingField('section')}
                      />
                    </div>

                    <div className="sm:col-span-4 space-y-1.5">
                      <label className="block text-xs sm:text-sm font-black text-slate-800">
                        المسؤول (إداريي القسم)
                      </label>
                      {sectionAdminsList.length > 0 ? (
                        <select
                          value={responsibleName}
                          onChange={(e) => handleResponsibleChange(e.target.value)}
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                        >
                          {sectionAdminsList.map((adminName) => (
                            <option key={adminName} value={adminName}>
                              {adminName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={responsibleName}
                          onChange={(e) => handleResponsibleChange(e.target.value)}
                          placeholder="اكتب اسم المسؤول..."
                          className="w-full py-2.5 px-3.5 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleClickOk}
                        className="w-full py-2.5 px-6 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-sm rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  </div>

                  {/* تنبيه يوضح أنه تم فتح سجل المسؤول المختار للتعديل التلقائي */}
                  {editingRecordId && isConfirmedOk && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-blue-50/90 border border-blue-200 text-xs font-extrabold text-blue-900">
                      <div className="flex items-center gap-2">
                        <Edit2 size={14} className="text-blue-600 shrink-0" />
                        <span>
                          تم فتح السجل المحفوظ الخاص بـ «{responsibleName}» للتعديل والإضافة مباشرة.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={resetFormFields}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-black cursor-pointer"
                      >
                        <RotateCcw size={12} />
                        <span>تفريغ الحقول للبدء من جديد</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 2. تفاصيل المبلغ المستلم والتسويات والاستلامات والمتبقي (تظهر بعد الضغط على OK أو عند اختيار اسم له سجل) */}
                {isConfirmedOk && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-6 animate-in fade-in duration-150">
                    {/* المبلغ المستلم + التاريخ */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pb-5 border-b border-slate-100">
                      <div className="md:col-span-7 space-y-1.5">
                        <label className="block text-xs sm:text-sm font-black text-slate-800">
                          المبلغ المستلم
                        </label>
                        <SimpleSplitAmountBox
                          wholeValue={receivedWhole}
                          fractionValue={receivedFraction}
                          onWholeChange={setReceivedWhole}
                          onFractionChange={setReceivedFraction}
                        />
                      </div>

                      <div className="md:col-span-5 space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-800">
                          <Calendar size={15} className="text-blue-600" />
                          <span>التاريخ</span>
                        </label>
                        <input
                          type="date"
                          value={receivedDate}
                          onChange={(e) => setReceivedDate(e.target.value)}
                          className="w-full py-2.5 px-3.5 bg-white border-2 border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* التسويات (تسوية أولى، ثم صلاحية "استلام"، ثم تسوية ثانية، ...) */}
                    <div className="space-y-4">
                      {settlementsComputed.map((settle) => (
                        <div key={settle.id} className="space-y-3">
                          {/* بطاقة التسوية */}
                          <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs sm:text-sm font-black text-slate-900">
                                  {settle.title}
                                </span>
                                {settle.index > 0 && (
                                  <span className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-lg">
                                    يخصم من المبلغ الإجمالي المتاح ({formatComputedAmount(settle.balanceBeforeSettlement)})
                                  </span>
                                )}
                              </div>

                              {settlements.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSettlement(settle.id)}
                                  className="text-xs font-extrabold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                  <span>حذف</span>
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                              <div className="md:col-span-7 space-y-1">
                                <label className="block text-xs font-bold text-slate-600">
                                  المبلغ
                                </label>
                                <SimpleSplitAmountBox
                                  wholeValue={settle.amountWhole}
                                  fractionValue={settle.amountFraction}
                                  onWholeChange={(val) =>
                                    updateSettlementField(settle.id, { amountWhole: val })
                                  }
                                  onFractionChange={(val) =>
                                    updateSettlementField(settle.id, { amountFraction: val })
                                  }
                                />
                              </div>

                              <div className="md:col-span-5 space-y-1">
                                <label className="flex items-center gap-1 text-xs font-bold text-slate-600">
                                  <Calendar size={14} className="text-blue-600" />
                                  <span>التاريخ</span>
                                </label>
                                <input
                                  type="date"
                                  value={settle.date}
                                  onChange={(e) =>
                                    updateSettlementField(settle.id, { date: e.target.value })
                                  }
                                  className="w-full py-2.5 px-3.5 bg-white border-2 border-slate-300 focus:border-blue-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                                />
                              </div>
                            </div>

                            {/* المتبقي بعد هذه التسوية + زر "استلام" لإضافة مبلغ جديد يضاف مع المبلغ المتبقي قبل التسوية التالية */}
                            <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-black">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-slate-700">المتبقي:</span>
                                <span
                                  dir="ltr"
                                  className="px-3 py-1 rounded-lg bg-emerald-600 text-white tabular-nums-clean"
                                >
                                  {formatComputedAmount(settle.remainingAfterSettlement)}
                                </span>

                                {/* زر كلمة "استلام" لإضافة مبلغ جديد يضاف مع المبلغ المتبقي */}
                                <button
                                  type="button"
                                  onClick={() => handleAddReceiptAfterSettlement(settle.id)}
                                  className="flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-black text-xs sm:text-sm shadow-2xs transition-all cursor-pointer"
                                  title="إضافة مبلغ استلام جديد يضاف مع المبلغ المتبقي"
                                >
                                  <Plus size={14} />
                                  <span>استلام</span>
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5 text-blue-900 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                                <UserCheck size={15} className="text-blue-600" />
                                <span>المسؤول: {responsibleName}</span>
                              </div>
                            </div>
                          </div>

                          {/* صناديق "استلام" المضافة بعد هذه التسوية وقبل التسوية التالية */}
                          {settle.computedReceipts.map((rcp, rIdx) => (
                            <div
                              key={rcp.id}
                              className="p-4 rounded-xl bg-sky-50/90 border-2 border-sky-200 space-y-3 mr-3 sm:mr-6"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-600 text-white text-xs font-black">
                                    استلام {settle.computedReceipts.length > 1 ? rIdx + 1 : ''}
                                  </span>
                                  <span className="text-xs font-extrabold text-sky-900">
                                    إضافة مبلغ جديد يُضاف إلى المبلغ المتبقي ({formatComputedAmount(rcp.balanceBeforeReceipt)})
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteReceiptAfterSettlement(settle.id, rcp.id)
                                  }
                                  className="text-xs font-extrabold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                  <span>حذف الاستلام</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                                <div className="md:col-span-7 space-y-1">
                                  <label className="block text-xs font-bold text-sky-900">
                                    مبلغ الاستلام الجديد
                                  </label>
                                  <SimpleSplitAmountBox
                                    wholeValue={rcp.amountWhole}
                                    fractionValue={rcp.amountFraction}
                                    onWholeChange={(val) =>
                                      updateReceiptAfterSettlement(settle.id, rcp.id, {
                                        amountWhole: val
                                      })
                                    }
                                    onFractionChange={(val) =>
                                      updateReceiptAfterSettlement(settle.id, rcp.id, {
                                        amountFraction: val
                                      })
                                    }
                                  />
                                </div>

                                <div className="md:col-span-5 space-y-1">
                                  <label className="flex items-center gap-1 text-xs font-bold text-sky-900">
                                    <Calendar size={14} className="text-sky-600" />
                                    <span>تاريخ الاستلام</span>
                                  </label>
                                  <input
                                    type="date"
                                    value={rcp.date}
                                    onChange={(e) =>
                                      updateReceiptAfterSettlement(settle.id, rcp.id, {
                                        date: e.target.value
                                      })
                                    }
                                    className="w-full py-2.5 px-3.5 bg-white border-2 border-sky-300 focus:border-sky-600 rounded-xl text-xs sm:text-sm font-bold text-slate-800 outline-none cursor-pointer"
                                  />
                                </div>
                              </div>

                              {/* المبلغ الإجمالي بعد إضافة الاستلام إلى المتبقي */}
                              <div className="pt-2 border-t border-sky-200/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-black">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sky-950">
                                    المبلغ الإجمالي (المتبقي + الاستلام):
                                  </span>
                                  <span
                                    dir="ltr"
                                    className="px-3 py-1 rounded-lg bg-blue-600 text-white tabular-nums-clean"
                                  >
                                    {formatComputedAmount(rcp.totalAfterReceipt)}
                                  </span>
                                </div>

                                <span className="text-xs font-bold text-sky-800">
                                  (تُخصم التسوية التالية من هذا الإجمالي)
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}

                      {/* أزرار إضافة استلام أو إضافة تسوية ثانية وهكذا */}
                      <div className="flex flex-wrap items-center gap-2.5">
                        {settlements.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAddReceiptAfterSettlement(
                                settlements[settlements.length - 1].id
                              )
                            }
                            className="flex items-center gap-1.5 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-2xs transition-all cursor-pointer"
                          >
                            <Plus size={16} />
                            <span>استلام</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleAddSettlement}
                          className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer"
                        >
                          <Plus size={16} />
                          <span>{getNextSettlementButtonTitle(settlements.length)}</span>
                        </button>
                      </div>
                    </div>

                    {/* 3. النهاية: المتبقي النهائي وبجانبه اسم المسؤول + زر حفظ */}
                    <div className="pt-4 border-t-2 border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl">
                          <span className="text-xs sm:text-sm font-black text-emerald-950">
                            المتبقي النهائي:
                          </span>
                          <span
                            dir="ltr"
                            className="text-base sm:text-lg font-black text-emerald-700 tabular-nums-clean"
                          >
                            {formatComputedAmount(finalRemainingNumeric)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 px-4 py-2.5 rounded-xl">
                          <UserCheck size={16} className="text-blue-600" />
                          <span className="text-xs sm:text-sm font-black text-blue-950">
                            المسؤول: {responsibleName}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveToLog}
                          className="flex items-center justify-center gap-2 px-8 py-3 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl font-black text-sm shadow-sm transition-all cursor-pointer"
                        >
                          <Save size={18} />
                          <span>حفظ</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. زر إظهار / إخفاء السجل + عرض السجل مع تفاصيل التسويات مرتبة تحت بعضها */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText size={18} className="text-indigo-600" />
                      <h3 className="text-sm sm:text-base font-black text-slate-900">
                        السجل المحفوظ ({toEnglishDigits(savedLog.length)})
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowInlineLog((prev) => !prev)}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-extrabold text-xs transition-all cursor-pointer border ${
                        showInlineLog
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                      }`}
                    >
                      {showInlineLog ? <EyeOff size={14} /> : <Eye size={14} />}
                      <span>{showInlineLog ? 'إخفاء السجل' : 'إظهار السجل'}</span>
                    </button>
                  </div>

                  {showInlineLog && (
                    <div className="pt-2 border-t border-slate-100">
                      {savedLog.length === 0 ? (
                        <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs sm:text-sm font-bold text-slate-400">
                          لا توجد عمليات محفوظة في السجل حتى الآن.
                        </div>
                      ) : (
                        <div className="flex flex-col space-y-3">
                          {savedLog.map((rec) => (
                            <div
                              key={rec.id}
                              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="text-xs sm:text-sm font-black text-slate-800 leading-relaxed">
                                  المسؤول{' '}
                                  <span className="text-blue-700">«{rec.responsibleName}»</span>{' '}
                                  استلم مبلغ{' '}
                                  <span
                                    dir="ltr"
                                    className="inline-block px-2 py-0.5 rounded bg-blue-100 text-blue-900 tabular-nums-clean"
                                  >
                                    {formatComputedAmount(rec.receivedAmount)}
                                  </span>{' '}
                                  {rec.receivedDate ? `بتاريخ ${rec.receivedDate} ` : ''}
                                  {rec.additionalReceivedAmount && rec.additionalReceivedAmount > 0 ? (
                                    <>
                                      (+ استلام إضافي{' '}
                                      <span
                                        dir="ltr"
                                        className="inline-block px-2 py-0.5 rounded bg-sky-100 text-sky-900 tabular-nums-clean"
                                      >
                                        {formatComputedAmount(rec.additionalReceivedAmount)}
                                      </span>
                                      ){' '}
                                    </>
                                  ) : null}
                                  وتبقى{' '}
                                  <span
                                    dir="ltr"
                                    className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 tabular-nums-clean"
                                  >
                                    {formatComputedAmount(rec.remainingAmount)}
                                  </span>{' '}
                                  بتاريخ{' '}
                                  <span className="text-indigo-700 tabular-nums-clean">
                                    {rec.lastDate || '—'}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditFromLog(rec)}
                                    className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 size={13} />
                                    <span>تعديل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFromLog(rec.id)}
                                    className="px-2.5 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                    <span>حذف</span>
                                  </button>
                                </div>
                              </div>

                              {/* تفاصيل التسويات مرتبة تحت بعضها عمودياً */}
                              {renderRecordSettlementsVerticalList(rec)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* ==================== شاشة "السجل" الكاملة مع تفاصيل التسويات تحت بعضها ==================== */
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                      <FileText size={20} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        سجل العهد المالية وتفاصيل التسويات
                      </h2>
                      <p className="text-xs font-bold text-slate-500">
                        بيان المسؤولين والمبالغ المستلمة والتسويات التفصيلية تحت بعضها والمتبقي وتواريخها
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLogView(false)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-extrabold text-xs sm:text-sm transition-all cursor-pointer"
                  >
                    <ArrowRight size={16} />
                    <span>العودة للعهدة</span>
                  </button>
                </div>

                {savedLog.length === 0 ? (
                  <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">
                    لا توجد عهد محفوظة في السجل حتى الآن.
                  </div>
                ) : (
                  <div className="flex flex-col space-y-3">
                    {savedLog.map((rec, i) => (
                      <div
                        key={rec.id}
                        className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-800 font-black text-xs flex items-center justify-center tabular-nums-clean">
                              {toEnglishDigits(i + 1)}
                            </span>
                            <div className="space-y-1">
                              <div className="text-xs sm:text-sm font-black text-slate-900">
                                المسؤول{' '}
                                <span className="text-blue-700">«{rec.responsibleName}»</span>{' '}
                                استلم{' '}
                                <span
                                  dir="ltr"
                                  className="inline-block px-2 py-0.5 rounded bg-blue-100 text-blue-900 tabular-nums-clean"
                                >
                                  {formatComputedAmount(rec.receivedAmount)}
                                </span>{' '}
                                {rec.receivedDate ? `بتاريخ ${rec.receivedDate} ` : ''}
                                {rec.additionalReceivedAmount && rec.additionalReceivedAmount > 0 ? (
                                  <>
                                    (+ استلام إضافي{' '}
                                    <span
                                      dir="ltr"
                                      className="inline-block px-2 py-0.5 rounded bg-sky-100 text-sky-900 tabular-nums-clean"
                                    >
                                      {formatComputedAmount(rec.additionalReceivedAmount)}
                                    </span>
                                    ){' '}
                                  </>
                                ) : null}
                                وتبقى{' '}
                                <span
                                  dir="ltr"
                                  className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 tabular-nums-clean"
                                >
                                  {formatComputedAmount(rec.remainingAmount)}
                                </span>{' '}
                                بتاريخ{' '}
                                <span className="text-indigo-700 tabular-nums-clean">
                                  {rec.lastDate || rec.receivedDate || '—'}
                                </span>
                              </div>
                              <div className="text-[11px] font-bold text-slate-500">
                                {rec.track} • {rec.section} • إجمالي التسويات:{' '}
                                {formatComputedAmount(rec.totalSettledAmount)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditFromLog(rec)}
                              className="px-3 py-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 size={13} />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteFromLog(rec.id)}
                              className="px-3 py-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>

                        {/* تفاصيل التسويات مرتبة تحت بعضها عمودياً */}
                        {renderRecordSettlementsVerticalList(rec)}
                      </div>
                    ))}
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
