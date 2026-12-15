import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { 
  Check, X, ChevronDown, ChevronLeft, ChevronRight,
  Save, Plus, Trash2, RotateCcw, 
  Clock, FileSpreadsheet, Filter, Edit3, BookOpen,
  User, Users, AlertCircle, AlertTriangle, UserPlus, MessageSquare, UserCheck,
  Printer, Calendar, LayoutGrid
} from 'lucide-react';
import { ManagedSelectField } from './ManagedSelectField';
import { OptionManagerModal } from './OptionManagerModal';
import { normalizeArabic, toEnglishDigits } from '../lib/arabicUtils';
import { 
  loadCustomOptions, 
  saveCustomOptions, 
  fetchCustomOptionsFromFirestore,
  DEFAULT_SPECIAL_ED_TRACKS,
  DEFAULT_UNIFIED_SECTIONS,
  DEFAULT_TRACKS,
  filterStagesBySection,
  saveSyncedTeacherQuotaLocal
} from '../lib/customOptions';
import { 
  TimetableDailyPeriodsRecord, 
  saveDailyPeriodsToFirestore,
  getDailyPeriodsFromFirestore,
  saveSubjectQuotaToFirestore,
  getSubjectQuotaFromFirestore,
  saveMinistryPlanToFirestore,
  getMinistryPlanFromFirestore,
  saveDailyTeacherRowsToFirestore,
  getDailyTeacherRowsFromFirestore,
  getAllStaffTeachers,
  getAllClassStatsForYear,
  updateTeacherInFirestore,
  TeacherRecord,
  ClassStatsRecord,
  getYearScopedStorageKey
} from '../lib/api';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { loadCloudKeyValue, saveCloudKeyValue } from '../lib/cloudPersistence';


interface AssignmentsScreenProps {
  onBack: () => void;
  academicYear: string;
  complexName: string;
  isAdmin?: boolean;
}

interface DayOption {
  key: string;
  label: string;
  enabled: boolean;
}

export interface GradePeriodRow {
  id: string;
  gradeName: string;
  teacherName?: string;
  subject?: string;
  section?: string;
  stage?: string;
  grade?: string;
  isComplementary?: boolean;
  originalStage?: string;
  periods: Record<string, number | '' | string>;
  planPeriods: number;
}

interface SubjectQuotaItem {
  id: string;
  name: string;
  periods: number;
  notes?: string;
}

export interface TeacherSubjectRelation {
  id: string;
  teacherId?: string;
  teacherName: string;
  subjectSpecialization?: string;
  stage: string;
  grade: string;
  targetQuota: number; // 1 to 35
  assignedSubjectIds: string[];
  isComplementary?: boolean;
  originalStage?: string;
  isDeficit?: boolean;
  deficitType?: string;
  deficitNote?: string;
  deficitRecordId?: string;
}

// خيارات المسار (مسار أهلي، مسار دولي، دبلومة أمريكية، تربية خاصة، تحفيظ قرآن...)
export const STUDY_SYSTEM_OPTIONS = DEFAULT_TRACKS;

// خيارات المرحلة (تمهيدي، ابتدائي، متوسط، ثانوي)
export const STAGE_OPTIONS = [
  'تمهيدي',
  'ابتدائي',
  'متوسط',
  'ثانوي',
  'جميع المراحل'
];

// صفوف كل مرحلة دراسية
export const STAGE_GRADES_MAP: Record<string, string[]> = {
  'تمهيدي': [
    'KG1',
    'KG2',
    'KG3'
  ],
  'ابتدائي': [
    'الأول الابتدائي',
    'الثاني الابتدائي',
    'الثالث الابتدائي',
    'الرابع الابتدائي',
    'الخامس الابتدائي',
    'السادس الابتدائي'
  ],
  'متوسط': [
    'الأول المتوسط',
    'الثاني المتوسط',
    'الثالث المتوسط'
  ],
  'ثانوي': [
    'الأول الثانوي',
    'الثاني الثانوي',
    'الثالث الثانوي'
  ]
};

// مسارات المرحلة الثانوية التخصصية (تظهر عند اختيار ثاني ثانوي أو ثالث ثانوي)
export const SECONDARY_TRACK_OPTIONS = [
  'مسار عام',
  'مسار علوم الحاسب والهندسة',
  'مسار الصحة والحياة',
  'مسار إدارة الأعمال',
  'مسار شرعي'
];

// أنواع الإعاقة (تظهر عند اختيار تربية خاصة في المسار)
export const SPECIAL_ED_TRACK_OPTIONS = DEFAULT_SPECIAL_ED_TRACKS;

// خيارات الفصل الدراسي (الفصل الدراسي الأول أو الثاني)
export const SEMESTER_OPTIONS = [
  'الفصل الدراسي الأول',
  'الفصل الدراسي الثاني'
];

const DEFAULT_DAYS: DayOption[] = [
  { key: 'saturday', label: 'السبت', enabled: false },
  { key: 'sunday', label: 'الأحد', enabled: true },
  { key: 'monday', label: 'الاثنين', enabled: true },
  { key: 'tuesday', label: 'الثلاثاء', enabled: true },
  { key: 'wednesday', label: 'الأربعاء', enabled: true },
  { key: 'thursday', label: 'الخميس', enabled: true },
  { key: 'friday', label: 'الجمعة', enabled: false },
];

export const getDefaultGradeRowsForStage = (stg: string, gradesMap?: Record<string, string[]>): GradePeriodRow[] => {
  const customList = gradesMap?.[stg] || STAGE_GRADES_MAP[stg] || [];

  if (stg === 'تمهيدي' || stg.includes('تمهيدي')) {
    const list = customList.length > 0 ? customList : ['KG1', 'KG2', 'KG3'];
    return list.map((g, idx) => ({
      id: `grade_kg_${idx + 1}`,
      gradeName: g,
      periods: { saturday: '', sunday: 6, monday: 6, tuesday: 6, wednesday: 6, thursday: 6, friday: '' },
      planPeriods: 30
    }));
  }
  
  if (stg === 'متوسط' || stg.includes('متوسط')) {
    const list = customList.length > 0 ? customList : ['الأول المتوسط', 'الثاني المتوسط', 'الثالث المتوسط'];
    return list.map((g, idx) => ({
      id: `grade_m_${idx + 1}`,
      gradeName: g,
      periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 7, thursday: 7, friday: '' },
      planPeriods: 35
    }));
  }
  
  if (stg === 'ثانوي' || stg.includes('ثانوي')) {
    const list = customList.length > 0 ? customList : ['الأول الثانوي', 'الثاني الثانوي', 'الثالث الثانوي'];
    return list.map((g, idx) => ({
      id: `grade_s_${idx + 1}`,
      gradeName: g,
      periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 7, thursday: 7, friday: '' },
      planPeriods: 35
    }));
  }
  
  // ابتدائي
  const list = customList.length > 0 ? customList : [
    'الأول الابتدائي', 'الثاني الابتدائي', 'الثالث الابتدائي',
    'الرابع الابتدائي', 'الخامس الابتدائي', 'السادس الابتدائي'
  ];
  return list.map((g, idx) => ({
    id: `grade_p_${idx + 1}`,
    gradeName: g,
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  }));
};

const DEFAULT_ROWS: GradePeriodRow[] = [
  {
    id: 'grade_1',
    gradeName: 'الأول الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  },
  {
    id: 'grade_2',
    gradeName: 'الثاني الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  },
  {
    id: 'grade_3',
    gradeName: 'الثالث الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  },
  {
    id: 'grade_4',
    gradeName: 'الرابع الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  },
  {
    id: 'grade_5',
    gradeName: 'الخامس الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  },
  {
    id: 'grade_6',
    gradeName: 'السادس الابتدائي التعليم العام',
    periods: { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' },
    planPeriods: 33
  }
];

// 0. مواد مرحلة التمهيدي (KG1 - KG2 - KG3)
export const KG_SUBJECTS: SubjectQuotaItem[] = [
  { id: 'kg_1', name: 'القرآن الكريم', periods: 4 },
  { id: 'kg_2', name: 'اللغة العربية', periods: 6 },
  { id: 'kg_3', name: 'الرياضيات', periods: 5 },
  { id: 'kg_4', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 'kg_5', name: 'العلوم والاكتشاف', periods: 3 },
  { id: 'kg_6', name: 'الفنون والأشغال', periods: 3 },
  { id: 'kg_7', name: 'المهارات الحياتية والنشاط', periods: 5 }
];

// 1. مواد الصفوف الأولية بالابتدائي (أول وثاني وثالث ابتدائي)
export const PRIMARY_EARLY_SUBJECTS: SubjectQuotaItem[] = [
  { id: 'p_e_1', name: 'القرآن الكريم والدراسات الاسلامية', periods: 5 },
  { id: 'p_e_2', name: 'اللغة العربية', periods: 6 },
  { id: 'p_e_3', name: 'الرياضيات', periods: 6 },
  { id: 'p_e_4', name: 'العلوم', periods: 4 },
  { id: 'p_e_5', name: 'اللغة الانجليزية', periods: 3 },
  { id: 'p_e_6', name: 'التربية الفنية', periods: 2 },
  { id: 'p_e_7', name: 'التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'p_e_8', name: 'المهارات الحياتية والأسرية', periods: 2 },
  { id: 'p_e_9', name: 'النشاط', periods: 2 }
];

// 2. مواد باقي صفوف الابتدائي (الرابع والخامس والسادس ابتدائي)
export const PRIMARY_UPPER_SUBJECTS: SubjectQuotaItem[] = [
  { id: 'p_u_1', name: 'القرآن الكريم والدراسات الاسلامية', periods: 5 },
  { id: 'p_u_2', name: 'اللغة العربية', periods: 5 },
  { id: 'p_u_3', name: 'الدراسات الاجتماعية', periods: 2 },
  { id: 'p_u_4', name: 'الرياضيات', periods: 5 },
  { id: 'p_u_5', name: 'العلوم', periods: 4 },
  { id: 'p_u_6', name: 'اللغة الانجليزية', periods: 3 },
  { id: 'p_u_7', name: 'المهارات الرقمية', periods: 2 },
  { id: 'p_u_8', name: 'التربية الفنية', periods: 2 },
  { id: 'p_u_9', name: 'التربية البدنية والدفاع عن النفس', periods: 2 },
  { id: 'p_u_10', name: 'المهارات الحياتية والأسرية', periods: 1 },
  { id: 'p_u_11', name: 'النشاط', periods: 2 }
];

// 3. مواد المرحلة المتوسطة
export const MIDDLE_SCHOOL_SUBJECTS: SubjectQuotaItem[] = [
  { id: 'm_1', name: 'القرآن الكريم والدراسات الاسلامية', periods: 5 },
  { id: 'm_2', name: 'اللغة العربية', periods: 4 },
  { id: 'm_3', name: 'الدراسات الاجتماعية', periods: 2 },
  { id: 'm_4', name: 'الرياضيات', periods: 5 },
  { id: 'm_5', name: 'العلوم', periods: 4 },
  { id: 'm_6', name: 'اللغة الانجليزية', periods: 4 },
  { id: 'm_7', name: 'المهارات الرقمية', periods: 2 },
  { id: 'm_8', name: 'التربية الفنية', periods: 2 },
  { id: 'm_9', name: 'التربية البدنية والدفاع عن النفس', periods: 2 },
  { id: 'm_10', name: 'المهارات الحياتية والأسرية', periods: 2 },
  { id: 'm_11', name: 'التفكير الناقد', periods: 2 },
  { id: 'm_12', name: 'النشاط', periods: 2 }
];

// 4. مواد الأول الثانوي فقط
export const SECONDARY_FIRST_GRADE_SUBJECTS: SubjectQuotaItem[] = [
  { id: 's1_1', name: 'القرآن الكريم وتفسيره', periods: 3 },
  { id: 's1_2', name: 'الرياضيات', periods: 4 },
  { id: 's1_3', name: 'اللغة الانجليزية', periods: 3 },
  { id: 's1_4', name: 'الأحياء', periods: 3 },
  { id: 's1_5', name: 'الكيمياء', periods: 3 },
  { id: 's1_6', name: 'الفيزياء', periods: 3 },
  { id: 's1_7', name: 'علم البيئة', periods: 2 },
  { id: 's1_8', name: 'الحديث', periods: 2 },
  { id: 's1_9', name: 'الكفايات اللغوية', periods: 3 },
  { id: 's1_10', name: 'الدراسات الاجتماعية', periods: 2 },
  { id: 's1_11', name: 'المعرفة المالية', periods: 2 },
  { id: 's1_12', name: 'التقنية الرقمية', periods: 2 },
  { id: 's1_13', name: 'التربية الصحية والبدنية', periods: 2 },
  { id: 's1_14', name: 'التربية المهنية', periods: 1 },
  { id: 's1_15', name: 'التفكير الناقد', periods: 2 }
];

// 5. مواد الثاني الثانوي - المسار العام - الفصل الدراسي الأول
export const SECONDARY_2ND_GENERAL_SEM1: SubjectQuotaItem[] = [
  { id: 's2_g1_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_g1_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_g1_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_g1_4', name: 'الأحياء', periods: 4 },
  { id: 's2_g1_5', name: 'الفيزياء', periods: 4 },
  { id: 's2_g1_6', name: 'الكفايات اللغوية', periods: 4 },
  { id: 's2_g1_7', name: 'التاريخ', periods: 3 },
  { id: 's2_g1_8', name: 'النشاط', periods: 2 }
];

// 6. مواد الثاني الثانوي - المسار العام - الفصل الدراسي الثاني
export const SECONDARY_2ND_GENERAL_SEM2: SubjectQuotaItem[] = [
  { id: 's2_g2_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_g2_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_g2_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_g2_4', name: 'الأحياء', periods: 4 },
  { id: 's2_g2_5', name: 'التوحيد', periods: 2 },
  { id: 's2_g2_6', name: 'التقنية الرقمية', periods: 4 },
  { id: 's2_g2_7', name: 'الفنون', periods: 2 },
  { id: 's2_g2_8', name: 'اللياقة والثقافة الصحية', periods: 3 },
  { id: 's2_g2_9', name: 'النشاط', periods: 2 }
];

// 7. مواد الثالث الثانوي - المسار العام - الفصل الدراسي الأول
export const SECONDARY_3RD_GENERAL_SEM1: SubjectQuotaItem[] = [
  { id: 's3_g1_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_g1_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_g1_3', name: 'الكيمياء', periods: 3 },
  { id: 's3_g1_4', name: 'الفيزياء', periods: 5 },
  { id: 's3_g1_5', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_g1_6', name: 'التقنية الرقمية', periods: 2 },
  { id: 's3_g1_7', name: 'التربية الصحية والبدنية', periods: 3 },
  { id: 's3_g1_8', name: 'البحث ومصادر المعلومات', periods: 2 },
  { id: 's3_g1_9', name: 'المجال الاختياري', periods: 5 },
  { id: 's3_g1_10', name: 'النشاط', periods: 1 }
];

// 8. مواد الثالث الثانوي - المسار العام - الفصل الدراسي الثاني
export const SECONDARY_3RD_GENERAL_SEM2: SubjectQuotaItem[] = [
  { id: 's3_g2_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_g2_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_g2_3', name: 'الفيزياء', periods: 5 },
  { id: 's3_g2_4', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_g2_5', name: 'الفقه', periods: 2 },
  { id: 's3_g2_6', name: 'الدراسات الأدبية', periods: 2 },
  { id: 's3_g2_7', name: 'الدراسات النفسية والاجتماعية', periods: 2 },
  { id: 's3_g2_8', name: 'المواطنة الرقمية', periods: 2 },
  { id: 's3_g2_9', name: 'الجغرافيا', periods: 2 },
  { id: 's3_g2_10', name: 'المهارات الحياتية', periods: 2 },
  { id: 's3_g2_11', name: 'المجال الاختياري', periods: 2 },
  { id: 's3_g2_12', name: 'النشاط', periods: 2 }
];

// 9. مواد الثاني الثانوي - مسار علوم الحاسب والهندسة - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_2ND_CS_ENG_SEM1: SubjectQuotaItem[] = [
  { id: 's2_cs1_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_cs1_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_cs1_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_cs1_4', name: 'الأحياء', periods: 4 },
  { id: 's2_cs1_5', name: 'الفيزياء', periods: 4 },
  { id: 's2_cs1_6', name: 'الكفايات اللغوية', periods: 4 },
  { id: 's2_cs1_7', name: 'الهندسة', periods: 3 },
  { id: 's2_cs1_8', name: 'النشاط', periods: 2 }
];

// 10. مواد الثاني الثانوي - مسار علوم الحاسب والهندسة - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_2ND_CS_ENG_SEM2: SubjectQuotaItem[] = [
  { id: 's2_cs2_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_cs2_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_cs2_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_cs2_4', name: 'الأحياء', periods: 4 },
  { id: 's2_cs2_5', name: 'التوحيد', periods: 2 },
  { id: 's2_cs2_6', name: 'علم البيانات', periods: 2 },
  { id: 's2_cs2_7', name: 'إنترنت الأشياء', periods: 4 },
  { id: 's2_cs2_8', name: 'اللياقة والثقافة الصحية', periods: 3 },
  { id: 's2_cs2_9', name: 'النشاط', periods: 2 }
];

// 11. مواد الثالث الثانوي - مسار علوم الحاسب والهندسة - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_3RD_CS_ENG_SEM1: SubjectQuotaItem[] = [
  { id: 's3_cs1_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_cs1_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_cs1_3', name: 'الكيمياء', periods: 3 },
  { id: 's3_cs1_4', name: 'الفيزياء', periods: 5 },
  { id: 's3_cs1_5', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_cs1_6', name: 'الدراسات الأدبية', periods: 2 },
  { id: 's3_cs1_7', name: 'الذكاء الاصطناعي', periods: 2 },
  { id: 's3_cs1_8', name: 'الأمن السيبراني', periods: 2 },
  { id: 's3_cs1_9', name: 'التصميم الهندسي', periods: 3 },
  { id: 's3_cs1_10', name: 'البحث ومصادر المعلومات', periods: 2 },
  { id: 's3_cs1_11', name: 'النشاط', periods: 2 }
];

// 12. مواد الثالث الثانوي - مسار علوم الحاسب والهندسة - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_3RD_CS_ENG_SEM2: SubjectQuotaItem[] = [
  { id: 's3_cs2_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_cs2_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_cs2_3', name: 'الفيزياء', periods: 5 },
  { id: 's3_cs2_4', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_cs2_5', name: 'الفقه', periods: 2 },
  { id: 's3_cs2_6', name: 'الذكاء الاصطناعي', periods: 3 },
  { id: 's3_cs2_7', name: 'هندسة البرمجيات', periods: 3 },
  { id: 's3_cs2_8', name: 'المهارات الحياتية', periods: 2 },
  { id: 's3_cs2_9', name: 'التربية الصحية والبدنية', periods: 3 },
  { id: 's3_cs2_10', name: 'مشروع التخرج', periods: 2 },
  { id: 's3_cs2_11', name: 'النشاط', periods: 1 }
];

// 13. مواد الثاني الثانوي - مسار الصحة والحياة - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_2ND_HEALTH_SEM1: SubjectQuotaItem[] = [
  { id: 's2_hl1_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_hl1_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_hl1_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_hl1_4', name: 'الأحياء', periods: 4 },
  { id: 's2_hl1_5', name: 'الكفايات اللغوية', periods: 4 },
  { id: 's2_hl1_6', name: 'التقنية الرقمية', periods: 4 },
  { id: 's2_hl1_7', name: 'مبادئ العلوم الصحية', periods: 3 },
  { id: 's2_hl1_8', name: 'النشاط', periods: 2 }
];

// 14. مواد الثاني الثانوي - مسار الصحة والحياة - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_2ND_HEALTH_SEM2: SubjectQuotaItem[] = [
  { id: 's2_hl2_1', name: 'الرياضيات', periods: 5 },
  { id: 's2_hl2_2', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_hl2_3', name: 'الكيمياء', periods: 5 },
  { id: 's2_hl2_4', name: 'الأحياء', periods: 4 },
  { id: 's2_hl2_5', name: 'الفيزياء', periods: 4 },
  { id: 's2_hl2_6', name: 'التوحيد', periods: 2 },
  { id: 's2_hl2_7', name: 'مبادئ العلوم الصحية', periods: 2 },
  { id: 's2_hl2_8', name: 'اللياقة والثقافة الصحية', periods: 3 },
  { id: 's2_hl2_9', name: 'النشاط', periods: 2 }
];

// 15. مواد الثالث الثانوي - مسار الصحة والحياة - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_3RD_HEALTH_SEM1: SubjectQuotaItem[] = [
  { id: 's3_hl1_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_hl1_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_hl1_3', name: 'الكيمياء', periods: 3 },
  { id: 's3_hl1_4', name: 'الفيزياء', periods: 5 },
  { id: 's3_hl1_5', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_hl1_6', name: 'الدراسات الأدبية', periods: 2 },
  { id: 's3_hl1_7', name: 'الرعاية الصحية', periods: 3 },
  { id: 's3_hl1_8', name: 'أنظمة جسم الإنسان', periods: 3 },
  { id: 's3_hl1_9', name: 'الإحصاء', periods: 2 },
  { id: 's3_hl1_10', name: 'البحث ومصادر المعلومات', periods: 2 },
  { id: 's3_hl1_11', name: 'النشاط', periods: 1 }
];

// 16. مواد الثالث الثانوي - مسار الصحة والحياة - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_3RD_HEALTH_SEM2: SubjectQuotaItem[] = [
  { id: 's3_hl2_1', name: 'الرياضيات', periods: 4 },
  { id: 's3_hl2_2', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_hl2_3', name: 'الفيزياء', periods: 5 },
  { id: 's3_hl2_4', name: 'علوم الأرض والفضاء', periods: 3 },
  { id: 's3_hl2_5', name: 'الفقه', periods: 2 },
  { id: 's3_hl2_6', name: 'الرعاية الصحية', periods: 3 },
  { id: 's3_hl2_7', name: 'أنظمة جسم الإنسان', periods: 2 },
  { id: 's3_hl2_8', name: 'المهارات الحياتية', periods: 2 },
  { id: 's3_hl2_9', name: 'التربية الصحية والبدنية', periods: 3 },
  { id: 's3_hl2_10', name: 'مشروع التخرج', periods: 2 },
  { id: 's3_hl2_11', name: 'النشاط', periods: 2 }
];

// 17. مواد الثاني الثانوي - مسار إدارة الأعمال - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_2ND_BUSINESS_SEM1: SubjectQuotaItem[] = [
  { id: 's2_bs1_1', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_bs1_2', name: 'التوحيد', periods: 2 },
  { id: 's2_bs1_3', name: 'الكفايات اللغوية', periods: 4 },
  { id: 's2_bs1_4', name: 'صناعة القرار في الأعمال', periods: 5 },
  { id: 's2_bs1_5', name: 'مقدمة في الأعمال', periods: 4 },
  { id: 's2_bs1_6', name: 'الإدارة المالية', periods: 3 },
  { id: 's2_bs1_7', name: 'التقنية الرقمية', periods: 4 },
  { id: 's2_bs1_8', name: 'الفنون', periods: 2 },
  { id: 's2_bs1_9', name: 'النشاط', periods: 3 }
];

// 18. مواد الثاني الثانوي - مسار إدارة الأعمال - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_2ND_BUSINESS_SEM2: SubjectQuotaItem[] = [
  { id: 's2_bs2_1', name: 'اللغة الإنجليزية', periods: 5 },
  { id: 's2_bs2_2', name: 'التفسير', periods: 2 },
  { id: 's2_bs2_3', name: 'الدراسات اللغوية', periods: 3 },
  { id: 's2_bs2_4', name: 'صناعة القرار في الأعمال', periods: 4 },
  { id: 's2_bs2_5', name: 'مقدمة في الأعمال', periods: 3 },
  { id: 's2_bs2_6', name: 'مبادئ الاقتصاد', periods: 3 },
  { id: 's2_bs2_7', name: 'الإدارة المالية', periods: 3 },
  { id: 's2_bs2_8', name: 'التاريخ', periods: 3 },
  { id: 's2_bs2_9', name: 'اللياقة والثقافة الصحية', periods: 3 },
  { id: 's2_bs2_10', name: 'النشاط', periods: 3 }
];

// 19. مواد الثالث الثانوي - مسار إدارة الأعمال - الفصل الدراسي الأول (المجموع: 32 حصة)
export const SECONDARY_3RD_BUSINESS_SEM1: SubjectQuotaItem[] = [
  { id: 's3_bs1_1', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_bs1_2', name: 'الفقه', periods: 2 },
  { id: 's3_bs1_3', name: 'الدراسات الأدبية', periods: 2 },
  { id: 's3_bs1_4', name: 'مبادئ الإدارة', periods: 3 },
  { id: 's3_bs1_5', name: 'إدارة الفعاليات', periods: 4 },
  { id: 's3_bs1_6', name: 'تخطيط الحملات التسويقية', periods: 3 },
  { id: 's3_bs1_7', name: 'مبادئ القانون', periods: 3 },
  { id: 's3_bs1_8', name: 'الإحصاء', periods: 2 },
  { id: 's3_bs1_9', name: 'الجغرافيا', periods: 2 },
  { id: 's3_bs1_10', name: 'التربية الصحية والبدنية', periods: 3 },
  { id: 's3_bs1_11', name: 'البحث ومصادر المعلومات', periods: 2 },
  { id: 's3_bs1_12', name: 'النشاط', periods: 2 }
];

// 20. مواد الثالث الثانوي - مسار إدارة الأعمال - الفصل الدراسي الثاني (المجموع: 32 حصة)
export const SECONDARY_3RD_BUSINESS_SEM2: SubjectQuotaItem[] = [
  { id: 's3_bs2_1', name: 'اللغة الإنجليزية', periods: 4 },
  { id: 's3_bs2_2', name: 'الدراسات النفسية والاجتماعية', periods: 2 },
  { id: 's3_bs2_3', name: 'الدراسات البلاغية والنقدية', periods: 3 },
  { id: 's3_bs2_4', name: 'إدارة الفعاليات', periods: 3 },
  { id: 's3_bs2_5', name: 'تخطيط الحملات التسويقية', periods: 4 },
  { id: 's3_bs2_6', name: 'السكرتارية والإدارة المكتبية', periods: 3 },
  { id: 's3_bs2_7', name: 'مبادئ القانون', periods: 4 },
  { id: 's3_bs2_8', name: 'تطبيقات في القانون', periods: 2 },
  { id: 's3_bs2_9', name: 'المواطنة الرقمية', periods: 2 },
  { id: 's3_bs2_10', name: 'المهارات الحياتية', periods: 2 },
  { id: 's3_bs2_11', name: 'مشروع التخرج', periods: 2 },
  { id: 's3_bs2_12', name: 'النشاط', periods: 1 }
];

// 21. مواد التربية الخاصة - مسار اضطراب طيف التوحد - الصفوف الأولية بالمرحلة الابتدائية (الأول، الثاني، الثالث) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_AUTISM_PRIMARY_EARLY: SubjectQuotaItem[] = [
  { id: 'sped_aut_pe_1', name: 'مجال التواصل', periods: 5 },
  { id: 'sped_aut_pe_2', name: 'المجال الأكاديمي', periods: 12 },
  { id: 'sped_aut_pe_3', name: 'مجال المهارات الحياتية', periods: 4 },
  { id: 'sped_aut_pe_4', name: 'مجال التربية البدنية والدفاع عن النفس', periods: 4 },
  { id: 'sped_aut_pe_5', name: 'مجال الفنون', periods: 3 },
  { id: 'sped_aut_pe_6', name: 'النشاط', periods: 2 }
];

// 22. مواد التربية الخاصة - مسار اضطراب طيف التوحد - الصفوف العليا بالمرحلة الابتدائية (الرابع، الخامس، السادس) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_AUTISM_PRIMARY_UPPER: SubjectQuotaItem[] = [
  { id: 'sped_aut_pu_1', name: 'مجال التواصل', periods: 5 },
  { id: 'sped_aut_pu_2', name: 'المجال الأكاديمي', periods: 14 },
  { id: 'sped_aut_pu_3', name: 'مجال المهارات الحياتية', periods: 3 },
  { id: 'sped_aut_pu_4', name: 'مجال التربية البدنية والدفاع عن النفس', periods: 2 },
  { id: 'sped_aut_pu_5', name: 'مجال الفنون', periods: 3 },
  { id: 'sped_aut_pu_6', name: 'مجال المهارات الرقمية', periods: 1 },
  { id: 'sped_aut_pu_7', name: 'النشاط', periods: 2 }
];

// 23. مواد التربية الخاصة - مسار اضطراب طيف التوحد - المرحلة المتوسطة (الأول، الثاني، الثالث المتوسط) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_AUTISM_MIDDLE: SubjectQuotaItem[] = [
  { id: 'sped_aut_mid_1', name: 'مجال التواصل', periods: 5 },
  { id: 'sped_aut_mid_2', name: 'المجال الأكاديمي', periods: 14 },
  { id: 'sped_aut_mid_3', name: 'مجال المهارات الحياتية', periods: 4 },
  { id: 'sped_aut_mid_4', name: 'مجال التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_aut_mid_5', name: 'مجال الفنون', periods: 3 },
  { id: 'sped_aut_mid_6', name: 'مجال المهارات الرقمية', periods: 2 },
  { id: 'sped_aut_mid_7', name: 'النشاط والتدريب المهني', periods: 4 }
];

// 24. مواد التربية الخاصة - مسار اضطراب طيف التوحد - المرحلة التأهيلية / الثانوية (الأول، الثاني، الثالث التأهيلي/الثانوي) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_AUTISM_SECONDARY_REHAB: SubjectQuotaItem[] = [
  { id: 'sped_aut_sec_1', name: 'مجال التواصل', periods: 3 },
  { id: 'sped_aut_sec_2', name: 'المجال الأكاديمي', periods: 11 },
  { id: 'sped_aut_sec_3', name: 'مجال المهارات الحياتية', periods: 2 },
  { id: 'sped_aut_sec_4', name: 'مجال التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_aut_sec_5', name: 'مجال الفنون', periods: 3 },
  { id: 'sped_aut_sec_6', name: 'مجال المهارات الرقمية', periods: 3 },
  { id: 'sped_aut_sec_7', name: 'مجال المهارات المهنية', periods: 5 },
  { id: 'sped_aut_sec_8', name: 'النشاط والتدريب المهني', periods: 5 }
];

// 25. مواد التربية الخاصة - مسار التربية الفكرية - الصفوف الأولية بالمرحلة الابتدائية (الأول، الثاني، الثالث) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_INTELLECTUAL_PRIMARY_EARLY: SubjectQuotaItem[] = [
  { id: 'sped_int_pe_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_int_pe_2', name: 'اللغة العربية', periods: 5 },
  { id: 'sped_int_pe_3', name: 'الرياضيات', periods: 5 },
  { id: 'sped_int_pe_4', name: 'العلوم', periods: 2 },
  { id: 'sped_int_pe_5', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_int_pe_6', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_int_pe_7', name: 'التربية البدنية والدفاع عن النفس', periods: 4 },
  { id: 'sped_int_pe_8', name: 'المهارات الحياتية والأسرية', periods: 4 },
  { id: 'sped_int_pe_9', name: 'النشاط', periods: 2 }
];

// 26. مواد التربية الخاصة - مسار التربية الفكرية - الصفوف العليا بالمرحلة الابتدائية (الرابع، الخامس، السادس) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_INTELLECTUAL_PRIMARY_UPPER: SubjectQuotaItem[] = [
  { id: 'sped_int_pu_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_int_pu_2', name: 'اللغة العربية', periods: 5 },
  { id: 'sped_int_pu_3', name: 'الدراسات الاجتماعية', periods: 2 },
  { id: 'sped_int_pu_4', name: 'الرياضيات', periods: 5 },
  { id: 'sped_int_pu_5', name: 'العلوم', periods: 2 },
  { id: 'sped_int_pu_6', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_int_pu_7', name: 'المهارات الرقمية', periods: 1 },
  { id: 'sped_int_pu_8', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_int_pu_9', name: 'التربية البدنية والدفاع عن النفس', periods: 2 },
  { id: 'sped_int_pu_10', name: 'المهارات الحياتية والأسرية', periods: 3 },
  { id: 'sped_int_pu_11', name: 'النشاط', periods: 2 }
];

// 27. مواد التربية الخاصة - مسار التربية الفكرية - المرحلة المتوسطة (الأول، الثاني، الثالث المتوسط) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_INTELLECTUAL_MIDDLE: SubjectQuotaItem[] = [
  { id: 'sped_int_mid_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_int_mid_2', name: 'اللغة العربية', periods: 4 },
  { id: 'sped_int_mid_3', name: 'الدراسات الاجتماعية', periods: 1 },
  { id: 'sped_int_mid_4', name: 'الرياضيات', periods: 4 },
  { id: 'sped_int_mid_5', name: 'العلوم', periods: 4 },
  { id: 'sped_int_mid_6', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_int_mid_7', name: 'المهارات الرقمية', periods: 2 },
  { id: 'sped_int_mid_8', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_int_mid_9', name: 'التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_int_mid_10', name: 'المهارات الحياتية والأسرية', periods: 4 },
  { id: 'sped_int_mid_11', name: 'النشاط والتدريب المهني', periods: 5 }
];

// 28. مواد التربية الخاصة - مسار التربية الفكرية - المرحلة التأهيلية / الثانوية (الأول، الثاني، الثالث التأهيلي/الثانوي) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_INTELLECTUAL_SECONDARY_REHAB: SubjectQuotaItem[] = [
  { id: 'sped_int_sec_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_int_sec_2', name: 'اللغة العربية', periods: 4 },
  { id: 'sped_int_sec_3', name: 'الرياضيات', periods: 5 },
  { id: 'sped_int_sec_4', name: 'اللغة الإنجليزية', periods: 2 },
  { id: 'sped_int_sec_5', name: 'المهارات الرقمية', periods: 4 },
  { id: 'sped_int_sec_6', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_int_sec_7', name: 'التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_int_sec_8', name: 'المهارات المهنية', periods: 5 },
  { id: 'sped_int_sec_9', name: 'النشاط والتدريب المهني', periods: 5 }
];

// 29. مواد التربية الخاصة - مسار تعدد الإعاقات - الصفوف الأولية بالمرحلة الابتدائية (الصفوف 1، 2، 3) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_MULTIPLE_PRIMARY_EARLY: SubjectQuotaItem[] = [
  { id: 'sped_mul_pe_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_mul_pe_2', name: 'اللغة العربية', periods: 5 },
  { id: 'sped_mul_pe_3', name: 'الرياضيات', periods: 5 },
  { id: 'sped_mul_pe_4', name: 'العلوم', periods: 2 },
  { id: 'sped_mul_pe_5', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_mul_pe_6', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_mul_pe_7', name: 'التربية البدنية والدفاع عن النفس', periods: 4 },
  { id: 'sped_mul_pe_8', name: 'المهارات الحياتية والأسرية', periods: 4 },
  { id: 'sped_mul_pe_9', name: 'النشاط', periods: 2 }
];

// 30. مواد التربية الخاصة - مسار تعدد الإعاقات - الصفوف العليا بالمرحلة الابتدائية (الصفوف 4، 5، 6) - الفصلين الأول والثاني (المجموع: 30 حصة)
export const SPED_MULTIPLE_PRIMARY_UPPER: SubjectQuotaItem[] = [
  { id: 'sped_mul_pu_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_mul_pu_2', name: 'اللغة العربية', periods: 5 },
  { id: 'sped_mul_pu_3', name: 'الدراسات الاجتماعية', periods: 2 },
  { id: 'sped_mul_pu_4', name: 'الرياضيات', periods: 5 },
  { id: 'sped_mul_pu_5', name: 'العلوم', periods: 2 },
  { id: 'sped_mul_pu_6', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_mul_pu_7', name: 'المهارات الرقمية', periods: 1 },
  { id: 'sped_mul_pu_8', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_mul_pu_9', name: 'التربية البدنية والدفاع عن النفس', periods: 2 },
  { id: 'sped_mul_pu_10', name: 'المهارات الحياتية والأسرية', periods: 3 },
  { id: 'sped_mul_pu_11', name: 'النشاط', periods: 2 }
];

// 31. مواد التربية الخاصة - مسار تعدد الإعاقات - المرحلة المتوسطة (الأول، الثاني، الثالث المتوسط) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_MULTIPLE_MIDDLE: SubjectQuotaItem[] = [
  { id: 'sped_mul_mid_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_mul_mid_2', name: 'اللغة العربية', periods: 4 },
  { id: 'sped_mul_mid_3', name: 'الدراسات الاجتماعية', periods: 1 },
  { id: 'sped_mul_mid_4', name: 'الرياضيات', periods: 4 },
  { id: 'sped_mul_mid_5', name: 'العلوم', periods: 4 },
  { id: 'sped_mul_mid_6', name: 'اللغة الإنجليزية', periods: 1 },
  { id: 'sped_mul_mid_7', name: 'المهارات الرقمية', periods: 2 },
  { id: 'sped_mul_mid_8', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_mul_mid_9', name: 'التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_mul_mid_10', name: 'المهارات الحياتية والأسرية', periods: 4 },
  { id: 'sped_mul_mid_11', name: 'النشاط والتدريب المهني', periods: 5 }
];

// 32. مواد التربية الخاصة - مسار تعدد الإعاقات - المرحلة التأهيلية / الثانوية (الأول، الثاني، الثالث التأهيلي/الثانوي) - الفصلين الأول والثاني (المجموع: 35 حصة)
export const SPED_MULTIPLE_SECONDARY_REHAB: SubjectQuotaItem[] = [
  { id: 'sped_mul_sec_1', name: 'القرآن الكريم والدراسات الإسلامية', periods: 4 },
  { id: 'sped_mul_sec_2', name: 'اللغة العربية', periods: 4 },
  { id: 'sped_mul_sec_3', name: 'الرياضيات', periods: 5 },
  { id: 'sped_mul_sec_4', name: 'اللغة الإنجليزية', periods: 2 },
  { id: 'sped_mul_sec_5', name: 'المهارات الرقمية', periods: 4 },
  { id: 'sped_mul_sec_6', name: 'التربية الفنية', periods: 3 },
  { id: 'sped_mul_sec_7', name: 'التربية البدنية والدفاع عن النفس', periods: 3 },
  { id: 'sped_mul_sec_8', name: 'المهارات المهنية', periods: 5 },
  { id: 'sped_mul_sec_9', name: 'النشاط والتدريب المهني', periods: 5 }
];

// دالة توليد المواد المعتمدة بحسب المرحلة والصف والمسار والفصل وفق طلب المستخدم
export const getDefaultSubjectsForSelection = (
  system: string,
  stage: string,
  grade: string,
  track: string,
  semester: string,
  specialEdTrack?: string
): SubjectQuotaItem[] => {
  // برامج التربية الخاصة
  if (system === 'تربية خاصة' || system.includes('تربية خاصة')) {
    const isMultiple = Boolean(
      specialEdTrack && (
        specialEdTrack.includes('تعدد') || 
        specialEdTrack.includes('إعاق') || 
        specialEdTrack.includes('اعاق')
      )
    );

    // 1. مسار تعدد الإعاقات
    if (isMultiple) {
      // أ. المرحلة الابتدائية
      if (stage === 'ابتدائي') {
        // صفوف أول وثاني وثالث ابتدائي (الصفوف الأولية)
        if (
          grade.includes('الأول') || grade.includes('الثاني') || grade.includes('الثالث') ||
          grade.includes('اول') || grade.includes('ثاني') || grade.includes('ثالث') ||
          grade.includes('1') || grade.includes('2') || grade.includes('3')
        ) {
          return [...SPED_MULTIPLE_PRIMARY_EARLY];
        }
        // صفوف رابع وخامس وسادس ابتدائي (الصفوف العليا)
        return [...SPED_MULTIPLE_PRIMARY_UPPER];
      }

      // ب. المرحلة المتوسطة
      if (stage === 'متوسط') {
        return [...SPED_MULTIPLE_MIDDLE];
      }

      // ج. المرحلة التأهيلية أو الثانوية
      if (stage === 'ثانوي' || stage === 'تأهيلي' || stage.includes('ثانوي') || stage.includes('تأهيل')) {
        return [...SPED_MULTIPLE_SECONDARY_REHAB];
      }

      return [...SPED_MULTIPLE_PRIMARY_EARLY];
    }

    const isIntellectual = Boolean(
      specialEdTrack && (
        specialEdTrack.includes('فكرية') || 
        specialEdTrack.includes('الفكرية') || 
        specialEdTrack.includes('فكريه')
      )
    );

    // 2. مسار التربية الفكرية
    if (isIntellectual) {
      // أ. المرحلة الابتدائية
      if (stage === 'ابتدائي') {
        // صفوف أول وثاني وثالث ابتدائي (الصفوف الأولية)
        if (
          grade.includes('الأول') || grade.includes('الثاني') || grade.includes('الثالث') ||
          grade.includes('اول') || grade.includes('ثاني') || grade.includes('ثالث') ||
          grade.includes('1') || grade.includes('2') || grade.includes('3')
        ) {
          return [...SPED_INTELLECTUAL_PRIMARY_EARLY];
        }
        // صفوف رابع وخامس وسادس ابتدائي (الصفوف العليا)
        return [...SPED_INTELLECTUAL_PRIMARY_UPPER];
      }

      // ب. المرحلة المتوسطة
      if (stage === 'متوسط') {
        return [...SPED_INTELLECTUAL_MIDDLE];
      }

      // ج. المرحلة التأهيلية أو الثانوية
      if (stage === 'ثانوي' || stage === 'تأهيلي' || stage.includes('ثانوي') || stage.includes('تأهيل')) {
        return [...SPED_INTELLECTUAL_SECONDARY_REHAB];
      }

      return [...SPED_INTELLECTUAL_PRIMARY_EARLY];
    }

    const isAutism = 
      !specialEdTrack || 
      specialEdTrack.includes('توحد') || 
      specialEdTrack.includes('طيف') || 
      specialEdTrack.includes('اطراب') || 
      specialEdTrack.includes('اضطراب');

    // 3. مسار اضطراب طيف التوحد
    if (isAutism) {
      // أ. المرحلة الابتدائية
      if (stage === 'ابتدائي') {
        // صفوف أول وثاني وثالث ابتدائي (الصفوف الأولية)
        if (
          grade.includes('الأول') || grade.includes('الثاني') || grade.includes('الثالث') ||
          grade.includes('اول') || grade.includes('ثاني') || grade.includes('ثالث') ||
          grade.includes('1') || grade.includes('2') || grade.includes('3')
        ) {
          return [...SPED_AUTISM_PRIMARY_EARLY];
        }
        // صفوف رابع وخامس وسادس ابتدائي (الصفوف العليا)
        return [...SPED_AUTISM_PRIMARY_UPPER];
      }

      // ب. المرحلة المتوسطة
      if (stage === 'متوسط') {
        return [...SPED_AUTISM_MIDDLE];
      }

      // ج. المرحلة التأهيلية أو الثانوية
      if (stage === 'ثانوي' || stage === 'تأهيلي' || stage.includes('ثانوي') || stage.includes('تأهيل')) {
        return [...SPED_AUTISM_SECONDARY_REHAB];
      }

      return [...SPED_AUTISM_PRIMARY_EARLY];
    }

    return [];
  }

  // 0. مرحلة التمهيدي (KG1 - KG2 - KG3)
  if (stage === 'تمهيدي' || stage.includes('تمهيدي')) {
    return [...KG_SUBJECTS];
  }

  // 1. المرحلة الابتدائية
  if (stage === 'ابتدائي') {
    // صفوف أول وثاني وثالث ابتدائي
    if (
      grade.includes('الأول') || grade.includes('الثاني') || grade.includes('الثالث') ||
      grade.includes('اول') || grade.includes('ثاني') || grade.includes('ثالث')
    ) {
      return [...PRIMARY_EARLY_SUBJECTS];
    }
    // باقي صفوف الابتدائي (الرابع والخامس والسادس)
    return [...PRIMARY_UPPER_SUBJECTS];
  }

  // 2. المرحلة المتوسطة
  if (stage === 'متوسط') {
    return [...MIDDLE_SCHOOL_SUBJECTS];
  }

  // 3. المرحلة الثانوية
  if (stage === 'ثانوي') {
    // الأول الثانوي
    if (grade.includes('الأول') || grade.includes('أول') || grade.includes('اول')) {
      return [...SECONDARY_FIRST_GRADE_SUBJECTS];
    }

    const isCsEngTrack = Boolean(
      track && (
        track === 'مسار علوم الحاسب والهندسة' ||
        track.includes('علوم الحاسب') ||
        track.includes('الحاسب') ||
        track === 'مسار هندسة'
      )
    );

    const isHealthTrack = Boolean(
      track && (
        track === 'مسار الصحة والحياة' ||
        track.includes('الصحة والحياة') ||
        track.includes('الصحة') ||
        track.includes('صحة وحياة') ||
        track.includes('صحة')
      )
    );

    const isBusinessTrack = Boolean(
      track && (
        track === 'مسار إدارة الأعمال' ||
        track.includes('إدارة الأعمال') ||
        track.includes('ادارة الاعمال') ||
        track.includes('إدارة أعمال') ||
        track.includes('إدارة') ||
        track.includes('ادارة') ||
        track.includes('الأعمال')
      )
    );

    // الثاني الثانوي
    if (grade.includes('الثاني') || grade.includes('ثاني')) {
      // مسار علوم الحاسب والهندسة
      if (isCsEngTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_2ND_CS_ENG_SEM2];
        }
        return [...SECONDARY_2ND_CS_ENG_SEM1];
      }

      // مسار الصحة والحياة
      if (isHealthTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_2ND_HEALTH_SEM2];
        }
        return [...SECONDARY_2ND_HEALTH_SEM1];
      }

      // مسار إدارة الأعمال
      if (isBusinessTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_2ND_BUSINESS_SEM2];
        }
        return [...SECONDARY_2ND_BUSINESS_SEM1];
      }

      // المسار العام
      if (!track || track === 'مسار عام' || track.includes('عام')) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_2ND_GENERAL_SEM2];
        }
        return [...SECONDARY_2ND_GENERAL_SEM1];
      }
    }

    // الثالث الثانوي
    if (grade.includes('الثالث') || grade.includes('ثالث')) {
      // مسار علوم الحاسب والهندسة
      if (isCsEngTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_3RD_CS_ENG_SEM2];
        }
        return [...SECONDARY_3RD_CS_ENG_SEM1];
      }

      // مسار الصحة والحياة
      if (isHealthTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_3RD_HEALTH_SEM2];
        }
        return [...SECONDARY_3RD_HEALTH_SEM1];
      }

      // مسار إدارة الأعمال
      if (isBusinessTrack) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_3RD_BUSINESS_SEM2];
        }
        return [...SECONDARY_3RD_BUSINESS_SEM1];
      }

      // المسار العام
      if (!track || track === 'مسار عام' || track.includes('عام')) {
        if (semester === 'الفصل الدراسي الثاني' || semester.includes('الثاني')) {
          return [...SECONDARY_3RD_GENERAL_SEM2];
        }
        return [...SECONDARY_3RD_GENERAL_SEM1];
      }
    }
  }

  return [];
};

export const AssignmentsScreen: React.FC<AssignmentsScreenProps> = ({
  onBack,
  academicYear,
  complexName,
  isAdmin = false
}) => {
  // منع تمرير الشاشة الرئيسية في الخلفية عند فتح هذه النافذة المنبثقة
  useBodyScrollLock(true);

  // المراحل الرئيسية العلوية (Wizard Steps)
  const [currentStep, setCurrentStep] = useState<number>(1);

  // التبويب النشط تحت الخطوة 1 (الإعدادات العامة)
  const [activeSubTab, setActiveSubTab] = useState<string>('نصاب الحصص للمواد');
  const [showPlanMismatchModal, setShowPlanMismatchModal] = useState<boolean>(false);

  // ==========================================
  // حالات شاشة نصاب الحصص للمواد (وفق طلب المستخدم مع دعم كامل لصلاحيات الأدمن)
  // ==========================================
  // 1. خيارات المسار
  const [studySystemOptions, setStudySystemOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_tracks_v2', STUDY_SYSTEM_OPTIONS)
  );
  const [studySystem, setStudySystem] = useState<string>(() => 
    studySystemOptions[0] || 'مسار أهلي'
  );

  // 1.5 خيارات نوع الإعاقة (اضطراب طيف التوحد، التربية الفكرية، تعدد الإعاقات)
  const [specialEdTrackOptions, setSpecialEdTrackOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_special_ed_tracks_v1', DEFAULT_SPECIAL_ED_TRACKS)
  );
  const [specialEdTrack, setSpecialEdTrack] = useState<string>(() => 
    specialEdTrackOptions[0] || 'اضطراب طيف التوحد'
  );

  // 2. خيارات المراحل (تمهيدي، ابتدائي، متوسط، ثانوي)
  const [stageOptions, setStageOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_assignment_stages_v2', STAGE_OPTIONS)
  );
  const [selectedStage, setSelectedStage] = useState<string>(() => 
    stageOptions.includes('ابتدائي') ? 'ابتدائي' : (stageOptions[0] || 'ابتدائي')
  );

  // 3. خريطة الصفوف لكل مرحلة (قابلة للإضافة والتعديل والحذف للأدمن)
  const [stageGradesMap, setStageGradesMap] = useState<Record<string, string[]>>(() => {
    try {
      const raw = localStorage.getItem('custom_stage_grades_map_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return { ...STAGE_GRADES_MAP, ...parsed };
      }
    } catch {}
    return STAGE_GRADES_MAP;
  });

  // الصفوف المتاحة للمرحلة الحالية
  const currentAvailableGrades = stageGradesMap[selectedStage] || STAGE_GRADES_MAP[selectedStage] || [];

  const [selectedGrade, setSelectedGrade] = useState<string>(() => {
    const list = stageGradesMap[selectedStage] || STAGE_GRADES_MAP[selectedStage] || [];
    return list[0] || 'الأول الابتدائي';
  });

  // 4. خيارات المسار الثانوي
  const [secondaryTrackOptions, setSecondaryTrackOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_secondary_tracks_v1', SECONDARY_TRACK_OPTIONS)
  );
  const [secondaryTrack, setSecondaryTrack] = useState<string>(() => 
    secondaryTrackOptions[0] || 'مسار عام'
  );

  // 5. خيارات الفصل الدراسي
  const [semesterOptions, setSemesterOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_semesters_v1', SEMESTER_OPTIONS)
  );
  const [selectedSemester, setSelectedSemester] = useState<string>(() => 
    semesterOptions[0] || 'الفصل الدراسي الأول'
  );

  // 6. القسم وسجل بطاقة إحصاء الفصول والطلاب لبناء خيارات الفصل (الشعبة) تلقائياً في العلاقات التدريسية
  const [selectedRelationSection, setSelectedRelationSection] = useState<string>('بنين');
  const [classStatsRecords, setClassStatsRecords] = useState<ClassStatsRecord[]>([]);
  const [selectedClassroom, setSelectedClassroom] = useState<string>('');

  // جلب بيانات إحصاء الفصول والطلاب للعام الدراسي والمجمع المحددين
  useEffect(() => {
    let cancelled = false;
    getAllClassStatsForYear(complexName, academicYear)
      .then((records) => {
        if (!cancelled) {
          setClassStatsRecords(records);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setClassStatsRecords([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [complexName, academicYear, currentStep]);

  const normalizeArText = (val?: string): string =>
    (val || '')
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');

  const normalizeTrackText = (val?: string): string =>
    normalizeArText(val).replace(/^مسار\s+/, '');

  const normalizeBaseStageText = (val?: string): string => {
    const clean = normalizeArText(val);
    if (clean.includes('تمهيدي') || clean.includes('روض') || clean.includes('kg')) return 'تمهيدي';
    if (clean.includes('ابتدائي')) return 'ابتدائي';
    if (clean.includes('متوسط')) return 'متوسط';
    if (clean.includes('ثانوي')) return 'ثانوي';
    return clean;
  };

  const normalizeGradeText = (val?: string): string =>
    normalizeArText(val)
      .split(' ')
      .filter(Boolean)
      .map((w) => w.replace(/^ال/, ''))
      .join(' ');

  const matchesClassStatsSection = (record: ClassStatsRecord, targetSection: string): boolean => {
    const tSec = normalizeArText(targetSection);
    const rSec = normalizeArText(record.section);
    const rStg = normalizeArText(record.stage);
    const rType = normalizeArText(record.studentType);

    if (tSec === 'بنين') {
      if (rStg.includes('بنات') || (rSec === 'بنات' && rType !== 'بنين')) return false;
      return rSec === 'بنين' || rType === 'بنين' || rStg.includes('بنين');
    }
    if (tSec === 'بنات') {
      if (rStg.includes('بنين') || (rSec === 'بنين' && rType !== 'بنات')) return false;
      return rSec === 'بنات' || rType === 'بنات' || rStg.includes('بنات');
    }
    return rSec === tSec || rSec.includes(tSec);
  };

  // حساب خيارات الفصول (فصل 1، فصل 2، ...) مباشرة من مدخلات بطاقة إحصاء الفصول والطلاب
  const getClassroomOptionsForSelection = (
    sec = selectedRelationSection,
    sys = studySystem,
    stg = selectedStage,
    grd = selectedGrade,
    secTrk = secondaryTrack
  ): string[] => {
    const targetTrack = normalizeTrackText(sys);
    const targetStage = normalizeBaseStageText(stg);
    const targetGrade = normalizeGradeText(grd);

    const trackStageGradeMatches = classStatsRecords.filter(
      (r) =>
        normalizeTrackText(r.track) === targetTrack &&
        normalizeBaseStageText(r.stage) === targetStage &&
        normalizeGradeText(r.grade) === targetGrade
    );

    if (trackStageGradeMatches.length === 0) return [];

    let matched = trackStageGradeMatches.filter((r) => matchesClassStatsSection(r, sec));

    // في التمهيدي تجمع بطاقة إحصاء الفصول البنين والبنات في سجل واحد للصف
    if (matched.length === 0 && targetStage === 'تمهيدي') {
      matched = trackStageGradeMatches;
    }

    if (matched.length === 0) return [];

    const isSecSpecialized =
      targetStage === 'ثانوي' &&
      (targetGrade.includes('ثاني') || targetGrade.includes('ثالث'));
    if (isSecSpecialized && secTrk) {
      const targetSecTrk = normalizeTrackText(secTrk);
      const exactSecTrack = matched.filter((r) => normalizeTrackText(r.secondaryTrack) === targetSecTrk);
      if (exactSecTrack.length > 0) {
        matched = exactSecTrack;
      }
    }

    const totalClasses = matched.reduce((sum, r) => sum + Math.max(0, Number(r.classCount) || 0), 0);
    if (totalClasses <= 0) return [];

    return Array.from({ length: totalClasses }, (_, idx) => `فصل ${idx + 1}`);
  };

  const dynamicClassroomOptions = useMemo(
    () =>
      getClassroomOptionsForSelection(
        selectedRelationSection,
        studySystem,
        selectedStage,
        selectedGrade,
        secondaryTrack
      ),
    [classStatsRecords, selectedRelationSection, studySystem, selectedStage, selectedGrade, secondaryTrack]
  );

  // مزامنة الفصل المختار تلقائياً مع الفصول المسجلة في بطاقة إحصاء الفصول والطلاب
  useEffect(() => {
    if (dynamicClassroomOptions.length === 0) {
      if (selectedClassroom !== '') {
        setSelectedClassroom('');
      }
    } else if (!dynamicClassroomOptions.includes(selectedClassroom)) {
      setSelectedClassroom(dynamicClassroomOptions[0]);
    }
  }, [dynamicClassroomOptions, selectedClassroom]);

  // مزامنة الخيارات مع فايربيس في الخلفية لضمان تطابق الأجهزة
  useEffect(() => {
    fetchCustomOptionsFromFirestore('custom_tracks_v2', STUDY_SYSTEM_OPTIONS).then(setStudySystemOptions);
    fetchCustomOptionsFromFirestore('custom_special_ed_tracks_v1', DEFAULT_SPECIAL_ED_TRACKS).then(setSpecialEdTrackOptions);
    fetchCustomOptionsFromFirestore('custom_assignment_stages_v2', STAGE_OPTIONS).then(setStageOptions);
    fetchCustomOptionsFromFirestore('custom_secondary_tracks_v1', SECONDARY_TRACK_OPTIONS).then(setSecondaryTrackOptions);
    fetchCustomOptionsFromFirestore('custom_semesters_v1', SEMESTER_OPTIONS).then(setSemesterOptions);
    fetchCustomOptionsFromFirestore('custom_sections_v2', DEFAULT_UNIFIED_SECTIONS).then(setSectionOptions);
    
    try {
      const raw = localStorage.getItem('custom_stage_grades_map_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setStageGradesMap(prev => ({ ...prev, ...parsed }));
        }
      }
    } catch {}
  }, []);

  // هل يظهر حقل نوع الإعاقة؟ (عند اختيار تربية خاصة في المسار)
  const isSpecialEdTrackVisible = 
    studySystem === 'تربية خاصة' || 
    studySystem.includes('تربية خاصة');

  // هل يظهر حقل المسار التخصصي؟
  const isSecondaryTrackVisible = 
    !isSpecialEdTrackVisible &&
    selectedStage === 'ثانوي' && 
    (selectedGrade.includes('الثاني') || selectedGrade.includes('الثالث') || selectedGrade.includes('ثاني ثانوي') || selectedGrade.includes('ثالث ثانوي'));

  // قائمة المواد المعروضة للاختيار الحالي يتم تهيئتها بالمواد المعتمدة
  const [subjectsList, setSubjectsList] = useState<SubjectQuotaItem[]>(() => 
    getDefaultSubjectsForSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, specialEdTrack)
  );
  
  // حالة تعديل مادة
  const [editingSubject, setEditingSubject] = useState<SubjectQuotaItem | null>(null);
  const [showAddSubjectModal, setShowAddSubjectModal] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectPeriods, setNewSubjectPeriods] = useState<number>(3);

  // حالة نافذة إدارة الخيارات للأدمن
  type AssignmentOptionField = 'studySystem' | 'specialEdTrack' | 'stage' | 'grade' | 'secondaryTrack' | 'semester' | 'dailySection' | 'relationSection' | 'classroom';

  const [optionManager, setOptionManager] = useState<{
    isOpen: boolean;
    fieldKey: AssignmentOptionField | '';
    title: string;
    options: string[];
    accentColor: 'blue' | 'indigo' | 'emerald' | 'teal' | 'violet' | 'amber';
  }>({
    isOpen: false,
    fieldKey: '',
    title: '',
    options: [],
    accentColor: 'blue'
  });

  const openOptionManager = (
    fieldKey: AssignmentOptionField,
    title: string,
    options: string[],
    accentColor: 'blue' | 'indigo' | 'emerald' | 'teal' | 'violet' | 'amber' = 'blue'
  ) => {
    setOptionManager({
      isOpen: true,
      fieldKey,
      title,
      options,
      accentColor
    });
  };

  const handleAddOption = (newOpt: string) => {
    const key = optionManager.fieldKey;
    if (!key) return;

    if (key === 'studySystem') {
      const updated = [...studySystemOptions, newOpt];
      setStudySystemOptions(updated);
      saveCustomOptions('custom_tracks_v2', updated);
      setStudySystem(newOpt);
      loadSubjectsForCurrentSelection(newOpt, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
    } else if (key === 'specialEdTrack') {
      const updated = [...specialEdTrackOptions, newOpt];
      setSpecialEdTrackOptions(updated);
      saveCustomOptions('custom_special_ed_tracks_v1', updated);
      setSpecialEdTrack(newOpt);
      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, newOpt);
    } else if (key === 'stage') {
      const updated = [...stageOptions, newOpt];
      setStageOptions(updated);
      saveCustomOptions('custom_assignment_stages_v2', updated);
      if (!stageGradesMap[newOpt]) {
        const updatedMap = { ...stageGradesMap, [newOpt]: [`الأول ${newOpt}`] };
        setStageGradesMap(updatedMap);
        try {
          localStorage.setItem('custom_stage_grades_map_v2', JSON.stringify(updatedMap));
        } catch {}
      }
      setSelectedStage(newOpt);
      const firstGrd = (stageGradesMap[newOpt] || [`الأول ${newOpt}`])[0];
      setSelectedGrade(firstGrd);
      loadSubjectsForCurrentSelection(studySystem, newOpt, firstGrd, secondaryTrack, selectedSemester, true, specialEdTrack);
    } else if (key === 'grade') {
      const currentGrades = stageGradesMap[selectedStage] || STAGE_GRADES_MAP[selectedStage] || [];
      const updatedGrades = [...currentGrades, newOpt];
      const updatedMap = { ...stageGradesMap, [selectedStage]: updatedGrades };
      setStageGradesMap(updatedMap);
      try {
        localStorage.setItem('custom_stage_grades_map_v2', JSON.stringify(updatedMap));
      } catch {}
      setSelectedGrade(newOpt);
      loadSubjectsForCurrentSelection(studySystem, selectedStage, newOpt, secondaryTrack, selectedSemester, true, specialEdTrack);
    } else if (key === 'secondaryTrack') {
      const updated = [...secondaryTrackOptions, newOpt];
      setSecondaryTrackOptions(updated);
      saveCustomOptions('custom_secondary_tracks_v1', updated);
      setSecondaryTrack(newOpt);
      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, newOpt, selectedSemester, true, specialEdTrack);
    } else if (key === 'semester') {
      const updated = [...semesterOptions, newOpt];
      setSemesterOptions(updated);
      saveCustomOptions('custom_semesters_v1', updated);
      setSelectedSemester(newOpt);
      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, newOpt, true, specialEdTrack);
    } else if (key === 'dailySection') {
      const updated = [...sectionOptions, newOpt];
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      setSelectedDailySection(newOpt);
      loadDailyRowsForSelection(newOpt, selectedStage, selectedGrade, true);
    } else if (key === 'relationSection') {
      const updated = [...sectionOptions, newOpt];
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      setSelectedRelationSection(newOpt);
      if (currentStep === 2) {
        const nextCls = getClassroomOptionsForSelection(newOpt, studySystem, selectedStage, selectedGrade, secondaryTrack)[0] || '';
        setSelectedClassroom(nextCls);
        loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, true, newOpt, specialEdTrack, nextCls);
      }
    }

    setOptionManager(prev => ({
      ...prev,
      options: [...prev.options, newOpt]
    }));
  };

  const handleDeleteOption = (optToDelete: string) => {
    const key = optionManager.fieldKey;
    if (!key) return;

    if (key === 'studySystem') {
      const updated = studySystemOptions.filter(o => o !== optToDelete);
      setStudySystemOptions(updated);
      saveCustomOptions('custom_tracks_v2', updated);
      if (studySystem === optToDelete && updated.length > 0) {
        setStudySystem(updated[0]);
        loadSubjectsForCurrentSelection(updated[0], selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'specialEdTrack') {
      const updated = specialEdTrackOptions.filter(o => o !== optToDelete);
      setSpecialEdTrackOptions(updated);
      saveCustomOptions('custom_special_ed_tracks_v1', updated);
      if (specialEdTrack === optToDelete && updated.length > 0) {
        setSpecialEdTrack(updated[0]);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, updated[0]);
      }
    } else if (key === 'stage') {
      const updated = stageOptions.filter(o => o !== optToDelete);
      setStageOptions(updated);
      saveCustomOptions('custom_assignment_stages_v2', updated);
      if (selectedStage === optToDelete && updated.length > 0) {
        handleStageChange(updated[0]);
      }
    } else if (key === 'grade') {
      const currentGrades = stageGradesMap[selectedStage] || STAGE_GRADES_MAP[selectedStage] || [];
      const updatedGrades = currentGrades.filter(o => o !== optToDelete);
      const updatedMap = { ...stageGradesMap, [selectedStage]: updatedGrades };
      setStageGradesMap(updatedMap);
      try {
        localStorage.setItem('custom_stage_grades_map_v2', JSON.stringify(updatedMap));
      } catch {}
      if (selectedGrade === optToDelete && updatedGrades.length > 0) {
        setSelectedGrade(updatedGrades[0]);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, updatedGrades[0], secondaryTrack, selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'secondaryTrack') {
      const updated = secondaryTrackOptions.filter(o => o !== optToDelete);
      setSecondaryTrackOptions(updated);
      saveCustomOptions('custom_secondary_tracks_v1', updated);
      if (secondaryTrack === optToDelete && updated.length > 0) {
        setSecondaryTrack(updated[0]);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, updated[0], selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'semester') {
      const updated = semesterOptions.filter(o => o !== optToDelete);
      setSemesterOptions(updated);
      saveCustomOptions('custom_semesters_v1', updated);
      if (selectedSemester === optToDelete && updated.length > 0) {
        setSelectedSemester(updated[0]);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, updated[0], true, specialEdTrack);
      }
    } else if (key === 'dailySection') {
      const updated = sectionOptions.filter(o => o !== optToDelete);
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      if (selectedDailySection === optToDelete && updated.length > 0) {
        setSelectedDailySection(updated[0]);
        loadDailyRowsForSelection(updated[0], selectedStage, selectedGrade, true);
      }
    } else if (key === 'relationSection') {
      const updated = sectionOptions.filter(o => o !== optToDelete);
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      if (selectedRelationSection === optToDelete && updated.length > 0) {
        setSelectedRelationSection(updated[0]);
        if (currentStep === 2) {
          const nextCls = getClassroomOptionsForSelection(updated[0], studySystem, selectedStage, selectedGrade, secondaryTrack)[0] || '';
          setSelectedClassroom(nextCls);
          loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, true, updated[0], specialEdTrack, nextCls);
        }
      }
    }

    setOptionManager(prev => ({
      ...prev,
      options: prev.options.filter(o => o !== optToDelete)
    }));
  };

  const handleEditOption = (oldOpt: string, newOpt: string) => {
    const key = optionManager.fieldKey;
    if (!key) return;

    if (key === 'studySystem') {
      const updated = studySystemOptions.map(o => o === oldOpt ? newOpt : o);
      setStudySystemOptions(updated);
      saveCustomOptions('custom_tracks_v2', updated);
      if (studySystem === oldOpt) {
        setStudySystem(newOpt);
        loadSubjectsForCurrentSelection(newOpt, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'specialEdTrack') {
      const updated = specialEdTrackOptions.map(o => o === oldOpt ? newOpt : o);
      setSpecialEdTrackOptions(updated);
      saveCustomOptions('custom_special_ed_tracks_v1', updated);
      if (specialEdTrack === oldOpt) {
        setSpecialEdTrack(newOpt);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, newOpt);
      }
    } else if (key === 'stage') {
      const updated = stageOptions.map(o => o === oldOpt ? newOpt : o);
      setStageOptions(updated);
      saveCustomOptions('custom_assignment_stages_v2', updated);
      const gradesForOld = stageGradesMap[oldOpt] || STAGE_GRADES_MAP[oldOpt] || [];
      const updatedMap = { ...stageGradesMap, [newOpt]: gradesForOld };
      delete updatedMap[oldOpt];
      setStageGradesMap(updatedMap);
      try {
        localStorage.setItem('custom_stage_grades_map_v2', JSON.stringify(updatedMap));
      } catch {}
      if (selectedStage === oldOpt) {
        setSelectedStage(newOpt);
      }
    } else if (key === 'grade') {
      const currentGrades = stageGradesMap[selectedStage] || STAGE_GRADES_MAP[selectedStage] || [];
      const updatedGrades = currentGrades.map(o => o === oldOpt ? newOpt : o);
      const updatedMap = { ...stageGradesMap, [selectedStage]: updatedGrades };
      setStageGradesMap(updatedMap);
      try {
        localStorage.setItem('custom_stage_grades_map_v2', JSON.stringify(updatedMap));
      } catch {}
      if (selectedGrade === oldOpt) {
        setSelectedGrade(newOpt);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, newOpt, secondaryTrack, selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'secondaryTrack') {
      const updated = secondaryTrackOptions.map(o => o === oldOpt ? newOpt : o);
      setSecondaryTrackOptions(updated);
      saveCustomOptions('custom_secondary_tracks_v1', updated);
      if (secondaryTrack === oldOpt) {
        setSecondaryTrack(newOpt);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, newOpt, selectedSemester, true, specialEdTrack);
      }
    } else if (key === 'semester') {
      const updated = semesterOptions.map(o => o === oldOpt ? newOpt : o);
      setSemesterOptions(updated);
      saveCustomOptions('custom_semesters_v1', updated);
      if (selectedSemester === oldOpt) {
        setSelectedSemester(newOpt);
        loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, newOpt, true, specialEdTrack);
      }
    } else if (key === 'dailySection') {
      const updated = sectionOptions.map(o => o === oldOpt ? newOpt : o);
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      if (selectedDailySection === oldOpt) {
        setSelectedDailySection(newOpt);
        loadDailyRowsForSelection(newOpt, selectedStage, selectedGrade, true);
      }
    } else if (key === 'relationSection') {
      const updated = sectionOptions.map(o => o === oldOpt ? newOpt : o);
      setSectionOptions(updated);
      saveCustomOptions('custom_sections_v2', updated);
      if (selectedRelationSection === oldOpt) {
        setSelectedRelationSection(newOpt);
        if (currentStep === 2) {
          const nextCls = getClassroomOptionsForSelection(newOpt, studySystem, selectedStage, selectedGrade, secondaryTrack)[0] || '';
          setSelectedClassroom(nextCls);
          loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, true, newOpt, specialEdTrack, nextCls);
        }
      }
    }

    setOptionManager(prev => ({
      ...prev,
      options: prev.options.map(o => o === oldOpt ? newOpt : o)
    }));
  };

  // ==========================================
  // حالات شاشة عدد الحصص اليومية (مرتبطة بالقسم والمرحلة والصف ومعلمي الكادر التعليمي)
  // ==========================================
  const [sectionOptions, setSectionOptions] = useState<string[]>(() => 
    loadCustomOptions('custom_sections_v2', DEFAULT_UNIFIED_SECTIONS)
  );
  const [selectedDailySection, setSelectedDailySection] = useState<string>('بنين');
  const [selectedDailyStage, setSelectedDailyStage] = useState<string>(() =>
    stageOptions.includes('ابتدائي') ? 'ابتدائي' : (stageOptions[0] || 'ابتدائي')
  );
  const [days, setDays] = useState<DayOption[]>(DEFAULT_DAYS);
  const [rows, setRows] = useState<GradePeriodRow[]>([]);
  const [registeredStaff, setRegisteredStaff] = useState<TeacherRecord[]>([]);
  const [selectedStaffTeacherId, setSelectedStaffTeacherId] = useState<string>('');

  // حالات العرض والتنبيهات
  const [isSaving, setIsSaving] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [showRelationErrorsModal, setShowRelationErrorsModal] = useState(false);
  const [showAddTeacherModal, setShowAddTeacherModal] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherSubject, setNewTeacherSubject] = useState('');
  const [newTeacherQuota, setNewTeacherQuota] = useState<number>(24);

  // حالات المعلم المكمل ومعلم العجز
  const [showComplementaryModal, setShowComplementaryModal] = useState(false);
  const [complementaryStage, setComplementaryStage] = useState<string>('');
  const [selectedComplementaryTeacherId, setSelectedComplementaryTeacherId] = useState<string>('');
  const [complementaryQuota, setComplementaryQuota] = useState<number>(24);
  const [showDeficitModal, setShowDeficitModal] = useState(false);

  // مراجع شريط التمرير الدائم المتزامن لجدول العلاقات التدريسية
  const relationsTopScrollRef = useRef<HTMLDivElement>(null);
  const relationsTopScrollSpacerRef = useRef<HTMLDivElement>(null);
  const relationsTableScrollRef = useRef<HTMLDivElement>(null);
  const relationsTableRef = useRef<HTMLTableElement>(null);
  const isSyncingScrollRef = useRef(false);

  // حالات مجموعات المعلمين
  const [groupSection, setGroupSection] = useState<string>('جميع الأقسام');
  const [groupTrack, setGroupTrack] = useState<string>('جميع المسارات');
  const [groupStage, setGroupStage] = useState<string>('ابتدائي');
  const [groupSubject, setGroupSubject] = useState<string>('');

  const groupLocksStorageKey = `teacher_group_locks_${complexName}_${academicYear}`;
  const [teacherGroupLocks, setTeacherGroupLocks] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(groupLocksStorageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // حالات حجز حصص لمادة (حجز حصة لمادة معينة بحيث لا تظهر المادة في هذه الحصة عند التوليد)
  const [subjectBookingSection, setSubjectBookingSection] = useState<string>('بنين');
  const [subjectBookingTrack, setSubjectBookingTrack] = useState<string>('مسار أهلي');
  const [subjectBookingStage, setSubjectBookingStage] = useState<string>('ابتدائي');
  const [subjectBookingGradesList, setSubjectBookingGradesList] = useState<string[]>(() => STAGE_GRADES_MAP['ابتدائي'] || []);
  const [subjectBookingGrade, setSubjectBookingGrade] = useState<string>('الأول الابتدائي');
  const [subjectBookingSubject, setSubjectBookingSubject] = useState<string>('');

  // حالات جدول الحصص (الخطوة 4)
  const [scheduleSection, setScheduleSection] = useState<string>('بنين');
  const [scheduleTrack, setScheduleTrack] = useState<string>('مسار أهلي');
  const [scheduleStage, setScheduleStage] = useState<string>('ابتدائي');
  const [showMasterSchedule, setShowMasterSchedule] = useState<boolean>(false);
  const [step4ActiveCard, setStep4ActiveCard] = useState<'none' | 'master' | 'teacher' | 'classes'>('none');
  const [pendingStep4CardForSecondary, setPendingStep4CardForSecondary] = useState<'master' | 'teacher' | 'classes'>('master');
  const [selectedTeacherForSchedule, setSelectedTeacherForSchedule] = useState<string>('');
  const [showSecondaryTrackChoiceModal, setShowSecondaryTrackChoiceModal] = useState<boolean>(false);
  const [secondarySelectedTracks, setSecondarySelectedTracks] = useState<string[]>(['مسار أهلي', 'مسار نون']);
  const lastGeneratedSignatureRef = useRef<string>('');

  const cloudHydratedKeysRef = useRef<Set<string>>(new Set());
  const cloudDebounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const scheduleCloudBlobSave = (key: string, payload: any) => {
    if (!cloudHydratedKeysRef.current.has(key)) return;
    const prev = cloudDebounceTimersRef.current.get(key);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      saveCloudKeyValue(key, payload);
      cloudDebounceTimersRef.current.delete(key);
    }, 1200);
    cloudDebounceTimersRef.current.set(key, timer);
  };

  useEffect(() => {
    return () => {
      cloudDebounceTimersRef.current.forEach((t) => clearTimeout(t));
      cloudDebounceTimersRef.current.clear();
    };
  }, []);

  const masterScheduleCellsStorageKey = `master_schedule_cells_${complexName}_${academicYear}`;
  const [masterScheduleCells, setMasterScheduleCells] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(masterScheduleCellsStorageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Record<string, string>>(masterScheduleCellsStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(masterScheduleCellsStorageKey);
        if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
          setMasterScheduleCells((prev) => {
            const merged = { ...remote, ...prev };
            try {
              localStorage.setItem(masterScheduleCellsStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(masterScheduleCellsStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [masterScheduleCellsStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(masterScheduleCellsStorageKey, JSON.stringify(masterScheduleCells));
    } catch {}
    scheduleCloudBlobSave(masterScheduleCellsStorageKey, masterScheduleCells);
  }, [masterScheduleCells, masterScheduleCellsStorageKey]);

  const getGradeClassCode = (gradeName: string, classroom: string, trackName?: string): string => {
    const gNorm = normalizeArabic(gradeName);
    let gNum = '1';
    if (gNorm.includes('اول') || gNorm.includes('الأول') || gNorm.includes('1') || gNorm.includes('kg1')) gNum = '1';
    else if (gNorm.includes('ثان') || gNorm.includes('2') || gNorm.includes('kg2')) gNum = '2';
    else if (gNorm.includes('ثالث') || gNorm.includes('3') || gNorm.includes('kg3')) gNum = '3';
    else if (gNorm.includes('رابع') || gNorm.includes('4')) gNum = '4';
    else if (gNorm.includes('خامس') || gNorm.includes('5')) gNum = '5';
    else if (gNorm.includes('سادس') || gNorm.includes('6')) gNum = '6';

    const cNum = (classroom || '').replace(/\D+/g, '') || '1';
    const isNoon = Boolean(trackName && normalizeArabic(trackName).includes('نون'));
    return `${gNum}/${cNum}${isNoon ? 'ن' : ''}`;
  };

  const handleAutoFillMasterSchedule = (customTracks?: string[]) => {
    const nextCells = { ...masterScheduleCells };
    const prefixToClear = `${scheduleSection}_${scheduleStage}_`;
    Object.keys(nextCells).forEach(k => {
      if (k.startsWith(prefixToClear)) {
        delete nextCells[k];
      }
    });

    const daysKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'];
    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;

    const allSlots: Array<{ dayKey: string; periodNum: number }> = [];
    daysKeys.forEach(d => {
      for (let p = 1; p <= maxPeriods; p++) {
        allSlots.push({ dayKey: d, periodNum: p });
      }
    });

    const teacherBusySlots = new Set<string>();
    const classroomBusySlots = new Set<string>();

    const tracksToLoad = scheduleStage === 'ثانوي'
      ? (customTracks && customTracks.length > 0 ? customTracks : (secondarySelectedTracks.length > 0 ? secondarySelectedTracks : [scheduleTrack]))
      : [scheduleTrack];

    const savedRecordsToProcess: Array<{
      track: string;
      stage: string;
      grade: string;
      classroom: string;
      relations: TeacherSubjectRelation[];
    }> = [];

    tracksToLoad.forEach(trk => {
      try {
        const sysSegment = (trk === 'تربية خاصة' || trk.includes('تربية خاصة'))
          ? `${trk}_${specialEdTrack || 'اضطراب_طيف_التوحد'}`
          : trk;
        const mKey = `assignments_relations_master_${complexName}_${academicYear}_${sysSegment}_${scheduleSection}_${selectedSemester}`.replace(/\s+/g, '_');
        const raw = localStorage.getItem(mKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.records)) {
            parsed.records.forEach((rec: any) => {
              const pKey = parseGradeKey(rec.gradeKey || '');
              const stg = rec.stage || pKey.stage;
              const grd = rec.grade || pKey.grade;
              const cls = rec.classroom || pKey.classroom;
              if (stg === scheduleStage && Array.isArray(rec.relations)) {
                savedRecordsToProcess.push({
                  track: trk,
                  stage: stg,
                  grade: grd,
                  classroom: cls,
                  relations: rec.relations
                });
              }
            });
          }
        }
      } catch {}
    });

    savedRecordsToProcess.forEach(rec => {
      const gradeSubjects = getSubjectsForGradeSync(
        rec.track,
        rec.stage,
        rec.grade,
        secondaryTrack,
        selectedSemester,
        specialEdTrack
      );
      const classCode = getGradeClassCode(rec.grade, rec.classroom, rec.track);

      rec.relations.forEach(rel => {
        if (!rel.assignedSubjectIds || rel.assignedSubjectIds.length === 0) return;
        const tName = (rel.teacherName || '').trim();
        if (!tName) return;

        rel.assignedSubjectIds.forEach(idOrName => {
          const matchedSub = gradeSubjects.find(s => s.id === idOrName || s.name === idOrName);
          const subName = matchedSub ? matchedSub.name : idOrName;
          const subPeriods = matchedSub ? (Number(matchedSub.periods) || 1) : 1;

          for (let p = 0; p < subPeriods; p++) {
            const shuffledSlots = [...allSlots].sort(() => Math.random() - 0.5);
            let assignedSlot: { dayKey: string; periodNum: number } | null = null;

            for (const slot of shuffledSlots) {
              const tSlotKey = `${tName}_${slot.dayKey}_${slot.periodNum}`;
              const cSlotKey = `${scheduleSection}_${scheduleStage}_${classCode}_${slot.dayKey}_${slot.periodNum}`;
              const cellKey = `${scheduleSection}_${scheduleStage}_${tName}_${slot.dayKey}_${slot.periodNum}`;

              const isLockedByGroup = Boolean(teacherGroupLocks[`${tName}_${slot.dayKey}_${slot.periodNum}`]);
              const isLockedByTeacher = Boolean(teacherBookingLocks[`${scheduleSection}_${rec.track}_${scheduleStage}_${tName}_${slot.dayKey}_${slot.periodNum}`]);
              const isLockedBySubject = Boolean(subjectBookingLocks[`${scheduleSection}_${rec.track}_${scheduleStage}_${rec.grade}_${subName}_${slot.dayKey}_${slot.periodNum}`]);

              if (
                !isLockedByGroup &&
                !isLockedByTeacher &&
                !isLockedBySubject &&
                !teacherBusySlots.has(tSlotKey) &&
                !classroomBusySlots.has(cSlotKey) &&
                !nextCells[cellKey]
              ) {
                assignedSlot = slot;
                teacherBusySlots.add(tSlotKey);
                classroomBusySlots.add(cSlotKey);
                nextCells[cellKey] = `${subName}\n${classCode}`;
                break;
              }
            }

            if (!assignedSlot) {
              for (const slot of shuffledSlots) {
                const tSlotKey = `${tName}_${slot.dayKey}_${slot.periodNum}`;
                const cSlotKey = `${scheduleSection}_${scheduleStage}_${classCode}_${slot.dayKey}_${slot.periodNum}`;
                const cellKey = `${scheduleSection}_${scheduleStage}_${tName}_${slot.dayKey}_${slot.periodNum}`;
                if (!teacherBusySlots.has(tSlotKey) && !classroomBusySlots.has(cSlotKey) && !nextCells[cellKey]) {
                  assignedSlot = slot;
                  teacherBusySlots.add(tSlotKey);
                  classroomBusySlots.add(cSlotKey);
                  nextCells[cellKey] = `${subName}\n${classCode}`;
                  break;
                }
              }
            }

            if (!assignedSlot) {
              for (const slot of shuffledSlots) {
                const cellKey = `${scheduleSection}_${scheduleStage}_${tName}_${slot.dayKey}_${slot.periodNum}`;
                if (!nextCells[cellKey]) {
                  nextCells[cellKey] = `${subName}\n${classCode}`;
                  break;
                }
              }
            }
          }
        });
      });
    });

    setMasterScheduleCells(nextCells);
    setSuccessToast('تمت تعبئة الجدول العام تلقائياً من العلاقات التدريسية المحفوظة دون تعارضات!');
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const subjectBookingStorageKey = `subject_booking_locks_${complexName}_${academicYear}`;
  const [subjectBookingLocks, setSubjectBookingLocks] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(subjectBookingStorageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Record<string, boolean>>(subjectBookingStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(subjectBookingStorageKey);
        if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
          setSubjectBookingLocks((prev) => {
            const merged = { ...remote, ...prev };
            try {
              localStorage.setItem(subjectBookingStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(subjectBookingStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectBookingStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(subjectBookingStorageKey, JSON.stringify(subjectBookingLocks));
    } catch (e) {
      console.warn('Failed to save subject booking locks:', e);
    }
    scheduleCloudBlobSave(subjectBookingStorageKey, subjectBookingLocks);
  }, [subjectBookingLocks, subjectBookingStorageKey]);

  useEffect(() => {
    const grades = stageGradesMap[subjectBookingStage] || STAGE_GRADES_MAP[subjectBookingStage] || [];
    setSubjectBookingGradesList(grades);
    if (grades.length > 0 && !grades.includes(subjectBookingGrade)) {
      setSubjectBookingGrade(grades[0]);
    }
  }, [subjectBookingStage, stageGradesMap]);

  // حالات حجز حصص لمعلمين
  const [teacherBookingSection, setTeacherBookingSection] = useState<string>('بنين');
  const [teacherBookingTrack, setTeacherBookingTrack] = useState<string>('مسار أهلي');
  const [teacherBookingStage, setTeacherBookingStage] = useState<string>('ابتدائي');
  const [teacherBookingTeacherName, setTeacherBookingTeacherName] = useState<string>('');

  const teacherBookingStorageKey = `teacher_booking_locks_${complexName}_${academicYear}`;
  const [teacherBookingLocks, setTeacherBookingLocks] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(teacherBookingStorageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Record<string, boolean>>(teacherBookingStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(teacherBookingStorageKey);
        if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
          setTeacherBookingLocks((prev) => {
            const merged = { ...remote, ...prev };
            try {
              localStorage.setItem(teacherBookingStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(teacherBookingStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [teacherBookingStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(teacherBookingStorageKey, JSON.stringify(teacherBookingLocks));
    } catch (e) {
      console.warn('Failed to save teacher booking locks:', e);
    }
    scheduleCloudBlobSave(teacherBookingStorageKey, teacherBookingLocks);
  }, [teacherBookingLocks, teacherBookingStorageKey]);

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Record<string, boolean>>(groupLocksStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(groupLocksStorageKey);
        if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
          setTeacherGroupLocks((prev) => {
            const merged = { ...remote, ...prev };
            try {
              localStorage.setItem(groupLocksStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(groupLocksStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [groupLocksStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(groupLocksStorageKey, JSON.stringify(teacherGroupLocks));
    } catch (e) {
      console.warn('Failed to save group locks:', e);
    }
    scheduleCloudBlobSave(groupLocksStorageKey, teacherGroupLocks);
  }, [teacherGroupLocks, groupLocksStorageKey]);

  const toggleGroupLock = (teacherName: string, dayKey: string, periodNum: number) => {
    const key = `${teacherName}_${dayKey}_${periodNum}`;
    setTeacherGroupLocks(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // حالات قسم خطة الوزارة الجديدة (قبل نصاب الحصص)
  const [ministryPlanSection, setMinistryPlanSection] = useState<string>('بنين');
  const [ministryPlanStage, setMinistryPlanStage] = useState<string>('ابتدائي');
  const [ministryPlanGradesList, setMinistryPlanGradesList] = useState<string[]>(() => STAGE_GRADES_MAP['ابتدائي'] || []);
  const [ministryPlanGrade, setMinistryPlanGrade] = useState<string>('الأول الابتدائي');
  const [ministryPlanSubject, setMinistryPlanSubject] = useState<string>('');
  const [ministryPlanManualPeriods, setMinistryPlanManualPeriods] = useState<number>(3);

  const ministryPlanStorageKey = `ministry_plan_custom_${complexName}_${academicYear}`;
  const [ministryPlanRecords, setMinistryPlanRecords] = useState<Array<{
    id: string;
    section: string;
    stage: string;
    grade: string;
    subject: string;
    periods: number;
  }>>(() => {
    try {
      const saved = localStorage.getItem(ministryPlanStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(ministryPlanStorageKey, JSON.stringify(ministryPlanRecords));
    } catch (e) {
      console.warn('Failed to save ministry plan records:', e);
    }
  }, [ministryPlanRecords, ministryPlanStorageKey]);

  // جلب خطة الوزارة المحفوظة من فايربيس عند الفتح إذا لم تكن محفوظة محلياً
  useEffect(() => {
    let cancelled = false;
    const hasLocal = localStorage.getItem(ministryPlanStorageKey) !== null;
    if (!hasLocal) {
      getMinistryPlanFromFirestore(ministryPlanStorageKey)
        .then((remoteRecords) => {
          if (!cancelled && Array.isArray(remoteRecords) && remoteRecords.length > 0) {
            setMinistryPlanRecords(remoteRecords);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [ministryPlanStorageKey]);

  useEffect(() => {
    const grades = stageGradesMap[ministryPlanStage] || STAGE_GRADES_MAP[ministryPlanStage] || [];
    setMinistryPlanGradesList(grades);
    if (grades.length > 0 && !grades.includes(ministryPlanGrade)) {
      setMinistryPlanGrade(grades[0]);
    }
  }, [ministryPlanStage, stageGradesMap]);

  const handleAddMinistryPlanRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ministryPlanSubject) return;
    const parsedPeriods = Number(ministryPlanManualPeriods);
    const safePeriods = Number.isNaN(parsedPeriods) ? 0 : Math.max(0, parsedPeriods);
    const newItem = {
      id: `mp_${Date.now()}`,
      section: ministryPlanSection,
      stage: ministryPlanStage,
      grade: ministryPlanGrade,
      subject: ministryPlanSubject,
      periods: safePeriods
    };
    const nextRecords = [
      newItem,
      ...ministryPlanRecords.filter(
        item => !(item.section === ministryPlanSection && item.stage === ministryPlanStage && item.grade === ministryPlanGrade && item.subject === ministryPlanSubject)
      )
    ];
    setMinistryPlanRecords(nextRecords);
    try {
      localStorage.setItem(ministryPlanStorageKey, JSON.stringify(nextRecords));
      await saveMinistryPlanToFirestore(ministryPlanStorageKey, nextRecords);
    } catch {}
    setSuccessToast(`تم تثبيت خطة الوزارة للمادة (${ministryPlanSubject}: ${safePeriods} حصة) بنجاح!`);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const handleSaveMinistryPlan = async () => {
    setIsSaving(true);
    try {
      localStorage.setItem(ministryPlanStorageKey, JSON.stringify(ministryPlanRecords));
      await saveMinistryPlanToFirestore(ministryPlanStorageKey, ministryPlanRecords);
      setSuccessToast(`تم حفظ خطة الوزارة للصف (${ministryPlanGrade} - ${ministryPlanSection}) بإجمالي ${ministryPlanTableTotal} حصة بنجاح!`);
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (e) {
      console.warn('Error saving ministry plan:', e);
      setSuccessToast(`تم حفظ خطة الوزارة محلياً بإجمالي ${ministryPlanTableTotal} حصة`);
      setTimeout(() => setSuccessToast(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteMinistryPlanRecord = (id: string) => {
    setMinistryPlanRecords(prev => prev.filter(item => item.id !== id));
  };

  // حالات أوقات الفسح (حسب المرحلة وليس الصف، وفي مرحلة الابتدائي: فسحة صفوف أولية وفسحة صفوف عليا)
  const [recessSection, setRecessSection] = useState<string>('بنين');
  const [recessTrack, setRecessTrack] = useState<string>('مسار أهلي');
  const [recessStage, setRecessStage] = useState<string>('ابتدائي');

  useEffect(() => {
    const validStages = filterStagesBySection(stageOptions, recessSection);
    if (validStages.length > 0 && !validStages.includes(recessStage)) {
      setRecessStage(validStages.includes('ابتدائي') ? 'ابتدائي' : validStages[0]);
    }
  }, [recessSection, stageOptions, recessStage]);

  const recessStorageKey = `recess_times_${complexName}_${academicYear}`;
  const DEFAULT_RECESS_TIMES: Record<string, { from: string; to: string; enabled: boolean }> = {
    'فسحة صفوف أولية': { from: '09:30', to: '09:50', enabled: true },
    'فسحة صفوف عليا': { from: '10:15', to: '10:35', enabled: true },
    'فسحة أولى': { from: '09:30', to: '09:50', enabled: true },
    'فسحة ثانية': { from: '11:20', to: '11:40', enabled: true },
    'فسحة ثالثة': { from: '13:00', to: '13:15', enabled: false }
  };

  const [recessTimesData, setRecessTimesData] = useState<Record<string, { from: string; to: string; enabled: boolean }>>(() => {
    try {
      const saved = localStorage.getItem(recessStorageKey);
      return saved ? { ...DEFAULT_RECESS_TIMES, ...JSON.parse(saved) } : DEFAULT_RECESS_TIMES;
    } catch {
      return DEFAULT_RECESS_TIMES;
    }
  });

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Record<string, { from: string; to: string; enabled: boolean }>>(recessStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(recessStorageKey);
        if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
          setRecessTimesData((prev) => {
            const merged = { ...DEFAULT_RECESS_TIMES, ...remote, ...prev };
            try {
              localStorage.setItem(recessStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(recessStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [recessStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(recessStorageKey, JSON.stringify(recessTimesData));
    } catch (e) {
      console.warn('Failed to save recess times:', e);
    }
    scheduleCloudBlobSave(recessStorageKey, recessTimesData);
  }, [recessTimesData, recessStorageKey]);

  const getRecessScopedKey = (recessName: string) =>
    `${recessSection}__${recessTrack}__${recessStage}__${recessName}`;

  const getRecessEntry = (recessName: string) => {
    const scopedKey = getRecessScopedKey(recessName);
    return (
      recessTimesData[scopedKey] ||
      recessTimesData[recessName] ||
      DEFAULT_RECESS_TIMES[recessName] || { from: '09:30', to: '09:50', enabled: true }
    );
  };

  const toggleRecessEnabled = (recessName: string) => {
    const scopedKey = getRecessScopedKey(recessName);
    const current = getRecessEntry(recessName);
    setRecessTimesData(prev => ({
      ...prev,
      [scopedKey]: {
        ...current,
        enabled: !(current.enabled ?? true)
      }
    }));
  };

  const updateRecessTime = (recessName: string, field: 'from' | 'to', value: string) => {
    const scopedKey = getRecessScopedKey(recessName);
    const current = getRecessEntry(recessName);
    setRecessTimesData(prev => ({
      ...prev,
      [scopedKey]: {
        ...current,
        [field]: value
      }
    }));
  };

  // حالات معلم عجز
  const [deficitSection, setDeficitSection] = useState<string>('بنين');
  const [deficitTrack, setDeficitTrack] = useState<string>('مسار أهلي');
  const [deficitStage, setDeficitStage] = useState<string>('ابتدائي');
  const [deficitGrade, setDeficitGrade] = useState<string>('الأول الابتدائي');
  const [deficitSubject, setDeficitSubject] = useState<string>('');

  const [deficitOptionType, setDeficitOptionType] = useState<string>('س'); // س, ص, ع, ل
  const [deficitQuota, setDeficitQuota] = useState<number>(24);
  const [deficitNote, setDeficitNote] = useState<string>('');

  const deficitStorageKey = `teacher_deficit_${complexName}_${academicYear}`;
  const [deficitRecords, setDeficitRecords] = useState<Array<{
    id: string;
    section: string;
    track: string;
    stage: string;
    grade: string;
    subject: string;
    type: string;
    quota?: number;
    note: string;
  }>>(() => {
    try {
      const saved = localStorage.getItem(deficitStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let cancelled = false;
    loadCloudKeyValue<Array<any>>(deficitStorageKey)
      .then((remote) => {
        if (cancelled) return;
        cloudHydratedKeysRef.current.add(deficitStorageKey);
        if (Array.isArray(remote) && remote.length > 0) {
          setDeficitRecords((prev) => {
            const map = new Map<string, any>();
            remote.forEach((r) => r && r.id && map.set(r.id, r));
            prev.forEach((r) => r && r.id && map.set(r.id, r));
            const merged = Array.from(map.values());
            try {
              localStorage.setItem(deficitStorageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {
        cloudHydratedKeysRef.current.add(deficitStorageKey);
      });
    return () => {
      cancelled = true;
    };
  }, [deficitStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(deficitStorageKey, JSON.stringify(deficitRecords));
    } catch (e) {
      console.warn('Failed to save deficit records:', e);
    }
    scheduleCloudBlobSave(deficitStorageKey, deficitRecords);
  }, [deficitRecords, deficitStorageKey]);

  const deficitSubjectOptions = useMemo(() => {
    if (deficitTrack === studySystem && deficitStage === selectedStage && deficitGrade === selectedGrade && subjectsList.length > 0) {
      return subjectsList.map(s => s.name);
    }
    const defs = getDefaultSubjectsForSelection(deficitTrack, deficitStage, deficitGrade, secondaryTrack, selectedSemester, specialEdTrack);
    if (defs.length > 0) return defs.map(s => s.name);
    return subjectsList.map(s => s.name);
  }, [deficitTrack, deficitStage, deficitGrade, studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, specialEdTrack, subjectsList]);

  useEffect(() => {
    if (deficitSubjectOptions.length > 0 && (!deficitSubject || !deficitSubjectOptions.includes(deficitSubject))) {
      setDeficitSubject(deficitSubjectOptions[0]);
    }
  }, [deficitSubjectOptions, deficitSubject]);

  const handleAddDeficitRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deficitSubject) return;
    const quotaVal = Math.min(35, Math.max(1, deficitQuota || 24));
    const recordId = `def_${Date.now()}`;
    const targetStage = deficitStage === 'جميع المراحل' ? (selectedStage !== 'جميع المراحل' ? selectedStage : 'ابتدائي') : deficitStage;
    const targetGrade = deficitGrade || (stageGradesMap[targetStage] || STAGE_GRADES_MAP[targetStage] || [])[0] || selectedGrade;
    const isSameSectionAndTrack = deficitSection === selectedRelationSection && deficitTrack === studySystem;
    const targetClassroom =
      isSameSectionAndTrack && targetStage === selectedStage && targetGrade === selectedGrade
        ? (selectedClassroom || defaultClassroomLabel)
        : (getClassroomOptionsForSelection(deficitSection, deficitTrack, targetStage, targetGrade, secondaryTrack)[0] || defaultClassroomLabel);
    const targetGradeKey = makeGradeKey(targetStage, targetGrade, targetClassroom);
    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);

    const existingNames = new Set<string>();
    const collectExistingNames = (mapObj: Record<string, TeacherSubjectRelation[]>) => {
      Object.entries(mapObj).forEach(([gKey, list]) => {
        const parsed = parseGradeKey(gKey);
        if (parsed.stage === targetStage && Array.isArray(list)) {
          list.forEach(item => existingNames.add((item.teacherName || '').trim()));
        }
      });
    };

    if (isSameSectionAndTrack) {
      collectExistingNames({ ...allGradeRelations, [currentGradeKey]: teacherRelations });
    } else {
      try {
        const targetMasterKey = getMasterRelationsStorageKey(deficitTrack, selectedSemester, deficitSection, specialEdTrack);
        const savedTarget = localStorage.getItem(targetMasterKey);
        if (savedTarget) {
          const parsedTarget = JSON.parse(savedTarget);
          if (parsedTarget && Array.isArray(parsedTarget.records)) {
            parsedTarget.records.forEach((rec: any) => {
              if (rec && rec.stage === targetStage && Array.isArray(rec.relations)) {
                rec.relations.forEach((item: TeacherSubjectRelation) => existingNames.add((item.teacherName || '').trim()));
              }
            });
          }
        }
      } catch {}
    }

    const baseName = `معلم عجز (${deficitOptionType})`;
    let finalTeacherName = baseName;
    if (existingNames.has(finalTeacherName)) {
      let counter = 2;
      while (existingNames.has(`${baseName} - ${counter}`)) {
        counter += 1;
      }
      finalTeacherName = `${baseName} - ${counter}`;
    }

    const newItem = {
      id: recordId,
      section: deficitSection,
      track: deficitTrack,
      stage: targetStage,
      grade: targetGrade,
      subject: deficitSubject,
      type: deficitOptionType,
      quota: quotaVal,
      note: deficitNote
    };
    setDeficitRecords(prev => [newItem, ...prev]);

    const newDeficitRelation: TeacherSubjectRelation = {
      id: `def_rel_${recordId}`,
      teacherId: recordId,
      teacherName: finalTeacherName,
      subjectSpecialization: deficitSubject || 'مادة عامة',
      stage: targetStage,
      grade: targetGrade,
      targetQuota: quotaVal,
      assignedSubjectIds: [],
      isComplementary: false,
      isDeficit: true,
      deficitType: deficitOptionType,
      deficitNote: deficitNote.trim() || undefined,
      deficitRecordId: recordId
    };

    if (isSameSectionAndTrack) {
      const nextQuotas = { ...teacherQuotasMap, [finalTeacherName]: quotaVal };
      const nextAllMap: Record<string, TeacherSubjectRelation[]> = {
        ...allGradeRelations,
        [currentGradeKey]: teacherRelations
      };

      const targetExisting = nextAllMap[targetGradeKey] || [];
      if (!targetExisting.some(r => r.teacherName.trim() === finalTeacherName)) {
        nextAllMap[targetGradeKey] = [...targetExisting, newDeficitRelation];
      }

      if (targetStage === selectedStage && currentGradeKey !== targetGradeKey) {
        const curList = nextAllMap[currentGradeKey] || [];
        if (!curList.some(r => r.teacherName.trim() === finalTeacherName)) {
          nextAllMap[currentGradeKey] = [
            ...curList,
            {
              ...newDeficitRelation,
              id: `def_rel_${recordId}_${selectedGrade}_${selectedClassroom || defaultClassroomLabel}`,
              grade: selectedGrade,
              assignedSubjectIds: []
            }
          ];
        }
      }

      setTeacherQuotasMap(nextQuotas);
      setAllGradeRelations(nextAllMap);
      if (targetStage === selectedStage) {
        setTeacherRelations(nextAllMap[currentGradeKey] || []);
      }
      persistMasterToLocalStorage(
        nextAllMap,
        nextQuotas,
        studySystem,
        selectedSemester,
        targetStage === selectedStage ? currentGradeKey : targetGradeKey,
        selectedRelationSection,
        specialEdTrack
      );
    } else {
      try {
        const targetMasterKey = getMasterRelationsStorageKey(deficitTrack, selectedSemester, deficitSection, specialEdTrack);
        const savedTarget = localStorage.getItem(targetMasterKey);
        const parsedTarget = savedTarget ? JSON.parse(savedTarget) : { records: [], quotas: {} };
        const recordsList: Array<{ gradeKey: string; stage: string; grade: string; classroom: string; relations: TeacherSubjectRelation[] }> =
          Array.isArray(parsedTarget.records) ? parsedTarget.records : [];
        const quotasObj: Record<string, number> =
          parsedTarget.quotas && typeof parsedTarget.quotas === 'object' ? { ...parsedTarget.quotas } : {};
        quotasObj[finalTeacherName] = quotaVal;

        const existingRecIndex = recordsList.findIndex(r => r.gradeKey === targetGradeKey);
        if (existingRecIndex >= 0) {
          const rec = recordsList[existingRecIndex];
          const rels = Array.isArray(rec.relations) ? rec.relations : [];
          if (!rels.some(r => r.teacherName.trim() === finalTeacherName)) {
            recordsList[existingRecIndex] = { ...rec, relations: [...rels, newDeficitRelation] };
          }
        } else {
          recordsList.push({
            gradeKey: targetGradeKey,
            stage: targetStage,
            grade: targetGrade,
            classroom: targetClassroom,
            relations: [newDeficitRelation]
          });
        }
        localStorage.setItem(targetMasterKey, JSON.stringify({ records: recordsList, quotas: quotasObj }));
      } catch (err) {
        console.warn('Failed to persist deficit relation to target master storage:', err);
      }
    }

    setDeficitNote('');
    setDeficitQuota(24);
    setShowDeficitModal(false);
    setSuccessToast(`تمت إضافة ${finalTeacherName} (${deficitSubject}) بنجاح! يمكنك الآن تحديد المواد له من جدول العلاقات التدريسية.`);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const handleDeleteDeficitRecord = (id: string) => {
    const targetRec = deficitRecords.find(item => item.id === id);
    setDeficitRecords(prev => prev.filter(item => item.id !== id));

    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const mergedSource: Record<string, TeacherSubjectRelation[]> = {
      ...allGradeRelations,
      [currentGradeKey]: teacherRelations
    };
    let updatedAny = false;
    const nextAllMap: Record<string, TeacherSubjectRelation[]> = {};
    Object.entries(mergedSource).forEach(([gKey, list]) => {
      const filtered = list.filter(r => {
        const matchById = r.deficitRecordId === id || r.id === `def_rel_${id}` || r.teacherId === id;
        const matchByLegacy =
          r.isDeficit &&
          targetRec &&
          r.stage === targetRec.stage &&
          r.deficitType === targetRec.type &&
          r.subjectSpecialization === targetRec.subject;
        if (matchById || matchByLegacy) {
          updatedAny = true;
          return false;
        }
        return true;
      });
      nextAllMap[gKey] = filtered;
    });

    if (updatedAny) {
      setAllGradeRelations(nextAllMap);
      setTeacherRelations(nextAllMap[currentGradeKey] || []);
      persistMasterToLocalStorage(nextAllMap, teacherQuotasMap, studySystem, selectedSemester, currentGradeKey, selectedRelationSection, specialEdTrack);
    }
  };

  // ==========================================
  // حالات الخطوة 2: العلاقات التدريسية (القسم، المسار، المرحلة، الصف، وتحديد المواد للمعلمين)
  // ==========================================
  const [teacherRelations, setTeacherRelations] = useState<TeacherSubjectRelation[]>([]);
  const [allGradeRelations, setAllGradeRelations] = useState<Record<string, TeacherSubjectRelation[]>>({});
  const [teacherQuotasMap, setTeacherQuotasMap] = useState<Record<string, number>>({});
  const loadedMasterKeyRef = useRef<string>('');

  const stripArabicArticle = (text: string): string => {
    return normalizeArabic(text)
      .split(' ')
      .filter(Boolean)
      .map(word => {
        if (word.startsWith('وال') && word.length > 4) return word.slice(3);
        if (word.startsWith('ال') && word.length > 3) return word.slice(2);
        return word;
      })
      .join(' ')
      .trim();
  };

  const subjectMatchesQuery = (teacherSubjectText: string | undefined, selectedSubj: string): boolean => {
    const cleanTarget = stripArabicArticle(selectedSubj);
    if (!cleanTarget) return true;
    const rawTeacher = (teacherSubjectText || '').trim();
    if (!rawTeacher) return false;

    const expandAliases = (txt: string): string[] => {
      if (txt === 'دين' || txt === 'تربيه اسلاميه' || txt === 'اسلاميه') return ['دراسات اسلاميه', 'قران كريم'];
      if (txt === 'اجتماعيات' || txt === 'اجتماعيه') return ['دراسات اجتماعيه'];
      if (txt === 'حاسب' || txt === 'حاسب الي' || txt === 'كمبيوتر') return ['مهارات رقميه', 'تقنيه رقميه'];
      if (txt === 'قران') return ['قران كريم'];
      if (txt === 'عربي') return ['لغه عربيه', 'كفايات لغويه'];
      if (txt === 'انجليزي') return ['لغه انجليزيه'];
      if (txt === 'بدنيه' || txt === 'رياضه' || txt === 'تربيه رياضيه' || txt === 'رياضيه') {
        return ['تربيه بدنيه', 'تربيه صحيه وبدنيه'];
      }
      if (txt === 'فنيه') return ['تربيه فنيه'];
      return [];
    };

    const parts = rawTeacher
      .split(/[/،,\-|]+/)
      .map(p => stripArabicArticle(p))
      .filter(Boolean);
    const fullTeacherClean = stripArabicArticle(rawTeacher);
    if (fullTeacherClean && !parts.includes(fullTeacherClean)) {
      parts.push(fullTeacherClean);
    }

    const expandedParts: string[] = [];
    parts.forEach(p => {
      expandedParts.push(p);
      expandAliases(p).forEach(alias => expandedParts.push(alias));
    });

    return expandedParts.some(part => {
      if (!part || part === 'ماده عامه' || part === 'عامه') return false;
      if (part === cleanTarget) return true;
      if (part.length >= 4 && cleanTarget.includes(part)) return true;
      if (cleanTarget.length >= 4 && part.includes(cleanTarget)) return true;
      return false;
    });
  };

  const isSpecialEdSystem = (sys: string): boolean => {
    const clean = (sys || '').trim();
    return clean === 'تربية خاصة' || clean.includes('تربية خاصة');
  };

  const teacherMatchesTrack = (t: TeacherRecord, sys: string): boolean => {
    if (!sys || normalizeArabic(sys).includes('جميع')) return true;
    const normTrack = normalizeArabic(t.track);
    if (isSpecialEdSystem(sys)) {
      return normTrack.includes('تربيه خاصه');
    }
    return !normTrack.includes('تربيه خاصه');
  };

  const teacherMatchesExactTrack = (t: TeacherRecord, sys: string): boolean => {
    if (!sys || normalizeArabic(sys).includes('جميع')) return true;
    const normTrack = normalizeArabic(t.track);
    const normSys = normalizeArabic(sys);
    if (isSpecialEdSystem(sys)) {
      return normTrack.includes('تربيه خاصه');
    }
    if (normTrack.includes('تربيه خاصه')) return false;
    if (!normTrack) return true;
    const cleanTrack = normTrack.replace(/^مسار\s+/, '').trim();
    const cleanSys = normSys.replace(/^مسار\s+/, '').trim();
    if (!cleanTrack || !cleanSys) return true;
    if (cleanSys.includes('اهلي') && (cleanTrack === 'عام' || cleanTrack.includes('تعليم عام'))) {
      return true;
    }
    return cleanTrack === cleanSys || cleanTrack.includes(cleanSys) || cleanSys.includes(cleanTrack);
  };

  const stageMatchesStaff = (staffStage: string | undefined, targetStage: string, strictWhenEmpty = false): boolean => {
    const normStaff = normalizeArabic(staffStage);
    const normTarget = normalizeArabic(targetStage);
    if (!normStaff) return !strictWhenEmpty;
    if (!normTarget) return true;
    if (normTarget.includes('جميع') || normStaff.includes('جميع')) return true;
    if (normTarget.includes('تمهيدي') || normTarget.includes('رياض') || normTarget.includes('روضه') || normTarget.includes('kg')) {
      return (
        normStaff.includes('تمهيدي') ||
        normStaff.includes('رياض') ||
        normStaff.includes('روضه') ||
        normStaff.includes('kg') ||
        normStaff.includes('طفوله')
      );
    }
    if (normTarget.includes('ابتداءي')) {
      return (
        normStaff.includes('ابتداءي') ||
        normStaff.includes('صفوف اوليه') ||
        normStaff.includes('صفوف عليا')
      );
    }
    if (normTarget.includes('ثانوي')) {
      return normStaff.includes('ثانوي') || normStaff.includes('تاهيلي');
    }
    return normStaff === normTarget || normStaff.includes(normTarget) || normTarget.includes(normStaff);
  };

  const sectionMatchesStaff = (staffSection: string | undefined, targetSection: string, staffStage?: string): boolean => {
    if (!targetSection || normalizeArabic(targetSection).includes('جميع')) return true;
    const normSec = normalizeArabic(staffSection);
    const normTarget = normalizeArabic(targetSection);
    const normStg = normalizeArabic(staffStage);
    if (normTarget === 'بنين') {
      if (normStg.includes('بنات')) return false;
      if (!normSec) return true;
      return normSec === 'بنين' || normSec.includes('بنين');
    }
    if (normTarget === 'بنات') {
      if (normStg.includes('بنين')) return false;
      if (!normSec) return true;
      return normSec === 'بنات' || normSec.includes('بنات');
    }
    if (!normSec) return false;
    return normSec === normTarget || normSec.includes(normTarget);
  };

  const defaultClassroomLabel = 'فصل 1';
  const makeGradeKey = (stg = selectedStage, grd = selectedGrade, cls = selectedClassroom) =>
    `${stg}__${grd}__${cls || defaultClassroomLabel}`;
  const parseGradeKey = (gKey: string) => {
    const parts = (gKey || '').split('__');
    return {
      stage: parts[0] || '',
      grade: parts[1] || '',
      classroom: parts[2] || defaultClassroomLabel
    };
  };

  const scheduleTeachersList = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ teacherName: string; subject: string; stage: string }> = [];

    const tracksToQuery = scheduleStage === 'ثانوي'
      ? (secondarySelectedTracks.length > 0 ? secondarySelectedTracks : [scheduleTrack])
      : [scheduleTrack];

    registeredStaff.forEach(t => {
      const secOk = sectionMatchesStaff(t.section, scheduleSection, t.stage);
      const stgOk = stageMatchesStaff(t.stage, scheduleStage);
      const trkOk = tracksToQuery.some(trk => teacherMatchesExactTrack(t, trk));
      const tName = (t.name || '').trim();
      if (secOk && stgOk && trkOk && tName && !seen.has(tName)) {
        seen.add(tName);
        list.push({
          teacherName: t.name,
          subject: t.subject || t.specialization || 'مادة عامة',
          stage: t.stage || scheduleStage
        });
      }
    });

    const tracksToLoad = scheduleStage === 'ثانوي'
      ? (secondarySelectedTracks.length > 0 ? secondarySelectedTracks : [scheduleTrack])
      : [scheduleTrack];

    tracksToLoad.forEach(trk => {
      try {
        const sysSegment = (trk === 'تربية خاصة' || trk.includes('تربية خاصة'))
          ? `${trk}_${specialEdTrack || 'اضطراب_طيف_التوحد'}`
          : trk;
        const mKey = `assignments_relations_master_${complexName}_${academicYear}_${sysSegment}_${scheduleSection}_${selectedSemester}`.replace(/\s+/g, '_');
        const raw = localStorage.getItem(mKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.records)) {
            parsed.records.forEach((rec: any) => {
              const pKey = parseGradeKey(rec.gradeKey || '');
              const stg = rec.stage || pKey.stage;
              if (stg === scheduleStage && Array.isArray(rec.relations)) {
                rec.relations.forEach((rel: TeacherSubjectRelation) => {
                  const rName = (rel.teacherName || '').trim();
                  if (rName && !seen.has(rName)) {
                    seen.add(rName);
                    list.push({
                      teacherName: rel.teacherName,
                      subject: rel.subjectSpecialization || 'مادة عامة',
                      stage: stg
                    });
                  }
                });
              }
            });
          }
        }
      } catch {}
    });

    return list.sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'ar'));
  }, [registeredStaff, allGradeRelations, scheduleSection, scheduleTrack, scheduleStage, secondarySelectedTracks, complexName, academicYear, selectedSemester, specialEdTrack]);

  // اختصار أسماء المواد الطويلة داخل مربعات الجدول لتظهر كاملة في سطر واحد دون تداخل أو خروج عن حدود المربع
  const formatCompactScheduleSubject = (rawSubject: string, stg: string = scheduleStage): string => {
    const raw = (rawSubject || '').trim();
    if (!raw) return '';
    const norm = normalizeArabic(raw);

    if (norm.includes('قران') && norm.includes('اسلام')) return 'إسلاميات';
    if (norm.includes('دراسات اسلاميه') || norm.includes('تربيه اسلاميه') || norm === 'اسلاميات' || norm === 'الاسلاميات') return 'إسلاميات';
    if (norm.includes('قران')) return 'قرآن';
    if (norm.includes('تجويد')) return 'تجويد';
    if (norm.includes('توحيد')) return 'توحيد';
    if (norm.includes('فقه')) return 'فقه';
    if (norm.includes('حديث')) return 'حديث';
    if (norm.includes('تفسير')) return 'تفسير';

    if (norm.includes('لغه عربيه') || norm.includes('لغتي') || norm === 'عربي' || norm === 'العربيه') {
      return stg === 'ثانوي' ? 'عربي' : 'لغتي';
    }
    if (norm.includes('كفايات')) return 'كفايات';
    if (norm.includes('انجليزي') || norm.includes('english')) return 'إنجليزي';
    if (norm.includes('رياضيات')) return 'رياضيات';
    if (norm.includes('احصاء')) return 'إحصاء';
    if (norm.includes('هندسه')) return 'هندسة';

    if (norm.includes('ارض') && norm.includes('فضاء')) return 'ع.الأرض';
    if (norm.includes('علم الارض') || norm.includes('علوم الارض')) return 'ع.الأرض';
    if (norm.includes('بيءه') || norm.includes('البيءه')) return 'بيئة';
    if (norm.includes('كيمياء')) return 'كيمياء';
    if (norm.includes('فيزياء')) return 'فيزياء';
    if (norm.includes('احياء')) return 'أحياء';
    if (norm === 'علوم' || norm === 'العلوم' || norm.includes('علوم')) return 'علوم';

    if (norm.includes('اجتماعيه') || norm.includes('اجتماعيات') || norm.includes('مواطنه')) return 'اجتماعيات';
    if (norm.includes('تاريخ')) return 'تاريخ';
    if (norm.includes('جغرافيا')) return 'جغرافيا';

    if (norm.includes('رقميه') || norm.includes('حاسب')) return 'رقمية';
    if (norm.includes('حياتيه') || norm.includes('اسريه')) return 'حياتية';
    if (norm.includes('بدنيه') || norm.includes('دفاع عن النفس') || norm.includes('رياضيه')) return 'بدنية';
    if (norm.includes('لياقه')) return 'لياقة';
    if (norm.includes('فنيه') || norm.includes('فنون')) return 'فنية';
    if (norm.includes('تفكير') || norm.includes('ناقد')) return 'ناقد';
    if (norm.includes('نشاط')) return 'نشاط';
    if (norm.includes('مهنيه')) return 'مهنية';
    if (norm.includes('ماليه')) return 'مالية';
    if (norm.includes('بحث ومصادر')) return 'بحث';
    if (norm.includes('اداره اعمال') || norm.includes('اعمال')) return 'أعمال';

    // تجريد (ال) التعريف من الكلمات الطويلة حتى لا تأخذ مساحة زائدة داخل مربع الحصة
    const words = raw
      .split(/\s+/)
      .filter(Boolean)
      .map(w => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w));
    if (words.length >= 2) {
      return words.slice(0, 2).join(' ');
    }
    return words[0] || raw;
  };

  // ألوان خفيفة وهادئة ومناسبة للعين والطباعة
  const getClassColorTheme = (code: string) => {
    const palettes = [
      {
        bg: 'bg-sky-50/90 border-sky-200',
        text: 'text-sky-950',
        badge: 'bg-sky-100/90 text-sky-900 border border-sky-200/80',
        hexBg: '#f0f9ff',
        hexBorder: '#bae6fd',
        hexText: '#0c4a6e',
        hexBadgeBg: '#e0f2fe',
        hexBadgeText: '#075985'
      },
      {
        bg: 'bg-emerald-50/90 border-emerald-200',
        text: 'text-emerald-950',
        badge: 'bg-emerald-100/90 text-emerald-900 border border-emerald-200/80',
        hexBg: '#ecfdf5',
        hexBorder: '#a7f3d0',
        hexText: '#064e3b',
        hexBadgeBg: '#d1fae5',
        hexBadgeText: '#065f46'
      },
      {
        bg: 'bg-amber-50/90 border-amber-200',
        text: 'text-amber-950',
        badge: 'bg-amber-100/90 text-amber-900 border border-amber-200/80',
        hexBg: '#fffbeb',
        hexBorder: '#fde68a',
        hexText: '#78350f',
        hexBadgeBg: '#fef3c7',
        hexBadgeText: '#92400e'
      },
      {
        bg: 'bg-violet-50/90 border-violet-200',
        text: 'text-violet-950',
        badge: 'bg-violet-100/90 text-violet-900 border border-violet-200/80',
        hexBg: '#f5f3ff',
        hexBorder: '#ddd6fe',
        hexText: '#2e1065',
        hexBadgeBg: '#ede9fe',
        hexBadgeText: '#4c1d95'
      },
      {
        bg: 'bg-teal-50/90 border-teal-200',
        text: 'text-teal-950',
        badge: 'bg-teal-100/90 text-teal-900 border border-teal-200/80',
        hexBg: '#f0fdfa',
        hexBorder: '#99f6e4',
        hexText: '#134e4a',
        hexBadgeBg: '#ccfbf1',
        hexBadgeText: '#115e59'
      },
      {
        bg: 'bg-rose-50/85 border-rose-200',
        text: 'text-rose-950',
        badge: 'bg-rose-100/85 text-rose-900 border border-rose-200/80',
        hexBg: '#fff1f2',
        hexBorder: '#fecdd3',
        hexText: '#881337',
        hexBadgeBg: '#ffe4e6',
        hexBadgeText: '#9f1239'
      }
    ];
    let hash = 0;
    for (let i = 0; i < code.length; i++) {
      hash = (hash * 31 + code.charCodeAt(i)) % palettes.length;
    }
    return palettes[Math.abs(hash) % palettes.length];
  };

  const getFormattedClassroomHeader = (classCode: string, stg: string): string => {
    const isNoon = classCode.endsWith('ن');
    const cleanCode = classCode.replace('ن', '');
    const [gPart] = cleanCode.split('/');
    const gradeWords: Record<string, string> = {
      '1': 'الأول',
      '2': 'الثاني',
      '3': 'الثالث',
      '4': 'الرابع',
      '5': 'الخامس',
      '6': 'السادس'
    };
    const gWord = gradeWords[gPart] || gPart;
    if (stg === 'تمهيدي' || stg.includes('تمهيدي')) {
      return `مرحلة التمهيدي (KG${gPart}) — فصل ${classCode}`;
    }
    return `الصف ${gWord} ${stg} ${classCode}${isNoon ? ' (مسار نون)' : ''}`;
  };

  // خريطة حصص الفصول وقائمة الفصول المرتبة (1/1 ثم 1/2 ثم 2/1 ...)
  const { classroomScheduleMap, scheduleClassroomsList } = useMemo(() => {
    const map: Record<string, Record<string, { subject: string; teacherName: string }>> = {};
    const classSet = new Set<string>();
    const prefix = `${scheduleSection}_${scheduleStage}_`;

    // 1. استخراج الفصول والحصص من خلايا الجدول العام
    Object.entries(masterScheduleCells).forEach(([cellKey, cellVal]) => {
      if (!cellKey.startsWith(prefix) || !cellVal) return;
      const rest = cellKey.slice(prefix.length);
      const parts = rest.split('_');
      if (parts.length < 3) return;
      const periodNum = parts[parts.length - 1];
      const dayKey = parts[parts.length - 2];
      const tName = parts.slice(0, parts.length - 2).join('_');

      const lines = String(cellVal).split('\n');
      const subName = lines[0] || '';
      const clsCode = lines[1] || '';
      if (!clsCode) return;

      classSet.add(clsCode);
      if (!map[clsCode]) map[clsCode] = {};
      map[clsCode][`${dayKey}_${periodNum}`] = {
        subject: subName,
        teacherName: tName
      };
    });

    // 2. إضافة الفصول التي لها علاقات تدريسية محفوظة في هذه المرحلة
    const tracksToLoad = scheduleStage === 'ثانوي'
      ? (secondarySelectedTracks.length > 0 ? secondarySelectedTracks : [scheduleTrack])
      : [scheduleTrack];

    tracksToLoad.forEach(trk => {
      try {
        const sysSegment = (trk === 'تربية خاصة' || trk.includes('تربية خاصة'))
          ? `${trk}_${specialEdTrack || 'اضطراب_طيف_التوحد'}`
          : trk;
        const mKey = `assignments_relations_master_${complexName}_${academicYear}_${sysSegment}_${scheduleSection}_${selectedSemester}`.replace(/\s+/g, '_');
        const raw = localStorage.getItem(mKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.records)) {
            parsed.records.forEach((rec: any) => {
              const pKey = parseGradeKey(rec.gradeKey || '');
              const stg = rec.stage || pKey.stage;
              const grd = rec.grade || pKey.grade;
              const cls = rec.classroom || pKey.classroom;
              if (stg === scheduleStage && Array.isArray(rec.relations)) {
                const hasAnyAssigned = rec.relations.some(
                  (r: TeacherSubjectRelation) => Array.isArray(r.assignedSubjectIds) && r.assignedSubjectIds.length > 0
                );
                if (hasAnyAssigned) {
                  const code = getGradeClassCode(grd, cls, trk);
                  classSet.add(code);
                  if (!map[code]) map[code] = {};
                }
              }
            });
          }
        }
      } catch {}
    });

    const sortedList = Array.from(classSet).sort((a, b) => {
      const aNoon = a.endsWith('ن') ? 1 : 0;
      const bNoon = b.endsWith('ن') ? 1 : 0;
      if (aNoon !== bNoon) return aNoon - bNoon;
      const [aG, aC] = a.replace('ن', '').split('/').map(n => parseInt(n, 10) || 0);
      const [bG, bC] = b.replace('ن', '').split('/').map(n => parseInt(n, 10) || 0);
      if (aG !== bG) return aG - bG;
      return aC - bC;
    });

    return { classroomScheduleMap: map, scheduleClassroomsList: sortedList };
  }, [masterScheduleCells, scheduleSection, scheduleStage, scheduleTrack, secondarySelectedTracks, complexName, academicYear, selectedSemester, specialEdTrack]);

  // التأكد من تعبئة الجدول من العلاقات المحفوظة عند فتح أي بطاقة من البطاقات الثلاث
  const ensureSchedulePopulated = (customTracks?: string[], force = false) => {
    const tracksToCheck = scheduleStage === 'ثانوي'
      ? (customTracks && customTracks.length > 0 ? customTracks : (secondarySelectedTracks.length > 0 ? secondarySelectedTracks : [scheduleTrack]))
      : [scheduleTrack];

    let sig = `${scheduleSection}_${scheduleStage}_${tracksToCheck.join(',')}_`;
    tracksToCheck.forEach(trk => {
      try {
        const sysSegment = (trk === 'تربية خاصة' || trk.includes('تربية خاصة'))
          ? `${trk}_${specialEdTrack || 'اضطراب_طيف_التوحد'}`
          : trk;
        const mKey = `assignments_relations_master_${complexName}_${academicYear}_${sysSegment}_${scheduleSection}_${selectedSemester}`.replace(/\s+/g, '_');
        sig += (localStorage.getItem(mKey) || '').length + ':';
      } catch {}
    });

    const prefix = `${scheduleSection}_${scheduleStage}_`;
    const hasExistingCells = Object.keys(masterScheduleCells).some(k => k.startsWith(prefix) && masterScheduleCells[k]);

    if (force || !hasExistingCells || lastGeneratedSignatureRef.current !== sig) {
      lastGeneratedSignatureRef.current = sig;
      handleAutoFillMasterSchedule(customTracks);
    }
  };

  // محرك الطباعة المباشر بحجم A4 بالعرض بكامل عرض الورقة وبألوان خفيفة مناسبة
  const printHtmlDocumentA4 = (bodyInnerHtml: string, docTitle: string) => {
    let printRoot = document.getElementById('a4-print-root');
    if (!printRoot) {
      printRoot = document.createElement('div');
      printRoot.id = 'a4-print-root';
      document.body.appendChild(printRoot);
    }
    printRoot.setAttribute('dir', 'rtl');
    printRoot.innerHTML = bodyInnerHtml;

    let printDialogOpened = false;
    const onBeforePrint = () => {
      printDialogOpened = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      window.focus();
      window.print();
    } catch {
      // ignore
    }

    window.removeEventListener('beforeprint', onBeforePrint);

    // في حال كانت بيئة المعاينة (iframe sandbox) تمنع window.print() مباشرة، نفتح صفحة الطباعة الجاهزة في تبويب مستقل وتطبع تلقائياً
    if (!printDialogOpened) {
      try {
        const fullHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${docTitle}</title>
  <style>
    @page { size: A4 landscape; margin: 3mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; direction: rtl; background: #ffffff !important; color: #0f172a; }
    .no-print-bar { display: flex; align-items: center; justify-content: space-between; padding: 10px 18px; border-bottom: 1px solid #cbd5e1; background: #f8fafc; margin-bottom: 8px; }
    .no-print-btn { padding: 7px 18px; border: 1px solid #0284c7; border-radius: 8px; background: #0284c7; color: #ffffff; font-weight: 800; font-size: 13px; cursor: pointer; }
    @media print { .no-print-bar { display: none !important; } }
    .a4-print-sheet { width: 100% !important; max-width: 100% !important; height: 202mm !important; max-height: 202mm !important; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; background: #ffffff !important; }
    .a4-print-sheet-break { page-break-after: always !important; break-after: page !important; }
  </style>
</head>
<body>
  <div class="no-print-bar">
    <div style="font-weight:800; font-size:14px; color:#0f172a;">${docTitle} — معاينة الطباعة بكامل مساحة ورقة A4</div>
    <button class="no-print-btn" onclick="window.print()">طباعة الآن (A4 بالعرض)</button>
  </div>
  ${bodyInnerHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.focus(); window.print(); }, 150);
    };
  </script>
</body>
</html>`;
        const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch {
        // ignore
      }
    }
  };

  const PERIOD_TIME_SLOTS: Record<number, string> = {
    1: '8:00 - 8:45',
    2: '9:00 - 9:45',
    3: '10:00 - 10:45',
    4: '11:00 - 11:45',
    5: '12:00 - 12:45',
    6: '13:00 - 13:45',
    7: '14:00 - 14:45',
    8: '14:45 - 15:30'
  };

  // 1. طباعة الجدول العام كاملاً ليملأ ورقة A4 بالعرض بالكامل بنفس أسلوب النموذج المرفق مع خط واضح ومناسب
  const handlePrintMasterSchedule = () => {
    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
    const daysMeta = [
      { key: 'sunday', label: 'الأحد', bg: '#e0f2fe', subBg: '#f0f9ff', text: '#0c4a6e' },
      { key: 'monday', label: 'الإثنين', bg: '#d1fae5', subBg: '#ecfdf5', text: '#065f46' },
      { key: 'tuesday', label: 'الثلاثاء', bg: '#fef3c7', subBg: '#fffbeb', text: '#92400e' },
      { key: 'wednesday', label: 'الأربعاء', bg: '#ede9fe', subBg: '#f5f3ff', text: '#4c1d95' },
      { key: 'thursday', label: 'الخميس', bg: '#ccfbf1', subBg: '#f0fdfa', text: '#115e59' }
    ];
    const count = Math.max(1, scheduleTeachersList.length);
    // توزيع ارتفاع الصفوف ديناميكياً ليملأ الجدول كامل ورقة A4 بالعرض من الحافة للحافة (186mm مخصصة لصفوف المعلمين)
    const rowHeightMm = (186 / count).toFixed(2);
    const codeFontSize = count > 20 ? '8px' : count > 14 ? '8.8px' : '9.5px';
    const teacherFontSize = count > 20 ? '10px' : count > 14 ? '11px' : '12px';

    const dayHeadersHtml = daysMeta.map(d => `
      <th colspan="${maxPeriods}" style="border: 1.5px solid #334155; border-left: 2px solid #0f172a; padding: 3px 1px; text-align: center; background: ${d.bg}; color: ${d.text}; font-weight: 800; font-size: 13px; height: 7.5mm; overflow: hidden;">
        ${d.label}
      </th>
    `).join('');

    const periodSubHeadersHtml = daysMeta.map(d =>
      Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => `
        <th style="background:${d.subBg}; color:#0f172a; border:1px solid #475569; ${p === maxPeriods ? 'border-left:2px solid #0f172a;' : ''} font-size:13px; font-weight:800; padding:1px 0; text-align:center; height: 7.5mm; overflow: hidden;">${p}</th>
      `).join('')
    ).join('');

    const rowsHtml = scheduleTeachersList.map((teacher, idx) => {
      const tName = teacher.teacherName;

      const cellsHtml = daysMeta.map(d =>
        Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => {
          const val = masterScheduleCells[`${scheduleSection}_${scheduleStage}_${tName}_${d.key}_${p}`] || '';
          const dayEndBorder = p === maxPeriods ? 'border-left:2px solid #0f172a;' : '';
          if (!val) {
            return `<td style="border:1px solid #64748b; ${dayEndBorder} text-align:center; background:#ffffff; height:${rowHeightMm}mm; overflow:hidden; max-width:0;"></td>`;
          }
          const [rawSubLine, codeLine] = String(val).split('\n');
          const shortSub = formatCompactScheduleSubject(rawSubLine || '', scheduleStage);
          const theme = getClassColorTheme(codeLine || shortSub || '');
          const cellSubFontSize =
            shortSub.length >= 9 ? '6.6px' : shortSub.length >= 7 ? '7.1px' : count > 20 ? '7.5px' : '8.2px';
          return `
            <td style="border:1px solid #64748b; ${dayEndBorder} padding:1px 0.5px; height:${rowHeightMm}mm; vertical-align:middle; background:${theme.hexBg}; color:${theme.hexText}; overflow:hidden; max-width:0;">
              <div style="display:flex; flex-direction:column; align-items:center; justify-content:space-between; width:100%; max-width:100%; height:100%; text-align:center; padding:2px 0; overflow:hidden;">
                <span style="font-weight:800; font-size:${cellSubFontSize}; color:${theme.hexText}; width:100%; max-width:100%; white-space:nowrap; overflow:hidden; letter-spacing:-0.15px; line-height:1.15; text-align:center; margin-top:auto;">${shortSub}</span>
                <span style="font-weight:900; font-size:${codeFontSize}; color:${theme.hexText}; line-height:1.1; white-space:nowrap; overflow:hidden; margin-top:auto;">${codeLine || ''}</span>
              </div>
            </td>
          `;
        }).join('')
      ).join('');

      const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
      return `
        <tr style="height:${rowHeightMm}mm;">
          <td style="border:1px solid #475569; border-left:2px solid #0f172a; padding:2px 4px; font-weight:800; font-size:${teacherFontSize}; color:#0f172a; background:${rowBg}; height:${rowHeightMm}mm; vertical-align:middle; text-align:center; overflow:hidden; max-width:0;">
            <div style="width:100%; max-width:100%; text-align:center; white-space:normal; word-break:normal; overflow-wrap:normal; line-height:1.15; overflow:hidden;">
              ${tName}
            </div>
          </td>
          ${cellsHtml}
        </tr>
      `;
    }).join('');

    const bodyHtml = `
      <div class="a4-print-sheet" style="width:100% !important; height:202mm !important; display:flex; flex-direction:column; justify-content:stretch; padding:0; margin:0;">
        <table style="width:100% !important; height:202mm !important; border-collapse:collapse; table-layout:fixed; border:2px solid #0f172a; background:#ffffff;">
          <thead>
            <tr>
              <th rowspan="2" style="width:11.5%; background:#ffffff; color:#0f172a; border:1.5px solid #0f172a; border-left:2px solid #0f172a; text-align:center; overflow:hidden;"></th>
              ${dayHeadersHtml}
            </tr>
            <tr>
              ${periodSubHeadersHtml}
            </tr>
          </thead>
          <tbody style="height:100%;">
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
    printHtmlDocumentA4(bodyHtml, `الجدول العام — ${scheduleStage}`);
  };

  // 2. طباعة جداول المعلمين (جميع المعلمين كل معلم في ورقة A4 بالعرض، أو معلم محدد) — ألوان خفيفة مناسبة
  const handlePrintTeachersSchedules = (onlyTeacherName?: string) => {
    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
    const daysMeta = [
      { key: 'sunday', label: 'الأحد', bg: '#f0f9ff' },
      { key: 'monday', label: 'الإثنين', bg: '#ecfdf5' },
      { key: 'tuesday', label: 'الثلاثاء', bg: '#fffbeb' },
      { key: 'wednesday', label: 'الأربعاء', bg: '#f5f3ff' },
      { key: 'thursday', label: 'الخميس', bg: '#f0fdfa' }
    ];
    const todayStr = new Date().toLocaleDateString('ar-SA');

    const teachersToPrint = onlyTeacherName
      ? scheduleTeachersList.filter(t => t.teacherName === onlyTeacherName)
      : scheduleTeachersList;

    if (teachersToPrint.length === 0) return;

    const pagesHtml = teachersToPrint.map((teacher, idx) => {
      const tName = teacher.teacherName;

      const periodColsHtml = Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => `
        <th style="border:1.5px solid #94a3b8; background:#f8fafc; padding:8px 4px; text-align:center;">
          <div style="font-size:21px; font-weight:800; color:#0f172a; line-height:1;">${p}</div>
          <div style="font-size:9px; font-weight:700; color:#475569; margin-top:5px;">${PERIOD_TIME_SLOTS[p] || ''}</div>
        </th>
      `).join('');

      const dayRowsHtml = daysMeta.map(d => {
        const periodCells = Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => {
          const val = masterScheduleCells[`${scheduleSection}_${scheduleStage}_${tName}_${d.key}_${p}`] || '';
          if (!val) {
            return `<td style="border:1px solid #cbd5e1; height:105px; background:#ffffff;"></td>`;
          }
          const [rawSubLine, codeLine] = String(val).split('\n');
          const subLine = formatCompactScheduleSubject(rawSubLine || '', scheduleStage);
          const theme = getClassColorTheme(codeLine || subLine || '');
          return `
            <td style="border:1px solid #94a3b8; height:105px; padding:6px 8px; background:${theme.hexBg}; color:${theme.hexText}; vertical-align:middle; overflow:hidden;">
              <div style="display:flex; flex-direction:column; justify-content:space-between; height:100%;">
                <div style="text-align:right;">
                  <span style="display:inline-block; background:${theme.hexBadgeBg}; color:${theme.hexBadgeText}; font-size:11px; font-weight:800; padding:1px 7px; border-radius:5px;">
                    ${subLine || ''}
                  </span>
                </div>
                <div style="text-align:center; font-size:26px; font-weight:800; color:${theme.hexText}; margin:auto 0;">
                  ${codeLine || ''}
                </div>
                <div style="height:4px;"></div>
              </div>
            </td>
          `;
        }).join('');

        return `
          <tr>
            <td style="border:1.5px solid #94a3b8; background:${d.bg}; color:#0f172a; font-size:26px; font-weight:800; text-align:center; width:130px;">
              ${d.label}
            </td>
            ${periodCells}
          </tr>
        `;
      }).join('');

      const isLast = idx === teachersToPrint.length - 1;
      return `
        <div class="a4-print-sheet ${isLast ? '' : 'a4-print-sheet-break'}">
          <div>
            <div style="text-align:center; font-size:30px; font-weight:800; color:#0f172a; margin-bottom:2px; line-height:1.2;">
              ${tName}
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              <span>${complexName} — ${scheduleStage} (${scheduleSection})</span>
              <span>التخصص: ${teacher.subject}</span>
            </div>

            <table style="width:100%; border-collapse:collapse; table-layout:fixed; border:2px solid #64748b; background:#ffffff;">
              <thead>
                <tr>
                  <th style="width:130px; border:1.5px solid #94a3b8; background:#f1f5f9; color:#0f172a; font-size:13px; font-weight:800;">اليوم / الحصة</th>
                  ${periodColsHtml}
                </tr>
              </thead>
              <tbody>
                ${dayRowsHtml}
              </tbody>
            </table>
          </div>

          <div style="display:flex; align-items:center; justify-content:flex-start; margin-top:4px; font-size:11px; font-weight:700; color:#475569;">
            <span>تم إنشاء الجدول: ${todayStr}</span>
          </div>
        </div>
      `;
    }).join('');

    printHtmlDocumentA4(pagesHtml, `جداول المعلمين — ${scheduleStage}`);
  };

  // 3. طباعة جداول الفصول (جميع الفصول كل فصل في ورقة A4 بالعرض، أو فصل محدد) — ألوان خفيفة مناسبة
  const handlePrintClassroomsSchedules = (onlyClassCode?: string) => {
    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
    const daysMeta = [
      { key: 'sunday', label: 'الأحد', bg: '#f0f9ff' },
      { key: 'monday', label: 'الإثنين', bg: '#ecfdf5' },
      { key: 'tuesday', label: 'الثلاثاء', bg: '#fffbeb' },
      { key: 'wednesday', label: 'الأربعاء', bg: '#f5f3ff' },
      { key: 'thursday', label: 'الخميس', bg: '#f0fdfa' }
    ];
    const todayStr = new Date().toLocaleDateString('ar-SA');

    const classesToPrint = onlyClassCode
      ? scheduleClassroomsList.filter(c => c === onlyClassCode)
      : scheduleClassroomsList;

    if (classesToPrint.length === 0) return;

    const pagesHtml = classesToPrint.map((classCode, idx) => {
      const classSlots = classroomScheduleMap[classCode] || {};
      const fullTitle = getFormattedClassroomHeader(classCode, scheduleStage);

      const periodColsHtml = Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => `
        <th style="border:1.5px solid #94a3b8; background:#f8fafc; padding:8px 4px; text-align:center;">
          <div style="font-size:21px; font-weight:800; color:#0f172a; line-height:1;">${p}</div>
          <div style="font-size:9px; font-weight:700; color:#475569; margin-top:5px;">${PERIOD_TIME_SLOTS[p] || ''}</div>
        </th>
      `).join('');

      const dayRowsHtml = daysMeta.map(d => {
        const periodCells = Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => {
          const entry = classSlots[`${d.key}_${p}`];
          if (!entry) {
            return `<td style="border:1px solid #cbd5e1; height:105px; background:#ffffff;"></td>`;
          }
          const shortSubject = formatCompactScheduleSubject(entry.subject || '', scheduleStage);
          const theme = getClassColorTheme(shortSubject || classCode);
          return `
            <td style="border:1px solid #94a3b8; height:105px; padding:6px 8px; background:${theme.hexBg}; color:${theme.hexText}; vertical-align:middle; overflow:hidden;">
              <div style="display:flex; flex-direction:column; justify-content:space-between; height:100%;">
                <div style="height:4px;"></div>
                <div style="text-align:center; font-size:22px; font-weight:800; color:${theme.hexText}; line-height:1.15; margin:auto 0;">
                  ${shortSubject}
                </div>
                <div style="text-align:right;">
                  <span style="display:inline-block; background:${theme.hexBadgeBg}; color:${theme.hexBadgeText}; font-size:10.5px; font-weight:800; padding:1px 7px; border-radius:5px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                    ${entry.teacherName}
                  </span>
                </div>
              </div>
            </td>
          `;
        }).join('');

        return `
          <tr>
            <td style="border:1.5px solid #94a3b8; background:${d.bg}; color:#0f172a; font-size:26px; font-weight:800; text-align:center; width:130px;">
              ${d.label}
            </td>
            ${periodCells}
          </tr>
        `;
      }).join('');

      const isLast = idx === classesToPrint.length - 1;
      return `
        <div class="a4-print-sheet ${isLast ? '' : 'a4-print-sheet-break'}">
          <div>
            <div style="text-align:center; font-size:30px; font-weight:800; color:#0f172a; margin-bottom:2px; line-height:1.2;">
              ${fullTitle}
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              <span>${complexName} — ${scheduleStage} (${scheduleSection})</span>
              <span>العام الدراسي: ${academicYear}</span>
            </div>

            <table style="width:100%; border-collapse:collapse; table-layout:fixed; border:2px solid #64748b; background:#ffffff;">
              <thead>
                <tr>
                  <th style="width:130px; border:1.5px solid #94a3b8; background:#f1f5f9; color:#0f172a; font-size:13px; font-weight:800;">اليوم / الحصة</th>
                  ${periodColsHtml}
                </tr>
              </thead>
              <tbody>
                ${dayRowsHtml}
              </tbody>
            </table>
          </div>

          <div style="display:flex; align-items:center; justify-content:flex-start; margin-top:4px; font-size:11px; font-weight:700; color:#475569;">
            <span>تم إنشاء الجدول: ${todayStr}</span>
          </div>
        </div>
      `;
    }).join('');

    printHtmlDocumentA4(pagesHtml, `جداول الفصول — ${scheduleStage}`);
  };

  const groupSubjectOptions = useMemo(() => {
    const seenKeys = new Set<string>();
    const result: string[] = [];

    const addSubjectOption = (rawName: string | undefined) => {
      const clean = (rawName || '').trim();
      if (!clean || clean === 'أخرى' || clean === 'مادة عامة') return;
      const key = stripArabicArticle(clean);
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      result.push(clean);
    };

    const isAllStages = normalizeArabic(groupStage).includes('جميع');
    const isAllTracks = normalizeArabic(groupTrack).includes('جميع');
    const targetStages = isAllStages
      ? ['تمهيدي', 'ابتدائي', 'متوسط', 'ثانوي']
      : [groupStage];

    const buildQuotaKey = (sys: string, stg: string, grd: string, secTrk: string, sem: string) => {
      const isSpecial = sys === 'تربية خاصة' || sys.includes('تربية خاصة');
      let trackSegment = 'none';
      if (isSpecial) {
        trackSegment = `sped_${specialEdTrack || 'اضطراب_طيف_التوحد'}`;
      } else if (stg === 'ثانوي' && (grd.includes('الثاني') || grd.includes('الثالث'))) {
        trackSegment = secTrk;
      }
      return `assignments_quota_${complexName}_${academicYear}_${sys}_${stg}_${grd}_${trackSegment}_${sem}`.replace(/\s+/g, '_');
    };

    const tracksToCheck = isAllTracks
      ? [!isSpecialEdSystem(studySystem) && studySystem ? studySystem : 'مسار أهلي']
      : [groupTrack];

    // 1. المواد الفعلية (المعدّلة والمحفوظة أو المعتمدة) لصفوف المرحلة المختارة فقط
    tracksToCheck.forEach(trkOpt => {
      targetStages.forEach(stg => {
        const grades = stageGradesMap[stg] || STAGE_GRADES_MAP[stg] || [];
        grades.forEach(grd => {
          if (stg === 'ثانوي' && !(grd.includes('الأول') || grd.includes('أول') || grd.includes('اول'))) {
            SECONDARY_TRACK_OPTIONS.forEach(secTrk => {
              SEMESTER_OPTIONS.forEach(sem => {
                const qKey = buildQuotaKey(trkOpt, stg, grd, secTrk, sem);
                let loadedFromStorage = false;
                try {
                  const saved = localStorage.getItem(qKey);
                  if (saved) {
                    const parsed = JSON.parse(saved);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                      parsed.forEach((s: SubjectQuotaItem) => addSubjectOption(s?.name));
                      loadedFromStorage = true;
                    }
                  }
                } catch {}
                if (!loadedFromStorage) {
                  getDefaultSubjectsForSelection(trkOpt, stg, grd, secTrk, sem, specialEdTrack).forEach(s =>
                    addSubjectOption(s.name)
                  );
                }
              });
            });
          } else {
            const qKey = buildQuotaKey(trkOpt, stg, grd, secondaryTrack, selectedSemester);
            let loadedFromStorage = false;
            try {
              const saved = localStorage.getItem(qKey);
              if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  parsed.forEach((s: SubjectQuotaItem) => addSubjectOption(s?.name));
                  loadedFromStorage = true;
                }
              }
            } catch {}
            if (!loadedFromStorage) {
              getDefaultSubjectsForSelection(trkOpt, stg, grd, secondaryTrack, selectedSemester, specialEdTrack).forEach(s =>
                addSubjectOption(s.name)
              );
            }
          }
        });
      });
    });

    // 2. مسح جميع المواد المحفوظة أو المضافة يدوياً لنفس المرحلة في التخزين المحلي
    try {
      const quotaPrefix = `assignments_quota_${complexName}_${academicYear}_`.replace(/\s+/g, '_');
      const targetTrkToken = normalizeArabic(groupTrack).replace(/\s+/g, '_');
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(quotaPrefix)) continue;

        const normKey = normalizeArabic(key);
        const matchesStageKey =
          isAllStages ||
          targetStages.some(stg => normKey.includes(`_${normalizeArabic(stg).replace(/\s+/g, '_')}_`));
        if (!matchesStageKey) continue;

        if (!isAllTracks) {
          if (!normKey.includes(`_${targetTrkToken}_`)) continue;
        } else if (!isSpecialEdSystem(studySystem) && normKey.includes('تربيه_خاصه')) {
          continue;
        }

        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((s: SubjectQuotaItem) => addSubjectOption(s?.name));
        }
      }
    } catch {}

    // 3. المواد الحالية المعروضة في نصاب الحصص (بما فيها أي مواد مضافة يدوياً للتو)
    if (
      (isAllStages || groupStage === selectedStage) &&
      (isAllTracks || normalizeArabic(groupTrack) === normalizeArabic(studySystem))
    ) {
      subjectsList.forEach(s => addSubjectOption(s.name));
    }

    // 4. إضافة التخصصات/المواد المرتبطة بالمرحلة في شاشة الكادر التعليمي (مثل صفوف أولية ومعلم صف للابتدائي ورياض أطفال للتمهيدي)
    if (targetStages.includes('تمهيدي')) {
      addSubjectOption('رياض أطفال');
    }
    if (targetStages.includes('ابتدائي')) {
      addSubjectOption('صفوف أولية');
    }
    if (targetStages.includes('تمهيدي') || targetStages.includes('ابتدائي')) {
      addSubjectOption('معلم صف');
    }

    // احتياط في حال كانت القائمة فارغة
    if (result.length === 0) {
      subjectsList.forEach(s => addSubjectOption(s.name));
    }

    return result;
  }, [groupStage, groupTrack, studySystem, specialEdTrack, secondaryTrack, selectedSemester, selectedStage, stageGradesMap, subjectsList, complexName, academicYear]);

  useEffect(() => {
    if (groupSubjectOptions.length > 0 && (!groupSubject || !groupSubjectOptions.includes(groupSubject))) {
      setGroupSubject(groupSubjectOptions[0]);
    }
  }, [groupSubjectOptions, groupSubject]);

  const groupFilteredTeachers = useMemo(() => {
    const isAllTracks = !groupTrack || normalizeArabic(groupTrack).includes('جميع');
    const seenNames = new Set<string>();
    const results: Array<{
      id: string;
      teacherName: string;
      targetQuota: number;
      subjectSpecialization: string;
      stage?: string;
    }> = [];

    // جلب المعلمين من بطاقة بيانات الكادر التعليمي حسب القسم والمسار والمرحلة ومادة التدريس المختارة للمعلم فقط
    registeredStaff.forEach((t, idx) => {
      const tName = (t.name || '').trim();
      if (!tName || seenNames.has(tName)) return;

      const isAllGroupStages = !groupStage || normalizeArabic(groupStage).includes('جميع');
      const secMatches = sectionMatchesStaff(t.section, groupSection, t.stage);
      const stgMatches = stageMatchesStaff(t.stage, groupStage, !isAllGroupStages);
      const trkMatches = isAllTracks
        ? true
        : isSpecialEdSystem(groupTrack)
          ? teacherMatchesExactTrack(t, groupTrack)
          : teacherMatchesTrack(t, groupTrack) && teacherMatchesExactTrack(t, groupTrack);

      const isClassTeacherFilter = normalizeArabic(groupSubject) === 'معلم صف';
      const matchesTeachingSubject = isClassTeacherFilter
        ? subjectMatchesQuery(t.subject, groupSubject) || normalizeArabic(t.jobTitle).includes('معلم صف')
        : subjectMatchesQuery(t.subject, groupSubject);

      if (!secMatches || !stgMatches || !trkMatches || !matchesTeachingSubject) return;

      seenNames.add(tName);
      results.push({
        id: t.id || t.jobNum || `grp_staff_${idx}_${tName}`,
        teacherName: t.name,
        targetQuota: teacherQuotasMap[tName] || Number(t.quota) || 24,
        subjectSpecialization: t.subject || 'مادة عامة',
        stage: t.stage || ''
      });
    });

    return results.sort((a, b) => (a.teacherName || '').localeCompare(b.teacherName || '', 'ar'));
  }, [
    registeredStaff,
    groupSection,
    groupTrack,
    groupStage,
    groupSubject,
    teacherQuotasMap
  ]);

  const teacherBookingFilteredTeachers = useMemo(() => {
    const seen = new Set<string>();
    const matchesStageAndSection = registeredStaff.filter(t => {
      const name = (t.name || '').trim();
      if (!name) return false;
      const secMatches = sectionMatchesStaff(t.section, teacherBookingSection, t.stage);
      const stgMatches = stageMatchesStaff(t.stage, teacherBookingStage, true);
      const trkMatches = teacherMatchesTrack(t, teacherBookingTrack);
      return secMatches && stgMatches && trkMatches;
    });

    // إذا كان هناك معلمون يطابقون المسار بدقة نعرضهم، وإلا نعرض معلمي نفس المرحلة والقسم غير التربية الخاصة
    const exactTrackMatches = matchesStageAndSection.filter(t =>
      teacherMatchesExactTrack(t, teacherBookingTrack)
    );
    const finalSource =
      isSpecialEdSystem(teacherBookingTrack) || exactTrackMatches.length > 0
        ? exactTrackMatches
        : matchesStageAndSection;

    return finalSource
      .filter(t => {
        const name = (t.name || '').trim();
        if (!name || seen.has(name)) return false;
        seen.add(name);
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
  }, [registeredStaff, teacherBookingSection, teacherBookingTrack, teacherBookingStage]);

  // مزامنة نصاب المعلم تلقائياً مع بطاقة بيانات الكادر التعليمي (التخزين المحلي + فايربيس)
  const syncTeacherQuotaToStaff = (teacherName: string, newQuota: number, teacherId?: string) => {
    const cleanName = (teacherName || '').trim();
    if (!cleanName || !newQuota || newQuota <= 0) return;

    saveSyncedTeacherQuotaLocal(cleanName, newQuota, academicYear);

    const teachersStorageKey = getYearScopedStorageKey('registered_teachers_fresh_v1', academicYear);
    try {
      const raw = localStorage.getItem(teachersStorageKey);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          let changed = false;
          const updatedLocal = list.map((t: TeacherRecord) => {
            if (
              (t.name || '').trim() === cleanName ||
              (teacherId && (t.id === teacherId || t.jobNum === teacherId))
            ) {
              changed = true;
              return { ...t, quota: String(newQuota) };
            }
            return t;
          });
          if (changed) {
            localStorage.setItem(teachersStorageKey, JSON.stringify(updatedLocal));
          }
        }
      }
    } catch {}

    setRegisteredStaff(prev =>
      prev.map(t =>
        (t.name || '').trim() === cleanName || (teacherId && (t.id === teacherId || t.jobNum === teacherId))
          ? { ...t, quota: String(newQuota) }
          : t
      )
    );

    const matched = registeredStaff.find(
      t => (t.name || '').trim() === cleanName || (teacherId && (t.id === teacherId || t.jobNum === teacherId))
    );
    const firestoreId = matched?.id;
    if (firestoreId && !firestoreId.startsWith('rel_') && !firestoreId.startsWith('comp_') && !firestoreId.startsWith('def_')) {
      updateTeacherInFirestore(firestoreId, { quota: String(newQuota) }).catch((err) => {
        console.warn('Could not sync teacher quota to Firestore:', err);
      });
    }
  };

  // مفتاح التخزين للعلاقات التدريسية لكل صف وفصل وقسم
  const getRelationsStorageKey = (
    sys = studySystem,
    stg = selectedStage,
    grd = selectedGrade,
    sem = selectedSemester,
    sec = selectedRelationSection,
    spTrack = specialEdTrack,
    cls = selectedClassroom
  ) => {
    const sysSegment = isSpecialEdSystem(sys) ? `${sys}_${spTrack || 'اضطراب_طيف_التوحد'}` : sys;
    const clsSegment = cls ? `_${cls}` : '';
    return `assignments_relations_${complexName}_${academicYear}_${sysSegment}_${sec}_${stg}_${grd}${clsSegment}_${sem}`.replace(/\s+/g, '_');
  };

  // مفتاح التخزين الشامل لجميع صفوف المرحلة/المسار/القسم لحساب النصاب التراكمي للمعلم عبر الصفوف
  const getMasterRelationsStorageKey = (
    sys = studySystem,
    sem = selectedSemester,
    sec = selectedRelationSection,
    spTrack = specialEdTrack
  ) => {
    const sysSegment = isSpecialEdSystem(sys) ? `${sys}_${spTrack || 'اضطراب_طيف_التوحد'}` : sys;
    return `assignments_relations_master_${complexName}_${academicYear}_${sysSegment}_${sec}_${sem}`.replace(/\s+/g, '_');
  };

  // ==========================================
  // حالات شاشة عدد الحصص اليومية (الخطوة 1 - مرتبطة بالمرحلة الدراسية)
  // ==========================================
  const [dailyDays, setDailyDays] = useState<DayOption[]>(DEFAULT_DAYS);
  const [dailyRows, setDailyRows] = useState<GradePeriodRow[]>(() =>
    getDefaultGradeRowsForStage(
      stageOptions.includes('ابتدائي') ? 'ابتدائي' : (stageOptions[0] || 'ابتدائي'),
      stageGradesMap
    )
  );

  // مفتاح التخزين لعدد الحصص اليومية المرتبط بالقسم والمرحلة والصف
  const getDailyPeriodsStorageKey = (
    sec = selectedDailySection, 
    stg = selectedStage, 
    grd = selectedGrade
  ) => {
    return `assignments_daily_teachers_${complexName}_${academicYear}_${sec}_${stg}_${grd}`.replace(/\s+/g, '_');
  };
  
  // مفتاح التخزين الخاص بنصاب المواد المرتبط بالاختيارات النشطة فقط
  const getSubjectsStorageKey = (
    sys: string,
    stg: string,
    grd: string,
    trk: string,
    sem: string,
    spTrack = specialEdTrack
  ) => {
    const isSpecial = sys === 'تربية خاصة' || sys.includes('تربية خاصة');
    let trackSegment = 'none';
    if (isSpecial) {
      trackSegment = `sped_${spTrack || 'اضطراب_طيف_التوحد'}`;
    } else if (stg === 'ثانوي' && (grd.includes('الثاني') || grd.includes('الثالث'))) {
      trackSegment = trk;
    }
    return `assignments_quota_${complexName}_${academicYear}_${sys}_${stg}_${grd}_${trackSegment}_${sem}`
      .replace(/\s+/g, '_');
  };

  const currentQuotaStorageKey = getSubjectsStorageKey(
    studySystem,
    selectedStage,
    selectedGrade,
    secondaryTrack,
    selectedSemester,
    specialEdTrack
  );

  // التحقق مما إذا كان الإدخال في الفصل الأول للتمهيدي أو الابتدائي أو المتوسطة (أو التربية الخاصة لكافة المراحل) ليتم حفظ التعديلات للفصل الثاني تلقائياً
  const isSyncToSecondSemester = 
    ((selectedStage === 'تمهيدي' || selectedStage === 'ابتدائي' || selectedStage === 'متوسط') || isSpecialEdTrackVisible) && 
    (selectedSemester === 'الفصل الدراسي الأول' || selectedSemester.includes('الأول'));

  const getSecondSemesterQuotaKey = () => {
    return getSubjectsStorageKey(
      studySystem,
      selectedStage,
      selectedGrade,
      secondaryTrack,
      'الفصل الدراسي الثاني',
      specialEdTrack
    );
  };

  // تعديل اسم المادة مباشرة من الجدول
  const handleInlineNameChange = (id: string, newName: string) => {
    setSubjectsList(prev => {
      const updated = prev.map(item => item.id === id ? { ...item, name: newName } : item);
      try {
        localStorage.setItem(currentQuotaStorageKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // تعديل عدد الحصص مباشرة وسهلاً من الجدول دون الحاجة لفتح نافذة التعديل
  const handleInlinePeriodChange = (id: string, newPeriods: number) => {
    const val = Math.max(0, newPeriods);
    setSubjectsList(prev => {
      const updated = prev.map(item => item.id === id ? { ...item, periods: val } : item);
      try {
        localStorage.setItem(currentQuotaStorageKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // تحميل واسترجاع المواد المرتبطة بالاختيارات الحالية
  const loadSubjectsForCurrentSelection = async (
    sys = studySystem,
    stg = selectedStage,
    grd = selectedGrade,
    trk = secondaryTrack,
    sem = selectedSemester,
    silent = false,
    spTrack = specialEdTrack
  ) => {
    const key = getSubjectsStorageKey(sys, stg, grd, trk, sem, spTrack);
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // استبعاد أي عناصر مؤقتة سابقة لمسار تعدد الإعاقات
          const hasOldPlaceholders = parsed.some(p => p.id && String(p.id).startsWith('sped_gen_'));
          if (hasOldPlaceholders && spTrack && (spTrack.includes('تعدد') || spTrack.includes('إعاق'))) {
            try { localStorage.removeItem(key); } catch {}
          } else {
            setSubjectsList(parsed);
            if (!silent) {
              setSuccessToast(`تم تحميل نصاب مواد (${grd} - ${stg})`);
              setTimeout(() => setSuccessToast(null), 3000);
            }
            return;
          }
        }
      }

      // البحث في قاعدة بيانات فايربيس للمزامنة
      const remote = await getSubjectQuotaFromFirestore(key);
      if (remote && Array.isArray(remote) && remote.length > 0) {
        const hasOldPlaceholders = remote.some(p => p.id && String(p.id).startsWith('sped_gen_'));
        if (hasOldPlaceholders && spTrack && (spTrack.includes('تعدد') || spTrack.includes('إعاق'))) {
          try { localStorage.removeItem(key); } catch {}
        } else {
          setSubjectsList(remote);
          try { localStorage.setItem(key, JSON.stringify(remote)); } catch {}
          if (!silent) {
            setSuccessToast(`تم استرجاع نصاب مواد (${grd} - ${stg})`);
            setTimeout(() => setSuccessToast(null), 3000);
          }
          return;
        }
      }
    } catch (e) {
      console.warn('Error loading subjects:', e);
    }

    // إذا لم تكن هناك مواد محفوظة، نحمل المواد المقررة المعتمدة بحسب المرحلة والصف
    const defaults = getDefaultSubjectsForSelection(sys, stg, grd, trk, sem, spTrack);
    setSubjectsList(defaults);
    if (defaults.length > 0) {
      try {
        localStorage.setItem(key, JSON.stringify(defaults));
        saveSubjectQuotaToFirestore(key, defaults);
      } catch {}
      if (!silent) {
        setSuccessToast(`تم تحميل المواد المقررة لـ (${grd})`);
        setTimeout(() => setSuccessToast(null), 3000);
      }
    } else {
      setSubjectsList([]);
    }
  };

  // عند فتح الشاشة للمرة الأولى أو تغيير العام الدراسي/المجمع
  useEffect(() => {
    loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
    let cancelled = false;
    getAllStaffTeachers(complexName, academicYear)
      .then(allStaff => {
        if (!cancelled && Array.isArray(allStaff)) {
          setRegisteredStaff(allStaff);
        }
      })
      .catch(err => console.warn('Failed to preload staff teachers:', err));
    return () => {
      cancelled = true;
    };
  }, [academicYear, complexName]);

  // ضمان تحديث قائمة معلمي الكادر عند الدخول إلى الخطوة 3 (حجز مكان في الجدول)
  useEffect(() => {
    if (currentStep !== 3) return;
    let cancelled = false;
    getAllStaffTeachers(complexName, academicYear)
      .then(allStaff => {
        if (!cancelled && Array.isArray(allStaff)) {
          setRegisteredStaff(allStaff);
        }
      })
      .catch(err => console.warn('Failed to load staff teachers for Step 3:', err));
    return () => {
      cancelled = true;
    };
  }, [currentStep, academicYear, complexName]);

  // تحميل واسترجاع المعلمين وحصصهم اليومية للصف والمرحلة والقسم المحددين من الكادر التعليمي فقط
  const loadDailyRowsForSelection = async (
    sec = selectedDailySection, 
    stg = selectedStage, 
    grd = selectedGrade, 
    silent = true
  ) => {
    const dKey = getDailyPeriodsStorageKey(sec, stg, grd);
    
    // 1. جلب كافة المعلمين المسجلين في بطاقة بيانات الكادر التعليمي للعام الدراسي المحدد فقط
    const allStaff = await getAllStaffTeachers(complexName, academicYear);
    setRegisteredStaff(allStaff);

    // مجموعة بأسماء المعلمين المسجلين لضمان عدم قبول أي اسم خارجي
    const validStaffNames = new Set(allStaff.map(t => (t.name || '').trim()));

    // 2. فحص التخزين المحلي وقاعدة البيانات
    try {
      const saved = localStorage.getItem(dKey);
      if (saved) {
        const parsed: GradePeriodRow[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // فلترة المعلمين للتأكد من تسجيلهم في بطاقة بيانات الكادر التعليمي
          const filtered = parsed.filter(p => p.teacherName && validStaffNames.has(p.teacherName.trim()));
          if (filtered.length > 0) {
            setRows(filtered);
            if (!silent) {
              setSuccessToast(`تم استرجاع جدول معلمي (${grd}) - قسم (${sec})`);
              setTimeout(() => setSuccessToast(null), 3000);
            }
            return;
          }
        }
      }

      const remote = await getDailyTeacherRowsFromFirestore(dKey);
      if (remote && Array.isArray(remote) && remote.length > 0) {
        const filteredRemote = remote.filter(p => p.teacherName && validStaffNames.has(p.teacherName.trim()));
        if (filteredRemote.length > 0) {
          setRows(filteredRemote);
          try { localStorage.setItem(dKey, JSON.stringify(filteredRemote)); } catch {}
          if (!silent) {
            setSuccessToast(`تم استرجاع جدول معلمي (${grd}) - قسم (${sec})`);
            setTimeout(() => setSuccessToast(null), 3000);
          }
          return;
        }
      }
    } catch (e) {
      console.warn('Error loading daily teacher periods:', e);
    }

    // 3. إذا لم تكن هناك خطة محفوظة مسبقاً، استخراج المعلمين المسجلين في "بطاقة بيانات الكادر التعليمي" فقط المطابقين للقسم والمرحلة
    const matchingStaff = allStaff.filter(t => {
      const tSec = (t.section || '').trim();
      const secMatches = !tSec || tSec === sec || (sec === 'بنين' && tSec.includes('بنين')) || (sec === 'بنات' && tSec.includes('بنات'));
      const tStg = (t.stage || '').trim();
      const stgMatches = !tStg || tStg === stg || tStg.includes(stg) || stg.includes(tStg);
      return secMatches && stgMatches;
    });

    if (matchingStaff.length > 0) {
      const mappedRows: GradePeriodRow[] = matchingStaff.map((t, idx) => ({
        id: `staff_${t.id || t.jobNum || idx}_${Date.now()}`,
        teacherName: t.name,
        gradeName: t.name,
        subject: t.subject || t.specialization || 'مادة عامة',
        section: sec,
        stage: stg,
        grade: grd,
        planPeriods: Number(t.quota) || 24,
        periods: { saturday: '', sunday: 5, monday: 5, tuesday: 5, wednesday: 5, thursday: 4, friday: '' }
      }));
      setRows(mappedRows);
      try {
        localStorage.setItem(dKey, JSON.stringify(mappedRows));
        saveDailyTeacherRowsToFirestore(dKey, mappedRows);
      } catch {}
      if (!silent) {
        setSuccessToast(`تم تحميل معلّمي (${grd}) من بطاقة بيانات الكادر التعليمي`);
        setTimeout(() => setSuccessToast(null), 3000);
      }
    } else {
      // لا نضيف أي معلم من أي ملف خارجي
      setRows([]);
    }
  };

  // المزامنة التلقائية للعلاقات التدريسية (الخطوة 2) عند تغيير القسم أو المسار أو نوع الإعاقة أو المرحلة أو الصف أو الفصل أو الفصل الدراسي
  useEffect(() => {
    if (currentStep === 2) {
      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
      const mKey = getMasterRelationsStorageKey(studySystem, selectedSemester, selectedRelationSection, specialEdTrack);
      const needsRemoteLoad = loadedMasterKeyRef.current !== mKey;
      loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, needsRemoteLoad, selectedRelationSection, specialEdTrack, selectedClassroom);
    }
  }, [currentStep, selectedRelationSection, studySystem, selectedStage, selectedGrade, selectedClassroom, selectedSemester, secondaryTrack, specialEdTrack, academicYear, complexName]);

  // مزامنة عرض شريط التمرير العلوي مع العرض الفعلي لجدول العلاقات التدريسية
  useEffect(() => {
    if (currentStep !== 2) return;
    const updateWidth = () => {
      if (relationsTableRef.current && relationsTopScrollSpacerRef.current) {
        const w = relationsTableRef.current.scrollWidth;
        if (w > 0) {
          relationsTopScrollSpacerRef.current.style.width = `${w}px`;
        }
      }
    };
    updateWidth();
    const timer = setTimeout(updateWidth, 60);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && relationsTableRef.current) {
      ro = new ResizeObserver(updateWidth);
      ro.observe(relationsTableRef.current);
    }
    window.addEventListener('resize', updateWidth);
    return () => {
      clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [currentStep, subjectsList, teacherRelations, selectedRelationSection, selectedStage, selectedGrade, selectedClassroom]);

  // تحميل عدد الحصص اليومية (الخطوة 1) للمرحلة المحددة والعام الدراسي المحدد
  useEffect(() => {
    loadDailyPeriods(selectedDailyStage);
  }, [academicYear, complexName]);

  // عند تغيير القسم (بنين / بنات) في تبويب عدد الحصص اليومية
  const handleDailySectionChange = (newSec: string) => {
    setSelectedDailySection(newSec);
    loadDailyRowsForSelection(newSec, selectedStage, selectedGrade, true);
  };

  // عند تغيير المرحلة: يتم تحديث الصفوف والفصول تلقائياً بناءً على إحصاء الفصول والطلاب
  const handleStageChange = (newStage: string) => {
    setSelectedStage(newStage);
    const availableGrades = stageGradesMap[newStage] || STAGE_GRADES_MAP[newStage] || [];
    const newGrade = availableGrades[0] || '';
    setSelectedGrade(newGrade);
    const nextClassrooms = getClassroomOptionsForSelection(selectedRelationSection, studySystem, newStage, newGrade, secondaryTrack);
    const nextCls = nextClassrooms[0] || '';
    setSelectedClassroom(nextCls);
    
    // تحميل مواد ومعلمي الاختيار الجديد فوراً
    loadSubjectsForCurrentSelection(studySystem, newStage, newGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
    if (currentStep === 2) {
      loadTeacherRelations(studySystem, newStage, newGrade, selectedSemester, true, false, selectedRelationSection, specialEdTrack, nextCls);
    }
  };

  // عند تغيير الصف: تحديث المواد والفصول والمعلمين
  const handleGradeChange = (newGrade: string) => {
    setSelectedGrade(newGrade);
    const nextClassrooms = getClassroomOptionsForSelection(selectedRelationSection, studySystem, selectedStage, newGrade, secondaryTrack);
    const nextCls = nextClassrooms[0] || '';
    setSelectedClassroom(nextCls);
    loadSubjectsForCurrentSelection(studySystem, selectedStage, newGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
    if (currentStep === 2) {
      loadTeacherRelations(studySystem, selectedStage, newGrade, selectedSemester, true, false, selectedRelationSection, specialEdTrack, nextCls);
    }
  };

  // المواد الأصلية لخطة الوزارة فقط (بدون المواد المضافة يدوياً في النصاب)
  const ministryPlanDefaultSubjects = useMemo(() => {
    return getDefaultSubjectsForSelection(
      studySystem,
      ministryPlanStage,
      ministryPlanGrade,
      secondaryTrack,
      selectedSemester,
      specialEdTrack
    );
  }, [studySystem, ministryPlanStage, ministryPlanGrade, secondaryTrack, selectedSemester, specialEdTrack]);

  // إجمالي الحصص الثابت لخطة الوزارة الحالية
  const ministryPlanTableTotal = useMemo(() => {
    return ministryPlanDefaultSubjects.reduce((sum, sub) => {
      const existingRecord = ministryPlanRecords.find(
        r => r.section === ministryPlanSection && r.stage === ministryPlanStage && r.grade === ministryPlanGrade && r.subject === sub.name
      );
      return sum + (existingRecord !== undefined ? Number(existingRecord.periods) : Number(sub.periods));
    }, 0);
  }, [ministryPlanDefaultSubjects, ministryPlanRecords, ministryPlanSection, ministryPlanStage, ministryPlanGrade]);

  // مزامنة المادة المختارة وعدد حصصها في نموذج خطة الوزارة مع المواد الأصلية فقط
  useEffect(() => {
    if (ministryPlanDefaultSubjects.length === 0) {
      if (ministryPlanSubject !== '') setMinistryPlanSubject('');
      return;
    }
    const matchedSub = ministryPlanDefaultSubjects.find(s => s.name === ministryPlanSubject);
    if (!matchedSub) {
      const firstSub = ministryPlanDefaultSubjects[0];
      setMinistryPlanSubject(firstSub.name);
      const rec = ministryPlanRecords.find(
        r => r.section === ministryPlanSection && r.stage === ministryPlanStage && r.grade === ministryPlanGrade && r.subject === firstSub.name
      );
      setMinistryPlanManualPeriods(rec !== undefined ? Number(rec.periods) : Number(firstSub.periods));
    }
  }, [ministryPlanDefaultSubjects, ministryPlanSubject, ministryPlanRecords, ministryPlanSection, ministryPlanStage, ministryPlanGrade]);

  // عند تغيير المادة أو القسم أو المرحلة أو الصف في خطة الوزارة، جلب العدد الحالي للمادة في المدخل اليدوي
  useEffect(() => {
    if (!ministryPlanSubject) return;
    const defaultSub = ministryPlanDefaultSubjects.find(s => s.name === ministryPlanSubject);
    if (!defaultSub) return;
    const rec = ministryPlanRecords.find(
      r => r.section === ministryPlanSection && r.stage === ministryPlanStage && r.grade === ministryPlanGrade && r.subject === ministryPlanSubject
    );
    setMinistryPlanManualPeriods(rec !== undefined ? Number(rec.periods) : Number(defaultSub.periods));
  }, [ministryPlanSubject, ministryPlanSection, ministryPlanStage, ministryPlanGrade, ministryPlanDefaultSubjects, ministryPlanRecords]);

  // حساب إجمالي نصاب المواد المعروضة
  const totalSubjectPeriods = subjectsList.reduce((sum, item) => sum + (Number(item.periods) || 0), 0);

  // تنفيذ البحث عند الضغط على زر "ابحث"
  const handleSearchSubjects = () => {
    loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, false, specialEdTrack);
  };

  // إعادة تعيين حقول البحث للقيم الافتراضية
  const handleResetSearch = () => {
    const defSys = studySystemOptions[0] || 'مسار أهلي';
    const defSpTrk = specialEdTrackOptions[0] || 'اضطراب طيف التوحد';
    const defStg = stageOptions.includes('ابتدائي') ? 'ابتدائي' : (stageOptions[0] || 'ابتدائي');
    const defGrades = stageGradesMap[defStg] || STAGE_GRADES_MAP[defStg] || [];
    const defGrd = defGrades[0] || 'الأول الابتدائي';
    const defTrk = secondaryTrackOptions[0] || 'مسار عام';
    const defSem = semesterOptions[0] || 'الفصل الدراسي الأول';

    setStudySystem(defSys);
    setSpecialEdTrack(defSpTrk);
    setSelectedRelationSection('بنين');
    setSelectedStage(defStg);
    setSelectedGrade(defGrd);
    setSecondaryTrack(defTrk);
    setSelectedSemester(defSem);
    loadSubjectsForCurrentSelection(defSys, defStg, defGrd, defTrk, defSem, false, defSpTrk);
  };

  // حفظ ملاحظات المادة (مع مزامنتها للفصل الثاني عند التفعيل)
  const handleSaveSubjectEdit = () => {
    if (!editingSubject) return;
    const finalName = editingSubject.name.trim() || 'مادة';
    const finalPeriods = Number(editingSubject.periods) || 0;
    const finalNotes = (editingSubject.notes || '').trim();
    const oldName = editingSubject.name.trim();
    const updated = subjectsList.map(sub => 
      sub.id === editingSubject.id ? { ...sub, name: finalName, periods: finalPeriods, notes: finalNotes } : sub
    );
    setSubjectsList(updated);
    try {
      localStorage.setItem(currentQuotaStorageKey, JSON.stringify(updated));
      saveSubjectQuotaToFirestore(currentQuotaStorageKey, updated);
    } catch {}

    // في التمهيدي والابتدائي والمتوسط والتربية الخاصة: مزامنة الملاحظات مع الفصل الدراسي الثاني
    if (isSyncToSecondSemester) {
      try {
        const sem2Key = getSecondSemesterQuotaKey();
        const sem2Raw = localStorage.getItem(sem2Key);
        if (sem2Raw) {
          const sem2List: SubjectQuotaItem[] = JSON.parse(sem2Raw);
          if (Array.isArray(sem2List)) {
            const updatedSem2 = sem2List.map(s => 
              (s.id === editingSubject.id || s.name.trim() === oldName)
                ? { ...s, name: finalName, periods: finalPeriods, notes: finalNotes }
                : s
            );
            localStorage.setItem(sem2Key, JSON.stringify(updatedSem2));
            saveSubjectQuotaToFirestore(sem2Key, updatedSem2);
          }
        }
      } catch (err) {
        console.warn('Error syncing notes to second semester:', err);
      }
    }

    setEditingSubject(null);
    setSuccessToast(finalNotes ? `تم حفظ ملاحظة مادة (${finalName}) بنجاح` : `تم تحديث ملاحظات مادة (${finalName})`);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  // إضافة مادة جديدة لنصاب المواد (مع إضافتها تلقائياً للفصل الثاني في الابتدائي والمتوسط)
  const handleAddSubject = () => {
    if (!newSubjectName.trim()) return;
    const newItem: SubjectQuotaItem = {
      id: 'sub_' + Date.now(),
      name: newSubjectName.trim(),
      periods: Number(newSubjectPeriods) || 1
    };
    const updated = [...subjectsList, newItem];
    setSubjectsList(updated);
    try {
      localStorage.setItem(currentQuotaStorageKey, JSON.stringify(updated));
      saveSubjectQuotaToFirestore(currentQuotaStorageKey, updated);
    } catch {}

    // طلب المستخدم: عند إدخال المواد يدوياً في الفصل الدراسي الأول يتم إضافتها أيضاً في الفصل الدراسي الثاني في الابتدائي والمتوسط
    if (isSyncToSecondSemester) {
      try {
        const sem2Key = getSecondSemesterQuotaKey();
        let sem2List: SubjectQuotaItem[] = [];
        const rawSem2 = localStorage.getItem(sem2Key);
        if (rawSem2) {
          try {
            const parsed = JSON.parse(rawSem2);
            if (Array.isArray(parsed)) sem2List = parsed;
          } catch {}
        }
        
        // التحقق مما إذا كانت المادة مضافة بالفعل لنفس الاسم لتجنب التكرار الخاطئ
        const existingIdx = sem2List.findIndex(s => s.name.trim() === newItem.name.trim());
        if (existingIdx >= 0) {
          sem2List[existingIdx] = { ...sem2List[existingIdx], periods: newItem.periods };
        } else {
          sem2List.push({
            id: 'sub_s2_' + Date.now(),
            name: newItem.name,
            periods: newItem.periods
          });
        }
        localStorage.setItem(sem2Key, JSON.stringify(sem2List));
        saveSubjectQuotaToFirestore(sem2Key, sem2List);
      } catch (err) {
        console.warn('Error syncing subject to second semester:', err);
      }
    }

    setNewSubjectName('');
    setShowAddSubjectModal(false);
    if (isSyncToSecondSemester) {
      setSuccessToast(`تمت إضافة مادة (${newItem.name}) بنجاح للفصلين الأول والثاني`);
    } else {
      setSuccessToast(`تمت إضافة مادة (${newItem.name}) بنجاح لهذا الصف`);
    }
    setTimeout(() => setSuccessToast(null), 3000);
  };

  // حذف مادة من نصاب المواد الحالي
  const handleDeleteSubject = (id: string, name: string) => {
    if (window.confirm(`هل أنت متأكد من حذف مادة (${name}) من نصاب ${selectedGrade}؟`)) {
      const updated = subjectsList.filter(s => s.id !== id);
      setSubjectsList(updated);
      try {
        localStorage.setItem(currentQuotaStorageKey, JSON.stringify(updated));
        saveSubjectQuotaToFirestore(currentQuotaStorageKey, updated);
      } catch {}

      // في الابتدائي والمتوسط، إذا تم حذف المادة من الفصل الأول، يتم تحديث الفصل الثاني
      if (isSyncToSecondSemester) {
        try {
          const sem2Key = getSecondSemesterQuotaKey();
          const sem2Raw = localStorage.getItem(sem2Key);
          if (sem2Raw) {
            const sem2List: SubjectQuotaItem[] = JSON.parse(sem2Raw);
            if (Array.isArray(sem2List)) {
              const updatedSem2 = sem2List.filter(s => s.id !== id && s.name.trim() !== name.trim());
              localStorage.setItem(sem2Key, JSON.stringify(updatedSem2));
              saveSubjectQuotaToFirestore(sem2Key, updatedSem2);
            }
          }
        } catch {}
      }

      setSuccessToast(`تم حذف مادة (${name})`);
      setTimeout(() => setSuccessToast(null), 3000);
    }
  };

  // استعادة المواد المقررة للاختيارات الحالية
  const handleResetSubjectsDefault = () => {
    if (window.confirm(`هل تريد استعادة المواد المقررة لـ (${selectedGrade} - ${selectedStage})؟`)) {
      const defs = getDefaultSubjectsForSelection(
        studySystem,
        selectedStage,
        selectedGrade,
        secondaryTrack,
        selectedSemester,
        specialEdTrack
      );
      setSubjectsList(defs);
      try {
        localStorage.setItem(currentQuotaStorageKey, JSON.stringify(defs));
        saveSubjectQuotaToFirestore(currentQuotaStorageKey, defs);
      } catch {}
      setSuccessToast('تمت استعادة المواد المقررة بنجاح');
      setTimeout(() => setSuccessToast(null), 3000);
    }
  };

  // حفظ نصاب المواد للاختيارات الحالية (يعمل عبر زر الحفظ السفلي الموحد)
  const handleSaveSubjects = async () => {
    if (totalSubjectPeriods !== ministryPlanPeriods) {
      setShowPlanMismatchModal(true);
      return;
    }
    await executeSaveSubjects();
  };

  const executeSaveSubjects = async () => {
    setShowPlanMismatchModal(false);
    setIsSaving(true);
    try {
      localStorage.setItem(currentQuotaStorageKey, JSON.stringify(subjectsList));
      await saveSubjectQuotaToFirestore(currentQuotaStorageKey, subjectsList);

      // طلب المستخدم: عند الضغط على حفظ في ابتدائي أو متوسط يتم حفظ المواد بالتعديل في الفصل الدراسي الثاني تلقائياً
      if (isSyncToSecondSemester) {
        const sem2Key = getSecondSemesterQuotaKey();
        localStorage.setItem(sem2Key, JSON.stringify(subjectsList));
        await saveSubjectQuotaToFirestore(sem2Key, subjectsList);
        setSuccessToast(`تم حفظ نصاب مواد (${selectedGrade}) بالتعديلات للفصلين الأول والثاني تلقائياً!`);
      } else {
        setSuccessToast(`تم حفظ نصاب مواد (${selectedGrade} - ${selectedStage}) بنجاح!`);
      }
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (e) {
      console.warn(e);
      setSuccessToast(`تم حفظ نصاب مواد (${selectedGrade} - ${selectedStage}) محلياً`);
      setTimeout(() => setSuccessToast(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  // ==========================================
  // دوال إدارة شاشة عدد الحصص اليومية
  // ==========================================

  const toggleDay = (dayKey: string) => {
    setDays(prev => prev.map(d => {
      if (d.key === dayKey) {
        return { ...d, enabled: !d.enabled };
      }
      return d;
    }));
  };

  // ========================================================
  // دوال إدارة شاشة عدد الحصص اليومية (الخطوة 1: الإعدادات العامة)
  // ========================================================
  const getDailyStageStorageKey = (stg = selectedDailyStage) => {
    return `assignments_daily_periods_${complexName}_${academicYear}_${stg}`.replace(/\s+/g, '_');
  };

  const loadDailyPeriods = async (stg = selectedDailyStage) => {
    const dKey = getDailyStageStorageKey(stg);
    try {
      const saved = localStorage.getItem(dKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setDailyRows(parsed);
          return;
        }
      }

      const remote = await getDailyPeriodsFromFirestore(complexName, academicYear, stg);
      if (remote && Array.isArray(remote.rows) && remote.rows.length > 0) {
        setDailyRows(remote.rows);
        if (remote.days) {
          setDailyDays(prev => prev.map(d => ({
            ...d,
            enabled: remote.days[d.key] !== undefined ? !!remote.days[d.key] : d.enabled
          })));
        }
        return;
      }
    } catch (e) {
      console.warn('Error loading daily periods:', e);
    }

    setDailyRows(getDefaultGradeRowsForStage(stg, stageGradesMap));
    setDailyDays(DEFAULT_DAYS);
  };

  // جلب قيمة "خطة الوزارة" الخاصة بالصف والمرحلة المختارة من شاشة "عدد الحصص اليومية" تلقائياً
  const extractPlanPeriodsForGrade = (rowsList: GradePeriodRow[], grd: string): number => {
    if (!Array.isArray(rowsList) || rowsList.length === 0) return 33;
    const cleanGrd = (grd || '').trim();
    const matched =
      rowsList.find(r => (r.gradeName || '').trim() === cleanGrd) ||
      rowsList.find(r => cleanGrd && ((r.gradeName || '').includes(cleanGrd) || cleanGrd.includes((r.gradeName || '').trim())));
    if (matched && matched.planPeriods !== undefined && matched.planPeriods !== null) {
      return Number(matched.planPeriods) || 0;
    }
    return Number(rowsList[0]?.planPeriods) || 33;
  };

  // حساب قيمة "خطة الوزارة" الثابتة مباشرة من شاشة "خطة الوزارة" للمواد الأصلية (بحيث إذا تم تعديل أي مادة فيها يثبت المجموع الجديد تلقائياً في نصاب الحصص)
  const ministryPlanPeriods = useMemo(() => {
    const defaultSubs = getDefaultSubjectsForSelection(
      studySystem,
      selectedStage,
      selectedGrade,
      secondaryTrack,
      selectedSemester,
      specialEdTrack
    );
    if (defaultSubs.length === 0) {
      return extractPlanPeriodsForGrade(
        selectedDailyStage === selectedStage && dailyRows.length > 0
          ? dailyRows
          : getDefaultGradeRowsForStage(selectedStage, stageGradesMap),
        selectedGrade
      );
    }
    return defaultSubs.reduce((sum, sub) => {
      const existingRecord = ministryPlanRecords.find(
        r =>
          r.section === selectedRelationSection &&
          r.stage === selectedStage &&
          r.grade === selectedGrade &&
          normalizeArabic(r.subject) === normalizeArabic(sub.name)
      );
      return sum + (existingRecord !== undefined ? Number(existingRecord.periods) : Number(sub.periods));
    }, 0);
  }, [
    studySystem,
    selectedStage,
    selectedGrade,
    secondaryTrack,
    selectedSemester,
    specialEdTrack,
    ministryPlanRecords,
    selectedRelationSection,
    selectedDailyStage,
    dailyRows,
    stageGradesMap
  ]);

  const handleDailyStageChange = (newStg: string) => {
    setSelectedDailyStage(newStg);
    loadDailyPeriods(newStg);
  };

  const toggleDailyDay = (dayKey: string) => {
    setDailyDays(prev => prev.map(d => d.key === dayKey ? { ...d, enabled: !d.enabled } : d));
  };

  const handleDailyPeriodChange = (rowId: string, dayKey: string, val: string) => {
    const numVal = val === '' ? '' : parseInt(val, 10);
    setDailyRows(prev => {
      const updated = prev.map(r => {
        if (r.id !== rowId) return r;
        const current = r.periods || { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' };
        return {
          ...r,
          periods: { ...current, [dayKey]: numVal }
        };
      });
      try {
        localStorage.setItem(getDailyStageStorageKey(selectedDailyStage), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleDailyPlanPeriodsChange = (rowId: string, val: string) => {
    const numVal = Math.max(0, parseInt(val, 10) || 0);
    setDailyRows(prev => {
      const updated = prev.map(r => r.id === rowId ? { ...r, planPeriods: numVal } : r);
      try {
        localStorage.setItem(getDailyStageStorageKey(selectedDailyStage), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleDeleteDailyRow = (rowId: string, gradeName: string) => {
    if (window.confirm(`هل أنت متأكد من حذف (${gradeName})؟`)) {
      const updated = dailyRows.filter(r => r.id !== rowId);
      setDailyRows(updated);
      try {
        localStorage.setItem(getDailyStageStorageKey(selectedDailyStage), JSON.stringify(updated));
      } catch {}
    }
  };

  const handleResetDailyRows = () => {
    const defaults = getDefaultGradeRowsForStage(selectedDailyStage, stageGradesMap);
    setDailyRows(defaults);
    setDailyDays(DEFAULT_DAYS);
    try {
      localStorage.setItem(getDailyStageStorageKey(selectedDailyStage), JSON.stringify(defaults));
    } catch {}
    setSuccessToast(`تمت استعادة صفوف والحصص اليومية الافتراضية لمرحلة (${selectedDailyStage})`);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const getDailyRowTotal = (row: GradePeriodRow): number => {
    let total = 0;
    if (!row) return 0;
    const safePeriods = row.periods || { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' };
    dailyDays.forEach(d => {
      if (d && d.enabled) {
        const val = safePeriods[d.key];
        if (typeof val === 'number') {
          total += val;
        }
      }
    });
    return total;
  };

  const handleSaveDailyPeriods = async () => {
    setIsSaving(true);
    setSuccessToast(null);

    const dKey = getDailyStageStorageKey(selectedDailyStage);
    try {
      localStorage.setItem(dKey, JSON.stringify(dailyRows));
      const daysRecord = dailyDays.reduce((acc, d) => ({ ...acc, [d.key]: d.enabled }), {} as Record<string, boolean>);
      await saveDailyPeriodsToFirestore({
        complexName,
        academicYear,
        stage: selectedDailyStage,
        days: daysRecord,
        rows: dailyRows.map(r => ({
          id: r.id,
          gradeName: r.gradeName,
          periods: r.periods,
          planPeriods: r.planPeriods
        }))
      });
      setSuccessToast(`تم حفظ عدد الحصص اليومية لمرحلة (${selectedDailyStage}) بنجاح!`);
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (e) {
      console.warn('Error saving daily periods:', e);
      setSuccessToast('تم الحفظ بنجاح محلياً!');
      setTimeout(() => setSuccessToast(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  // ========================================================
  // دوال إدارة شاشة العلاقات التدريسية وتوزيع حصص المعلمين (الخطوة 2)
  // ========================================================
  const handlePeriodChange = (rowId: string, dayKey: string, val: string) => {
    const numVal = val === '' ? '' : parseInt(val, 10);
    setRows(prev => {
      const updated = prev.map(row => {
        if (row.id === rowId) {
          const safePeriods = row.periods || { saturday: '', sunday: 5, monday: 5, tuesday: 5, wednesday: 5, thursday: 4, friday: '' };
          return {
            ...row,
            periods: {
              ...safePeriods,
              [dayKey]: numVal
            }
          };
        }
        return row;
      });
      try {
        const dKey = getDailyPeriodsStorageKey(selectedDailySection, selectedStage, selectedGrade);
        localStorage.setItem(dKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handlePlanPeriodsChange = (rowId: string, val: string) => {
    const num = Math.max(0, parseInt(val, 10) || 0);
    setRows(prev => {
      const updated = prev.map(row => row.id === rowId ? { ...row, planPeriods: num } : row);
      try {
        const dKey = getDailyPeriodsStorageKey(selectedDailySection, selectedStage, selectedGrade);
        localStorage.setItem(dKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const getRowTotal = (row: GradePeriodRow): number => {
    let total = 0;
    if (!row) return 0;
    const safePeriods = row.periods || { saturday: '', sunday: 5, monday: 5, tuesday: 5, wednesday: 5, thursday: 4, friday: '' };
    days.forEach(d => {
      if (d && d.enabled) {
        const val = safePeriods[d.key];
        if (typeof val === 'number') {
          total += val;
        }
      }
    });
    return total;
  };

  // ========================================================
  // دوال إدارة شاشة العلاقات التدريسية وتوزيع المواد على المعلمين (الخطوة 2)
  // ========================================================
  const isSubjectAssignedToTeacher = (teacher: TeacherSubjectRelation, subject: SubjectQuotaItem): boolean => {
    if (!teacher || !teacher.assignedSubjectIds) return false;
    return teacher.assignedSubjectIds.includes(subject.id) || teacher.assignedSubjectIds.includes(subject.name);
  };

  // جلب مواد أي صف بشكل متزامن من التخزين أو الافتراضي لحساب الإجمالي التراكمي واكتشاف التكرارات بدقة
  const getSubjectsForGradeSync = (
    sys: string,
    stg: string,
    grd: string,
    trk: string,
    sem: string,
    spTrack: string
  ): SubjectQuotaItem[] => {
    if (stg === selectedStage && grd === selectedGrade && subjectsList.length > 0) {
      return subjectsList;
    }
    try {
      const key = getSubjectsStorageKey(sys, stg, grd, trk, sem, spTrack);
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return getDefaultSubjectsForSelection(sys, stg, grd, trk, sem, spTrack);
  };

  // دمج معلمي المرحلة والقسم والمسار المحدد + المعلمين المكملين + معلمي العجز مع بياناتهم المحفوظة للصف والفصل المحدد
  const buildMergedGradeRelations = (
    stg: string,
    grd: string,
    existingList: TeacherSubjectRelation[],
    staffList: TeacherRecord[],
    quotas: Record<string, number>,
    stageComplementaryList: TeacherSubjectRelation[] = [],
    sec = selectedRelationSection,
    sys = studySystem,
    cls = selectedClassroom,
    stageDeficitList: TeacherSubjectRelation[] = []
  ): TeacherSubjectRelation[] => {
    const stageStaff = staffList.filter(t => {
      const secMatches = sectionMatchesStaff(t.section, sec, t.stage);
      const stgMatches = stageMatchesStaff(t.stage, stg);
      const trkMatches = teacherMatchesTrack(t, sys);
      return secMatches && stgMatches && trkMatches;
    });

    const validStageStaffNames = new Set(stageStaff.map(t => t.name.trim()));
    const validAllSectionStaffNames = new Set(
      staffList
        .filter(t => sectionMatchesStaff(t.section, sec, t.stage) && teacherMatchesTrack(t, sys))
        .map(t => t.name.trim())
    );

    const existingMap = new Map<string, TeacherSubjectRelation>();
    existingList.forEach(item => {
      const tName = (item.teacherName || '').trim();
      if (item.isDeficit || validAllSectionStaffNames.has(tName)) {
        existingMap.set(tName, item);
      }
    });

    const mergedList: TeacherSubjectRelation[] = [];

    stageStaff.forEach((t, idx) => {
      const tName = t.name.trim();
      const existing = existingMap.get(tName);
      const syncedQuota = quotas[tName] || existing?.targetQuota || Math.min(35, Math.max(1, Number(t.quota) || 24));
      if (existing) {
        mergedList.push({
          ...existing,
          stage: stg,
          grade: grd,
          targetQuota: syncedQuota,
          subjectSpecialization: t.subject || t.specialization || existing.subjectSpecialization || 'مادة عامة'
        });
        existingMap.delete(tName);
      } else {
        mergedList.push({
          id: `rel_${t.id || t.jobNum || idx}_${stg}_${grd}_${cls}`,
          teacherId: t.id || t.jobNum || t.name,
          teacherName: t.name,
          subjectSpecialization: t.subject || t.specialization || 'مادة عامة',
          stage: stg,
          grade: grd,
          targetQuota: syncedQuota,
          assignedSubjectIds: [],
          isComplementary: false
        });
      }
    });

    // إضافة المعلمين المكملين ومعلمي العجز المحفوظين في هذا الصف أو المضافين في هذه المرحلة (بنفس القسم والمسار)
    const addedExtraNames = new Set<string>();
    existingMap.forEach(item => {
      const tName = item.teacherName.trim();
      if (
        item.isDeficit ||
        (item.isComplementary && validAllSectionStaffNames.has(tName) && !validStageStaffNames.has(tName))
      ) {
        mergedList.push({
          ...item,
          stage: stg,
          grade: grd,
          targetQuota: quotas[tName] || item.targetQuota || 24
        });
        addedExtraNames.add(tName);
      }
    });

    stageComplementaryList.forEach(comp => {
      const tName = comp.teacherName.trim();
      if (
        !addedExtraNames.has(tName) &&
        !mergedList.some(m => m.teacherName.trim() === tName) &&
        validAllSectionStaffNames.has(tName)
      ) {
        mergedList.push({
          ...comp,
          id: `comp_${comp.teacherId || tName}_${stg}_${grd}_${cls}`,
          stage: stg,
          grade: grd,
          targetQuota: quotas[tName] || comp.targetQuota || 24,
          assignedSubjectIds: []
        });
        addedExtraNames.add(tName);
      }
    });

    stageDeficitList.forEach(defItem => {
      const tName = defItem.teacherName.trim();
      if (!addedExtraNames.has(tName) && !mergedList.some(m => m.teacherName.trim() === tName)) {
        mergedList.push({
          ...defItem,
          id: `def_rel_${defItem.deficitRecordId || defItem.teacherId || tName}_${stg}_${grd}_${cls}`,
          stage: stg,
          grade: grd,
          targetQuota: quotas[tName] || defItem.targetQuota || 24,
          assignedSubjectIds: []
        });
        addedExtraNames.add(tName);
      }
    });

    return mergedList;
  };

  // حفظ الخريطة الشاملة للعلاقات محلياً وفي الحالة
  const persistMasterToLocalStorage = (
    nextAllMap: Record<string, TeacherSubjectRelation[]>,
    nextQuotasMap: Record<string, number>,
    sys = studySystem,
    sem = selectedSemester,
    currentGradeKey?: string,
    sec = selectedRelationSection,
    spTrack = specialEdTrack
  ) => {
    try {
      const masterKey = getMasterRelationsStorageKey(sys, sem, sec, spTrack);
      const records = Object.entries(nextAllMap).map(([gradeKey, relations]) => {
        const { stage, grade, classroom } = parseGradeKey(gradeKey);
        return { gradeKey, stage, grade, classroom, relations };
      });
      localStorage.setItem(masterKey, JSON.stringify({ records, quotas: nextQuotasMap }));
      if (currentGradeKey && nextAllMap[currentGradeKey]) {
        const { stage: stg, grade: grd, classroom: cls } = parseGradeKey(currentGradeKey);
        const gKey = getRelationsStorageKey(sys, stg, grd, sem, sec, spTrack, cls);
        localStorage.setItem(gKey, JSON.stringify(nextAllMap[currentGradeKey]));
      }
      // مزامنة تلقائية دائمة للعلاقات التدريسية مع Firestore حتى لا تضيع عند إغلاق المتصفح
      if (records.length > 0) {
        const prevTimer = cloudDebounceTimersRef.current.get(`master_${masterKey}`);
        if (prevTimer) clearTimeout(prevTimer);
        const timer = setTimeout(() => {
          saveDailyTeacherRowsToFirestore(masterKey, records).catch(() => {});
          cloudDebounceTimersRef.current.delete(`master_${masterKey}`);
        }, 1200);
        cloudDebounceTimersRef.current.set(`master_${masterKey}`, timer);
      }
    } catch {}
  };

  const loadTeacherRelations = async (
    sys = studySystem,
    stg = selectedStage,
    grd = selectedGrade,
    sem = selectedSemester,
    silent = true,
    fetchRemote = false,
    sec = selectedRelationSection,
    spTrack = specialEdTrack,
    cls = selectedClassroom
  ) => {
    const masterKey = getMasterRelationsStorageKey(sys, sem, sec, spTrack);
    const targetGradeKey = makeGradeKey(stg, grd, cls);

    let allStaff = registeredStaff;
    if (allStaff.length === 0 || fetchRemote) {
      allStaff = await getAllStaffTeachers(complexName, academicYear);
      setRegisteredStaff(allStaff);
    }

    let nextAllMap: Record<string, TeacherSubjectRelation[]> = { ...allGradeRelations };
    let nextQuotas: Record<string, number> = { ...teacherQuotasMap };

    const normalizeGradeKey = (rawKey: string) => {
      const parsed = parseGradeKey(rawKey);
      return makeGradeKey(parsed.stage, parsed.grade, parsed.classroom);
    };

    if (fetchRemote || Object.keys(nextAllMap).length === 0 || loadedMasterKeyRef.current !== masterKey) {
      nextAllMap = {};
      nextQuotas = {};

      // 1. القراءة من التخزين المحلي الشامل
      try {
        const savedMaster = localStorage.getItem(masterKey);
        if (savedMaster) {
          const parsed = JSON.parse(savedMaster);
          if (parsed && Array.isArray(parsed.records)) {
            parsed.records.forEach((rec: any) => {
              if (rec && rec.gradeKey && Array.isArray(rec.relations)) {
                const normKey = normalizeGradeKey(rec.gradeKey);
                nextAllMap[normKey] = rec.relations;
              }
            });
          }
          if (parsed && parsed.quotas && typeof parsed.quotas === 'object') {
            nextQuotas = { ...parsed.quotas };
          }
        }
      } catch {}

      // 2. إذا لم تتوفر محلياً، الجلب من فايربيس
      if (Object.keys(nextAllMap).length === 0) {
        try {
          const remoteRows = await getDailyTeacherRowsFromFirestore(masterKey);
          if (remoteRows && Array.isArray(remoteRows)) {
            remoteRows.forEach((rec: any) => {
              if (rec && rec.gradeKey && Array.isArray(rec.relations)) {
                const normKey = normalizeGradeKey(rec.gradeKey);
                nextAllMap[normKey] = rec.relations;
                rec.relations.forEach((r: TeacherSubjectRelation) => {
                  if (r.teacherName && r.targetQuota) {
                    nextQuotas[r.teacherName.trim()] = r.targetQuota;
                  }
                });
              }
            });
          }
        } catch (e) {
          console.warn('Error loading master teacher relations:', e);
        }
      }

      // 3. استيراد أي مفاتيح صفوف/فصول فردية محفوظة مسبقاً غير موجودة في الشامل (مع دعم المفاتيح القديمة بدون فصل)
      for (const stageItem of stageOptions) {
        const gradesOfStage = stageGradesMap[stageItem] || STAGE_GRADES_MAP[stageItem] || [];
        for (const gradeItem of gradesOfStage) {
          const gradeClsList = getClassroomOptionsForSelection(sec, sys, stageItem, gradeItem, secondaryTrack);
          const clsCandidates = gradeClsList.length > 0 ? gradeClsList : [defaultClassroomLabel];
          for (const clsItem of clsCandidates) {
            const gKeyStr = makeGradeKey(stageItem, gradeItem, clsItem);
            if (!nextAllMap[gKeyStr]) {
              try {
                const singleKey = getRelationsStorageKey(sys, stageItem, gradeItem, sem, sec, spTrack, clsItem);
                const legacyKey = clsItem === defaultClassroomLabel
                  ? getRelationsStorageKey(sys, stageItem, gradeItem, sem, sec, spTrack, '')
                  : '';
                const singleSaved = localStorage.getItem(singleKey) || (legacyKey ? localStorage.getItem(legacyKey) : null);
                if (singleSaved) {
                  const parsedSingle = JSON.parse(singleSaved);
                  if (Array.isArray(parsedSingle) && parsedSingle.length > 0) {
                    nextAllMap[gKeyStr] = parsedSingle;
                    parsedSingle.forEach((r: TeacherSubjectRelation) => {
                      if (r.teacherName && r.targetQuota && !nextQuotas[r.teacherName.trim()]) {
                        nextQuotas[r.teacherName.trim()] = r.targetQuota;
                      }
                    });
                  }
                }
              } catch {}
            }
          }
        }
      }

      loadedMasterKeyRef.current = masterKey;
    }

    // جمع المعلمين المكملين ومعلمي العجز المضافين في نفس المرحلة ليستمر ظهورهم في كافة صفوف وفصول نفس المرحلة
    const stageComplementaryList: TeacherSubjectRelation[] = [];
    const stageDeficitList: TeacherSubjectRelation[] = [];
    const seenComp = new Set<string>();
    const seenDef = new Set<string>();
    Object.entries(nextAllMap).forEach(([gKey, list]) => {
      const { stage: gStg } = parseGradeKey(gKey);
      if (gStg === stg && Array.isArray(list)) {
        list.forEach(item => {
          const itemName = (item.teacherName || '').trim();
          if (item.isComplementary && !seenComp.has(itemName)) {
            seenComp.add(itemName);
            stageComplementaryList.push(item);
          }
          if (item.isDeficit && !seenDef.has(itemName)) {
            seenDef.add(itemName);
            stageDeficitList.push(item);
          }
        });
      }
    });

    const existingForGrade = nextAllMap[targetGradeKey] || [];
    const mergedCurrent = buildMergedGradeRelations(
      stg,
      grd,
      existingForGrade,
      allStaff,
      nextQuotas,
      stageComplementaryList,
      sec,
      sys,
      cls,
      stageDeficitList
    );

    nextAllMap[targetGradeKey] = mergedCurrent;
    mergedCurrent.forEach(r => {
      if (!nextQuotas[r.teacherName.trim()]) {
        nextQuotas[r.teacherName.trim()] = r.targetQuota;
      }
    });

    setTeacherQuotasMap(nextQuotas);
    setAllGradeRelations(nextAllMap);
    setTeacherRelations(mergedCurrent);

    if (!silent) {
      setSuccessToast(`تم تحميل معلّمي قسم (${sec}) لمرحلة (${stg}) وصف (${grd}) - (${cls})`);
      setTimeout(() => setSuccessToast(null), 3000);
    }
  };

  // الحساب الشامل للتراكمي (بمجموع عدد حصص كل مادة مسندة) والتحقق المباشر للرسائل التنبيهية الثلاث عبر كافة الصفوف والفصول
  const relationValidation = useMemo(() => {
    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const effectiveMap: Record<string, TeacherSubjectRelation[]> = {
      ...allGradeRelations,
      [currentGradeKey]: teacherRelations
    };

    const teacherStatsMap: Record<string, {
      teacherName: string;
      targetQuota: number;
      totalAssigned: number;
      currentGradeAssigned: number;
      otherGradesAssigned: number;
      breakdown: Array<{ stage: string; grade: string; classroom: string; count: number }>;
    }> = {};

    const duplicateSubjectAlerts: Array<{
      gradeKey: string;
      stage: string;
      grade: string;
      classroom: string;
      subjectId: string;
      subjectName: string;
      teacherNames: string[];
    }> = [];

    const currentGradeDuplicateSubjectIds = new Set<string>();

    Object.entries(effectiveMap).forEach(([gKey, list]) => {
      if (!Array.isArray(list) || list.length === 0) return;
      const { stage: gStg, grade: gGrd, classroom: gCls } = parseGradeKey(gKey);
      if (!gStg || !gGrd) return;

      const gradeSubjects = getSubjectsForGradeSync(
        studySystem,
        gStg,
        gGrd,
        secondaryTrack,
        selectedSemester,
        specialEdTrack
      );

      // 1. فحص تكرار إسناد نفس المادة لأكثر من معلم داخل نفس الصف والفصل
      gradeSubjects.forEach(subj => {
        const owners = list.filter(rel => isSubjectAssignedToTeacher(rel, subj));
        if (owners.length > 1) {
          duplicateSubjectAlerts.push({
            gradeKey: gKey,
            stage: gStg,
            grade: gGrd,
            classroom: gCls,
            subjectId: subj.id,
            subjectName: subj.name,
            teacherNames: owners.map(o => o.teacherName)
          });
          if (gKey === currentGradeKey) {
            currentGradeDuplicateSubjectIds.add(subj.id);
            currentGradeDuplicateSubjectIds.add(subj.name);
          }
        }
      });

      // 2. تجميع عدد الحصص الفعلي المسند لكل معلم عبر الصفوف والفصول (بجمع نصاب حصص كل مادة محددة مثل الرياضيات = 5)
      list.forEach(rel => {
        const tName = rel.teacherName.trim();
        const quota = teacherQuotasMap[tName] || rel.targetQuota || 24;
        if (!teacherStatsMap[tName]) {
          teacherStatsMap[tName] = {
            teacherName: rel.teacherName,
            targetQuota: quota,
            totalAssigned: 0,
            currentGradeAssigned: 0,
            otherGradesAssigned: 0,
            breakdown: []
          };
        } else {
          teacherStatsMap[tName].targetQuota = quota;
        }

        let countInGrade = 0;
        if (gradeSubjects.length > 0) {
          countInGrade = gradeSubjects
            .filter(s => isSubjectAssignedToTeacher(rel, s))
            .reduce((sum, s) => sum + (Number(s.periods) || 0), 0);
        } else {
          countInGrade = (rel.assignedSubjectIds || []).length;
        }

        teacherStatsMap[tName].totalAssigned += countInGrade;
        if (gKey === currentGradeKey) {
          teacherStatsMap[tName].currentGradeAssigned += countInGrade;
        } else if (countInGrade > 0) {
          teacherStatsMap[tName].otherGradesAssigned += countInGrade;
          teacherStatsMap[tName].breakdown.push({
            stage: gStg,
            grade: gGrd,
            classroom: gCls,
            count: countInGrade
          });
        }
      });
    });

    const exceededQuotaAlerts: Array<{ teacherName: string; totalAssigned: number; targetQuota: number }> = [];
    const incompleteQuotaAlerts: Array<{ teacherName: string; totalAssigned: number; targetQuota: number; remaining: number }> = [];
    let totalAssignedOverall = 0;

    Object.values(teacherStatsMap).forEach(stat => {
      totalAssignedOverall += stat.totalAssigned;
      if (stat.totalAssigned > stat.targetQuota) {
        exceededQuotaAlerts.push({
          teacherName: stat.teacherName,
          totalAssigned: stat.totalAssigned,
          targetQuota: stat.targetQuota
        });
      } else if (stat.totalAssigned > 0 && stat.totalAssigned < stat.targetQuota) {
        incompleteQuotaAlerts.push({
          teacherName: stat.teacherName,
          totalAssigned: stat.totalAssigned,
          targetQuota: stat.targetQuota,
          remaining: stat.targetQuota - stat.totalAssigned
        });
      }
    });

    const hasBlockingRelationAlerts =
      exceededQuotaAlerts.length > 0 ||
      duplicateSubjectAlerts.length > 0 ||
      incompleteQuotaAlerts.length > 0;

    return {
      teacherStatsMap,
      exceededQuotaAlerts,
      duplicateSubjectAlerts,
      incompleteQuotaAlerts,
      currentGradeDuplicateSubjectIds,
      hasBlockingRelationAlerts,
      totalAssignedOverall
    };
  }, [allGradeRelations, teacherRelations, teacherQuotasMap, subjectsList, selectedStage, selectedGrade, selectedClassroom, studySystem, selectedSemester, secondaryTrack, specialEdTrack]);

  const getTeacherAssignedPeriods = (teacher: TeacherSubjectRelation): number => {
    if (!teacher) return 0;
    const stat = relationValidation.teacherStatsMap[teacher.teacherName.trim()];
    if (stat) return stat.totalAssigned;
    if (!teacher.assignedSubjectIds || teacher.assignedSubjectIds.length === 0) return 0;
    return subjectsList
      .filter(s => isSubjectAssignedToTeacher(teacher, s))
      .reduce((sum, s) => sum + (Number(s.periods) || 0), 0);
  };

  const handleRelationQuotaChange = (relationId: string, newQuota: number) => {
    const targetTeacher = teacherRelations.find(r => r.id === relationId);
    if (!targetTeacher) return;
    const tName = targetTeacher.teacherName.trim();
    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);

    const nextQuotas = {
      ...teacherQuotasMap,
      [tName]: newQuota
    };

    const mergedSource: Record<string, TeacherSubjectRelation[]> = {
      ...allGradeRelations,
      [currentGradeKey]: teacherRelations
    };
    const nextAllMap: Record<string, TeacherSubjectRelation[]> = {};
    Object.entries(mergedSource).forEach(([gKey, list]) => {
      nextAllMap[gKey] = list.map(r => r.teacherName.trim() === tName ? { ...r, targetQuota: newQuota } : r);
    });

    setTeacherQuotasMap(nextQuotas);
    setAllGradeRelations(nextAllMap);
    setTeacherRelations(nextAllMap[currentGradeKey] || []);
    syncTeacherQuotaToStaff(tName, newQuota, targetTeacher.teacherId);
  };

  const handleToggleSubject = (relationId: string, subject: SubjectQuotaItem) => {
    const currentTeacher = teacherRelations.find(r => r.id === relationId);
    if (!currentTeacher) return;

    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const isCurrentlyAssigned = isSubjectAssignedToTeacher(currentTeacher, subject);

    const updatedCurrentList = teacherRelations.map(r => {
      if (r.id !== relationId) return r;
      if (isCurrentlyAssigned) {
        return {
          ...r,
          assignedSubjectIds: (r.assignedSubjectIds || []).filter(id => id !== subject.id && id !== subject.name)
        };
      } else {
        return {
          ...r,
          assignedSubjectIds: [...(r.assignedSubjectIds || []), subject.id]
        };
      }
    });

    const nextAllMap: Record<string, TeacherSubjectRelation[]> = {
      ...allGradeRelations,
      [currentGradeKey]: updatedCurrentList
    };

    setTeacherRelations(updatedCurrentList);
    setAllGradeRelations(nextAllMap);
  };

  const handleAddTeacher = () => {
    if (!newTeacherName.trim()) return;

    if (currentStep === 2) {
      if (teacherRelations.some(r => r.teacherName.trim() === newTeacherName.trim())) {
        setSuccessToast(`المعلم (${newTeacherName}) مضاف بالفعل!`);
        setTimeout(() => setSuccessToast(null), 3000);
        return;
      }
      const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
      const tName = newTeacherName.trim();
      const quotaVal = Math.min(35, Math.max(1, newTeacherQuota || 24));
      const newRelation: TeacherSubjectRelation = {
        id: `rel_${selectedStaffTeacherId || Date.now()}_${Date.now()}`,
        teacherId: selectedStaffTeacherId || newTeacherName,
        teacherName: newTeacherName,
        subjectSpecialization: newTeacherSubject || 'مادة عامة',
        stage: selectedStage,
        grade: selectedGrade,
        targetQuota: quotaVal,
        assignedSubjectIds: [],
        isComplementary: false
      };
      const updated = [...teacherRelations, newRelation];
      const nextQuotas = { ...teacherQuotasMap, [tName]: quotaVal };
      const nextAllMap = { ...allGradeRelations, [currentGradeKey]: updated };
      setTeacherQuotasMap(nextQuotas);
      setAllGradeRelations(nextAllMap);
      setTeacherRelations(updated);
      syncTeacherQuotaToStaff(tName, quotaVal, selectedStaffTeacherId || undefined);
    } else {
      const newRow: GradePeriodRow = {
        id: `row_${Date.now()}`,
        teacherName: newTeacherName,
        gradeName: `${newTeacherName} (${newTeacherSubject || 'مادة عامة'})`,
        section: selectedDailySection,
        stage: selectedStage,
        planPeriods: 24,
        periods: {
          saturday: '',
          sunday: 5,
          monday: 5,
          tuesday: 5,
          wednesday: 5,
          thursday: 4,
          friday: ''
        }
      };
      setRows(prev => [...prev, newRow]);
    }

    setShowAddTeacherModal(false);
    setSelectedStaffTeacherId('');
    setNewTeacherName('');
    setNewTeacherSubject('');
    setSuccessToast(`تمت إضافة المعلم (${newTeacherName}) بنجاح!`);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const handleOpenComplementaryModal = () => {
    const otherStages = stageOptions.filter(stg => stg !== selectedStage);
    const initialStage = otherStages[0] || (selectedStage === 'ابتدائي' ? 'متوسط' : 'ابتدائي');
    setComplementaryStage(initialStage);
    setSelectedComplementaryTeacherId('');
    setComplementaryQuota(24);
    setShowComplementaryModal(true);
  };

  const handleOpenDeficitModal = () => {
    if (selectedRelationSection) setDeficitSection(selectedRelationSection);
    if (studySystem) setDeficitTrack(studySystem);
    if (selectedStage && selectedStage !== 'جميع المراحل') {
      setDeficitStage(selectedStage);
    }
    if (selectedGrade) setDeficitGrade(selectedGrade);
    setDeficitQuota(24);
    setDeficitNote('');
    setShowDeficitModal(true);
  };

  const handleAddComplementaryTeacher = () => {
    if (!selectedComplementaryTeacherId) return;
    const found = registeredStaff.find(
      t => (t.id && t.id === selectedComplementaryTeacherId) || t.jobNum === selectedComplementaryTeacherId || t.name === selectedComplementaryTeacherId
    );
    if (!found) return;

    if (teacherRelations.some(r => r.teacherName.trim() === found.name.trim())) {
      setSuccessToast(`المعلم (${found.name}) مضاف بالفعل في هذا الصف!`);
      setTimeout(() => setSuccessToast(null), 3000);
      return;
    }

    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const tName = found.name.trim();
    const quotaVal = Math.min(35, Math.max(1, complementaryQuota || Number(found.quota) || 24));

    const newRow: TeacherSubjectRelation = {
      id: `comp_${found.id || found.jobNum || Date.now()}_${Date.now()}`,
      teacherId: found.id || found.jobNum || found.name,
      teacherName: found.name,
      subjectSpecialization: found.subject || found.specialization || 'مادة عامة',
      stage: selectedStage,
      grade: selectedGrade,
      isComplementary: true,
      originalStage: complementaryStage,
      targetQuota: quotaVal,
      assignedSubjectIds: []
    };

    const updated = [...teacherRelations, newRow];
    const nextQuotas = { ...teacherQuotasMap, [tName]: quotaVal };
    const nextAllMap = { ...allGradeRelations, [currentGradeKey]: updated };
    setTeacherQuotasMap(nextQuotas);
    setAllGradeRelations(nextAllMap);
    setTeacherRelations(updated);
    syncTeacherQuotaToStaff(tName, quotaVal, found.id || found.jobNum);

    setSelectedComplementaryTeacherId('');
    setShowComplementaryModal(false);
    setSuccessToast(`تمت إضافة المعلم المكمل (${found.name}) من مرحلة (${complementaryStage}) بنجاح! يمكنك الآن تحديد المواد له.`);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const handleDeleteRelationRow = (relationId: string, teacherName: string) => {
    if (window.confirm(`هل أنت متأكد من إزالة المعلم (${teacherName}) من علاقات مرحلة (${selectedStage})؟`)) {
      const tName = teacherName.trim();
      const targetRow = teacherRelations.find(r => r.id === relationId || r.teacherName.trim() === tName);
      const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
      const mergedSource: Record<string, TeacherSubjectRelation[]> = {
        ...allGradeRelations,
        [currentGradeKey]: teacherRelations
      };
      const nextAllMap: Record<string, TeacherSubjectRelation[]> = {};
      Object.entries(mergedSource).forEach(([gKey, list]) => {
        const [gStg] = gKey.split('__');
        if (gStg === selectedStage) {
          nextAllMap[gKey] = list.filter(r => r.teacherName.trim() !== tName && r.id !== relationId);
        } else {
          nextAllMap[gKey] = list;
        }
      });

      if (targetRow?.isDeficit) {
        const recId = targetRow.deficitRecordId || targetRow.teacherId;
        if (recId) {
          setDeficitRecords(prev => prev.filter(rec => rec.id !== recId));
        }
      }

      setAllGradeRelations(nextAllMap);
      setTeacherRelations(nextAllMap[currentGradeKey] || []);
      setSuccessToast(`تمت إزالة المعلم (${teacherName})`);
      setTimeout(() => setSuccessToast(null), 3000);
    }
  };

  const handleResetTeacherRelations = () => {
    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const stageStaff = registeredStaff.filter(t => {
      const secMatches = sectionMatchesStaff(t.section, selectedRelationSection, t.stage);
      const stgMatches = stageMatchesStaff(t.stage, selectedStage);
      const trkMatches = teacherMatchesTrack(t, studySystem);
      return secMatches && stgMatches && trkMatches;
    });

    const defaults: TeacherSubjectRelation[] = stageStaff.map((t, idx) => {
      const tName = t.name.trim();
      return {
        id: `rel_reset_${t.id || t.jobNum || idx}_${Date.now()}`,
        teacherId: t.id || t.jobNum || t.name,
        teacherName: t.name,
        subjectSpecialization: t.subject || t.specialization || 'مادة عامة',
        stage: selectedStage,
        grade: selectedGrade,
        targetQuota: teacherQuotasMap[tName] || Math.min(35, Math.max(1, Number(t.quota) || 24)),
        assignedSubjectIds: [],
        isComplementary: false
      };
    });

    const nextAllMap = { ...allGradeRelations, [currentGradeKey]: defaults };
    setAllGradeRelations(nextAllMap);
    setTeacherRelations(defaults);
    setSuccessToast(`تمت استعادة معلّمي قسم (${selectedRelationSection}) لصف (${selectedGrade}) دون إسناد مواد`);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const handleSaveTeacherRelations = async () => {
    if (dynamicClassroomOptions.length === 0 || !selectedClassroom) {
      setSuccessToast('لا توجد فصول مسجلة لهذا الصف في بطاقة إحصاء الفصول والطلاب — يرجى إضافته أولاً.');
      setTimeout(() => setSuccessToast(null), 4000);
      return;
    }

    if (relationValidation.hasBlockingRelationAlerts) {
      setShowRelationErrorsModal(true);
      return;
    }

    setIsSaving(true);
    setSuccessToast(null);

    const currentGradeKey = makeGradeKey(selectedStage, selectedGrade, selectedClassroom);
    const nextAllMap = { ...allGradeRelations, [currentGradeKey]: teacherRelations };
    const masterKey = getMasterRelationsStorageKey(studySystem, selectedSemester, selectedRelationSection, specialEdTrack);
    const singleKey = getRelationsStorageKey(studySystem, selectedStage, selectedGrade, selectedSemester, selectedRelationSection, specialEdTrack, selectedClassroom);

    const records = Object.entries(nextAllMap).map(([gradeKey, relations]) => {
      const { stage, grade, classroom } = parseGradeKey(gradeKey);
      return { gradeKey, stage, grade, classroom, relations };
    });

    // مزامنة نصاب كافة المعلمين الظاهرين تلقائياً مع بطاقة بيانات الكادر التعليمي
    teacherRelations.forEach(rel => {
      if (rel.teacherName && rel.targetQuota) {
        syncTeacherQuotaToStaff(rel.teacherName, rel.targetQuota, rel.teacherId);
      }
    });

    try {
      persistMasterToLocalStorage(nextAllMap, teacherQuotasMap, studySystem, selectedSemester, currentGradeKey, selectedRelationSection, specialEdTrack);
      await saveDailyTeacherRowsToFirestore(masterKey, records);
      await saveDailyTeacherRowsToFirestore(singleKey, teacherRelations);
      setSuccessToast(`تم حفظ العلاقات التدريسية لقسم (${selectedRelationSection}) - (${selectedGrade} / ${selectedClassroom}) ومزامنة أنصبة المعلمين بنجاح!`);
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (e) {
      console.warn('Firestore error, saved locally:', e);
      setSuccessToast('تم الحفظ بنجاح محلياً!');
      setTimeout(() => setSuccessToast(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const stepsList = [
    { num: 1, label: 'الإعدادات العامة' },
    { num: 2, label: 'العلاقات التدريسية' },
    { num: 3, label: 'حجز مكان في الجدول' },
    { num: 4, label: 'جدول الحصص' }
  ];

  const step1SubTabs = [
    'خطة الوزارة',
    'نصاب الحصص للمواد',
    'عدد الحصص اليومية',
    'أوقات الفسح'
  ];

  const step3SubTabs = [
    'مجموعات المعلمين',
    'حجز حصص لمادة',
    'حجز حصص لمعلمين'
  ];

  const currentSubTabs = currentStep === 1 ? step1SubTabs : currentStep === 3 ? step3SubTabs : [];

  const handleStepSelect = (num: number) => {
    setCurrentStep(num);
    if (num === 1) {
      setActiveSubTab('نصاب الحصص للمواد');
    } else if (num === 3) {
      setActiveSubTab('مجموعات المعلمين');
    }
  };

  const modalContent = (
    <div 
      className="screen-enter fixed inset-0 z-[9999] bg-white w-screen h-screen overflow-hidden flex flex-col overscroll-contain" 
      dir="rtl"
    >
      {/* بطاقة النافذة الرئيسية - ملء الشاشة بالكامل */}
      <div className="relative w-full h-full bg-white overflow-hidden flex flex-col justify-between overscroll-contain">
        
        {/* 1. شريط العنوان العلوي */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2 shadow-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 sm:p-2 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-800">
                  الاسنادات
                </h1>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {currentStep === 2 ? 'العلاقات التدريسية' : currentStep === 1 || currentStep === 3 ? activeSubTab : (stepsList.find(s => s.num === currentStep)?.label || activeSubTab)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold">
                <span>{complexName}</span>
                <span>•</span>
                <span>العام الدراسي: {academicYear}</span>
                {currentStep === 2 ? (
                  <>
                    <span>•</span>
                    <span className="text-blue-700 font-extrabold">{selectedRelationSection} • {studySystem} • {selectedStage} - {selectedGrade} - {selectedClassroom || 'لا توجد فصول مسجلة'} ({teacherRelations.length} معلمين)</span>
                  </>
                ) : currentStep === 1 && activeSubTab === 'نصاب الحصص للمواد' ? (
                  <>
                    <span>•</span>
                    <span className="text-blue-700 font-extrabold">{selectedStage} - {selectedGrade} ({totalSubjectPeriods} حصة)</span>
                  </>
                ) : currentStep === 1 && activeSubTab === 'عدد الحصص اليومية' ? (
                  <>
                    <span>•</span>
                    <span className="text-blue-700 font-extrabold">{selectedDailyStage} ({dailyRows.length} صفوف)</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {successToast && (
              <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 animate-in fade-in">
                <Check size={14} className="text-emerald-600" />
                <span>{successToast}</span>
              </div>
            )}

            <button
              type="button"
              onClick={onBack}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer flex items-center justify-center"
              title="إغلاق النافذة (Esc)"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* 2. المحتوى الداخلي القابل للتمرير */}
        <div className={`flex-1 overflow-y-auto px-4 sm:px-6 overscroll-contain custom-scrollbar ${currentStep === 2 ? 'py-2 space-y-2' : 'py-3.5 space-y-3.5'}`}>
          
          {/* شريط الخطوات الأربعة العلوي */}
          <div className={`bg-slate-50/85 rounded-2xl border border-slate-200/90 shadow-xs ${currentStep === 2 ? 'px-3 py-2' : 'p-3 sm:p-4'}`}>
            <div className="flex items-center justify-between w-full relative">
              {stepsList.map((st, index) => {
                const isActive = currentStep === st.num;
                const isCompleted = currentStep > st.num;
                return (
                  <React.Fragment key={st.num}>
                    {index > 0 && (
                      <div className="flex-1 h-[2px] bg-slate-200 mx-2 sm:mx-4 rounded-full overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{ scaleX: currentStep >= st.num ? 1 : 0 }}
                          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full w-full bg-gradient-to-l from-blue-600 to-indigo-500 origin-right"
                        />
                      </div>
                    )}
                    
                    <motion.div 
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => handleStepSelect(st.num)}
                      className="flex items-center gap-1.5 sm:gap-2.5 cursor-pointer group"
                    >
                      <motion.div 
                        animate={isActive ? { scale: 1.08 } : { scale: 1 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                        className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                          isActive 
                            ? 'border-2 border-blue-600 text-white bg-gradient-to-br from-blue-600 to-indigo-600 shadow-md shadow-blue-500/25 ring-4 ring-blue-100' 
                            : isCompleted
                            ? 'border-2 border-blue-500 text-blue-600 bg-blue-50'
                            : 'border border-slate-300 text-slate-400 bg-white group-hover:border-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        {st.num}
                      </motion.div>
                      <span className={`text-xs sm:text-sm font-bold transition-colors select-none ${
                        isActive ? 'text-blue-950 font-black' : 'text-slate-600 group-hover:text-slate-900'
                      }`}>
                        {st.label}
                      </span>
                    </motion.div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* شريط التبويبات الفرعية في الخطوة 1 والخطوة 3 */}
          {(currentStep === 1 || currentStep === 3) && (
            <div className="bg-white rounded-xl border border-slate-200 p-1.5 shadow-xs overflow-x-auto scrollbar-none">
              <div className="flex items-center gap-1.5 min-w-max">
                {currentSubTabs.map((tab) => {
                  const isSelected = activeSubTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveSubTab(tab)}
                      className={`relative px-3.5 sm:px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer select-none ${
                        isSelected
                          ? 'text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="assignmentsSubTabPill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-l from-slate-900 to-blue-950 shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{tab}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* شريط الخطوة 2: العلاقات التدريسية */}
          {currentStep === 2 && (
            <div className="step-panel-enter pro-surface-card bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between flex-wrap gap-2 shadow-2xs">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-xs shadow-xs shrink-0">
                  2
                </div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                  <span>العلاقات التدريسية وتوزيع حصص المواد على المعلمين</span>
                  <span className="text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">
                    الكادر التعليمي
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="text-xs text-slate-700 hover:text-slate-900 font-bold bg-slate-50 hover:bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 transition-colors cursor-pointer shadow-2xs"
              >
                العودة لـ الخطوة 1: الإعدادات العامة ←
              </button>
            </div>
          )}

          {/* ======================================================== */}
          {/* تبويب: "خطة الوزارة" (الجديد في الإعدادات العامة) */}
          {/* ======================================================== */}
          {currentStep === 1 && activeSubTab === 'خطة الوزارة' && (
            <div key="panel_step1_ministry_plan" className="step-panel-enter space-y-4">
              
              {/* شريط الفلاتر العلوي لخطة الوزارة */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <BookOpen size={18} className="text-blue-600" />
                    <span>إدخال وتعديل خطة الوزارة (القسم، المرحلة، الصف، المادة، وعدد الحصص اليدوي)</span>
                  </div>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                    {ministryPlanSection} • {ministryPlanStage} • {ministryPlanGrade} • {ministryPlanSubject || 'اختر مادة'}
                  </span>
                </div>

                <form onSubmit={handleAddMinistryPlanRecord} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
                    {/* 1. القسم */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                      <select
                        value={ministryPlanSection}
                        onChange={(e) => setMinistryPlanSection(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                      </select>
                    </div>

                    {/* 2. المرحلة */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                      <select
                        value={ministryPlanStage}
                        onChange={(e) => setMinistryPlanStage(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        {filterStagesBySection(stageOptions, ministryPlanSection).map(st => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </div>

                    {/* 3. الصف */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الصف:</label>
                      <select
                        value={ministryPlanGrade}
                        onChange={(e) => setMinistryPlanGrade(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        {ministryPlanGradesList.map(gr => <option key={gr} value={gr}>{gr}</option>)}
                      </select>
                    </div>

                    {/* 4. المادة */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المادة:</label>
                      <select
                        value={ministryPlanSubject}
                        onChange={(e) => setMinistryPlanSubject(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        <option value="">-- اختر المادة --</option>
                        {ministryPlanDefaultSubjects.map(sub => <option key={sub.id} value={sub.name}>{sub.name}</option>)}
                      </select>
                    </div>

                    {/* 5. عدد الحصص (مدخل يدوي مع أزرار موجب وناقص) */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">عدد الحصص (يدوي):</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMinistryPlanManualPeriods(prev => Math.max(0, prev - 1))}
                          className="w-9 h-9 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-black text-sm flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="إنقاص حصة (-)"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={35}
                          value={ministryPlanManualPeriods}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            setMinistryPlanManualPeriods(Number.isNaN(val) ? 0 : Math.max(0, Math.min(35, val)));
                          }}
                          className="w-full p-2 text-center bg-slate-50 border border-slate-300 rounded-xl font-black text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => setMinistryPlanManualPeriods(prev => Math.min(35, prev + 1))}
                          className="w-9 h-9 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-black text-sm flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="زيادة حصة (+)"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={!ministryPlanSubject}
                      className="btn-shimmer px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs transition-all shadow-md cursor-pointer"
                    >
                      حفظ وإضافة لخطة الوزارة
                    </button>
                  </div>
                </form>
              </div>

              {/* جدول عرض أسماء المواد بحسب المرحلة والصف المختار مع أزرار التعديل +/- وجانبها جدول الحصص */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen size={18} className="text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      جدول مواد خطة الوزارة للصف ({ministryPlanGrade}) - القسم ({ministryPlanSection}) ({ministryPlanDefaultSubjects.length} مادة • الإجمالي: {ministryPlanTableTotal} حصة)
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    يمكنك تعديل عدد الحصص يدوياً لكل مادة (+ أو -)
                  </span>
                </div>

                {ministryPlanDefaultSubjects.length === 0 ? (
                  <div className="p-10 text-center text-slate-400 space-y-2">
                    <BookOpen size={36} className="mx-auto opacity-30 text-blue-600" />
                    <p className="text-xs sm:text-sm font-bold">لا توجد مواد مقررة لهذا الصف حالياً.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-3">اسم المادة</th>
                          <th className="p-3 text-center">عدد الحصص (خطة الوزارة)</th>
                          <th className="p-3 text-center">تعديل سريع (+ / -)</th>
                          <th className="p-3 text-center">الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ministryPlanDefaultSubjects.map((sub) => {
                          const existingRecord = ministryPlanRecords.find(
                            r => r.section === ministryPlanSection && r.stage === ministryPlanStage && r.grade === ministryPlanGrade && r.subject === sub.name
                          );
                          const currentPeriods = existingRecord !== undefined ? Number(existingRecord.periods) : Number(sub.periods);

                          return (
                            <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors font-bold">
                              <td className="p-3 text-slate-900 font-black">{sub.name}</td>
                              <td className="p-3 text-center">
                                <span className="px-3 py-1 bg-blue-100 text-blue-900 rounded-lg text-xs font-black shadow-2xs">
                                  {currentPeriods} حصة
                                </span>
                              </td>
                              <td className="p-3 text-center">
                                <div className="inline-flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextVal = Math.max(0, currentPeriods - 1);
                                      const newItem = {
                                        id: existingRecord?.id || `mp_${Date.now()}_${sub.id}`,
                                        section: ministryPlanSection,
                                        stage: ministryPlanStage,
                                        grade: ministryPlanGrade,
                                        subject: sub.name,
                                        periods: nextVal
                                      };
                                      setMinistryPlanRecords(prev => [newItem, ...prev.filter(item => !(item.section === ministryPlanSection && item.stage === ministryPlanStage && item.grade === ministryPlanGrade && item.subject === sub.name))]);
                                    }}
                                    className="w-7 h-7 bg-white hover:bg-slate-200 text-slate-800 rounded-lg font-black text-xs flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                                    title="إنقاص حصة (-)"
                                  >
                                    -
                                  </button>
                                  <span className="w-8 text-center font-black text-slate-900">{currentPeriods}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextVal = Math.min(35, currentPeriods + 1);
                                      const newItem = {
                                        id: existingRecord?.id || `mp_${Date.now()}_${sub.id}`,
                                        section: ministryPlanSection,
                                        stage: ministryPlanStage,
                                        grade: ministryPlanGrade,
                                        subject: sub.name,
                                        periods: nextVal
                                      };
                                      setMinistryPlanRecords(prev => [newItem, ...prev.filter(item => !(item.section === ministryPlanSection && item.stage === ministryPlanStage && item.grade === ministryPlanGrade && item.subject === sub.name))]);
                                    }}
                                    className="w-7 h-7 bg-white hover:bg-slate-200 text-slate-800 rounded-lg font-black text-xs flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                                    title="زيادة حصة (+)"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                {existingRecord ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMinistryPlanRecord(existingRecord.id)}
                                    className="p-1.5 text-rose-600 hover:text-white hover:bg-rose-600 rounded-lg transition-all cursor-pointer"
                                    title="حذف التعديل المخصص"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                ) : (
                                  <span className="text-slate-400 font-medium text-[11px]">افتراضي</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 text-xs sm:text-sm font-black text-slate-900">
                        <tr>
                          <td className="p-3">الإجمالي الثابت لخطة الوزارة</td>
                          <td className="p-3 text-center">
                            <span className="px-3 py-1 bg-blue-100 text-blue-900 rounded-lg text-xs font-black shadow-2xs">
                              {ministryPlanTableTotal} حصة
                            </span>
                          </td>
                          <td className="p-3 text-center" colSpan={2}></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ======================================================== */}
          {/* تبويب: "نصاب الحصص للمواد" (خاص بالخطوة 1 فقط - لا يظهر في العلاقات التدريسية) */}
          {/* ======================================================== */}
          {currentStep === 1 && activeSubTab === 'نصاب الحصص للمواد' && (
            <div key="panel_step1_subjects" className="step-panel-enter space-y-3.5">
              
              {/* قسم: حقول البحث */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                
                {/* عنوان حقول البحث مع أيقونة الفلتر */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <Filter size={16} className="text-slate-700" />
                    <span>حقول البحث وتصفية نصاب المواد</span>
                  </div>
                  <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                    {selectedStage} • {selectedGrade}
                  </span>
                </div>

                {/* شبكة حقول البحث المتكيفة مع اختيارات المسار والقسم والمرحلة والصف والفصل مدعومة بإدارة الخيارات للأدمن */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
                  
                  {/* 1. المسار (مسار أهلي، مسار دولي، دبلومة أمريكية، تربية خاصة...) */}
                  <ManagedSelectField
                    label="المسار"
                    required
                    value={studySystem}
                    onChange={(val) => {
                      setStudySystem(val);
                      loadSubjectsForCurrentSelection(val, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
                    }}
                    options={studySystemOptions}
                    onManageOptions={() => openOptionManager('studySystem', 'المسار', studySystemOptions, 'blue')}
                    isAdmin={isAdmin}
                    accentColor="blue"
                  />

                  {/* 1.5 نوع الإعاقة (يظهر فور اختيار تربية خاصة في المسار) */}
                  {isSpecialEdTrackVisible && (
                    <div className="animate-in fade-in zoom-in-95 duration-150">
                      <ManagedSelectField
                        label="نوع الإعاقة"
                        required
                        value={specialEdTrack}
                        onChange={(val) => {
                          setSpecialEdTrack(val);
                          loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, val);
                        }}
                        options={specialEdTrackOptions}
                        onManageOptions={() => openOptionManager('specialEdTrack', 'نوع الإعاقة', specialEdTrackOptions, 'teal')}
                        isAdmin={isAdmin}
                        accentColor="teal"
                      />
                    </div>
                  )}

                  {/* 2. القسم (مكانه بين المسار والمرحلة) */}
                  <ManagedSelectField
                    label="القسم"
                    required
                    value={selectedRelationSection}
                    onChange={(val) => setSelectedRelationSection(val)}
                    options={sectionOptions}
                    onManageOptions={() => openOptionManager('relationSection', 'القسم', sectionOptions, 'indigo')}
                    isAdmin={isAdmin}
                    accentColor="indigo"
                  />

                  {/* 3. المرحلة (بدون تمهيدي لقسم البنين) */}
                  <ManagedSelectField
                    label="المرحلة"
                    required
                    value={selectedStage}
                    onChange={(val) => handleStageChange(val)}
                    options={filterStagesBySection(stageOptions, selectedRelationSection)}
                    onManageOptions={() => openOptionManager('stage', 'المرحلة الدراسية', stageOptions, 'emerald')}
                    isAdmin={isAdmin}
                    accentColor="emerald"
                  />

                  {/* 4. الصف (مرتبط بالمرحلة المختارة فقط) */}
                  <ManagedSelectField
                    label={`الصف (${selectedStage})`}
                    required
                    value={selectedGrade}
                    onChange={(val) => handleGradeChange(val)}
                    options={currentAvailableGrades}
                    onManageOptions={() => openOptionManager('grade', `صفوف مرحلة (${selectedStage})`, currentAvailableGrades, 'indigo')}
                    isAdmin={isAdmin}
                    accentColor="indigo"
                  />

                  {/* 5. المسار الثانوي (يظهر فقط عند اختيار ثاني ثانوي أو ثالث ثانوي في المسارات العادية) */}
                  {isSecondaryTrackVisible && (
                    <div className="animate-in fade-in zoom-in-95 duration-150">
                      <ManagedSelectField
                        label="المسار الثانوي"
                        required
                        value={secondaryTrack}
                        onChange={(val) => {
                          setSecondaryTrack(val);
                          loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, val, selectedSemester, true, specialEdTrack);
                        }}
                        options={secondaryTrackOptions}
                        onManageOptions={() => openOptionManager('secondaryTrack', 'المسار الثانوي', secondaryTrackOptions, 'violet')}
                        isAdmin={isAdmin}
                        accentColor="violet"
                      />
                    </div>
                  )}

                  {/* 6. الفصل الدراسي (الفصل الدراسي الأول أو الثاني) */}
                  <ManagedSelectField
                    label="الفصل الدراسي"
                    required
                    value={selectedSemester}
                    onChange={(val) => {
                      setSelectedSemester(val);
                      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, val, true, specialEdTrack);
                    }}
                    options={semesterOptions}
                    onManageOptions={() => openOptionManager('semester', 'الفصل الدراسي', semesterOptions, 'amber')}
                    isAdmin={isAdmin}
                    accentColor="amber"
                  />

                </div>

                {/* نص حقول إجبارية على اليمين */}
                <div className="text-[11px] font-bold text-slate-500 pt-1 flex items-center justify-between">
                  <span>(*) حقول إجبارية.</span>
                  <span className="text-slate-500">
                    يتم استعراض المواد المخصصة تلقائياً فور تعديل أي خيار أو النقر على «ابحث».
                  </span>
                </div>

                {/* زرا البحث والعودة بالمنتصف */}
                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleSearchSubjects}
                    className="px-8 py-2 bg-[#0f172a] hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-black shadow-xs transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>ابحث</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetSearch}
                    className="px-8 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-xl text-xs sm:text-sm font-bold shadow-2xs transition-all cursor-pointer"
                  >
                    إعادة ضبط
                  </button>
                </div>

              </div>

              {/* تم حذف بنر "لعرض صفحة قابلة للطباعة انقر هنا" بالكامل وفق طلب المستخدم */}

              {/* جدول نصاب الحصص للمواد الخاصة بالاختيارات فقط */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                
                {/* شريط حالة المواد الحالية */}
                <div className="bg-slate-50/90 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800 flex-wrap">
                    <BookOpen size={15} className="text-purple-600" />
                    <span>مواد ({selectedGrade} - {selectedStage})</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-600 font-bold">{studySystem}</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-indigo-700 font-bold bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                      القسم: {selectedRelationSection}
                    </span>
                    {isSpecialEdTrackVisible && (
                      <>
                        <span className="text-slate-400">•</span>
                        <span className="text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                          نوع الإعاقة: {specialEdTrack}
                        </span>
                      </>
                    )}
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-600 font-bold">{selectedSemester}</span>
                    {isSecondaryTrackVisible && (
                      <>
                        <span className="text-slate-400">•</span>
                        <span className="text-purple-700 font-bold bg-purple-100/60 px-2 py-0.5 rounded-md border border-purple-200">
                          {secondaryTrack}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-700 ml-1">
                      مجموع الحصص: <span className="text-purple-700 font-black text-sm">{totalSubjectPeriods}</span> حصة
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-xs font-black text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg ml-2">
                      خطة الوزارة: <span className="font-black text-sm">{ministryPlanPeriods}</span> حصة
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNewSubjectName('');
                        setNewSubjectPeriods(3);
                        setShowAddSubjectModal(true);
                      }}
                      className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                      title="إضافة مادة دراسية جديدة لهذا الصف"
                    >
                      <Plus size={14} />
                      <span>إضافة مادة</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse min-w-[750px]">
                    
                    {/* رأس الجدول */}
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-700 text-xs sm:text-sm font-black bg-slate-50 select-none">
                        <th className="py-3 px-5 text-right w-[42%]">
                          <span className="flex items-center gap-1.5">
                            <span>المادة</span>
                            <span className="text-[10px] text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">تعديل مباشر</span>
                          </span>
                        </th>
                        <th className="py-3 px-4 text-center w-[22%]">
                          <span className="flex items-center justify-center gap-1.5">
                            <span>عدد الحصص</span>
                            <span className="text-[10px] text-purple-600 font-bold bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">(+ / -)</span>
                          </span>
                        </th>
                        <th className="py-3 px-4 text-center w-[16%] border-x border-slate-200/80 bg-blue-50/50 text-blue-900">
                          خطة الوزارة
                        </th>
                        <th className="py-3 px-5 text-center w-[20%]">
                          خيارات
                        </th>
                      </tr>
                    </thead>

                    {/* صفوف المواد */}
                    <tbody className="divide-y divide-slate-100 text-slate-800 text-xs sm:text-sm">
                      {subjectsList.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-12 text-center">
                            <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
                              <BookOpen size={36} className="text-slate-300 stroke-[1.5]" />
                              <p className="font-bold text-slate-700 text-sm">
                                لا توجد مواد مضافة حالياً لـ ({selectedGrade})
                              </p>
                              <p className="text-xs text-slate-500 max-w-md">
                                أضف المواد الدراسية الخاصة بهذا الصف وعدد حصصها يدوياً بالضغط على زر «إضافة مادة».
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewSubjectName('');
                                  setNewSubjectPeriods(3);
                                  setShowAddSubjectModal(true);
                                }}
                                className="mt-2 px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                              >
                                <Plus size={14} />
                                <span>إضافة أول مادة</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        subjectsList.map((item, idx) => {
                          const currentDefaultMinistrySubjects = getDefaultSubjectsForSelection(
                            studySystem,
                            selectedStage,
                            selectedGrade,
                            secondaryTrack,
                            selectedSemester,
                            specialEdTrack
                          );
                          const officialMinistrySub = currentDefaultMinistrySubjects.find(
                            mSub => normalizeArabic(mSub.name) === normalizeArabic(item.name)
                          );
                          const ministryPlanItemRecord = officialMinistrySub ? ministryPlanRecords.find(
                            r => r.section === selectedRelationSection && r.stage === selectedStage && r.grade === selectedGrade && normalizeArabic(r.subject) === normalizeArabic(officialMinistrySub.name)
                          ) : undefined;
                          const ministryPlanItemPeriods = officialMinistrySub 
                            ? (ministryPlanItemRecord !== undefined ? Number(ministryPlanItemRecord.periods) : Number(officialMinistrySub.periods)) 
                            : null;

                          return (
                            <tr key={item.id} className="hover:bg-slate-50/80 transition-colors group">
                              
                              {/* اسم المادة: إمكانية التعديل المباشر بالجدول + عرض الملاحظة إن وجدت */}
                              <td className="py-2 px-3 sm:px-5">
                                <div className="relative flex items-center group/name">
                                  <input
                                    type="text"
                                    value={item.name}
                                    onChange={(e) => handleInlineNameChange(item.id, e.target.value)}
                                    placeholder="اسم المادة..."
                                    className="w-full font-bold text-slate-900 bg-transparent hover:bg-slate-100 focus:bg-white border border-transparent hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 rounded-xl px-3 py-1.5 text-xs sm:text-sm transition-all outline-none"
                                    title="انقر لتعديل اسم المادة مباشرة"
                                  />
                                  <Edit3 size={13} className="text-slate-400 opacity-0 group-hover/name:opacity-60 pointer-events-none absolute left-3 shrink-0" />
                                </div>
                                {item.notes && item.notes.trim() && (
                                  <div className="mt-1 px-3 flex items-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-lg py-0.5 w-fit max-w-full">
                                    <MessageSquare size={11} className="text-amber-600 shrink-0" />
                                    <span className="truncate">{item.notes}</span>
                                  </div>
                                )}
                              </td>

                              {/* عدد الحصص: زيادة وإنقاص وإدخال مباشر وسهل دون الحاجة لفتح نافذة */}
                              <td className="py-2 px-3 text-center">
                                <div className="inline-flex items-center justify-center gap-1.5 bg-slate-100/80 p-1 rounded-xl border border-slate-200/90 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => handleInlinePeriodChange(item.id, (Number(item.periods) || 0) - 1)}
                                    disabled={(Number(item.periods) || 0) <= 0}
                                    className="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 hover:text-rose-600 active:scale-90 text-slate-700 disabled:opacity-30 disabled:pointer-events-none font-black flex items-center justify-center transition-all cursor-pointer border border-slate-200 hover:border-rose-300 text-sm shadow-2xs"
                                    title="تقليل حصة (-)"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    max={40}
                                    value={item.periods}
                                    onChange={(e) => handleInlinePeriodChange(item.id, parseInt(e.target.value, 10) || 0)}
                                    className="w-12 py-1 text-center font-black text-slate-900 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    title="أدخل عدد الحصص مباشرة"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleInlinePeriodChange(item.id, (Number(item.periods) || 0) + 1)}
                                    className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-50 hover:text-emerald-700 active:scale-90 text-slate-700 font-black flex items-center justify-center transition-all cursor-pointer border border-slate-200 hover:border-emerald-300 text-sm shadow-2xs"
                                    title="زيادة حصة (+)"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>

                              {/* خطة الوزارة: عرض عدد حصص المادة في خطة الوزارة الأساسية (ثابت ولا يتغير بتعديل النصاب، ولا يظهر للمواد المضافة يدوياً) */}
                              <td className="py-2 px-3 text-center border-x border-slate-200/80 bg-blue-50/35">
                                {ministryPlanItemPeriods !== null ? (
                                  <span className="px-3.5 py-1 bg-blue-100 text-blue-900 rounded-xl text-xs font-black shadow-2xs border border-blue-200">
                                    {ministryPlanItemPeriods} حصة
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-bold text-xs">-</span>
                                )}
                              </td>

                              {/* خيارات: زر ملاحظات وحذف */}
                              <td className="py-2 px-3 sm:px-5 text-center">
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubject({ ...item, notes: item.notes || '' })}
                                    className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 border ${
                                      item.notes && item.notes.trim()
                                        ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300'
                                        : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50 border-transparent hover:border-blue-200'
                                    }`}
                                    title={item.notes && item.notes.trim() ? `عرض أو تعديل الملاحظة: ${item.notes}` : 'إضافة ملاحظة لهذه المادة'}
                                  >
                                    <MessageSquare size={12} />
                                    <span>ملاحظات</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSubject(item.id, item.name)}
                                    className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-all cursor-pointer border border-transparent hover:border-rose-200 active:scale-90"
                                    title="حذف المادة من النصاب"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </td>

                            </tr>
                          );
                        })
                      )}
                    </tbody>

                    {/* تذييل الجدول بإجمالي الحصص وخطة الوزارة */}
                    <tfoot>
                      <tr className="bg-slate-50/90 border-t-2 border-slate-200 text-xs sm:text-sm font-black text-slate-900">
                        <td className="py-3 px-5">
                          إجمالي نصاب المواد لـ ({selectedGrade})
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`inline-block px-3 py-1 rounded-lg text-sm ${
                            totalSubjectPeriods === ministryPlanPeriods
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' 
                              : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}>
                            {totalSubjectPeriods} حصة
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center border-x border-slate-200/80 bg-blue-50/50">
                          <span className="inline-block px-3 py-1 rounded-lg text-sm bg-blue-100 text-blue-900 border border-blue-300">
                            {ministryPlanPeriods} حصة
                          </span>
                        </td>
                        <td className="py-3 px-5 text-center text-slate-500 font-bold text-xs">
                          {totalSubjectPeriods === ministryPlanPeriods
                            ? `مطابق لخطة الوزارة (${ministryPlanPeriods})`
                            : `الفرق عن الخطة: ${totalSubjectPeriods - ministryPlanPeriods > 0 ? '+' : ''}${totalSubjectPeriods - ministryPlanPeriods} حصة`}
                        </td>
                      </tr>
                    </tfoot>

                  </table>
                </div>
              </div>

            </div>
          )}

          {/* ======================================================== */}
          {/* تبويب: "عدد الحصص اليومية" (الخطوة 1: الإعدادات العامة) */}
          {/* ======================================================== */}
          {currentStep === 1 && activeSubTab === 'عدد الحصص اليومية' && (
            <div key="panel_step1_daily" className="step-panel-enter space-y-3.5">
              
              {/* اختيار المرحلة الدراسية لجدول عدد الحصص اليومية */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between flex-wrap gap-3">
                <div className="w-full sm:w-72">
                  <ManagedSelectField
                    label="المرحلة الدراسية"
                    required
                    value={selectedDailyStage}
                    onChange={(val) => handleDailyStageChange(val)}
                    options={filterStagesBySection(stageOptions, selectedRelationSection)}
                    onManageOptions={() => openOptionManager('stage', 'المرحلة الدراسية', stageOptions, 'emerald')}
                    isAdmin={isAdmin}
                    accentColor="emerald"
                  />
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                  <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-lg font-black">
                    المرحلة: {selectedDailyStage}
                  </span>
                  <span className="bg-slate-100 text-slate-700 border border-slate-200 px-3 py-1 rounded-lg">
                    {dailyRows.length} صفوف
                  </span>
                </div>
              </div>

              {/* الجدول الرئيسي */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse min-w-[850px]">
                    
                    {/* رأس الجدول */}
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-700 text-xs font-bold bg-slate-50 select-none">
                        <th className="py-2.5 px-3 font-black w-64 sm:w-72">الصف / القسم</th>
                        
                        {dailyDays.map((day) => (
                          <th key={day.key} className="py-2.5 px-2 text-center font-bold">
                            <button
                              type="button"
                              onClick={() => toggleDailyDay(day.key)}
                              className="inline-flex items-center gap-1.5 hover:text-blue-700 transition-colors cursor-pointer focus:outline-none"
                              title={`انقر لتفعيل أو إلغاء تفعيل يوم ${day.label}`}
                            >
                              <span>{day.label}</span>
                              <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-all ${
                                day.enabled 
                                  ? 'bg-slate-900 border-slate-900 text-white' 
                                  : 'border-slate-400 bg-white'
                              }`}>
                                {day.enabled && <Check size={10} strokeWidth={3.5} />}
                              </div>
                            </button>
                          </th>
                        ))}

                        <th className="py-2.5 px-2.5 text-center font-black">مجموع الحصص</th>
                        <th className="py-2.5 px-1.5 text-center font-black w-16">خطة الوزارة</th>
                        <th className="py-2.5 px-2 text-center w-10"></th>
                      </tr>
                    </thead>

                    {/* صفوف الجدول */}
                    <tbody className="divide-y divide-slate-100 text-slate-800 text-xs">
                      {dailyRows.map((row) => {
                        const totalPeriods = getDailyRowTotal(row);
                        const isMatching = totalPeriods === row.planPeriods;

                        return (
                          <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                            {/* اسم الصف / القسم */}
                            <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                              {row.gradeName}
                            </td>

                            {/* أعمدة الأيام السبعة */}
                            {dailyDays.map((day) => {
                              const safePeriods = row.periods || { saturday: '', sunday: 7, monday: 7, tuesday: 7, wednesday: 6, thursday: 6, friday: '' };
                              const val = safePeriods[day.key];
                              const isDayEnabled = day.enabled;

                              return (
                                <td key={day.key} className="py-2 px-1.5 text-center">
                                  {isDayEnabled ? (
                                    <div className="relative inline-block w-18 sm:w-20">
                                      <select
                                        value={val !== undefined && val !== '' ? String(val) : ''}
                                        onChange={(e) => handleDailyPeriodChange(row.id, day.key, e.target.value)}
                                        className="w-full appearance-none bg-white border border-slate-300 rounded-lg py-1 pr-2.5 pl-5 text-xs font-bold text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all cursor-pointer shadow-2xs hover:border-slate-400"
                                      >
                                        <option value="">-- اختر --</option>
                                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                          <option key={n} value={n}>{n}</option>
                                        ))}
                                      </select>
                                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-1.5 text-slate-400">
                                        <ChevronDown size={12} />
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="relative inline-block w-18 sm:w-20">
                                      <div className="w-full bg-slate-50 border border-slate-200 rounded-lg py-1 px-1.5 text-xs text-slate-400 text-center select-none cursor-not-allowed">
                                        -- اختر --
                                      </div>
                                    </div>
                                  )}
                                </td>
                              );
                            })}

                            {/* مجموع الحصص التلقائي */}
                            <td className="py-2.5 px-2.5 text-center">
                              <span className={`inline-block font-black text-xs sm:text-sm px-2 py-0.5 rounded-md ${
                                isMatching ? 'text-slate-900' : 'text-amber-700 bg-amber-50 border border-amber-200'
                              }`}>
                                {totalPeriods}
                              </span>
                            </td>

                            {/* نصاب المعلم / نصاب الخطة */}
                            <td className="py-2.5 px-1.5 text-center">
                              <input
                                type="number"
                                min={0}
                                max={60}
                                value={row.planPeriods}
                                onChange={(e) => handleDailyPlanPeriodsChange(row.id, e.target.value)}
                                className="w-12 py-0.5 px-0.5 text-center font-black text-xs text-slate-900 bg-transparent border border-slate-200 hover:border-slate-300 focus:border-blue-500 focus:bg-white rounded-md focus:outline-none transition-all tabular-nums-clean"
                              />
                            </td>

                            {/* زر حذف الصف */}
                            <td className="py-2 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteDailyRow(row.id, row.gradeName)}
                                className="p-1 text-slate-300 hover:text-rose-600 transition-colors rounded cursor-pointer"
                                title="حذف هذا الصف"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>

                          </tr>
                        );
                      })}
                    </tbody>

                  </table>
                </div>
              </div>

            </div>
          )}

          {/* ======================================================== */}
          {/* الخطوة 2: "العلاقات التدريسية" (القسم، المسار، المرحلة، الصف، وتحديد المواد للمعلمين) */}
          {/* ======================================================== */}
          {currentStep === 2 && (
            <div key="panel_step2_relations" className="step-panel-enter space-y-2">
              
              {/* قسم تحديد خيارات: القسم والمسار والمرحلة والصف والفصل والفصل الدراسي */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-2.5 sm:p-3 shadow-xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 text-slate-900 font-black text-xs sm:text-sm">
                    <Filter size={15} className="text-blue-600" />
                    <span>تحديد القسم والمسار والمرحلة والصف والفصل لتوزيع العلاقات التدريسية</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-lg border border-slate-200">
                    {selectedRelationSection} • {studySystem}{isSpecialEdTrackVisible ? ` (${specialEdTrack})` : ''} • {selectedStage} • {selectedGrade} • {selectedClassroom || 'لا توجد فصول مسجلة'} • {selectedSemester}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {/* 0. القسم */}
                  <ManagedSelectField
                    label="القسم"
                    icon={<Users size={13} className="text-indigo-600" />}
                    required
                    value={selectedRelationSection}
                    onChange={(val) => {
                      setSelectedRelationSection(val);
                      const nextCls = getClassroomOptionsForSelection(val, studySystem, selectedStage, selectedGrade, secondaryTrack)[0] || '';
                      setSelectedClassroom(nextCls);
                      loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, true, val, specialEdTrack, nextCls);
                    }}
                    options={sectionOptions}
                    onManageOptions={() => openOptionManager('relationSection', 'خيارات القسم', sectionOptions, 'indigo')}
                    isAdmin={isAdmin}
                    accentColor="indigo"
                  />

                  {/* 1. المسار */}
                  <ManagedSelectField
                    label="المسار"
                    required
                    value={studySystem}
                    onChange={(val) => {
                      setStudySystem(val);
                      const nextCls = getClassroomOptionsForSelection(selectedRelationSection, val, selectedStage, selectedGrade, secondaryTrack)[0] || '';
                      setSelectedClassroom(nextCls);
                      loadSubjectsForCurrentSelection(val, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, specialEdTrack);
                      loadTeacherRelations(val, selectedStage, selectedGrade, selectedSemester, true, true, selectedRelationSection, specialEdTrack, nextCls);
                    }}
                    options={studySystemOptions}
                    onManageOptions={() => openOptionManager('studySystem', 'خيارات المسار', studySystemOptions, 'blue')}
                    isAdmin={isAdmin}
                    accentColor="blue"
                  />

                  {/* 2. المرحلة الدراسية */}
                  <ManagedSelectField
                    label="المرحلة الدراسية"
                    required
                    value={selectedStage}
                    onChange={(val) => handleStageChange(val)}
                    options={filterStagesBySection(stageOptions, selectedRelationSection)}
                    onManageOptions={() => openOptionManager('stage', 'المرحلة الدراسية', stageOptions, 'emerald')}
                    isAdmin={isAdmin}
                    accentColor="emerald"
                  />

                  {/* 3. الصف الدراسي */}
                  <ManagedSelectField
                    label="الصف الدراسي"
                    required
                    value={selectedGrade}
                    onChange={(val) => handleGradeChange(val)}
                    options={currentAvailableGrades}
                    onManageOptions={() => openOptionManager('grade', `صفوف مرحلة (${selectedStage})`, currentAvailableGrades, 'indigo')}
                    isAdmin={isAdmin}
                    accentColor="indigo"
                  />

                  {/* 4. الفصل (الشعبة) — مبني تلقائياً على مدخلات بطاقة إحصاء الفصول والطلاب */}
                  <ManagedSelectField
                    label="الفصل"
                    required
                    value={selectedClassroom}
                    onChange={(val) => {
                      setSelectedClassroom(val);
                      loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, false, selectedRelationSection, specialEdTrack, val);
                    }}
                    options={dynamicClassroomOptions}
                    onManageOptions={() => {}}
                    isAdmin={false}
                    disabled={dynamicClassroomOptions.length === 0}
                    disabledPlaceholder="لا توجد فصول مسجلة"
                    helperBadge={
                      dynamicClassroomOptions.length > 0
                        ? `${dynamicClassroomOptions.length} ${dynamicClassroomOptions.length === 1 ? 'فصل' : dynamicClassroomOptions.length === 2 ? 'فصلان' : dynamicClassroomOptions.length <= 10 ? 'فصول' : 'فصل'} (إحصاء الفصول)`
                        : 'غير مسجل بإحصاء الفصول'
                    }
                    accentColor="teal"
                  />

                  {/* 5. الفصل الدراسي */}
                  <ManagedSelectField
                    label="الفصل الدراسي"
                    required
                    value={selectedSemester}
                    onChange={(val) => {
                      setSelectedSemester(val);
                      loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, val, true, specialEdTrack);
                      loadTeacherRelations(studySystem, selectedStage, selectedGrade, val, true, true, selectedRelationSection, specialEdTrack, selectedClassroom);
                    }}
                    options={semesterOptions}
                    onManageOptions={() => openOptionManager('semester', 'خيارات الفصول الدراسية', semesterOptions, 'amber')}
                    isAdmin={isAdmin}
                    accentColor="amber"
                  />
                </div>

                {dynamicClassroomOptions.length === 0 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                    <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                    <span>
                      لم يتم تسجيل فصول لـ ({selectedRelationSection} • {studySystem} • {selectedStage} • {selectedGrade}) في بطاقة «إحصاء الفصول والطلاب» للعام الدراسي {academicYear}. أضف الصف وعدد فصوله في البطاقة لتظهر خيارات الفصول هنا تلقائياً.
                    </span>
                  </div>
                )}

                {/* خيارات إضافية عند اختيار مسار تخصصي أو تربية خاصة */}
                {(isSecondaryTrackVisible || isSpecialEdTrackVisible) && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-3 flex-wrap">
                    {isSecondaryTrackVisible && (
                      <div className="w-64">
                        <ManagedSelectField
                          label="مسار المرحلة الثانوية"
                          required
                          value={secondaryTrack}
                          onChange={(val) => {
                            setSecondaryTrack(val);
                            const nextCls = getClassroomOptionsForSelection(selectedRelationSection, studySystem, selectedStage, selectedGrade, val)[0] || '';
                            setSelectedClassroom(nextCls);
                            loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, val, selectedSemester, true, specialEdTrack);
                            loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, false, selectedRelationSection, specialEdTrack, nextCls);
                          }}
                          options={secondaryTrackOptions}
                          onManageOptions={() => openOptionManager('secondaryTrack', 'مسارات المرحلة الثانوية', secondaryTrackOptions, 'teal')}
                          isAdmin={isAdmin}
                          accentColor="teal"
                        />
                      </div>
                    )}
                    {isSpecialEdTrackVisible && (
                      <div className="w-64">
                        <ManagedSelectField
                          label="نوع الإعاقة"
                          required
                          value={specialEdTrack}
                          onChange={(val) => {
                            setSpecialEdTrack(val);
                            loadSubjectsForCurrentSelection(studySystem, selectedStage, selectedGrade, secondaryTrack, selectedSemester, true, val);
                            loadTeacherRelations(studySystem, selectedStage, selectedGrade, selectedSemester, true, true, selectedRelationSection, val, selectedClassroom);
                          }}
                          options={specialEdTrackOptions}
                          onManageOptions={() => openOptionManager('specialEdTrack', 'نوع الإعاقة', specialEdTrackOptions, 'teal')}
                          isAdmin={isAdmin}
                          accentColor="teal"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* الجدول الرئيسي: أسماء المعلمين وبجانبهم جدول المواد مع شريط تمرير دائم ظاهر بالأعلى وبالجدول */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                {/* شريط التمرير الأفقي الدائم في أعلى الجدول (لا يتطلب النزول لأسفل الصفحة) */}
                <div className="bg-slate-100/90 border-b border-slate-200 px-2 py-0.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (relationsTableScrollRef.current) {
                        relationsTableScrollRef.current.scrollBy({ left: 220, behavior: 'smooth' });
                      }
                    }}
                    className="p-0.5 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-300 rounded-md transition-colors cursor-pointer shrink-0"
                    title="تمرير الجدول لليمين"
                  >
                    <ChevronRight size={14} />
                  </button>
                  <div
                    ref={relationsTopScrollRef}
                    onScroll={(e) => {
                      if (isSyncingScrollRef.current) return;
                      isSyncingScrollRef.current = true;
                      if (relationsTableScrollRef.current) {
                        relationsTableScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                      }
                      requestAnimationFrame(() => { isSyncingScrollRef.current = false; });
                    }}
                    className="flex-1 overflow-x-scroll overflow-y-hidden h-4 [&::-webkit-scrollbar]:h-3 [&::-webkit-scrollbar-track]:bg-slate-200 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-400 hover:[&::-webkit-scrollbar-thumb]:bg-slate-500 [&::-webkit-scrollbar-thumb]:rounded-full"
                  >
                    <div ref={relationsTopScrollSpacerRef} className="h-px min-w-[640px]" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (relationsTableScrollRef.current) {
                        relationsTableScrollRef.current.scrollBy({ left: -220, behavior: 'smooth' });
                      }
                    }}
                    className="p-0.5 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-300 rounded-md transition-colors cursor-pointer shrink-0"
                    title="تمرير الجدول لليسار"
                  >
                    <ChevronLeft size={14} />
                  </button>
                </div>

                <div
                  ref={relationsTableScrollRef}
                  onScroll={(e) => {
                    if (isSyncingScrollRef.current) return;
                    isSyncingScrollRef.current = true;
                    if (relationsTopScrollRef.current) {
                      relationsTopScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    }
                    requestAnimationFrame(() => { isSyncingScrollRef.current = false; });
                  }}
                  className="overflow-x-scroll overflow-y-auto min-h-[300px] max-h-[64vh] [&::-webkit-scrollbar]:h-3 [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-track]:bg-slate-200 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-400 hover:[&::-webkit-scrollbar-thumb]:bg-slate-500 [&::-webkit-scrollbar-thumb]:rounded-full"
                >
                  <table ref={relationsTableRef} className="w-full text-right border-collapse">
                    <thead className="sticky top-0 z-20 bg-slate-50 shadow-2xs">
                      <tr className="border-b border-slate-200 text-slate-700 text-xs font-bold bg-slate-50 select-none">
                        <th className="py-2 px-2.5 font-black w-44 sm:w-48 sticky right-0 bg-slate-50 z-30 shadow-sm">المعلم</th>
                        <th className="py-2 px-1.5 text-center font-black w-20">النصاب</th>
                        <th className="py-2 px-1.5 text-center font-black w-28">المسند حالياً</th>

                        {/* أعمدة أسماء المواد بعرض متقارب ومضغوط لرؤية أفضل */}
                        {subjectsList.map((subject) => (
                          <th key={subject.id} className="py-1.5 px-1 text-center font-black w-[74px] min-w-[74px] max-w-[78px] border-r border-slate-100 align-middle">
                            <span
                              className="text-[11px] leading-tight text-slate-800 font-black line-clamp-2 break-words block mx-auto"
                              title={`${subject.name} (${subject.periods} حصة)`}
                            >
                              {subject.name}
                            </span>
                          </th>
                        ))}

                        <th className="py-2 px-2 text-center font-black w-24">حالة النصاب</th>
                        <th className="py-2 px-1 text-center w-8"></th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 text-slate-800 text-xs">
                      {teacherRelations.length === 0 ? (
                        <tr>
                          <td colSpan={subjectsList.length + 5} className="py-12 text-center text-slate-400">
                            <div className="max-w-md mx-auto space-y-3">
                              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto border border-blue-100">
                                <Users size={24} />
                              </div>
                              <div>
                                <p className="font-black text-sm text-slate-800">
                                  {isSpecialEdTrackVisible
                                    ? `لا يوجد معلمون مرتبطون بـ (تربية خاصة) مسجلون حالياً لقسم (${selectedRelationSection}) في مرحلة (${selectedStage}) بـ «بطاقة بيانات الكادر التعليمي»`
                                    : `لا يوجد معلمون مسجلون حالياً لقسم (${selectedRelationSection}) في مرحلة (${selectedStage}) بـ «بطاقة بيانات الكادر التعليمي»`}
                                </p>
                                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                  {isSpecialEdTrackVisible
                                    ? 'عند اختيار مسار التربية الخاصة، يظهر فقط المعلمون المسجلون بمسار «تربية خاصة» في بطاقة بيانات الكادر التعليمي.'
                                    : 'يمكنك إضافة معلم مكمل من المراحل الأخرى أو تسجيل المعلمين في بطاقة بيانات الكادر التعليمي.'}
                                </p>
                              </div>
                              <div className="flex items-center justify-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={handleOpenComplementaryModal}
                                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                                >
                                  <UserPlus size={14} />
                                  <span>إضافة معلم مكمل لهذا الصف</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={handleOpenDeficitModal}
                                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                                >
                                  <AlertTriangle size={14} />
                                  <span>إضافة معلم عجز</span>
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        teacherRelations.map((rel) => {
                          const tStat = relationValidation.teacherStatsMap[rel.teacherName.trim()];
                          const assignedPeriods = tStat ? tStat.totalAssigned : getTeacherAssignedPeriods(rel);
                          const currentGradeCount = tStat
                            ? tStat.currentGradeAssigned
                            : subjectsList
                                .filter(s => isSubjectAssignedToTeacher(rel, s))
                                .reduce((sum, s) => sum + (Number(s.periods) || 0), 0);
                          const otherGradesCount = tStat ? tStat.otherGradesAssigned : 0;
                          const breakdownText = tStat && tStat.breakdown.length > 0
                            ? tStat.breakdown.map(b => `${b.grade} (${b.classroom}): ${b.count}`).join(' • ')
                            : '';

                          const isExceeded = assignedPeriods > rel.targetQuota;
                          const isCompleted = assignedPeriods === rel.targetQuota;
                          const isIncomplete = assignedPeriods > 0 && assignedPeriods < rel.targetQuota;

                          return (
                            <tr 
                              key={rel.id} 
                              className={`transition-colors ${
                                isExceeded ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50/70'
                              }`}
                            >
                              {/* 1. اسم المعلم والتخصص */}
                              <td className="py-1.5 px-3 font-black text-slate-900 whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 z-10 shadow-sm">
                                <div className="flex items-center gap-2">
                                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 border ${
                                    rel.isDeficit
                                      ? 'bg-orange-50 text-orange-700 border-orange-200'
                                      : rel.isComplementary 
                                      ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                      : 'bg-blue-50 text-blue-700 border-blue-100'
                                  }`}>
                                    {rel.isDeficit ? <AlertTriangle size={12} /> : <User size={12} />}
                                  </div>
                                  <div className="min-w-0 leading-tight">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-black text-slate-900 text-xs truncate max-w-[170px]">
                                        {rel.teacherName}
                                      </span>
                                      {rel.isComplementary && (
                                        <span className="inline-block text-[9px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                                          مكمل ({rel.originalStage})
                                        </span>
                                      )}
                                      {rel.isDeficit && (
                                        <span className="inline-block text-[9px] font-black text-orange-800 bg-orange-100 px-1.5 py-0.2 rounded border border-orange-300">
                                          عجز ({rel.deficitType || 'س'})
                                        </span>
                                      )}
                                    </div>
                                    {rel.subjectSpecialization && (
                                      <span className="text-[10px] text-slate-500 font-bold block truncate max-w-[170px]">
                                        {rel.subjectSpecialization}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* 2. عدد الحصص المحدد للمعلم (نصاب المعلم: اختيار حتى 35) */}
                              <td className="py-1.5 px-2 text-center">
                                <div className="relative inline-block w-20">
                                  <select
                                    value={rel.targetQuota}
                                    onChange={(e) => handleRelationQuotaChange(rel.id, parseInt(e.target.value, 10) || 24)}
                                    className="w-full appearance-none bg-white border border-slate-300 rounded-lg py-1 pr-2 pl-5 text-xs font-black text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-2xs hover:border-slate-400"
                                  >
                                    {Array.from({ length: 35 }, (_, i) => i + 1).map(n => (
                                      <option key={n} value={n}>{n} حصة</option>
                                    ))}
                                  </select>
                                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-1 text-slate-400">
                                    <ChevronDown size={11} />
                                  </div>
                                </div>
                              </td>

                              {/* 3. الحصص المسندة حالياً (إجمالي كافة الصفوف + تفاصيل الصف الحالي والصفوف الأخرى) */}
                              <td className="py-1.5 px-2 text-center" title={breakdownText ? `تفصيل الصفوف الأخرى: ${breakdownText}` : undefined}>
                                <span className={`inline-block font-black text-xs px-2 py-0.5 rounded-md ${
                                  isExceeded
                                    ? 'text-rose-700 bg-rose-100 border border-rose-300 animate-pulse'
                                    : isCompleted
                                    ? 'text-emerald-700 bg-emerald-100 border border-emerald-300'
                                    : isIncomplete
                                    ? 'text-amber-800 bg-amber-100 border border-amber-300'
                                    : 'text-slate-500 bg-slate-100 border border-slate-200'
                                }`}>
                                  {assignedPeriods} / {rel.targetQuota} حصة
                                </span>
                                {otherGradesCount > 0 && (
                                  <div className="text-[10px] font-bold text-slate-500 mt-0.5 whitespace-nowrap">
                                    هنا: {currentGradeCount} • أخرى: {otherGradesCount}
                                  </div>
                                )}
                              </td>

                              {/* 4. أعمدة المواد: مربع تحديد تحت كل مادة (عند تحديد مادة بعلامة صح باللون الأزرق يتلون باقي العمود بالأصفر فقط بدون علامة صح) */}
                              {subjectsList.map((subject) => {
                                const isChecked = isSubjectAssignedToTeacher(rel, subject);
                                const isDuplicated =
                                  isChecked &&
                                  (relationValidation.currentGradeDuplicateSubjectIds.has(subject.id) ||
                                    relationValidation.currentGradeDuplicateSubjectIds.has(subject.name));
                                const otherOwner = teacherRelations.find(r => r.id !== rel.id && isSubjectAssignedToTeacher(r, subject));
                                const isOtherColumnYellow = !isChecked && Boolean(otherOwner);

                                return (
                                  <td
                                    key={subject.id}
                                    className={`py-1.5 px-1 w-[74px] min-w-[74px] max-w-[78px] text-center border-r border-slate-100 transition-colors ${
                                      isOtherColumnYellow ? 'bg-yellow-200/90' : ''
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSubject(rel.id, subject)}
                                      className={`w-6 h-6 mx-auto rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                                        isDuplicated
                                          ? 'bg-red-600 border-red-700 text-white shadow-sm ring-2 ring-red-300 animate-pulse'
                                          : isChecked
                                          ? 'bg-blue-600 border-blue-600 text-white shadow-xs hover:bg-blue-700 scale-105'
                                          : isOtherColumnYellow
                                          ? 'bg-yellow-300 border-yellow-400 hover:bg-yellow-400'
                                          : 'bg-white border-slate-300 text-transparent hover:border-blue-400 hover:bg-blue-50/40'
                                      }`}
                                      title={
                                        isDuplicated
                                          ? `تنبيه تكرار: المادة مسندة لأكثر من معلم — انقر لإلغاء التحديد عن ${rel.teacherName}`
                                          : isChecked
                                          ? `محددة للمعلم ${rel.teacherName} (${Number(subject.periods) || 0} حصة) - انقر لإلغاء التحديد`
                                          : otherOwner
                                          ? `مسندة بالفعل للمعلم ${otherOwner.teacherName} — تحديدها سيظهر تنبيه التكرار`
                                          : `تحديد مادة (${subject.name}) للمعلم ${rel.teacherName} (تضيف ${Number(subject.periods) || 0} حصة من أصل ${rel.targetQuota})`
                                      }
                                    >
                                      {isChecked && (
                                        <Check size={14} strokeWidth={3.5} className="text-white" />
                                      )}
                                    </button>
                                  </td>
                                );
                              })}

                              {/* 5. حالة النصاب */}
                              <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                {isExceeded ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                    <AlertTriangle size={12} className="text-rose-600" />
                                    <span>تجاوز ({assignedPeriods}/{rel.targetQuota})</span>
                                  </span>
                                ) : isCompleted ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                    <Check size={12} className="text-emerald-600" />
                                    <span>مكتمل ({rel.targetQuota})</span>
                                  </span>
                                ) : isIncomplete ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                    <AlertCircle size={12} className="text-amber-600" />
                                    <span>غير مكتمل ({assignedPeriods}/{rel.targetQuota})</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400 font-bold">
                                    غير مسند
                                  </span>
                                )}
                              </td>

                              {/* 6. حذف المعلم (إذا كان مكملاً أو معلم عجز) */}
                              <td className="py-1.5 px-1 text-center">
                                {(rel.isComplementary || rel.isDeficit) && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRelationRow(rel.id, rel.teacherName)}
                                    className="p-1 text-slate-300 hover:text-rose-600 transition-colors rounded cursor-pointer"
                                    title={rel.isDeficit ? 'إزالة معلم العجز من هذه المرحلة' : 'إزالة المعلم المكمل من هذا الصف'}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </td>

                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* شريط الإجراءات تحت جدول العلاقات التدريسية: زر إضافة معلم مكمل + زر معلم عجز */}
                <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 flex items-center justify-between flex-wrap gap-2 text-xs">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleOpenComplementaryModal}
                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                    >
                      <UserPlus size={14} />
                      <span>إضافة معلم مكمل</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenDeficitModal}
                      className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                    >
                      <AlertTriangle size={14} />
                      <span>معلم عجز</span>
                      {deficitRecords.length > 0 && (
                        <span className="bg-white/25 text-white px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums-clean">
                          {toEnglishDigits(deficitRecords.length)}
                        </span>
                      )}
                    </button>
                    <span className="text-slate-500 text-[11px] font-medium">
                      (يتيح اختيار معلم مكمل أو إضافة معلم عجز للجدول)
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-slate-600 font-bold text-xs flex-wrap">
                    <span>معلمو المرحلة: <strong className="text-slate-900 tabular-nums-clean">{toEnglishDigits(teacherRelations.filter(r => !r.isComplementary && !r.isDeficit).length)}</strong></span>
                    <span>•</span>
                    <span>معلمون مكملون: <strong className="text-amber-800 tabular-nums-clean">{toEnglishDigits(teacherRelations.filter(r => r.isComplementary).length)}</strong></span>
                    <span>•</span>
                    <span>معلمو عجز: <strong className="text-orange-700 tabular-nums-clean">{toEnglishDigits(teacherRelations.filter(r => r.isDeficit).length)}</strong></span>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* ======================================================== */}
          {/* تبويب: "مجموعات المعلمين" */}
          {/* ======================================================== */}
          {currentStep === 3 && activeSubTab === 'مجموعات المعلمين' && (
            <div key="panel_step1_teacher_groups" className="step-panel-enter space-y-4">
              
              {/* شريط الفلاتر العلوي لمجموعات المعلمين */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <Users size={18} className="text-blue-600" />
                    <span>إعداد وحجز مجموعات المعلمين (تفريغ المعلمين للاجتماعات والأنشطة)</span>
                  </div>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                    {groupSection} • {groupTrack} • {groupStage} • {groupSubject}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {/* 1. القسم */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={groupSection}
                      onChange={(e) => setGroupSection(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      <option value="جميع الأقسام">جميع الأقسام</option>
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>

                  {/* 2. المسار */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المسار:</label>
                    <select
                      value={groupTrack}
                      onChange={(e) => setGroupTrack(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      <option value="جميع المسارات">جميع المسارات</option>
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>

                  {/* 3. المرحلة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={groupStage}
                      onChange={(e) => setGroupStage(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, groupSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>

                  {/* 4. المادة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المادة:</label>
                    <select
                      value={groupSubject}
                      onChange={(e) => setGroupSubject(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {groupSubjectOptions.map(subName => <option key={subName} value={subName}>{subName}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* شبكة معلمين المادة وجدول الأيام والحصص الحجزية */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck size={18} className="text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      جدول حجز وتفريغ معلمين مادة ({groupSubject}) - ({groupStage} / {groupSection})
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    انقر على أي حصة في أي يوم لحجز المعلم (اجتماع / مجموعة عمل)
                  </span>
                </div>

                {groupFilteredTeachers.length === 0 ? (
                  <div className="p-10 text-center text-slate-400 space-y-2">
                    <Users size={36} className="mx-auto opacity-30 text-blue-600" />
                    <p className="text-xs sm:text-sm font-bold">لا توجد سجلات معلمين مطابقة للمادة والفلتر المحدد حالياً.</p>
                    <p className="text-xs text-slate-400">تأكد من تسجيل المعلمين في «بطاقة بيانات الكادر التعليمي» وتحديد مادة التدريس المناسبة.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs min-w-[900px]">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-3 w-56 font-black">اسم المعلم / المهارة</th>
                          {[
                            { key: 'sunday', label: 'الأحد' },
                            { key: 'monday', label: 'الاثنين' },
                            { key: 'tuesday', label: 'الثلاثاء' },
                            { key: 'wednesday', label: 'الأربعاء' },
                            { key: 'thursday', label: 'الخميس' }
                          ].map(day => (
                            <th key={day.key} className="p-2 text-center font-black border-r border-slate-200">
                              {day.label}
                              <div className="text-[10px] font-medium text-slate-500 mt-0.5">الحصص (1 - 7)</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {groupFilteredTeachers.map((teacher, idx) => {
                          const tName = teacher.teacherName;
                          return (
                            <tr key={teacher.id || idx} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3 font-black text-slate-900 border-l border-slate-200">
                                <div className="flex items-center gap-2">
                                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0 tabular-nums-clean">
                                    {toEnglishDigits(idx + 1)}
                                  </div>
                                  <div>
                                    <div className="font-black text-slate-900 text-xs sm:text-sm">{tName}</div>
                                    <div className="text-[10px] text-slate-500 font-bold tabular-nums-clean">
                                      {teacher.subjectSpecialization}{teacher.stage ? ` • ${teacher.stage}` : ''} • نصاب: {toEnglishDigits(teacher.targetQuota || 24)} حصة
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {[
                                'sunday',
                                'monday',
                                'tuesday',
                                'wednesday',
                                'thursday'
                              ].map(dayKey => (
                                <td key={dayKey} className="p-2 border-r border-slate-100 align-middle">
                                  <div className="grid grid-cols-7 gap-1">
                                    {[1, 2, 3, 4, 5, 6, 7].map(periodNum => {
                                      const lockKey = `${tName}_${dayKey}_${periodNum}`;
                                      const isLocked = Boolean(teacherGroupLocks[lockKey]);
                                      return (
                                        <button
                                          key={periodNum}
                                          type="button"
                                          onClick={() => toggleGroupLock(tName, dayKey, periodNum)}
                                          className={`h-8 rounded-lg text-[11px] font-black font-mono transition-all flex flex-col items-center justify-center cursor-pointer tabular-nums-clean ${
                                            isLocked
                                              ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 scale-105 border border-amber-600'
                                              : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border border-slate-200'
                                          }`}
                                          title={isLocked ? `محجوز اجتماع/مجموعة (الأحد الحصة ${periodNum}) - انقر للإلغاء` : `حجز الحصة ${periodNum} لاجتماع أو نشاط`}
                                        >
                                          <span>{toEnglishDigits(periodNum)}</span>
                                          {isLocked && <span className="text-[8px] leading-none">🔒</span>}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ======================================================== */}
          {/* تبويب: "أوقات الفسح" (حسب المرحلة وليس الصف، وفي مرحلة الابتدائي: فسحة صفوف أولية وفسحة صفوف عليا) */}
          {/* ======================================================== */}
          {currentStep === 1 && activeSubTab === 'أوقات الفسح' && (
            <div key="panel_step1_recess" className="step-panel-enter space-y-4">
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <Clock size={18} className="text-blue-600" />
                    <span>
                      {normalizeArabic(recessStage).includes('ابتدا')
                        ? 'تحديد أوقات الفسح لمرحلة الابتدائي (فسحة صفوف أولية، فسحة صفوف عليا)'
                        : 'تحديد أوقات الفسح حسب المرحلة (الفسحة الأولى، الثانية، الثالثة)'}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                    {recessSection} • {recessTrack} • {recessStage}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={recessSection}
                      onChange={(e) => setRecessSection(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المسار:</label>
                    <select
                      value={recessTrack}
                      onChange={(e) => setRecessTrack(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={recessStage}
                      onChange={(e) => setRecessStage(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, recessSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* بطاقات أوقات الفسح حسب المرحلة (في الابتدائي: فسحة صفوف أولية وفسحة صفوف عليا) */}
              {(() => {
                const isPrimaryRecess = normalizeArabic(recessStage).includes('ابتدا');
                const recessListForStage = isPrimaryRecess
                  ? ['فسحة صفوف أولية', 'فسحة صفوف عليا']
                  : ['فسحة أولى', 'فسحة ثانية', 'فسحة ثالثة'];

                return (
                  <div className={`grid grid-cols-1 ${isPrimaryRecess ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4`}>
                    {recessListForStage.map((recessName, rIdx) => {
                      const currentData = getRecessEntry(recessName);
                      const isEnabled = currentData.enabled !== false;
                      return (
                        <div key={recessName} className={`pro-surface-card card-sheen-hover bg-white rounded-2xl border p-4 sm:p-5 shadow-xs space-y-3 transition-all ${isEnabled ? 'border-slate-200' : 'border-slate-200/60 opacity-65 bg-slate-50/70'}`}>
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold text-xs shadow-2xs tabular-nums-clean">
                                {toEnglishDigits(rIdx + 1)}
                              </div>
                              <h3 className="text-sm font-black text-slate-900">{recessName}</h3>
                            </div>

                            {/* زر تفعيل أو إيقاف الفسحة */}
                            <button
                              type="button"
                              onClick={() => toggleRecessEnabled(recessName)}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                isEnabled
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {isEnabled ? <Check size={12} /> : <X size={12} />}
                              <span>{isEnabled ? 'مفعلة' : 'معطلة'}</span>
                            </button>
                          </div>

                          <div className={`grid grid-cols-2 gap-2.5 transition-opacity ${isEnabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">من الساعة:</label>
                              <input
                                type="time"
                                value={currentData.from}
                                disabled={!isEnabled}
                                onChange={(e) => updateRecessTime(recessName, 'from', e.target.value)}
                                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-xs sm:text-sm text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums-clean"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">إلى الساعة:</label>
                              <input
                                type="time"
                                value={currentData.to}
                                disabled={!isEnabled}
                                onChange={(e) => updateRecessTime(recessName, 'to', e.target.value)}
                                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-xs sm:text-sm text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums-clean"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ======================================================== */}
          {/* التبويبات الأخرى في الخطوة 1 */}
          {/* ======================================================== */}
          {currentStep === 1 && activeSubTab !== 'خطة الوزارة' && activeSubTab !== 'عدد الحصص اليومية' && activeSubTab !== 'نصاب الحصص للمواد' && activeSubTab !== 'مجموعات المعلمين' && activeSubTab !== 'أوقات الفسح' && (
            <div key={`panel_step1_${activeSubTab}`} className="step-panel-enter pro-surface-card card-sheen-hover bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
              <div className="w-14 h-14 bg-purple-50 text-purple-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                <Clock size={28} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900">{activeSubTab}</h3>
                <p className="text-xs text-slate-500 font-medium max-w-md mx-auto">
                  هذا القسم مخصص لإعدادات ({activeSubTab}) وسيتم ربطه تلقائياً مع جداول الحصص الأسبوعية للمجمع ({complexName}).
                </p>
              </div>
              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('نصاب الحصص للمواد')}
                  className="btn-shimmer px-4 py-1.5 bg-[#0f172a] text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  الذهاب لـ نصاب الحصص للمواد
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('عدد الحصص اليومية')}
                  className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  الذهاب لـ عدد الحصص اليومية
                </button>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* الخطوة 3 والخطوة 4 */}
          {/* ======================================================== */}
          {currentStep === 3 && activeSubTab === 'حجز حصص لمادة' && (
            <div key="panel_step3_subject" className="step-panel-enter space-y-4">
              
              {/* شريط الفلاتر العلوي لحجز حصص لمادة */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <BookOpen size={18} className="text-purple-600" />
                    <span>حجز حصص لمادة (حجز وتثبيت الحصص للمادة بحيث لا تظهر عشوائياً في أوقات أخرى)</span>
                  </div>
                  <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
                    {subjectBookingSection} • {subjectBookingTrack} • {subjectBookingStage} • {subjectBookingGrade} • {subjectBookingSubject || 'اختر مادة'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  {/* 1. القسم */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={subjectBookingSection}
                      onChange={(e) => setSubjectBookingSection(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>

                  {/* 2. المسار */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المسار:</label>
                    <select
                      value={subjectBookingTrack}
                      onChange={(e) => setSubjectBookingTrack(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>

                  {/* 3. المرحلة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={subjectBookingStage}
                      onChange={(e) => setSubjectBookingStage(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, subjectBookingSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>

                  {/* 4. الصف */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الصف:</label>
                    <select
                      value={subjectBookingGrade}
                      onChange={(e) => setSubjectBookingGrade(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      {subjectBookingGradesList.map(gr => <option key={gr} value={gr}>{gr}</option>)}
                    </select>
                  </div>

                  {/* 5. المادة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المادة:</label>
                    <select
                      value={subjectBookingSubject}
                      onChange={(e) => setSubjectBookingSubject(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                    >
                      <option value="">-- اختر المادة --</option>
                      {subjectsList.map(sub => <option key={sub.id} value={sub.name}>{sub.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* شبكة حجز الحصص الأسبوعية للمادة */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Check size={18} className="text-purple-600" />
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      جدول حجز وتثبيت حصص مادة ({subjectBookingSubject || 'لم يتم اختيار مادة'}) للصف ({subjectBookingGrade})
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    انقر لتحديد أو إلغاء حجز الحصة (الحصص المحجوزة لن تظهر عشوائياً لغيرها)
                  </span>
                </div>

                {!subjectBookingSubject ? (
                  <div className="p-10 text-center text-slate-400 space-y-2">
                    <BookOpen size={36} className="mx-auto opacity-30 text-purple-600" />
                    <p className="text-xs sm:text-sm font-bold">يرجى اختيار المادة من قائمة الفلاتر أعلاه لبدء حجز الحصص.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs min-w-[850px]">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-3 w-40 font-black">اليوم / الحصة</th>
                          {[1, 2, 3, 4, 5, 6, 7].map(periodNum => (
                            <th key={periodNum} className="p-2.5 text-center font-black border-r border-slate-200">
                              الحصة {periodNum}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[
                          { key: 'sunday', label: 'الأحد' },
                          { key: 'monday', label: 'الاثنين' },
                          { key: 'tuesday', label: 'الثلاثاء' },
                          { key: 'wednesday', label: 'الأربعاء' },
                          { key: 'thursday', label: 'الخميس' }
                        ].map(day => (
                          <tr key={day.key} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3 font-black text-slate-900 bg-slate-50/80 border-l border-slate-200">
                              {day.label}
                            </td>
                            {[1, 2, 3, 4, 5, 6, 7].map(periodNum => {
                              const lockKey = `${subjectBookingSection}_${subjectBookingTrack}_${subjectBookingStage}_${subjectBookingGrade}_${subjectBookingSubject}_${day.key}_${periodNum}`;
                              const isLocked = Boolean(subjectBookingLocks[lockKey]);
                              return (
                                <td key={periodNum} className="p-2 text-center border-r border-slate-100">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSubjectBookingLocks(prev => ({
                                        ...prev,
                                        [lockKey]: !prev[lockKey]
                                      }));
                                    }}
                                    className={`w-full py-2.5 px-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                      isLocked
                                        ? 'bg-purple-600 text-white shadow-xs ring-2 ring-purple-200 ring-offset-1'
                                        : 'bg-slate-50 hover:bg-purple-50 text-slate-600 hover:text-purple-700 border border-slate-200 hover:border-purple-300'
                                    }`}
                                  >
                                    {isLocked ? (
                                      <>
                                        <Check size={13} />
                                        <span>محجوز للمادة</span>
                                      </>
                                    ) : (
                                      <span className="text-slate-400 font-medium">متاح</span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}

          {currentStep === 3 && activeSubTab === 'حجز حصص لمعلمين' && (
            <div key="panel_step3_teachers" className="step-panel-enter space-y-4">
              
              {/* شريط الفلاتر العلوي لحجز حصص لمعلمين */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <Users size={18} className="text-blue-600" />
                    <span>حجز حصص لمعلمين (حجز وتثبيت الحصص بحيث لا تظهر حصص للمعلم في الجدول النهائي في الأوقات المحجوزة)</span>
                  </div>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                    {teacherBookingSection} • {teacherBookingTrack} • {teacherBookingStage} • {teacherBookingTeacherName || 'اختر المعلم'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {/* 1. القسم */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={teacherBookingSection}
                      onChange={(e) => {
                        setTeacherBookingSection(e.target.value);
                        setTeacherBookingTeacherName('');
                      }}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>

                  {/* 2. المسار */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المسار:</label>
                    <select
                      value={teacherBookingTrack}
                      onChange={(e) => {
                        setTeacherBookingTrack(e.target.value);
                        setTeacherBookingTeacherName('');
                      }}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>

                  {/* 3. المرحلة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={teacherBookingStage}
                      onChange={(e) => {
                        setTeacherBookingStage(e.target.value);
                        setTeacherBookingTeacherName('');
                      }}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, teacherBookingSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>

                  {/* 4. المعلم (مفلتر بحسب القسم والمسار والمرحلة من الكادر) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                      <span>اختر المعلم:</span>
                      <span className="text-[10px] text-blue-700 font-bold">
                        ({teacherBookingFilteredTeachers.length} معلم)
                      </span>
                    </label>
                    <select
                      value={teacherBookingTeacherName}
                      onChange={(e) => setTeacherBookingTeacherName(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      <option value="">
                        {teacherBookingFilteredTeachers.length > 0
                          ? '-- اضغط لاختيار المعلم --'
                          : `-- لا يوجد معلمون مسجلون لمرحلة (${teacherBookingStage}) وقسم (${teacherBookingSection}) --`}
                      </option>
                      {teacherBookingFilteredTeachers.map(t => (
                        <option key={t.id || t.jobNum || t.name} value={t.name}>
                          {t.name} — {t.subject || t.specialization || 'مادة عامة'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* شبكة حجز الحصص الأسبوعية للمعلم */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Check size={18} className="text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      جدول حجز حصص وتفريغ المعلم: ({teacherBookingTeacherName || 'لم يتم اختيار معلم'})
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    انقر لتحديد الحصص المحجوزة (لن تظهر حصص لهذا المعلم في الجدول في الأوقات المحددة)
                  </span>
                </div>

                {!teacherBookingTeacherName ? (
                  <div className="p-10 text-center text-slate-400 space-y-2">
                    <Users size={36} className="mx-auto opacity-30 text-blue-600" />
                    <p className="text-xs sm:text-sm font-bold">يرجى اختيار المعلم من قائمة الفلاتر أعلاه لبدء حجز حصصه.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs min-w-[850px]">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-3 w-40 font-black">اليوم / الحصة</th>
                          {[1, 2, 3, 4, 5, 6, 7].map(periodNum => (
                            <th key={periodNum} className="p-2.5 text-center font-black border-r border-slate-200">
                              الحصة {periodNum}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[
                          { key: 'sunday', label: 'الأحد' },
                          { key: 'monday', label: 'الاثنين' },
                          { key: 'tuesday', label: 'الثلاثاء' },
                          { key: 'wednesday', label: 'الأربعاء' },
                          { key: 'thursday', label: 'الخميس' }
                        ].map(day => (
                          <tr key={day.key} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3 font-black text-slate-900 bg-slate-50/80 border-l border-slate-200">
                              {day.label}
                            </td>
                            {[1, 2, 3, 4, 5, 6, 7].map(periodNum => {
                              const lockKey = `${teacherBookingSection}_${teacherBookingTrack}_${teacherBookingStage}_${teacherBookingTeacherName}_${day.key}_${periodNum}`;
                              const isLocked = Boolean(teacherBookingLocks[lockKey]);
                              return (
                                <td key={periodNum} className="p-2 text-center border-r border-slate-100">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTeacherBookingLocks(prev => ({
                                        ...prev,
                                        [lockKey]: !prev[lockKey]
                                      }));
                                    }}
                                    className={`w-full py-2.5 px-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                      isLocked
                                        ? 'bg-blue-600 text-white shadow-xs ring-2 ring-blue-200 ring-offset-1'
                                        : 'bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 hover:border-blue-300'
                                    }`}
                                  >
                                    {isLocked ? (
                                      <>
                                        <Check size={13} />
                                        <span>محجوز (لا حصص)</span>
                                      </>
                                    ) : (
                                      <span className="text-slate-400 font-medium">متاح</span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}

          {currentStep === 4 && (
            <div key="panel_step4" className="step-panel-enter space-y-4">
              
              {/* فلاتر شاشة جدول الحصص (المسار، القسم، المرحلة) */}
              <div className="pro-surface-card bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                    <FileSpreadsheet size={18} className="text-emerald-600" />
                    <span>إعداد وعرض جدول الحصص الأسبوعي (الجدول العام)</span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    {scheduleSection} • {scheduleTrack} {scheduleStage === 'ثانوي' ? '(مسار نون مع مسار أهلي)' : ''} • {scheduleStage}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {/* 1. القسم */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={scheduleSection}
                      onChange={(e) => setScheduleSection(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>

                  {/* 2. المسار */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      المسار {scheduleStage === 'ثانوي' ? '(يتم تفعيل مسار نون مع مسار أهلي تلقائياً)' : ''}:
                    </label>
                    <select
                      value={scheduleTrack}
                      onChange={(e) => setScheduleTrack(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>

                  {/* 3. المرحلة */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={scheduleStage}
                      onChange={(e) => setScheduleStage(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, scheduleSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* البطاقات البيضاء الثلاث: الجدول العام + جدول المعلم + جدول الحصص */}
              {step4ActiveCard === 'none' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 py-6 max-w-4xl mx-auto">
                  {/* 1. بطاقة الجدول العام */}
                  <button
                    type="button"
                    onClick={() => {
                      if (scheduleStage === 'ثانوي') {
                        setPendingStep4CardForSecondary('master');
                        setShowSecondaryTrackChoiceModal(true);
                      } else {
                        ensureSchedulePopulated(undefined, true);
                        setStep4ActiveCard('master');
                        setShowMasterSchedule(true);
                      }
                    }}
                    className="group bg-white hover:bg-slate-50 border-2 border-slate-200 hover:border-emerald-500 rounded-3xl px-8 py-8 shadow-sm hover:shadow-lg transition-all cursor-pointer active:scale-95 flex flex-col items-center justify-center gap-3.5"
                  >
                    <div className="w-15 h-15 rounded-2xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white flex items-center justify-center transition-colors shadow-2xs border border-emerald-100">
                      <FileSpreadsheet size={30} />
                    </div>
                    <span className="text-lg sm:text-xl font-black text-slate-900">الجدول العام</span>
                  </button>

                  {/* 2. بطاقة جدول المعلم */}
                  <button
                    type="button"
                    onClick={() => {
                      if (scheduleStage === 'ثانوي') {
                        setPendingStep4CardForSecondary('teacher');
                        setShowSecondaryTrackChoiceModal(true);
                      } else {
                        ensureSchedulePopulated();
                        setSelectedTeacherForSchedule('');
                        setStep4ActiveCard('teacher');
                      }
                    }}
                    className="group bg-white hover:bg-slate-50 border-2 border-slate-200 hover:border-blue-500 rounded-3xl px-8 py-8 shadow-sm hover:shadow-lg transition-all cursor-pointer active:scale-95 flex flex-col items-center justify-center gap-3.5"
                  >
                    <div className="w-15 h-15 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors shadow-2xs border border-blue-100">
                      <UserCheck size={30} />
                    </div>
                    <span className="text-lg sm:text-xl font-black text-slate-900">جدول المعلم</span>
                  </button>

                  {/* 3. بطاقة جدول الحصص (جداول الفصول) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (scheduleStage === 'ثانوي') {
                        setPendingStep4CardForSecondary('classes');
                        setShowSecondaryTrackChoiceModal(true);
                      } else {
                        ensureSchedulePopulated();
                        setStep4ActiveCard('classes');
                      }
                    }}
                    className="group bg-white hover:bg-slate-50 border-2 border-slate-200 hover:border-purple-500 rounded-3xl px-8 py-8 shadow-sm hover:shadow-lg transition-all cursor-pointer active:scale-95 flex flex-col items-center justify-center gap-3.5"
                  >
                    <div className="w-15 h-15 rounded-2xl bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white flex items-center justify-center transition-colors shadow-2xs border border-purple-100">
                      <LayoutGrid size={30} />
                    </div>
                    <span className="text-lg sm:text-xl font-black text-slate-900">جدول الحصص</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* شريط التنقل السريع بين البطاقات الثلاث */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-2.5 flex items-center justify-between flex-wrap gap-2 shadow-2xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          ensureSchedulePopulated();
                          setStep4ActiveCard('master');
                          setShowMasterSchedule(true);
                        }}
                        className={`px-4 py-2 rounded-xl font-black text-xs flex items-center gap-2 transition-all cursor-pointer ${
                          step4ActiveCard === 'master'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        <FileSpreadsheet size={15} />
                        <span>الجدول العام</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          ensureSchedulePopulated();
                          setStep4ActiveCard('teacher');
                        }}
                        className={`px-4 py-2 rounded-xl font-black text-xs flex items-center gap-2 transition-all cursor-pointer ${
                          step4ActiveCard === 'teacher'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        <UserCheck size={15} />
                        <span>جدول المعلم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          ensureSchedulePopulated();
                          setStep4ActiveCard('classes');
                        }}
                        className={`px-4 py-2 rounded-xl font-black text-xs flex items-center gap-2 transition-all cursor-pointer ${
                          step4ActiveCard === 'classes'
                            ? 'bg-purple-600 text-white shadow-sm'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        <LayoutGrid size={15} />
                        <span>جدول الحصص (الفصول)</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setStep4ActiveCard('none');
                        setShowMasterSchedule(false);
                      }}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <X size={14} />
                      <span>العودة للبطاقات</span>
                    </button>
                  </div>

                  {/* ==================== 1. عرض الجدول العام (بعرض الورقة بالكامل وبألوان خفيفة مناسبة) ==================== */}
                  {step4ActiveCard === 'master' && (
                    <div className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-xs w-full">
                      <div className="p-4 sm:p-5 bg-sky-50/60 border-b border-slate-200 text-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-white text-sky-700 flex items-center justify-center font-bold border border-sky-200 shadow-2xs">
                            <FileSpreadsheet size={22} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm sm:text-base font-black text-slate-900">
                                الجدول العام للحصص الأسبوعية — {scheduleStage} ({scheduleSection})
                              </h3>
                              <span className="text-[11px] font-bold bg-sky-100/80 text-sky-900 border border-sky-200 px-2.5 py-0.5 rounded-md">
                                {scheduleStage === 'ثانوي' ? secondarySelectedTracks.join(' + ') : scheduleTrack}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 font-semibold mt-0.5">
                              إجمالي المعلمين: {toEnglishDigits(scheduleTeachersList.length)} • معروض بكامل عرض الورقة بألوان خفيفة ومريحة للعين
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {scheduleStage === 'ثانوي' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingStep4CardForSecondary('master');
                                setShowSecondaryTrackChoiceModal(true);
                              }}
                              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                            >
                              <Filter size={14} />
                              <span>تحديد المسارات (أهلي / نون)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAutoFillMasterSchedule()}
                            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <RotateCcw size={14} />
                            <span>إعادة توزيع الحصص</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintMasterSchedule}
                            className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white border border-sky-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                          >
                            <Printer size={14} />
                            <span>طباعة الجدول بعرض الورقة (A4)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStep4ActiveCard('none');
                              setShowMasterSchedule(false);
                            }}
                            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer border border-slate-300"
                          >
                            إغلاق
                          </button>
                        </div>
                      </div>

                      {scheduleTeachersList.length === 0 ? (
                        <div className="p-12 text-center text-slate-500 space-y-2">
                          <FileSpreadsheet size={36} className="mx-auto text-slate-400" />
                          <p className="text-xs sm:text-sm font-bold">لا توجد سجلات معلمين أو علاقات تدريسية محفوظة مطابقة للفلاتر المحددة.</p>
                          <p className="text-xs text-slate-500">تأكد من إسناد المواد والضغط على زر «حفظ» في شاشة العلاقات التدريسية أولاً.</p>
                        </div>
                      ) : (
                        <>
                          {scheduleClassroomsList.length > 0 && (
                            <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold text-slate-600 ml-1">الفصول في الجدول:</span>
                              {scheduleClassroomsList.map(code => {
                                const st = getClassColorTheme(code);
                                return (
                                  <span
                                    key={code}
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${st.bg} ${st.text}`}
                                  >
                                    <span>فصل {code}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {/* الجدول العام في الموقع بمربعات حصص واسعة وواضحة تمنع انقسام الكلمات مثل الرياضيات على سطرين */}
                          <div className="w-full p-2 sm:p-4 bg-white overflow-x-auto">
                            <table
                              className={`w-full text-center border-collapse border-2 border-slate-900 bg-white ${
                                scheduleStage === 'ثانوي' ? 'min-w-[2700px]' : 'min-w-[2400px]'
                              }`}
                              dir="rtl"
                            >
                              <thead>
                                <tr className="text-slate-900 font-black border-b border-slate-700">
                                  <th
                                    rowSpan={2}
                                    className="sticky right-0 z-20 p-2.5 w-[170px] min-w-[170px] max-w-[170px] border-l-2 border-b border-slate-900 text-center bg-slate-50 text-slate-900 shadow-2xs"
                                  />
                                  {[
                                    { key: 'sunday', label: 'الأحد', headerBg: 'bg-sky-100/80 text-sky-950' },
                                    { key: 'monday', label: 'الإثنين', headerBg: 'bg-emerald-100/80 text-emerald-950' },
                                    { key: 'tuesday', label: 'الثلاثاء', headerBg: 'bg-amber-100/80 text-amber-950' },
                                    { key: 'wednesday', label: 'الأربعاء', headerBg: 'bg-violet-100/80 text-violet-950' },
                                    { key: 'thursday', label: 'الخميس', headerBg: 'bg-teal-100/80 text-teal-950' }
                                  ].map(day => {
                                    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
                                    return (
                                      <th
                                        key={day.key}
                                        colSpan={maxPeriods}
                                        className={`py-2 px-2 text-center font-extrabold text-sm sm:text-base border-l-2 border-b border-slate-800 ${day.headerBg}`}
                                      >
                                        {day.label}
                                      </th>
                                    );
                                  })}
                                </tr>
                                <tr className="text-slate-900 font-black border-b-2 border-slate-900">
                                  {[
                                    { key: 'sunday', subBg: 'bg-sky-50/70' },
                                    { key: 'monday', subBg: 'bg-emerald-50/70' },
                                    { key: 'tuesday', subBg: 'bg-amber-50/70' },
                                    { key: 'wednesday', subBg: 'bg-violet-50/70' },
                                    { key: 'thursday', subBg: 'bg-teal-50/70' }
                                  ].map(day => {
                                    const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
                                    return (
                                      <React.Fragment key={day.key}>
                                        {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => (
                                          <th
                                            key={`${day.key}_${p}`}
                                            className={`py-1.5 w-[64px] min-w-[64px] text-center text-sm sm:text-base font-extrabold text-slate-900 border-l border-slate-500 tabular-nums-clean ${day.subBg} ${
                                              p === maxPeriods ? 'border-l-2 border-l-slate-900' : ''
                                            }`}
                                          >
                                            {toEnglishDigits(p)}
                                          </th>
                                        ))}
                                      </React.Fragment>
                                    );
                                  })}
                                </tr>
                              </thead>
                              <tbody>
                                {scheduleTeachersList.map((teacher, tIdx) => {
                                  const tName = teacher.teacherName;
                                  const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;

                                  return (
                                    <tr
                                      key={teacher.teacherName || tIdx}
                                      className={`border-b border-slate-500 ${tIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}`}
                                    >
                                      <td
                                        className={`sticky right-0 z-10 px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] font-extrabold text-slate-900 border-l-2 border-slate-900 text-center align-middle shadow-2xs ${
                                          tIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                                        }`}
                                      >
                                        <div className="font-extrabold text-slate-900 text-sm sm:text-[15px] leading-snug text-center break-normal">
                                          {tName}
                                        </div>
                                      </td>

                                      {['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'].map(dayKey => (
                                        <React.Fragment key={dayKey}>
                                          {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(periodNum => {
                                            const cellKey = `${scheduleSection}_${scheduleStage}_${tName}_${dayKey}_${periodNum}`;
                                            const cellValue = masterScheduleCells[cellKey] || '';
                                            const rawSubLine = cellValue ? cellValue.split('\n')[0] : '';
                                            const subLine = rawSubLine ? formatCompactScheduleSubject(rawSubLine, scheduleStage) : '';
                                            const codeLine = cellValue ? (cellValue.split('\n')[1] || '') : '';
                                            const styleTheme = cellValue ? getClassColorTheme(codeLine || subLine) : null;

                                            return (
                                              <td
                                                key={periodNum}
                                                className={`p-1.5 w-[64px] min-w-[64px] max-w-[64px] border-l border-slate-400 text-center align-middle h-20 overflow-hidden ${
                                                  periodNum === maxPeriods ? 'border-l-2 border-l-slate-900' : ''
                                                } ${styleTheme ? styleTheme.bg : ''}`}
                                              >
                                                {cellValue && styleTheme ? (
                                                  <div
                                                    className="w-full h-full flex flex-col items-center justify-between py-1 px-0.5 select-none overflow-hidden"
                                                    title={`${tName} — ${rawSubLine} (${codeLine})`}
                                                  >
                                                    <span className={`font-extrabold text-[11px] sm:text-xs leading-snug text-center whitespace-nowrap overflow-hidden w-full mt-auto ${styleTheme.text}`}>
                                                      {subLine}
                                                    </span>
                                                    <span className={`text-xs sm:text-[13px] font-black tabular-nums-clean leading-tight whitespace-nowrap mt-auto ${styleTheme.text}`}>
                                                      {codeLine}
                                                    </span>
                                                  </div>
                                                ) : null}
                                              </td>
                                            );
                                          })}
                                        </React.Fragment>
                                      ))}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* ==================== 2. عرض جدول المعلم (بألوان خفيفة مناسبة ومريحة للعين) ==================== */}
                  {step4ActiveCard === 'teacher' && (
                    <div className="space-y-4">
                      {/* رأس شاشة جدول المعلم وقائمة أسماء المعلمين حسب المرحلة */}
                      <div className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-xs">
                        <div className="p-4 sm:p-5 bg-sky-50/60 border-b border-slate-200 text-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-white text-sky-700 flex items-center justify-center font-bold border border-sky-200 shadow-2xs">
                              <UserCheck size={22} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm sm:text-base font-black text-slate-900">
                                  جداول المعلمين حسب المرحلة — {scheduleStage} ({scheduleSection})
                                </h3>
                                <span className="text-[11px] font-bold bg-sky-100/80 text-sky-900 border border-sky-200 px-2.5 py-0.5 rounded-md">
                                  {scheduleStage === 'ثانوي' ? secondarySelectedTracks.join(' + ') : scheduleTrack}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 font-semibold mt-0.5">
                                اضغط على اسم أي معلم لعرض جدوله الأسبوعي • يمكنك طباعة جميع جداول المعلمين كل معلم في ورقة A4 بالعرض
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {scheduleStage === 'ثانوي' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingStep4CardForSecondary('teacher');
                                  setShowSecondaryTrackChoiceModal(true);
                                }}
                                className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                              >
                                <Filter size={14} />
                                <span>تحديد المسارات</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAutoFillMasterSchedule()}
                              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                            >
                              <RotateCcw size={14} />
                              <span>إعادة توزيع الحصص</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintTeachersSchedules()}
                              className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white border border-sky-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                            >
                              <Printer size={15} />
                              <span>طباعة جميع جداول المعلمين (كل معلم في ورقة A4)</span>
                            </button>
                          </div>
                        </div>

                        {scheduleTeachersList.length === 0 ? (
                          <div className="p-12 text-center text-slate-500 space-y-2">
                            <UserCheck size={36} className="mx-auto text-slate-400" />
                            <p className="text-xs sm:text-sm font-bold">لا يوجد معلمون مسجلون في هذه المرحلة حالياً.</p>
                          </div>
                        ) : (
                          <div className="p-4 sm:p-5 bg-white">
                            <div className="text-xs font-bold text-slate-700 mb-3 flex items-center justify-between">
                              <span>اختر اسم المعلم لعرض جدوله الأسبوعي ({toEnglishDigits(scheduleTeachersList.length)} معلم):</span>
                              {selectedTeacherForSchedule && (
                                <span className="text-sky-900 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200 font-bold">
                                  المعلم المحدد: {selectedTeacherForSchedule}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                              {scheduleTeachersList.map((teacher, idx) => {
                                const tName = teacher.teacherName;
                                const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
                                let assignedCount = 0;
                                ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'].forEach(dKey => {
                                  for (let p = 1; p <= maxPeriods; p++) {
                                    if (masterScheduleCells[`${scheduleSection}_${scheduleStage}_${tName}_${dKey}_${p}`]) {
                                      assignedCount++;
                                    }
                                  }
                                });
                                const isSelected = selectedTeacherForSchedule === tName;

                                return (
                                  <button
                                    key={tName || idx}
                                    type="button"
                                    onClick={() => setSelectedTeacherForSchedule(tName)}
                                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                      isSelected
                                        ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                                        : 'bg-slate-50/70 hover:bg-sky-50/60 text-slate-800 border-slate-200'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div
                                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 tabular-nums-clean border ${
                                          isSelected ? 'bg-white/20 text-white border-white/30' : 'bg-white text-slate-700 border-slate-200'
                                        }`}
                                      >
                                        {toEnglishDigits(idx + 1)}
                                      </div>
                                      <div className="min-w-0">
                                        <div className={`font-black text-xs truncate ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                                          {tName}
                                        </div>
                                        <div className={`text-[10px] font-semibold truncate ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                                          {teacher.subject}
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 tabular-nums-clean border ${
                                        isSelected
                                          ? 'bg-white text-sky-900 border-white'
                                          : 'bg-white text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {toEnglishDigits(assignedCount)} حصة
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* عرض جدول المعلم المختار بألوان خفيفة مناسبة */}
                      {selectedTeacherForSchedule && (() => {
                        const tName = selectedTeacherForSchedule;
                        const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
                        const todayStr = new Date().toLocaleDateString('ar-SA');

                        return (
                          <div className="bg-white rounded-2xl border border-slate-300 p-4 sm:p-6 shadow-xs">
                            <div className="flex items-center justify-between mb-2">
                              <div className="text-xs font-bold text-slate-600">
                                {complexName} — {scheduleStage} ({scheduleSection})
                              </div>
                              <button
                                type="button"
                                onClick={() => handlePrintTeachersSchedules(tName)}
                                className="px-4 py-1.5 bg-sky-700 hover:bg-sky-800 text-white border border-sky-700 rounded-lg font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                              >
                                <Printer size={14} />
                                <span>طباعة جدول هذا المعلم (A4)</span>
                              </button>
                            </div>

                            <div className="text-center mb-3">
                              <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-wide">
                                {tName}
                              </h2>
                            </div>

                            {/* شبكة جدول المعلم بألوان خفيفة */}
                            <div className="overflow-x-auto bg-white">
                              <table className="w-full border-collapse bg-white border-2 border-slate-400 min-w-[880px]" dir="rtl">
                                <thead>
                                  <tr className="bg-slate-100/90 text-slate-900">
                                    <th className="w-36 p-3 border border-slate-400 text-center bg-slate-100 text-slate-800 font-black text-sm">
                                      اليوم / الحصة
                                    </th>
                                    {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => (
                                      <th key={p} className="p-2.5 border border-slate-300 text-center bg-slate-50 text-slate-900">
                                        <div className="text-xl sm:text-2xl font-bold text-slate-900 leading-none tabular-nums-clean">
                                          {toEnglishDigits(p)}
                                        </div>
                                        <div className="text-[10px] font-semibold text-slate-500 mt-1.5 tabular-nums-clean">
                                          {PERIOD_TIME_SLOTS[p] || ''}
                                        </div>
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {[
                                    { key: 'sunday', label: 'الأحد', dayBg: 'bg-sky-50/70' },
                                    { key: 'monday', label: 'الإثنين', dayBg: 'bg-emerald-50/70' },
                                    { key: 'tuesday', label: 'الثلاثاء', dayBg: 'bg-amber-50/70' },
                                    { key: 'wednesday', label: 'الأربعاء', dayBg: 'bg-violet-50/70' },
                                    { key: 'thursday', label: 'الخميس', dayBg: 'bg-teal-50/70' }
                                  ].map(day => (
                                    <tr key={day.key} className="bg-white">
                                      <td className={`p-4 border border-slate-400 text-center font-bold text-2xl sm:text-3xl text-slate-900 ${day.dayBg}`}>
                                        {day.label}
                                      </td>
                                      {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(periodNum => {
                                        const cellKey = `${scheduleSection}_${scheduleStage}_${tName}_${day.key}_${periodNum}`;
                                        const cellValue = masterScheduleCells[cellKey] || '';
                                        const subLine = cellValue ? cellValue.split('\n')[0] : '';
                                        const codeLine = cellValue ? (cellValue.split('\n')[1] || '') : '';
                                        const theme = cellValue ? getClassColorTheme(codeLine || subLine) : null;

                                        return (
                                          <td
                                            key={periodNum}
                                            className={`p-2 border border-slate-300 h-28 w-[12%] align-middle ${
                                              theme ? theme.bg : 'bg-white'
                                            }`}
                                          >
                                            {cellValue && theme ? (
                                              <div className="w-full h-full flex flex-col justify-between p-1 select-none">
                                                {/* اسم المادة في الأعلى يمين الخلية */}
                                                <div className="flex justify-start">
                                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${theme.badge}`} title={subLine}>
                                                    {formatCompactScheduleSubject(subLine, scheduleStage)}
                                                  </span>
                                                </div>
                                                {/* رمز الفصل بخط كبير وواضح في المنتصف */}
                                                <div className={`text-center text-2xl sm:text-3xl font-bold my-auto tabular-nums-clean ${theme.text}`}>
                                                  {codeLine}
                                                </div>
                                                <div className="h-1" />
                                              </div>
                                            ) : null}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>

                              {/* تذييل الجدول */}
                              <div className="mt-2 px-1 flex items-center justify-start text-xs font-bold text-slate-600">
                                <span>تم إنشاء الجدول: {todayStr}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* ==================== 3. عرض جدول الحصص (جميع جداول الفصول تحت بعضها بألوان خفيفة مناسبة) ==================== */}
                  {step4ActiveCard === 'classes' && (
                    <div className="space-y-6">
                      {/* الشريط العلوي لجداول الفصول */}
                      <div className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-xs">
                        <div className="p-4 sm:p-5 bg-sky-50/60 border-b border-slate-200 text-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-white text-sky-700 flex items-center justify-center font-bold border border-sky-200 shadow-2xs">
                              <LayoutGrid size={22} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm sm:text-base font-black text-slate-900">
                                  جداول الحصص الأسبوعية للفصول — {scheduleStage} ({scheduleSection})
                                </h3>
                                <span className="text-[11px] font-bold bg-sky-100/80 text-sky-900 border border-sky-200 px-2.5 py-0.5 rounded-md">
                                  {scheduleStage === 'ثانوي' ? secondarySelectedTracks.join(' + ') : scheduleTrack}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 font-semibold mt-0.5">
                                إجمالي الفصول المعروضة: {toEnglishDigits(scheduleClassroomsList.length)} فصل مرتبة تحت بعضها • يمكنك طباعة كل فصل في ورقة A4 بالعرض
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {scheduleStage === 'ثانوي' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingStep4CardForSecondary('classes');
                                  setShowSecondaryTrackChoiceModal(true);
                                }}
                                className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                              >
                                <Filter size={14} />
                                <span>تحديد المسارات</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAutoFillMasterSchedule()}
                              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                            >
                              <RotateCcw size={14} />
                              <span>إعادة توزيع الحصص</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintClassroomsSchedules()}
                              className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white border border-sky-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                            >
                              <Printer size={15} />
                              <span>طباعة جميع جداول الفصول (كل فصل في ورقة A4)</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {scheduleClassroomsList.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-300 p-12 text-center text-slate-500 space-y-2">
                          <LayoutGrid size={36} className="mx-auto text-slate-400" />
                          <p className="text-xs sm:text-sm font-bold">لا توجد فصول مسندة لها حصص محفوظة في هذه المرحلة حتى الآن.</p>
                          <p className="text-xs text-slate-500">قم بإسناد المواد للمعلمين والضغط على زر «حفظ» في شاشة العلاقات التدريسية أولاً.</p>
                        </div>
                      ) : (
                        <div className="space-y-8">
                          {scheduleClassroomsList.map((classCode) => {
                            const classSlots = classroomScheduleMap[classCode] || {};
                            const fullClassTitle = getFormattedClassroomHeader(classCode, scheduleStage);
                            const maxPeriods = scheduleStage === 'ثانوي' ? 8 : 7;
                            const todayStr = new Date().toLocaleDateString('ar-SA');

                            return (
                              <div
                                key={classCode}
                                className="bg-white rounded-2xl border border-slate-300 p-4 sm:p-6 shadow-xs"
                              >
                                <div className="flex items-center justify-between mb-2">
                                  <div className="text-xs font-bold text-slate-600">
                                    {complexName} — {scheduleStage} ({scheduleSection})
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handlePrintClassroomsSchedules(classCode)}
                                    className="px-4 py-1.5 bg-sky-700 hover:bg-sky-800 text-white border border-sky-700 rounded-lg font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                  >
                                    <Printer size={14} />
                                    <span>طباعة جدول فصل {classCode} (A4)</span>
                                  </button>
                                </div>

                                <div className="text-center mb-3">
                                  <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-wide">
                                    {fullClassTitle}
                                  </h2>
                                </div>

                                {/* شبكة جدول الفصل بألوان خفيفة مناسبة */}
                                <div className="overflow-x-auto bg-white">
                                  <table className="w-full border-collapse bg-white border-2 border-slate-400 min-w-[880px]" dir="rtl">
                                    <thead>
                                      <tr className="bg-slate-100/90 text-slate-900">
                                        <th className="w-36 p-3 border border-slate-400 text-center bg-slate-100 text-slate-800 font-black text-sm">
                                          اليوم / الحصة
                                        </th>
                                        {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(p => (
                                          <th key={p} className="p-2.5 border border-slate-300 text-center bg-slate-50 text-slate-900">
                                            <div className="text-xl sm:text-2xl font-bold text-slate-900 leading-none tabular-nums-clean">
                                              {toEnglishDigits(p)}
                                            </div>
                                            <div className="text-[10px] font-semibold text-slate-500 mt-1.5 tabular-nums-clean">
                                              {PERIOD_TIME_SLOTS[p] || ''}
                                            </div>
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {[
                                        { key: 'sunday', label: 'الأحد', dayBg: 'bg-sky-50/70' },
                                        { key: 'monday', label: 'الإثنين', dayBg: 'bg-emerald-50/70' },
                                        { key: 'tuesday', label: 'الثلاثاء', dayBg: 'bg-amber-50/70' },
                                        { key: 'wednesday', label: 'الأربعاء', dayBg: 'bg-violet-50/70' },
                                        { key: 'thursday', label: 'الخميس', dayBg: 'bg-teal-50/70' }
                                      ].map(day => (
                                        <tr key={day.key} className="bg-white">
                                          <td className={`p-4 border border-slate-400 text-center font-bold text-2xl sm:text-3xl text-slate-900 ${day.dayBg}`}>
                                            {day.label}
                                          </td>
                                          {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(periodNum => {
                                            const slotEntry = classSlots[`${day.key}_${periodNum}`];
                                            const theme = slotEntry ? getClassColorTheme(slotEntry.subject || classCode) : null;

                                            return (
                                              <td
                                                key={periodNum}
                                                className={`p-2 border border-slate-300 h-28 w-[12%] align-middle ${
                                                  theme ? theme.bg : 'bg-white'
                                                }`}
                                              >
                                                {slotEntry && theme ? (
                                                  <div className="w-full h-full flex flex-col justify-between p-1 select-none">
                                                    <div className="h-1" />
                                                    {/* اسم المادة بخط عريض وواضح في المنتصف */}
                                                    <div className={`text-center text-xl sm:text-2xl font-bold leading-snug my-auto ${theme.text}`} title={slotEntry.subject}>
                                                      {formatCompactScheduleSubject(slotEntry.subject, scheduleStage)}
                                                    </div>
                                                    {/* اسم المعلم في أسفل الخلية */}
                                                    <div className="flex justify-start">
                                                      <span
                                                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md truncate max-w-full ${theme.badge}`}
                                                        title={slotEntry.teacherName}
                                                      >
                                                        {slotEntry.teacherName}
                                                      </span>
                                                    </div>
                                                  </div>
                                                ) : null}
                                              </td>
                                            );
                                          })}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>

                                  {/* تذييل جدول الفصل */}
                                  <div className="mt-2 px-1 flex items-center justify-start text-xs font-bold text-slate-600">
                                    <span>تم إنشاء الجدول: {todayStr}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* نافذة اختيار المسارات عند فتح الجداول للمرحلة الثانوية */}
              {showSecondaryTrackChoiceModal && (
                <div
                  className="modal-backdrop-enter fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setShowSecondaryTrackChoiceModal(false);
                  }}
                >
                  <div className="modal-panel-enter bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5" dir="rtl">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold border border-emerald-100">
                          <FileSpreadsheet size={20} />
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-black text-slate-900">تحديد مسارات المرحلة الثانوية</h3>
                          <p className="text-[11px] text-slate-500 font-bold">حدد المسار أو المسارات المطلوب دمجها في جدول واحد</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSecondaryTrackChoiceModal(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {[
                        { id: 'مسار أهلي', title: 'مسار أهلي', desc: 'تظهر فصول المسار الأهلي بالرمز المعتاد (مثال: 1/1)' },
                        { id: 'مسار نون', title: 'مسار نون', desc: 'تظهر فصول مسار نون مميزة بحرف ن (مثال: 1/1ن)' }
                      ].map(option => {
                        const isSelected = secondarySelectedTracks.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => {
                              setSecondarySelectedTracks(prev =>
                                prev.includes(option.id)
                                  ? prev.filter(item => item !== option.id)
                                  : [...prev, option.id]
                              );
                            }}
                            className={`w-full p-3.5 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-emerald-50/70 border-emerald-500 shadow-xs'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="space-y-0.5">
                              <div className="text-sm font-black text-slate-900">{option.title}</div>
                              <div className="text-[11px] font-bold text-slate-500">{option.desc}</div>
                            </div>
                            <div
                              className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-colors shrink-0 ${
                                isSelected
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white border-slate-300 text-transparent'
                              }`}
                            >
                              <Check size={14} strokeWidth={3.5} />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowSecondaryTrackChoiceModal(false)}
                        className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={secondarySelectedTracks.length === 0}
                        onClick={() => {
                          setShowSecondaryTrackChoiceModal(false);
                          handleAutoFillMasterSchedule(secondarySelectedTracks);
                          setStep4ActiveCard(pendingStep4CardForSecondary);
                          if (pendingStep4CardForSecondary === 'master') {
                            setShowMasterSchedule(true);
                          }
                        }}
                        className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-md shadow-emerald-600/20 flex items-center gap-1.5"
                      >
                        <Check size={15} />
                        <span>تنفيذ وعرض الجدول</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

        </div>

        {/* 3. شريط الأزرار والإحصائيات السفلي المثبت دائماً */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          
          {/* الإحصائيات والأزرار اليسرى حسب الخطوة والتبويب النشط */}
          {currentStep === 2 ? (
            <div className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2.5 order-2 sm:order-1 flex-wrap">
              <span>معلمو المرحلة: {teacherRelations.length}</span>
              <span>•</span>
              <span>المواد المسندة: {subjectsList.filter(s => teacherRelations.some(r => isSubjectAssignedToTeacher(r, s))).length} من {subjectsList.length}</span>
              <button
                type="button"
                onClick={handleOpenComplementaryModal}
                className="text-xs text-blue-700 hover:text-blue-900 font-bold flex items-center gap-1.5 cursor-pointer bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 hover:bg-blue-100 transition-colors shadow-2xs mr-1"
              >
                <UserPlus size={13} />
                <span>إضافة معلم مكمل</span>
              </button>
              <button
                type="button"
                onClick={handleOpenDeficitModal}
                className="text-xs text-amber-800 hover:text-amber-950 font-bold flex items-center gap-1.5 cursor-pointer bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 hover:bg-amber-100 transition-colors shadow-2xs"
              >
                <AlertTriangle size={13} />
                <span>معلم عجز{deficitRecords.length > 0 ? ` (${toEnglishDigits(deficitRecords.length)})` : ''}</span>
              </button>
              <button
                type="button"
                onClick={handleResetTeacherRelations}
                className="text-xs text-slate-500 hover:text-slate-800 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                title="استعادة المعلمين الافتراضيين لهذا الصف"
              >
                <RotateCcw size={12} />
                <span>استعادة الافتراضي</span>
              </button>
            </div>
          ) : activeSubTab === 'خطة الوزارة' ? (
            <div className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2.5 order-2 sm:order-1 flex-wrap">
              <span>خطة الوزارة: {ministryPlanDefaultSubjects.length} مادة</span>
              <span>•</span>
              <span className="text-blue-700 font-black">الإجمالي الثابت: {ministryPlanTableTotal} حصة</span>
            </div>
          ) : activeSubTab === 'نصاب الحصص للمواد' ? (
            <div className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2.5 order-2 sm:order-1 flex-wrap">
              <span>المواد: {subjectsList.length}</span>
              <button
                type="button"
                onClick={() => setShowAddSubjectModal(true)}
                className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer bg-blue-50 px-2 py-1 rounded-lg border border-blue-200 hover:bg-blue-100 transition-colors"
              >
                <Plus size={13} />
                <span>إضافة مادة لـ {selectedGrade}</span>
              </button>
            </div>
          ) : activeSubTab === 'عدد الحصص اليومية' ? (
            <div className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2.5 order-2 sm:order-1 flex-wrap">
              <span>الصفوف: {dailyRows.length}</span>
              <button
                type="button"
                onClick={handleResetDailyRows}
                className="text-xs text-slate-500 hover:text-slate-800 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                title="استعادة الصفوف والحصص اليومية الافتراضية"
              >
                <RotateCcw size={12} />
                <span>استعادة الافتراضي</span>
              </button>
            </div>
          ) : (
            <div className="text-xs sm:text-sm font-bold text-slate-500">
              {activeSubTab}
            </div>
          )}

          {/* أزرار الحفظ والعودة */}
          <div className="flex items-center gap-2.5 order-1 sm:order-2 flex-wrap justify-end">
            <button
              type="button"
              onClick={
                currentStep === 2
                  ? handleSaveTeacherRelations
                  : activeSubTab === 'خطة الوزارة'
                  ? handleSaveMinistryPlan
                  : activeSubTab === 'نصاب الحصص للمواد'
                  ? handleSaveSubjects
                  : handleSaveDailyPeriods
              }
              disabled={isSaving}
              title="حفظ البيانات"
              className="px-6 sm:px-8 py-2 bg-[#0f172a] hover:bg-slate-800 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 text-white rounded-xl text-xs sm:text-sm font-black shadow-xs transition-all cursor-pointer flex items-center gap-2"
            >
              <Save size={15} />
              <span>{isSaving ? 'جارِ الحفظ...' : 'حفظ'}</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="px-6 sm:px-8 py-2 bg-white hover:bg-slate-100 active:scale-95 border border-slate-300 text-slate-700 rounded-xl text-xs sm:text-sm font-bold shadow-2xs transition-all cursor-pointer"
            >
              عودة
            </button>
          </div>
        </div>

      </div>

      {/* نافذة ملاحظات المادة */}
      {editingSubject && (
        <div
          className="modal-backdrop-enter fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingSubject(null);
          }}
        >
          <div className="modal-panel-enter bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 overscroll-contain">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <MessageSquare size={16} className="text-amber-600" />
                <span>ملاحظات المادة</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">المادة:</label>
              <div className="text-sm font-black text-slate-900 bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                <span>{editingSubject.name}</span>
                <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                  {editingSubject.periods} حصة
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">اكتب الملاحظة:</label>
              <textarea
                rows={4}
                autoFocus
                value={editingSubject.notes || ''}
                onChange={(e) => setEditingSubject({ ...editingSubject, notes: e.target.value })}
                placeholder="اكتب ملاحظتك حول هذه المادة هنا..."
                className="w-full py-2.5 px-3 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <div>
                {editingSubject.notes && editingSubject.notes.trim() && (
                  <button
                    type="button"
                    onClick={() => setEditingSubject({ ...editingSubject, notes: '' })}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    مسح الملاحظة
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSubject(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleSaveSubjectEdit}
                  className="px-5 py-2 bg-[#0f172a] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                >
                  حفظ الملاحظة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إضافة مادة جديدة (مرتبطة بالخيارات المحددة فقط) */}
      {showAddSubjectModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 overscroll-contain">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-black text-slate-900">إضافة مادة دراسية جديدة</h3>
                <p className="text-[11px] text-purple-700 font-bold mt-0.5">
                  خاصة بـ: {selectedGrade} ({selectedStage}) • {studySystem}
                  {isSpecialEdTrackVisible && ` • نوع الإعاقة: ${specialEdTrack}`}
                  {` • ${selectedSemester}`}
                  {isSecondaryTrackVisible && ` • ${secondaryTrack}`}
                </p>
              </div>
              <button onClick={() => setShowAddSubjectModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>
            
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">اسم المادة:</label>
              <input
                type="text"
                autoFocus
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="مثال: مادة إضافية أو مهارات رقمية"
                className="w-full py-2 px-3 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">عدد الحصص الأسبوعية:</label>
              <input
                type="number"
                min={1}
                max={30}
                value={newSubjectPeriods}
                onChange={(e) => setNewSubjectPeriods(parseInt(e.target.value, 10) || 1)}
                className="w-full py-2 px-3 bg-slate-50 border border-slate-300 rounded-xl text-center text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
            </div>

            {isSyncToSecondSemester ? (
              <div className="text-[11px] text-emerald-800 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 font-bold flex items-center gap-1.5">
                <Check size={14} className="text-emerald-600 shrink-0" />
                <span>
                  ملاحظة للمرحلة ({selectedStage}): ستتم إضافة هذه المادة تلقائياً في <span className="font-black text-emerald-950">الفصل الدراسي الأول</span> وكذلك <span className="font-black text-emerald-950">الفصل الدراسي الثاني</span>.
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                ملاحظة: ستتم إضافة هذه المادة فقط ضمن نصاب <span className="font-bold text-slate-800">«{selectedGrade}»</span> دون التأثير على بقية الصفوف أو المراحل.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddSubjectModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAddSubject}
                disabled={!newSubjectName.trim()}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
              >
                إضافة المادة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تنبيه عدم مطابقة إجمالي الحصص لخطة الوزارة */}
      {showPlanMismatchModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95" dir="rtl">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">تنبيه: عدد الحصص غير مطابق لخطة الوزارة</h3>
                <p className="text-xs text-slate-500">إجمالي الحصص ({totalSubjectPeriods}) يختلف عن خطة الوزارة ({ministryPlanPeriods} حصة)</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              مجموع الحصص الحالية ({totalSubjectPeriods} حصة) لا يتطابق مع خطة الوزارة المعتمدة للصف ({ministryPlanPeriods} حصة). هل تريد المتابعة والتنفيذ أم الرفض؟
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPlanMismatchModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                رفض وإلغاء
              </button>
              <button
                type="button"
                onClick={executeSaveSubjects}
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
              >
                متابعة والتنفيذ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إضافة معلم جديد لعدد الحصص اليومية للصف المحدد من الكادر التعليمي فقط */}
      {showAddTeacherModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 overscroll-contain">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">إضافة معلم إلى الصف</h3>
                <p className="text-[11px] text-purple-700 font-bold mt-0.5">
                  خاص بـ: {selectedGrade} ({selectedDailySection} - {selectedStage})
                </p>
              </div>
              <button 
                onClick={() => {
                  setShowAddTeacherModal(false);
                  setSelectedStaffTeacherId('');
                }} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {registeredStaff.length === 0 ? (
              <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-amber-900 space-y-2 text-xs">
                <div className="font-black text-sm flex items-center gap-1.5">
                  <AlertCircle size={16} className="text-amber-600" />
                  <span>لا توجد بيانات مسجلة في «بطاقة بيانات الكادر التعليمي»</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  وفقاً لتعليمات النظام، لا يمكن إضافة أي معلم هنا إلا بعد تسجيله أولاً من خلال 
                  <span className="font-bold underline mx-1">بطاقة بيانات الكادر التعليمي</span>.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                    <span>اختر المعلم من الكادر التعليمي المعتمد:</span>
                    <span className="text-[10px] text-purple-600 font-bold">
                      ({registeredStaff.length} معلم مسجل بالكادر)
                    </span>
                  </label>
                  <div className="relative">
                    <select
                      value={selectedStaffTeacherId}
                      onChange={(e) => {
                        const teacherId = e.target.value;
                        setSelectedStaffTeacherId(teacherId);
                        const found = registeredStaff.find(t => (t.id && t.id === teacherId) || t.jobNum === teacherId || t.name === teacherId);
                        if (found) {
                          setNewTeacherName(found.name || '');
                          setNewTeacherSubject(found.subject || found.specialization || 'مادة عامة');
                          setNewTeacherQuota(Number(found.quota) || 24);
                        } else {
                          setNewTeacherName('');
                          setNewTeacherSubject('');
                          setNewTeacherQuota(24);
                        }
                      }}
                      className="w-full appearance-none bg-slate-50 border border-slate-300 rounded-xl py-2.5 pr-3 pl-8 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white cursor-pointer"
                    >
                      <option value="">-- اضغط لاختيار المعلم من الكادر التعليمي --</option>
                      
                      {/* 1. معلمين متطابقين مع القسم والمرحلة */}
                      <optgroup label={`معلمو قسم (${selectedDailySection}) ومرحلة (${selectedStage})`}>
                        {registeredStaff
                          .filter(t => {
                            const secMatches = !t.section || t.section === selectedDailySection || (selectedDailySection === 'بنين' && t.section.includes('بنين')) || (selectedDailySection === 'بنات' && t.section.includes('بنات'));
                            const stgMatches = !t.stage || t.stage === selectedStage || t.stage.includes(selectedStage) || selectedStage.includes(t.stage);
                            return secMatches && stgMatches;
                          })
                          .map(t => (
                            <option key={t.id || t.jobNum || t.name} value={t.id || t.jobNum || t.name}>
                              {t.name} — {t.subject || t.specialization || 'مادة عامة'} (نصاب: {t.quota || 24})
                            </option>
                          ))}
                      </optgroup>

                      {/* 2. باقي معلمي الكادر */}
                      <optgroup label="باقي معلمي الكادر التعليمي">
                        {registeredStaff
                          .filter(t => {
                            const secMatches = !t.section || t.section === selectedDailySection || (selectedDailySection === 'بنين' && t.section.includes('بنين')) || (selectedDailySection === 'بنات' && t.section.includes('بنات'));
                            const stgMatches = !t.stage || t.stage === selectedStage || t.stage.includes(selectedStage) || selectedStage.includes(t.stage);
                            return !(secMatches && stgMatches);
                          })
                          .map(t => (
                            <option key={t.id || t.jobNum || t.name} value={t.id || t.jobNum || t.name}>
                              {t.name} — {t.subject || t.specialization || 'مادة عامة'} ({t.section || 'القسم'} • {t.stage || 'المرحلة'})
                            </option>
                          ))}
                      </optgroup>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-2.5 text-slate-400">
                      <ChevronDown size={14} />
                    </div>
                  </div>
                </div>

                {newTeacherName && (
                  <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <User size={14} className="text-blue-600" />
                        {newTeacherName}
                      </span>
                      <span className="text-[10px] font-bold bg-white text-blue-700 px-2 py-0.5 rounded-lg border border-blue-200">
                        {newTeacherSubject || 'مادة عامة'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-blue-100">
                      <div>
                        <span className="font-bold text-slate-500">نصاب المعلم الكلي: </span>
                        <span className="font-black text-slate-800">{newTeacherQuota} حصة</span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-500">الصف والقسم: </span>
                        <span className="font-black text-blue-700">{selectedGrade} ({selectedDailySection})</span>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddTeacherModal(false);
                  setSelectedStaffTeacherId('');
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAddTeacher}
                disabled={!newTeacherName.trim()}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
              >
                إضافة المعلم للصف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إضافة معلم مكمل من المراحل الباقية فقط (خالية من البنفسجي) */}
      {showComplementaryModal && (
        <div 
          className="modal-backdrop-enter fixed inset-0 z-[10000] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowComplementaryModal(false);
              setSelectedComplementaryTeacherId('');
            }
          }}
        >
          <div className="modal-panel-enter bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md p-5 sm:p-6 space-y-4 text-right" dir="rtl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold border border-blue-100">
                  <UserPlus size={18} />
                </div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-black text-slate-900">إضافة معلم مكمل</h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    قسم: <span className="font-bold text-slate-800">{selectedRelationSection}</span> • للصف: <span className="font-bold text-slate-800">{selectedGrade}</span> • المرحلة الحالية: <span className="font-bold text-slate-800">{selectedStage}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowComplementaryModal(false);
                  setSelectedComplementaryTeacherId('');
                }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* 1. اختيار المرحلة من المراحل الباقية فقط */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black text-slate-800">
                1. اختر المرحلة المكمل منها (المراحل الأخرى المتبقية):
              </label>
              {(() => {
                const otherStages = stageOptions.filter(stg => stg !== selectedStage);
                if (otherStages.length === 0) {
                  return (
                    <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                      لا توجد مراحل أخرى متاحة في هذا المجمع.
                    </p>
                  );
                }
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {otherStages.map(stg => {
                      const isSelected = complementaryStage === stg;
                      return (
                        <button
                          key={stg}
                          type="button"
                          onClick={() => {
                            setComplementaryStage(stg);
                            setSelectedComplementaryTeacherId('');
                          }}
                          className={`py-2 px-3 rounded-xl border text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-2 ring-blue-200 ring-offset-1'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                          }`}
                        >
                          {stg}
                          {isSelected && <Check size={14} />}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* 2. اختيار المعلم من المرحلة المحددة والقسم المحدد */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black text-slate-800">
                2. اختر المعلم المرتبط بقسم ({selectedRelationSection}) ومرحلة ({complementaryStage || 'المحددة'}):
              </label>
              {(() => {
                const stageStaff = registeredStaff.filter(t => {
                  const secMatches = sectionMatchesStaff(t.section, selectedRelationSection, t.stage);
                  const stgMatches = stageMatchesStaff(t.stage, complementaryStage);
                  const trkMatches = teacherMatchesTrack(t, studySystem);
                  return secMatches && stgMatches && trkMatches;
                });

                const existingTeacherNames = new Set(teacherRelations.map(r => r.teacherName.trim()));
                const availableStaff = stageStaff.filter(t => !existingTeacherNames.has(t.name.trim()));

                if (stageStaff.length === 0) {
                  return (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-center text-xs text-amber-800 font-medium">
                      {isSpecialEdTrackVisible
                        ? `لا يوجد معلمون مرتبطون بـ (تربية خاصة) مسجلون في «بطاقة بيانات الكادر التعليمي» لقسم (${selectedRelationSection}) ومرحلة (${complementaryStage}).`
                        : `لا يوجد معلمون مسجلون في «بطاقة بيانات الكادر التعليمي» لقسم (${selectedRelationSection}) ومرحلة (${complementaryStage}).`}
                    </div>
                  );
                }

                if (availableStaff.length === 0) {
                  return (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center text-xs text-slate-600 font-medium">
                      جميع معلمي مرحلة ({complementaryStage}) مضافون بالفعل لهذا الصف.
                    </div>
                  );
                }

                return (
                  <div className="relative">
                    <select
                      value={selectedComplementaryTeacherId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedComplementaryTeacherId(val);
                        const t = registeredStaff.find(st => (st.id && st.id === val) || st.jobNum === val || st.name === val);
                        if (t) {
                          const staffQuota = Number(t.quota) || 24;
                          setComplementaryQuota(Math.min(35, Math.max(1, staffQuota)));
                        }
                      }}
                      className="w-full appearance-none bg-slate-50 border border-slate-300 rounded-xl py-2.5 pr-3 pl-8 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white cursor-pointer"
                    >
                      <option value="">-- اضغط لاختيار المعلم المكمل --</option>
                      {availableStaff.map(t => (
                        <option key={t.id || t.jobNum || t.name} value={t.id || t.jobNum || t.name}>
                          {t.name} — {t.subject || t.specialization || 'مادة عامة'} (نصاب: {t.quota || 24})
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-2.5 text-slate-400">
                      <ChevronDown size={14} />
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* معاينة المعلم المختار وتحديد عدد الحصص من 1 إلى 35 */}
            {selectedComplementaryTeacherId && (() => {
              const selectedT = registeredStaff.find(
                t => (t.id && t.id === selectedComplementaryTeacherId) || t.jobNum === selectedComplementaryTeacherId || t.name === selectedComplementaryTeacherId
              );
              if (!selectedT) return null;

              return (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <User size={14} className="text-blue-600" />
                      {selectedT.name}
                    </span>
                    <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-lg border border-amber-300">
                      مكمل من مرحلة {complementaryStage}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200">
                    <div>
                      <span className="font-bold text-slate-500">التخصص / المادة: </span>
                      <span className="font-black text-slate-800">{selectedT.subject || selectedT.specialization || 'مادة عامة'}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-500">سيضاف إلى صف: </span>
                      <span className="font-black text-blue-700">{selectedGrade}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                    <label className="text-xs font-black text-slate-800">
                      عدد الحصص المسندة للمعلم (اختر حتى 35):
                    </label>
                    <div className="relative inline-block w-28">
                      <select
                        value={complementaryQuota}
                        onChange={(e) => setComplementaryQuota(parseInt(e.target.value, 10) || 24)}
                        className="w-full appearance-none bg-white border border-slate-300 rounded-lg py-1.5 pr-2.5 pl-6 text-xs font-black text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-2xs hover:border-slate-400"
                      >
                        {Array.from({ length: 35 }, (_, i) => i + 1).map(n => (
                          <option key={n} value={n}>{n} حصة</option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-1.5 text-slate-400">
                        <ChevronDown size={12} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* أزرار الإجراء */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowComplementaryModal(false);
                  setSelectedComplementaryTeacherId('');
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAddComplementaryTeacher}
                disabled={!selectedComplementaryTeacherId}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1.5"
              >
                <Check size={14} />
                <span>إضافة المعلم المكمل للصف</span>
              </button>
            </div>
          </div>
        </div>
      )}



      {/* نافذة معلم عجز وتحديد حالات العجز والانتداب والاحتياط (الخطوة 2 - العلاقات التدريسية) */}
      {showDeficitModal && (
        <div
          className="modal-backdrop-enter fixed inset-0 z-[10000] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overscroll-contain"
          dir="rtl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeficitModal(false);
          }}
        >
          <div className="modal-panel-enter bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-right">
            <div className="bg-amber-50/70 border-b border-amber-200/80 px-5 py-3.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold border border-amber-200">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-black text-slate-900">
                    إعداد معلم عجز وتحديد حالات العجز والانتداب والاحتياط
                  </h4>
                  <p className="text-[11px] font-bold text-amber-800">
                    {deficitSection} • {deficitTrack} • {deficitStage} • {deficitGrade} • {deficitSubject}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeficitModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg cursor-pointer transition-colors"
                title="إغلاق"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 custom-scrollbar">
              <form onSubmit={handleAddDeficitRecord} className="bg-slate-50/70 rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">القسم:</label>
                    <select
                      value={deficitSection}
                      onChange={(e) => setDeficitSection(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      {sectionOptions.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المسار:</label>
                    <select
                      value={deficitTrack}
                      onChange={(e) => setDeficitTrack(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      {studySystemOptions.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المرحلة:</label>
                    <select
                      value={deficitStage}
                      onChange={(e) => {
                        const stg = e.target.value;
                        setDeficitStage(stg);
                        const grades = stageGradesMap[stg] || STAGE_GRADES_MAP[stg] || Object.values(STAGE_GRADES_MAP).flat();
                        if (grades.length > 0) setDeficitGrade(grades[0]);
                      }}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      {filterStagesBySection(stageOptions, deficitSection).map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الصف:</label>
                    <select
                      value={deficitGrade}
                      onChange={(e) => setDeficitGrade(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      {(stageGradesMap[deficitStage] || STAGE_GRADES_MAP[deficitStage] || Object.values(STAGE_GRADES_MAP).flat()).map(gr => (
                        <option key={gr} value={gr}>{gr}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المادة:</label>
                    <select
                      value={deficitSubject}
                      onChange={(e) => setDeficitSubject(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      {deficitSubjectOptions.map(subName => <option key={subName} value={subName}>{subName}</option>)}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-bold text-slate-700">معلم العجز:</label>
                      <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-white">
                        {['س', 'ص', 'ع', 'ل'].map(opt => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setDeficitOptionType(opt)}
                            className={`px-4 py-1.5 text-xs font-black rounded-lg transition-all cursor-pointer ${
                              deficitOptionType === opt
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-bold text-slate-700">النصاب (عدد الحصص):</label>
                      <div className="relative inline-block w-24">
                        <select
                          value={deficitQuota}
                          onChange={(e) => setDeficitQuota(parseInt(e.target.value, 10) || 24)}
                          className="w-full appearance-none bg-white border border-slate-300 rounded-xl py-1.5 pr-2.5 pl-6 text-xs font-black text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                        >
                          {Array.from({ length: 35 }, (_, i) => i + 1).map(n => (
                            <option key={n} value={n}>{n} حصة</option>
                          ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-1.5 text-slate-400">
                          <ChevronDown size={12} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-1 max-w-sm">
                    <input
                      type="text"
                      value={deficitNote}
                      onChange={(e) => setDeficitNote(e.target.value)}
                      placeholder="ملاحظات العجز (اختياري)..."
                      className="flex-1 p-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="submit"
                      className="btn-shimmer px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-amber-600/20 cursor-pointer shrink-0"
                    >
                      إضافة معلم عجز للعلاقات التدريسية
                    </button>
                  </div>
                </div>
              </form>

              {/* جدول سجلات عجز المعلمين */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={16} className="text-amber-600" />
                    <h5 className="text-xs sm:text-sm font-black text-slate-900">
                      سجلات عجز المعلمين المضافة ({toEnglishDigits(deficitRecords.length)})
                    </h5>
                  </div>
                </div>

                {deficitRecords.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 space-y-2">
                    <AlertTriangle size={32} className="mx-auto opacity-30 text-amber-600" />
                    <p className="text-xs sm:text-sm font-bold">لا توجد سجلات عجز معلمين مسجلة حتى الآن.</p>
                    <p className="text-xs text-slate-400">استخدم النموذج أعلاه لإضافة حالات العجز وتصنيفاتها (س، ص، ع، ل).</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5">القسم</th>
                          <th className="p-2.5">المسار</th>
                          <th className="p-2.5">المرحلة</th>
                          <th className="p-2.5">الصف</th>
                          <th className="p-2.5">المادة</th>
                          <th className="p-2.5 text-center">النوع (س، ص، ع، ل)</th>
                          <th className="p-2.5">الملاحظات</th>
                          <th className="p-2.5 text-center">الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {deficitRecords.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors font-bold">
                            <td className="p-2.5 text-slate-700">{rec.section}</td>
                            <td className="p-2.5 text-slate-700">{rec.track}</td>
                            <td className="p-2.5 text-slate-800">{rec.stage}</td>
                            <td className="p-2.5 text-slate-900 font-black">{rec.grade}</td>
                            <td className="p-2.5 text-blue-900 font-bold">{rec.subject}</td>
                            <td className="p-2.5 text-center">
                              <span className="px-3 py-1 bg-amber-100 text-amber-900 rounded-lg text-xs font-black shadow-2xs">
                                {rec.type}
                              </span>
                            </td>
                            <td className="p-2.5 text-slate-600">{rec.note || '—'}</td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteDeficitRecord(rec.id)}
                                className="p-1.5 text-rose-600 hover:text-white hover:bg-rose-600 rounded-lg transition-all cursor-pointer"
                                title="حذف السجل"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowDeficitModal(false)}
                className="px-6 py-2 bg-[#0f172a] hover:bg-slate-800 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة منبثقة أمام الموقع لعرض رسائل الخطأ والتنبيهات */}
      {showRelationErrorsModal && (
        <div
          className="modal-backdrop-enter fixed inset-0 z-[10002] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          dir="rtl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRelationErrorsModal(false);
          }}
        >
          <div className="modal-panel-enter bg-white rounded-2xl sm:rounded-3xl shadow-2xl border-2 border-rose-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-rose-50 border-b border-rose-200 px-5 py-3.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-rose-950">
                    رسائل الخطأ والتنبيهات في العلاقات التدريسية
                  </h3>
                  <p className="text-[11px] font-bold text-rose-800">
                    يرجى معالجة الأخطاء التالية ثم الضغط على «حفظ» مرة أخرى ({selectedRelationSection} • {studySystem} • {selectedStage})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRelationErrorsModal(false)}
                className="p-1.5 text-rose-500 hover:text-rose-800 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                title="إغلاق"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 custom-scrollbar">
              {!relationValidation.hasBlockingRelationAlerts ? (
                <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 flex items-center gap-2.5 text-sm font-black">
                  <Check size={20} className="text-emerald-600 shrink-0" />
                  <span>تمت معالجة كافة التنبيهات والأخطاء بنجاح! يمكنك الحفظ الآن.</span>
                </div>
              ) : (
                <>
                  {/* 1. تم تخطي عدد الحصص المسندة */}
                  {relationValidation.exceededQuotaAlerts.map((item) => (
                    <div
                      key={`modal_exceed_${item.teacherName}`}
                      className="p-3.5 rounded-xl border-2 border-rose-400 bg-rose-50 text-rose-950 shadow-2xs flex items-start gap-2.5"
                    >
                      <AlertTriangle size={20} className="text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5 text-xs sm:text-sm font-black">
                        <div>
                          تم تخطي عدد الحصص المسندة للمعلم ({item.teacherName})!
                        </div>
                        <p className="text-xs font-bold text-rose-800">
                          النصاب المحدد ({item.targetQuota} حصة) ولكن إجمالي الحصص المسندة أصبح ({item.totalAssigned} حصة). يرجى تقليل ({item.totalAssigned - item.targetQuota}) حصة أو زيادة النصاب قبل الحفظ.
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* 2. هذه المادة مسندة لمعلم آخر */}
                  {relationValidation.duplicateSubjectAlerts.map((dup) => (
                    <div
                      key={`modal_dup_${dup.gradeKey}_${dup.subjectId}`}
                      className="p-3.5 rounded-xl border-2 border-red-400 bg-red-50 text-red-950 shadow-2xs flex items-center justify-between gap-3 flex-wrap"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle size={20} className="text-red-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 text-xs sm:text-sm font-black">
                          <div>
                            هذه المادة ({dup.subjectName} — {dup.grade} — {dup.classroom}) مسندة لمعلم آخر ({dup.teacherNames.join(' ، ')})!
                          </div>
                          <p className="text-xs font-bold text-red-800">
                            لا يمكن إسناد نفس المادة لأكثر من معلم داخل نفس الصف والفصل — يرجى إزالة التحديد المكرر قبل الحفظ.
                          </p>
                        </div>
                      </div>
                      {(dup.stage !== selectedStage || dup.grade !== selectedGrade || dup.classroom !== selectedClassroom) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStage(dup.stage);
                            setSelectedGrade(dup.grade);
                            setSelectedClassroom(dup.classroom);
                            setShowRelationErrorsModal(false);
                          }}
                          className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black transition-colors cursor-pointer shrink-0"
                        >
                          الانتقال لـ {dup.grade} ({dup.classroom})
                        </button>
                      )}
                    </div>
                  ))}

                  {/* 3. المعلم فلان حصصه غير مكتملة */}
                  {relationValidation.incompleteQuotaAlerts.map((item) => (
                    <div
                      key={`modal_inc_${item.teacherName}`}
                      className="p-3.5 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 shadow-2xs flex items-start gap-2.5"
                    >
                      <AlertCircle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5 text-xs sm:text-sm font-black">
                        <div>
                          المعلم ({item.teacherName}) حصصه غير مكتملة ({item.totalAssigned} من أصل {item.targetQuota} حصة)!
                        </div>
                        <p className="text-xs font-bold text-amber-800">
                          متبقي ({item.remaining} حصة) لإكمال نصاب المعلم — يمكنك اختيار صف آخر من نفس المرحلة وإكمال التحديد قبل الحفظ.
                        </p>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowRelationErrorsModal(false)}
                className="px-6 py-2 bg-[#0f172a] hover:bg-slate-800 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إدارة الخيارات للأدمن (إضافة، تعديل، حذف لكافة الحقول) */}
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
