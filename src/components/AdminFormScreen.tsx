import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Building2, Save, User, Hash, Globe, Users, 
  CreditCard, Phone, Award, BookOpen, FileCheck, 
  Mail, Landmark, Calendar, Check, Copy, X, Trash2, Edit3, 
  AlertCircle, Search, Briefcase, Plus, Compass, ArrowLeftRight, Building
} from 'lucide-react';
import { 
  AdminRecord, 
  saveAdminToFirestore, 
  getAdminsFromFirestore, 
  deleteAdminFromFirestore,
  updateAdminInFirestore,
  matchesAcademicYear,
  matchesComplex,
  getYearScopedStorageKey
} from '../lib/api';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { DatePickerField } from './DatePickerField';
import { OptionManagerModal } from './OptionManagerModal';
import { ManagedSelectField } from './ManagedSelectField';
import { TransferModal } from './TransferModal';
import { arabicIncludes } from '../lib/arabicUtils';
import {
  DEFAULT_NATIONALITIES,
  DEFAULT_ADMIN_SECTIONS,
  DEFAULT_TRACKS,
  DEFAULT_ADMIN_STAGES,
  DEFAULT_ADMIN_JOBS,
  DEFAULT_ADMIN_QUALIFICATIONS,
  DEFAULT_ADMIN_SPECIALIZATIONS,
  DEFAULT_LICENSES,
  DEFAULT_BANKS,
  filterStagesBySection,
  loadCustomOptions,
  saveCustomOptions,
  fetchCustomOptionsFromFirestore
} from '../lib/customOptions';

interface AdminFormScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

interface LoadedAdmin extends AdminRecord {
  source: 'firestore' | 'local';
}

const STORAGE_KEY = 'registered_admins_fresh_v1';

const safeGetStorage = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeSetStorage = (key: string, val: string) => {
  try {
    localStorage.setItem(key, val);
  } catch {}
};

type AdminOptionFieldKey = 
  | 'nationality' 
  | 'section' 
  | 'track'
  | 'stage' 
  | 'job' 
  | 'qualification' 
  | 'specialization' 
  | 'license' 
  | 'bank';

export const AdminFormScreen: React.FC<AdminFormScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = true
}) => {
  // قفل تمرير الصفحة الرئيسية في الخلفية عند فتح هذه النافذة المنبثقة
  useBodyScrollLock(true);

  // خيارات كافة المدخلات القابلة للتخصيص من قبل الأدمن
  const [nationalityOptions, setNationalityOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_nationalities_v1', DEFAULT_NATIONALITIES)
  );
  const [sectionOptions, setSectionOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_sections_v2', DEFAULT_ADMIN_SECTIONS)
  );
  const [trackOptions, setTrackOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_tracks_v2', DEFAULT_TRACKS)
  );
  const [stageOptions, setStageOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_stages_v2', DEFAULT_ADMIN_STAGES)
  );
  const [jobOptions, setJobOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_admin_jobs_v1', DEFAULT_ADMIN_JOBS)
  );
  const [qualificationOptions, setQualificationOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_admin_qualifications_v1', DEFAULT_ADMIN_QUALIFICATIONS)
  );
  const [specializationOptions, setSpecializationOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_admin_specializations_v1', DEFAULT_ADMIN_SPECIALIZATIONS)
  );
  const [licenseOptions, setLicenseOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_licenses_v2', DEFAULT_LICENSES)
  );
  const [bankOptions, setBankOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_banks_v1', DEFAULT_BANKS)
  );

  // مزامنة الخيارات مع فايربيس في الخلفية
  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_nationalities_v1', DEFAULT_NATIONALITIES).then(setNationalityOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_ADMIN_SECTIONS).then(setSectionOptions);
    fetchCustomOptionsFromFirestore('custom_tracks_v2', DEFAULT_TRACKS).then(setTrackOptions);
    fetchCustomOptionsFromFirestore('custom_stages_v2', DEFAULT_ADMIN_STAGES).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_admin_jobs_v1', DEFAULT_ADMIN_JOBS).then(setJobOptions);
    fetchCustomOptionsFromFirestore('custom_admin_qualifications_v1', DEFAULT_ADMIN_QUALIFICATIONS).then(setQualificationOptions);
    fetchCustomOptionsFromFirestore('custom_admin_specializations_v1', DEFAULT_ADMIN_SPECIALIZATIONS).then(setSpecializationOptions);
    fetchCustomOptionsFromFirestore('custom_licenses_v2', DEFAULT_LICENSES).then(setLicenseOptions);
    fetchCustomOptionsFromFirestore('custom_banks_v1', DEFAULT_BANKS).then(setBankOptions);
  }, []);

  // الحقول الخاصة بالكادر الإداري
  const [sponsorshipType, setSponsorshipType] = useState<string>('على الكفالة');
  const [jobNum, setJobNum] = useState('');
  const [name, setName] = useState('');
  const [nationality, setNationality] = useState(nationalityOptions[0] || 'سعودي');
  const [section, setSection] = useState(sectionOptions[0] || 'إدارة مجمع');
  const [track, setTrack] = useState(trackOptions[0] || 'مسار أهلي');
  const visibleStageOptions = filterStagesBySection(stageOptions, section);
  const [stage, setStage] = useState(() => {
    const initialSec = sectionOptions[0] || 'إدارة مجمع';
    if (initialSec === 'إدارة مجمع' || initialSec === 'إدارة المجمع') return '';
    const filtered = filterStagesBySection(stageOptions, initialSec);
    return filtered[0] || 'ابتدائي';
  });
  const [jobTitle, setJobTitle] = useState(jobOptions[0] || 'مدير مدرسة');
  const [nationalId, setNationalId] = useState('');
  const [phone, setPhone] = useState('');
  const [qualification, setQualification] = useState(qualificationOptions[0] || 'بكالوريوس');
  const [specialization, setSpecialization] = useState(specializationOptions[0] || 'إدارة أعمال / إدارة عامة');
  const [license, setLicense] = useState(licenseOptions[0] || 'لا يوجد');
  const [email, setEmail] = useState('');
  const [ibanDigits, setIbanDigits] = useState('');
  const [bank, setBank] = useState(bankOptions[0] || 'مصرف الراجحي');
  const [startDate, setStartDate] = useState('');
  const [birthDate, setBirthDate] = useState('');

  const isComplexAdminSection = section === 'إدارة مجمع' || section === 'إدارة المجمع';

  useEffect(() => {
    if (!isComplexAdminSection && visibleStageOptions.length > 0 && !visibleStageOptions.includes(stage)) {
      setStage(visibleStageOptions.includes('ابتدائي') ? 'ابتدائي' : visibleStageOptions[0]);
    }
  }, [section, stageOptions, stage, isComplexAdminSection]);

  const handleSectionChange = (newSec: string) => {
    setSection(newSec);
    if (newSec === 'إدارة مجمع' || newSec === 'إدارة المجمع') {
      setStage('');
    } else {
      const nextFiltered = filterStagesBySection(stageOptions, newSec);
      if (!stage || !nextFiltered.includes(stage)) {
        setStage(nextFiltered.includes('ابتدائي') ? 'ابتدائي' : (nextFiltered[0] || 'ابتدائي'));
      }
    }
  };

  // حالة نافذة إدارة الخيارات للأدمن
  const [optionManager, setOptionManager] = useState<{
    isOpen: boolean;
    fieldKey: AdminOptionFieldKey | '';
    title: string;
    options: string[];
    accentColor: 'blue' | 'indigo' | 'emerald' | 'teal' | 'violet' | 'amber';
  }>({
    isOpen: false,
    fieldKey: '',
    title: '',
    options: [],
    accentColor: 'indigo'
  });

  const openOptionManager = (
    fieldKey: AdminOptionFieldKey,
    title: string,
    options: string[],
    accentColor: 'blue' | 'indigo' | 'emerald' | 'teal' | 'violet' | 'amber' = 'indigo'
  ) => {
    setOptionManager({
      isOpen: true,
      fieldKey,
      title,
      options,
      accentColor
    });
  };

  const applyOptionsUpdate = (key: AdminOptionFieldKey, newOpts: string[]) => {
    let storageKey = '';
    switch (key) {
      case 'nationality':
        setNationalityOptions(newOpts);
        storageKey = 'custom_nationalities_v1';
        break;
      case 'section':
        setSectionOptions(newOpts);
        storageKey = 'custom_sections_v2';
        break;
      case 'track':
        setTrackOptions(newOpts);
        storageKey = 'custom_tracks_v2';
        break;
      case 'stage':
        setStageOptions(newOpts);
        storageKey = 'custom_stages_v2';
        break;
      case 'job':
        setJobOptions(newOpts);
        storageKey = 'custom_admin_jobs_v1';
        break;
      case 'qualification':
        setQualificationOptions(newOpts);
        storageKey = 'custom_admin_qualifications_v1';
        break;
      case 'specialization':
        setSpecializationOptions(newOpts);
        storageKey = 'custom_admin_specializations_v1';
        break;
      case 'license':
        setLicenseOptions(newOpts);
        storageKey = 'custom_licenses_v2';
        break;
      case 'bank':
        setBankOptions(newOpts);
        storageKey = 'custom_banks_v1';
        break;
    }
    if (storageKey) {
      saveCustomOptions(storageKey, newOpts);
    }
    setOptionManager(prev => ({ ...prev, options: newOpts }));
  };

  const handleAddOption = (newOpt: string) => {
    if (!optionManager.fieldKey) return;
    const current = optionManager.options;
    const updated = [...current, newOpt];
    applyOptionsUpdate(optionManager.fieldKey, updated);

    // تحديث القيمة المختارة بالخيار المضاف
    switch (optionManager.fieldKey) {
      case 'nationality': setNationality(newOpt); break;
      case 'section': setSection(newOpt); break;
      case 'track': setTrack(newOpt); break;
      case 'stage': setStage(newOpt); break;
      case 'job': setJobTitle(newOpt); break;
      case 'qualification': setQualification(newOpt); break;
      case 'specialization': setSpecialization(newOpt); break;
      case 'license': setLicense(newOpt); break;
      case 'bank': setBank(newOpt); break;
    }
  };

  const handleDeleteOption = (optToDelete: string) => {
    if (!optionManager.fieldKey) return;
    const updated = optionManager.options.filter(o => o !== optToDelete);
    applyOptionsUpdate(optionManager.fieldKey, updated);

    const fallback = updated[0] || '';
    switch (optionManager.fieldKey) {
      case 'nationality': if (nationality === optToDelete) setNationality(fallback); break;
      case 'section': if (section === optToDelete) setSection(fallback); break;
      case 'track': if (track === optToDelete) setTrack(fallback); break;
      case 'stage': if (stage === optToDelete) setStage(fallback); break;
      case 'job': if (jobTitle === optToDelete) setJobTitle(fallback); break;
      case 'qualification': if (qualification === optToDelete) setQualification(fallback); break;
      case 'specialization': if (specialization === optToDelete) setSpecialization(fallback); break;
      case 'license': if (license === optToDelete) setLicense(fallback); break;
      case 'bank': if (bank === optToDelete) setBank(fallback); break;
    }
  };

  const handleEditOption = (oldOpt: string, newOpt: string) => {
    if (!optionManager.fieldKey) return;
    const updated = optionManager.options.map(o => o === oldOpt ? newOpt : o);
    applyOptionsUpdate(optionManager.fieldKey, updated);

    switch (optionManager.fieldKey) {
      case 'nationality': if (nationality === oldOpt) setNationality(newOpt); break;
      case 'section': if (section === oldOpt) setSection(newOpt); break;
      case 'track': if (track === oldOpt) setTrack(newOpt); break;
      case 'stage': if (stage === oldOpt) setStage(newOpt); break;
      case 'job': if (jobTitle === oldOpt) setJobTitle(newOpt); break;
      case 'qualification': if (qualification === oldOpt) setQualification(newOpt); break;
      case 'specialization': if (specialization === oldOpt) setSpecialization(newOpt); break;
      case 'license': if (license === oldOpt) setLicense(newOpt); break;
      case 'bank': if (bank === oldOpt) setBank(newOpt); break;
    }
  };

  // حالات البحث والإداري المحدد
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState<LoadedAdmin | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // حالة تأكيد الحذف
  const [adminToDelete, setAdminToDelete] = useState<LoadedAdmin | null>(null);

  // حالة طلب نقل الإداري لمجمع آخر
  const [employeeToTransfer, setEmployeeToTransfer] = useState<LoadedAdmin | null>(null);

  // حالات مساعدة
  const [allAdmins, setAllAdmins] = useState<LoadedAdmin[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedIban, setCopiedIban] = useState(false);

  // التعامل مع إدخال الإيميل والإكمال التلقائي عند كتابة @
  const handleEmailChange = (val: string) => {
    if (val.endsWith('@') && !val.slice(0, -1).includes('@')) {
      setEmail(val + 'altanmiyah.edu.sa');
    } else {
      setEmail(val);
    }
  };

  // دالة لتنقية الأرقام فقط وتحويل الأرقام العربية الهندية (٠-٩) إلى أرقام (0-9)
  const toOnlyDigits = (str: string): string => {
    return str
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
      .replace(/\D/g, '');
  };

  // منع كتابة أي حروف أو رموز نهائياً والسماح فقط بالأرقام ومفاتيح التحكم
  const handleNumericKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter', 'Home', 'End'].includes(e.key) ||
      (e.ctrlKey || e.metaKey)
    ) {
      return;
    }
    if (!/^[0-9]$/.test(e.key) && !/^[٠-٩]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  // إغلاق قائمة البحث عند النقر خارجها
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // إغلاق النافذة عند الضغط على زر Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (adminToDelete) {
          setAdminToDelete(null);
        } else {
          onBack();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack, adminToDelete]);

  const yearStorageKey = getYearScopedStorageKey(STORAGE_KEY, academicYear);

  const readYearLocalAdmins = (): LoadedAdmin[] => {
    const rawLocal = safeGetStorage(yearStorageKey);
    if (!rawLocal) return [];
    try {
      const parsed = JSON.parse(rawLocal);
      return Array.isArray(parsed)
        ? parsed.filter((a: LoadedAdmin) => a && matchesAcademicYear(a.academicYear, academicYear))
        : [];
    } catch {
      return [];
    }
  };

  // جلب البيانات: فقط وحصرياً للعام الدراسي المحدد في الكادر الإداري
  const fetchAllAdmins = async () => {
    try {
      const localList = readYearLocalAdmins();

      try {
        const fsAdmins = await getAdminsFromFirestore();
        const map = new Map<string, LoadedAdmin>();
        
        localList.forEach(a => {
          if (a && matchesAcademicYear(a.academicYear, academicYear)) {
            const cpx = (a.complexName || 'دار القلم').trim();
            const key = a.id || `${cpx}::${a.jobNum ? a.jobNum : `${a.name}_${a.nationalId || ''}`}`;
            map.set(key, a);
          }
        });

        fsAdmins.forEach(a => {
          if (a && matchesAcademicYear(a.academicYear, academicYear)) {
            const cpx = (a.complexName || 'دار القلم').trim();
            const key = a.id || `${cpx}::${a.jobNum ? a.jobNum : `${a.name}_${a.nationalId || ''}`}`;
            map.set(key, { ...a, source: 'firestore' });
          }
        });

        const merged = Array.from(map.values());
        const filtered = merged.filter(a => matchesComplex(a.complexName, complexName));
        setAllAdmins(filtered);
        safeSetStorage(yearStorageKey, JSON.stringify(merged));
      } catch (err) {
        console.warn('Firestore fallback to local storage for admins:', err);
        const filteredLocal = localList.filter(a => matchesComplex(a.complexName, complexName));
        setAllAdmins(filteredLocal);
      }
    } catch (e) {
      console.error('Error fetching registered admins:', e);
    }
  };

  useEffect(() => {
    fetchAllAdmins();
  }, [academicYear, complexName]);

  // نتائج البحث المفلترة بالاسم أو الرقم الوظيفي حصراً في الكادر الإداري مع مراعاة كافة الفروق الإملائية
  const searchResults = React.useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return allAdmins.filter(a => 
      arabicIncludes(a.name, q) || 
      arabicIncludes(a.jobNum, q) ||
      arabicIncludes(a.nationalId, q) ||
      arabicIncludes(a.jobTitle, q) ||
      arabicIncludes(a.sponsorshipType, q) ||
      arabicIncludes(a.track, q) ||
      arabicIncludes(a.stage, q) ||
      arabicIncludes(a.section, q)
    ).slice(0, 15);
  }, [searchQuery, allAdmins]);

  // تعبئة النموذج ببيانات الإداري المحدد للتعديل
  const populateAdminData = (admin: LoadedAdmin) => {
    setSelectedAdmin(admin);
    setSponsorshipType(admin.sponsorshipType || 'على الكفالة');
    setJobNum(admin.jobNum || '');
    setName(admin.name || '');
    setNationality(admin.nationality || 'سعودي');
    const normalizedSec = (admin.section === 'إدارة المجمع') ? 'إدارة مجمع' : (admin.section || 'إدارة مجمع');
    setSection(normalizedSec);
    setTrack(admin.track || trackOptions[0] || 'مسار أهلي');
    if (normalizedSec === 'إدارة مجمع' || normalizedSec === 'إدارة المجمع') {
      setStage('');
    } else {
      const cleanedStage = (admin.stage === 'إدارة المجمع' || admin.stage === 'إدارة مجمع') ? '' : (admin.stage || stageOptions[0] || 'تمهيدي');
      setStage(cleanedStage);
    }
    setJobTitle(admin.jobTitle || jobOptions[0] || 'مدير مدرسة');
    setNationalId(admin.nationalId || '');
    setPhone(admin.phone || '');
    setQualification(admin.qualification || 'بكالوريوس');
    setSpecialization(admin.specialization || 'إدارة أعمال / إدارة عامة');
    const cleanedLicense = (!admin.license || admin.license === '0') ? 'لا يوجد' : admin.license;
    setLicense(cleanedLicense);
    setEmail(admin.email || '');

    const ibanClean = (admin.iban || '').toUpperCase().replace(/^SA/i, '').replace(/[^0-9]/g, '');
    setIbanDigits(ibanClean);

    setBank(admin.bank || 'مصرف الراجحي');
    setStartDate(admin.startDate || '');
    setBirthDate(admin.birthDate || '');

    setIsSearchOpen(false);
    setErrorMessage(null);
    setSuccessMessage(`تم تحميل بيانات الإداري (${admin.name}) للتعديل`);
  };

  // تفريغ النموذج والعودة للحالة الافتراضية
  const handleResetForm = () => {
    setSelectedAdmin(null);
    setSearchQuery('');
    setIsSearchOpen(false);
    setSponsorshipType('على الكفالة');
    setJobNum('');
    setName('');
    setNationality(nationalityOptions[0] || 'سعودي');
    const defaultSec = sectionOptions[0] || 'إدارة مجمع';
    setSection(defaultSec);
    setTrack(trackOptions[0] || 'مسار أهلي');
    setStage((defaultSec === 'إدارة مجمع' || defaultSec === 'إدارة المجمع') ? '' : (stageOptions[0] || 'تمهيدي'));
    setJobTitle(jobOptions[0] || 'مدير مدرسة');
    setNationalId('');
    setPhone('');
    setQualification(qualificationOptions[0] || 'بكالوريوس');
    setSpecialization(specializationOptions[0] || 'إدارة أعمال / إدارة عامة');
    setLicense(licenseOptions[0] || 'لا يوجد');
    setEmail('');
    setIbanDigits('');
    setBank(bankOptions[0] || 'مصرف الراجحي');
    setStartDate('');
    setBirthDate('');
    setErrorMessage(null);
  };

  // حفظ بيانات الإداري الجديدة
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    if (sponsorshipType === 'على الكفالة' && !jobNum.trim()) {
      setErrorMessage('يرجى إدخال الرقم الوظيفي للإداري');
      return;
    }
    if (!name.trim()) {
      setErrorMessage('يرجى إدخال اسم الموظف الإداري رباعي');
      return;
    }

    const fullIban = ibanDigits.trim() ? `SA${ibanDigits.trim()}` : 'SA';

    const adminData: AdminRecord = {
      complexName,
      academicYear,
      sponsorshipType,
      jobNum: sponsorshipType === 'على غير الكفالة' ? (jobNum.trim() || '') : jobNum.trim(),
      name: name.trim(),
      nationality: nationality.trim(),
      section: section.trim(),
      track: track.trim(),
      stage: isComplexAdminSection ? '' : stage.trim(),
      jobTitle: jobTitle.trim(),
      nationalId: nationalId.trim(),
      phone: phone.trim(),
      qualification: qualification.trim(),
      specialization: specialization.trim(),
      license: license.trim(),
      email: email.trim(),
      iban: fullIban,
      bank: bank.trim(),
      startDate: startDate.trim(),
      birthDate: birthDate.trim()
    };

    setIsSaving(true);

    const tempId = 'admin_' + Date.now();
    let savedId = tempId;

    try {
      const res = await saveAdminToFirestore(adminData);
      if (res && res.id) {
        savedId = res.id;
      }
    } catch (err) {
      console.warn('Saved locally, Firestore sync queued/error for admin:', err);
    }

    const newAdmin: LoadedAdmin = { 
      ...adminData, 
      id: savedId, 
      source: 'firestore' 
    };

    const isSameAdminInComplex = (a: LoadedAdmin) =>
      a.id === newAdmin.id ||
      (matchesComplex(a.complexName, complexName) &&
        (a.jobNum && newAdmin.jobNum ? a.jobNum === newAdmin.jobNum : a.name === newAdmin.name));
    const updatedList = [newAdmin, ...allAdmins.filter(a => !isSameAdminInComplex(a))];
    setAllAdmins(updatedList);
    const yearCached = readYearLocalAdmins();
    const updatedYearCache = [newAdmin, ...yearCached.filter(a => !isSameAdminInComplex(a))];
    safeSetStorage(yearStorageKey, JSON.stringify(updatedYearCache));

    // عند الحفظ: تفريغ النموذج ويبقى زر الحفظ فقط دون ظهور تعديل أو حذف
    handleResetForm();
    setIsSaving(false);
    setSuccessMessage(`تم حفظ بيانات الإداري (${newAdmin.name}) بنجاح!`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  // تعديل بيانات الإداري الحالي
  const handleEdit = async () => {
    if (!selectedAdmin) return;
    setSuccessMessage(null);
    setErrorMessage(null);

    if (sponsorshipType === 'على الكفالة' && !jobNum.trim()) {
      setErrorMessage('يرجى إدخال الرقم الوظيفي للإداري');
      return;
    }
    if (!name.trim()) {
      setErrorMessage('يرجى إدخال اسم الموظف الإداري رباعي');
      return;
    }

    const fullIban = ibanDigits.trim() ? `SA${ibanDigits.trim()}` : 'SA';

    const updatedData: AdminRecord = {
      complexName: selectedAdmin.complexName || complexName,
      academicYear: selectedAdmin.academicYear || academicYear,
      sponsorshipType,
      jobNum: sponsorshipType === 'على غير الكفالة' ? (jobNum.trim() || '') : jobNum.trim(),
      name: name.trim(),
      nationality: nationality.trim(),
      section: section.trim(),
      track: track.trim(),
      stage: isComplexAdminSection ? '' : stage.trim(),
      jobTitle: jobTitle.trim(),
      nationalId: nationalId.trim(),
      phone: phone.trim(),
      qualification: qualification.trim(),
      specialization: specialization.trim(),
      license: license.trim(),
      email: email.trim(),
      iban: fullIban,
      bank: bank.trim(),
      startDate: startDate.trim(),
      birthDate: birthDate.trim()
    };

    setIsSaving(true);
    try {
      if (selectedAdmin.id) {
        try {
          await updateAdminInFirestore(selectedAdmin.id, updatedData);
        } catch {
          await saveAdminToFirestore(updatedData);
        }
      } else {
        await saveAdminToFirestore(updatedData);
      }
    } catch (err) {
      console.warn('Admin update saved locally:', err);
    }

    const updatedLoadedAdmin: LoadedAdmin = {
      ...updatedData,
      id: selectedAdmin.id || 'admin_' + Date.now(),
      source: 'firestore'
    };

    const updatedList = allAdmins.map(a => 
      (a.id === selectedAdmin.id || (selectedAdmin.jobNum && a.jobNum === selectedAdmin.jobNum)) 
        ? updatedLoadedAdmin 
        : a
    );

    setAllAdmins(updatedList);
    const yearCached = readYearLocalAdmins();
    const updatedYearCache = yearCached.some(a => a.id === selectedAdmin.id || (selectedAdmin.jobNum && a.jobNum === selectedAdmin.jobNum))
      ? yearCached.map(a => (a.id === selectedAdmin.id || (selectedAdmin.jobNum && a.jobNum === selectedAdmin.jobNum)) ? updatedLoadedAdmin : a)
      : [updatedLoadedAdmin, ...yearCached];
    safeSetStorage(yearStorageKey, JSON.stringify(updatedYearCache));

    handleResetForm();
    setIsSaving(false);
    setSuccessMessage(`تم حفظ تعديلات بيانات الإداري (${updatedData.name}) بنجاح!`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  // تأكيد وتنفيذ الحذف
  const confirmDeleteAdmin = async () => {
    if (!adminToDelete) return;
    const target = adminToDelete;
    setIsSaving(true);

    try {
      if (target.id) {
        try {
          await deleteAdminFromFirestore(target.id);
        } catch (e) {
          console.warn('Firestore delete error for admin:', e);
        }
      }
    } catch (e) {
      console.error(e);
    }

    const updatedList = allAdmins.filter(a => 
      a.id !== target.id && (!target.jobNum || a.jobNum !== target.jobNum)
    );

    setAllAdmins(updatedList);
    const yearCached = readYearLocalAdmins();
    const updatedYearCache = yearCached.filter(a => a.id !== target.id && (!target.jobNum || a.jobNum !== target.jobNum));
    safeSetStorage(yearStorageKey, JSON.stringify(updatedYearCache));

    if (selectedAdmin && (selectedAdmin.id === target.id || (target.jobNum && selectedAdmin.jobNum === target.jobNum))) {
      handleResetForm();
    }

    setAdminToDelete(null);
    setIsSaving(false);
    setSuccessMessage(`تم حذف بيانات الإداري (${target.name}) بنجاح!`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  const modalContent = (
    <div 
      className="screen-enter fixed inset-0 z-[9999] bg-white w-screen h-screen overflow-hidden flex flex-col overscroll-contain" 
      dir="rtl"
    >
      {/* نافذة تأكيد الحذف المنبثقة والآمنة داخلياً */}
      {adminToDelete && (
        <div className="modal-backdrop-enter fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain">
          <div className="modal-panel-enter bg-white rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200 text-center space-y-4 overscroll-contain">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
              <Trash2 size={24} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 mb-1">تأكيد حذف الإداري</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف بيانات الإداري <span className="font-black text-slate-900">«{adminToDelete.name}»</span> نهائياً من النظام؟
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAdminToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 transition-all text-xs sm:text-sm cursor-pointer flex-1"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmDeleteAdmin}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold transition-all text-xs sm:text-sm cursor-pointer flex-1 shadow-md shadow-rose-600/25"
              >
                {isSaving ? 'جاري الحذف...' : 'نعم، حذف الإداري'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* بطاقة النافذة الرئيسية - الكادر الإداري ملء الشاشة بالكامل */}
      <div className="relative w-full h-full bg-white overflow-hidden flex flex-col justify-between animate-in fade-in duration-150 overscroll-contain">
        
        {/* 1. شريط العنوان العلوي (مضغوط وأنيق ومثبت) */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 shadow-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 sm:p-2 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
              <Building2 size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-800">
                  بطاقة بيانات الكادر الإداري
                </h1>
                {selectedAdmin && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                    <Edit3 size={11} />
                    <span>تعديل: {selectedAdmin.name}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {academicYear}</span>
                <span>•</span>
                <span className="text-indigo-700 font-extrabold">{allAdmins.length} إدارياً مسجلاً</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer flex items-center justify-center"
            title="إغلاق النافذة (Esc)"
          >
            <X size={20} />
          </button>
        </div>

        {/* 2. النموذج الكامل: يجمع المحتوى القابل للعرض مع شريط الأزرار السفلي المثبت دائماً */}
        <form 
          onSubmit={selectedAdmin ? (e) => { e.preventDefault(); handleEdit(); } : handleSave} 
          className="flex-1 flex flex-col min-h-0 overflow-hidden"
        >
          {/* محتوى الحقول القابل للتمرير إن لزم، ومضغوط بحيث يظهر كاملاً في معظم الشاشات */}
          <div className="p-3 sm:p-4 md:p-5 flex-1 overflow-y-auto space-y-2.5 sm:space-y-3 overscroll-contain custom-scrollbar">
            
            {/* خانة البحث فوق الحقول بالاسم أو الرقم الوظيفي حصراً في الكادر الإداري */}
            <div ref={searchContainerRef} className="relative w-full z-30 shrink-0">
              <div className="bg-slate-50 hover:bg-white focus-within:bg-white px-3 py-1.5 sm:py-2 rounded-xl border border-indigo-200 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100 transition-all flex items-center gap-2.5">
                <Search size={18} className="text-indigo-600 shrink-0" />
                <div className="flex-1">
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setIsSearchOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setIsSearchOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchResults.length > 0) {
                        e.preventDefault();
                        populateAdminData(searchResults[0]);
                      }
                    }}
                    placeholder={allAdmins.length === 0 ? "لا يوجد موظفون إداريون مسجلون حالياً، قم بتسجيل الإداريين بالأسفل..." : "ابحث هنا باسم الموظف الإداري أو الرقم الوظيفي..."}
                    className="w-full bg-transparent text-xs sm:text-sm font-bold text-slate-800 placeholder-slate-400 focus:outline-none"
                  />
                </div>

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setIsSearchOpen(false);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer"
                    title="مسح البحث"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* قائمة نتائج البحث: لا يظهر إلا الاسم فقط وتحته تعديل أو حذف */}
              {isSearchOpen && searchQuery.trim() !== '' && (
                <div className="absolute top-full mt-1.5 right-0 left-0 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50 max-h-56 overflow-y-auto">
                  <div className="p-2 bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-500 flex justify-between items-center">
                    <span>نتائج بحث الكادر الإداري ({searchResults.length})</span>
                    <span>اختر تعديل لتعبئة البيانات أو حذف لإزالته</span>
                  </div>
                  
                  {searchResults.length > 0 ? (
                    searchResults.map(admin => (
                      <div
                        key={admin.id || admin.jobNum || admin.name}
                        className="pro-list-card card-sheen-hover p-2.5 sm:p-3 hover:bg-indigo-50/70 border-b border-slate-100 last:border-b-0 transition-colors flex items-center justify-between"
                      >
                        {/* لا يظهر إلا الاسم فقط */}
                        <div className="text-sm sm:text-base font-black text-slate-900">
                          {admin.name}
                        </div>

                        {/* وتحته تعديل أو حذف أو نقل */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => populateAdminData(admin)}
                            className="flex items-center gap-1 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                          >
                            <Edit3 size={12} />
                            <span>تعديل</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEmployeeToTransfer(admin)}
                            className="flex items-center gap-1 px-3 py-1 bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 border border-amber-300 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                            title="نقل الموظف الإداري إلى مجمع آخر"
                          >
                            <ArrowLeftRight size={12} />
                            <span>نقل</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setAdminToDelete(admin)}
                            className="flex items-center gap-1 px-3 py-1 bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                          >
                            <Trash2 size={12} />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 text-center text-slate-500 text-xs font-bold">
                      لم يتم العثور على إداري يطابق "{searchQuery}"
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* رسائل التنبيه والنجاح */}
            {successMessage && (
              <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-3 py-1.5 rounded-xl flex items-center justify-between text-xs font-bold shrink-0 animate-in fade-in">
                <div className="flex items-center gap-1.5">
                  <Check size={14} className="text-emerald-600" />
                  <span>{successMessage}</span>
                </div>
                <button onClick={() => setSuccessMessage(null)} className="text-slate-400 hover:text-slate-600">
                  <X size={13} />
                </button>
              </div>
            )}

            {errorMessage && (
              <div className="bg-red-50 border border-red-300 text-red-900 px-3 py-1.5 rounded-xl flex items-center justify-between text-xs font-bold shrink-0 animate-in fade-in">
                <div className="flex items-center gap-1.5">
                  <AlertCircle size={14} className="text-red-600" />
                  <span>{errorMessage}</span>
                </div>
                <button onClick={() => setErrorMessage(null)} className="text-slate-400 hover:text-slate-600">
                  <X size={13} />
                </button>
              </div>
            )}

            {/* شبكة المدخلات: ثلاثة بجانب بعض في كل صف (13 حقلاً بعد استبعاد مادة التدريس وكلاسيرا ونصاب المعلم) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-2 sm:gap-y-2.5">
              
              {/* مدخل التبعية والكفالة: قبل الرقم الوظيفي مباشرة */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <Building size={13} className="text-indigo-600" />
                  <span>التبعية / الكفالة:</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setSponsorshipType('على الكفالة')}
                    className={`py-1.5 px-2 text-xs font-bold rounded-md transition-all cursor-pointer text-center ${
                      sponsorshipType === 'على الكفالة'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                    }`}
                  >
                    على الكفالة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSponsorshipType('على غير الكفالة');
                      setJobNum('');
                    }}
                    className={`py-1.5 px-2 text-xs font-bold rounded-md transition-all cursor-pointer text-center ${
                      sponsorshipType === 'على غير الكفالة'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                    }`}
                  >
                    على غير الكفالة
                  </button>
                </div>
              </div>

              {/* 1. الرقم الوظيفي - يختفي تلقائياً إذا تم اختيار على غير الكفالة */}
              {sponsorshipType === 'على الكفالة' && (
                <div>
                  <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                    <Hash size={13} className="text-indigo-600" />
                    <span>الرقم الوظيفي:</span>
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={jobNum}
                    onKeyDown={handleNumericKeyDown}
                    onChange={(e) => setJobNum(toOnlyDigits(e.target.value))}
                    className="w-full py-1.5 px-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all font-mono"
                    dir="ltr"
                  />
                </div>
              )}

              {/* 2. اسم الموظف الإداري */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <User size={13} className="text-indigo-600" />
                  <span>اسم الموظف الإداري:</span>
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="اسم الموظف الإداري رباعي..."
                  className="w-full py-1.5 px-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                />
              </div>

              {/* 3. الجنسية (اختيارات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="الجنسية"
                icon={<Globe size={13} className="text-indigo-600" />}
                value={nationality}
                onChange={setNationality}
                options={nationalityOptions}
                onManageOptions={() => openOptionManager('nationality', 'الجنسية', nationalityOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 4. القسم (موحد في كل البطاقات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="القسم"
                icon={<Users size={13} className="text-indigo-600" />}
                value={section}
                onChange={handleSectionChange}
                options={sectionOptions}
                onManageOptions={() => openOptionManager('section', 'القسم', sectionOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 5. المسار (مشترك بين الكادر الإداري والتعليمي مع إدارة للأدمن) */}
              <ManagedSelectField
                label="المسار"
                icon={<Compass size={13} className="text-indigo-600" />}
                value={track}
                onChange={setTrack}
                options={trackOptions}
                onManageOptions={() => openOptionManager('track', 'المسار', trackOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 6. المرحلة (غير نشطة عند اختيار إدارة مجمع، وبدون تمهيدي عند اختيار قسم بنين) */}
              <ManagedSelectField
                label="المرحلة"
                icon={<BookOpen size={13} className="text-indigo-600" />}
                value={isComplexAdminSection ? '' : stage}
                onChange={setStage}
                options={visibleStageOptions}
                onManageOptions={() => openOptionManager('stage', 'المرحلة', stageOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
                disabled={isComplexAdminSection}
                disabledPlaceholder="غير متاح لقسم إدارة مجمع"
                helperBadge={isComplexAdminSection ? 'غير نشط لإدارة المجمع' : undefined}
              />

              {/* 7. الوظيفة (تحت القسم مباشرة مع إمكانية إدارة الخيارات للأدمن) */}
              <ManagedSelectField
                label="الوظيفة"
                icon={<Briefcase size={13} className="text-indigo-600" />}
                value={jobTitle}
                onChange={setJobTitle}
                options={jobOptions}
                onManageOptions={() => openOptionManager('job', 'الوظيفة', jobOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 5. رقم الهوية */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <CreditCard size={13} className="text-indigo-600" />
                  <span>رقم الهوية:</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={nationalId}
                  onKeyDown={handleNumericKeyDown}
                  onChange={(e) => setNationalId(toOnlyDigits(e.target.value).slice(0, 10))}
                  className="w-full py-1.5 px-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all font-mono"
                  dir="ltr"
                />
              </div>

              {/* 6. رقم الجوال */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <Phone size={13} className="text-indigo-600" />
                  <span>رقم الجوال:</span>
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onKeyDown={handleNumericKeyDown}
                  onChange={(e) => setPhone(toOnlyDigits(e.target.value).slice(0, 10))}
                  className="w-full py-1.5 px-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all font-mono"
                  dir="ltr"
                />
              </div>

              {/* 7. المؤهل (اختيارات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="المؤهل"
                icon={<Award size={13} className="text-indigo-600" />}
                value={qualification}
                onChange={setQualification}
                options={qualificationOptions}
                onManageOptions={() => openOptionManager('qualification', 'المؤهل', qualificationOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 8. التخصص (اختيارات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="التخصص"
                icon={<BookOpen size={13} className="text-indigo-600" />}
                value={specialization}
                onChange={setSpecialization}
                options={specializationOptions}
                onManageOptions={() => openOptionManager('specialization', 'التخصص', specializationOptions, 'indigo')}
                isAdmin={isAdmin}
                accentColor="indigo"
              />

              {/* 9. الرخصة المهنية (اختيارات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="الرخصة المهنية"
                icon={<FileCheck size={13} className="text-emerald-600" />}
                value={license}
                onChange={setLicense}
                options={licenseOptions}
                onManageOptions={() => openOptionManager('license', 'الرخصة المهنية', licenseOptions, 'emerald')}
                isAdmin={isAdmin}
                accentColor="emerald"
              />

              {/* 10. الإيميل (كتابة مع إكمال تلقائي عند كتابة @) */}
              <div>
                <label className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <div className="flex items-center gap-1">
                    <Mail size={13} className="text-sky-600" />
                    <span>الإيميل:</span>
                  </div>
                  {!email.includes('@altanmiyah.edu.sa') && email && (
                    <button
                      type="button"
                      onClick={() => {
                        const cleanUser = email.split('@')[0];
                        setEmail(`${cleanUser}@altanmiyah.edu.sa`);
                      }}
                      className="text-[10px] text-sky-700 hover:text-sky-800 font-bold bg-sky-50 px-1.5 py-0.5 rounded cursor-pointer"
                    >
                      + @altanmiyah.edu.sa
                    </button>
                  )}
                </label>
                <input
                  type="text"
                  value={email}
                  onChange={(e) => handleEmailChange(e.target.value)}
                  placeholder="اكتب البريد (@ للإكمال التلقائي)"
                  className="w-full py-1.5 px-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all font-mono text-left"
                  dir="ltr"
                />
              </div>

              {/* 11. رقم IBAN (مع SA ظاهرة كنص ثابت قبل أن تكتب أي رقم) */}
              <div>
                <label className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <div className="flex items-center gap-1">
                    <CreditCard size={13} className="text-emerald-600" />
                    <span>رقم IBAN البنكي:</span>
                  </div>
                  {ibanDigits && (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          navigator.clipboard?.writeText(`SA${ibanDigits}`).catch(() => {});
                        } catch {}
                        setCopiedIban(true);
                        setTimeout(() => setCopiedIban(false), 1500);
                      }}
                      className="text-[10px] text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 cursor-pointer bg-emerald-50 px-1.5 py-0.5 rounded"
                    >
                      {copiedIban ? <Check size={10} /> : <Copy size={10} />}
                      <span>{copiedIban ? 'تم!' : 'نسخ'}</span>
                    </button>
                  )}
                </label>

                <div className="flex items-center bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500 transition-all" dir="ltr">
                  <div className="bg-emerald-600 text-white font-mono font-black text-xs px-2.5 py-1.5 flex items-center justify-center select-none border-r border-emerald-700">
                    SA
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={22}
                    value={ibanDigits}
                    onKeyDown={handleNumericKeyDown}
                    onChange={(e) => {
                      const clean = toOnlyDigits(e.target.value.replace(/^SA/i, '')).slice(0, 22);
                      setIbanDigits(clean);
                    }}
                    className="flex-1 py-1.5 px-2 bg-transparent text-xs sm:text-sm font-bold text-slate-900 focus:outline-none text-left font-mono tracking-wider"
                    dir="ltr"
                  />
                  <div className="text-[10px] font-mono font-bold text-slate-400 px-2 select-none">
                    {ibanDigits.length}/22
                  </div>
                </div>
              </div>

              {/* 12. البنك (اختيارات مع إدارة للأدمن) */}
              <ManagedSelectField
                label="اسم البنك"
                icon={<Landmark size={13} className="text-amber-700" />}
                value={bank}
                onChange={setBank}
                options={bankOptions}
                onManageOptions={() => openOptionManager('bank', 'اسم البنك', bankOptions, 'amber')}
                isAdmin={isAdmin}
                accentColor="amber"
              />

              {/* 13. تاريخ المباشرة */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <Calendar size={13} className="text-indigo-600" />
                  <span>تاريخ المباشرة:</span>
                </label>
                <DatePickerField
                  value={startDate}
                  onChange={setStartDate}
                  accentColor="indigo"
                  dropUp={true}
                />
              </div>

              {/* 14. تاريخ الميلاد */}
              <div>
                <label className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700 mb-0.5">
                  <Calendar size={13} className="text-indigo-600" />
                  <span>تاريخ الميلاد:</span>
                </label>
                <DatePickerField
                  value={birthDate}
                  onChange={setBirthDate}
                  accentColor="indigo"
                  dropUp={true}
                />
              </div>

            </div>

          </div>

          {/* 3. شريط الأزرار السفلي المثبت دائماً للكادر الإداري */}
          <div className="bg-slate-50/95 border-t border-slate-200 px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between shrink-0 z-20">
            <div className="flex items-center gap-2">
              {selectedAdmin ? (
                <div className="flex items-center gap-1.5 text-xs text-amber-900 bg-amber-100 border border-amber-300 px-3 py-1.5 rounded-xl font-bold">
                  <Edit3 size={13} className="text-amber-700" />
                  <span>تعديل بيانات: <strong className="text-amber-950 font-black">{selectedAdmin.name}</strong></span>
                </div>
              ) : (
                <span className="text-[11px] sm:text-xs text-slate-500 font-bold">
                  الحقول المعلمة بـ (<span className="text-red-500">*</span>) إلزامية.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* إذا تم اختيار إداري من البحث يظهر زري تعديل وحذف وإلغاء بوضوح تام */}
              {selectedAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAdminToDelete(selectedAdmin)}
                    disabled={isSaving}
                    className="flex items-center gap-1 px-4 py-2 bg-rose-600 hover:bg-rose-700 active:scale-95 disabled:opacity-50 text-white rounded-xl font-bold shadow-xs transition-all text-xs sm:text-sm cursor-pointer"
                    title="حذف هذا الإداري"
                  >
                    <Trash2 size={15} />
                    <span>حذف الإداري</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSaving}
                    className="btn-shimmer flex items-center gap-1.5 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-50 text-white rounded-xl font-bold shadow-md hover:shadow-indigo-500/25 transition-all text-xs sm:text-sm cursor-pointer"
                  >
                    <Edit3 size={15} />
                    <span>{isSaving ? 'جاري التعديل...' : 'تعديل وحفظ التغييرات'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="flex items-center gap-1 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 rounded-xl font-bold border border-slate-300 transition-all text-xs sm:text-sm cursor-pointer shadow-xs"
                  >
                    <X size={14} />
                    <span>إلغاء</span>
                  </button>
                </>
              ) : (
                /* في حالة الحفظ العادية: زر الحفظ الأساسي فقط */
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn-shimmer flex items-center gap-1.5 px-8 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white rounded-xl font-bold shadow-md hover:shadow-emerald-500/25 transition-all text-sm cursor-pointer"
                >
                  <Save size={16} />
                  <span>{isSaving ? 'جاري الحفظ...' : 'حفظ بيانات الإداري'}</span>
                </button>
              )}
            </div>
          </div>

        </form>

      </div>

      {/* نافذة طلب نقل الإداري لمجمع آخر */}
      <TransferModal
        isOpen={!!employeeToTransfer}
        onClose={() => setEmployeeToTransfer(null)}
        employee={employeeToTransfer}
        employeeType="admin"
        currentComplex={complexName}
        onTransferSuccess={(targetComplex, empName) => {
          setSuccessMessage(`تم إرسال طلب نقل الموظف الإداري (${empName}) إلى (${targetComplex}) بنجاح.`);
          setTimeout(() => setSuccessMessage(null), 5000);
        }}
      />

      {/* نافذة إدارة الخيارات للأدمن */}
      <OptionManagerModal
        isOpen={optionManager.isOpen}
        onClose={() => setOptionManager(prev => ({ ...prev, isOpen: false }))}
        title={optionManager.title}
        options={optionManager.options}
        onAddOption={handleAddOption}
        onDeleteOption={handleDeleteOption}
        onEditOption={handleEditOption}
        accentColor={optionManager.accentColor}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
