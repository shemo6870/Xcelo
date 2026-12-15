import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  limit
} from 'firebase/firestore';
import { db } from './firebase';
import { sanitizeForFirestore } from './api';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export const logFirestoreError = (
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo => {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
};

export const makeSafeFirestoreId = (rawId: string): string => {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[\/\\#?\[\]\s]+/g, '_');
  return cleaned || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

/**
 * جلب كافة السجلات الخاصة بمجمع معين (وعام دراسي اختياري) من مجموعة Firestore
 * مع حد أقصى 500 سجل لضمان كفاءة القراءة.
 */
export const loadCloudRecords = async <T extends { id: string }>(
  collectionName: string,
  complexName: string,
  academicYear?: string
): Promise<T[]> => {
  try {
    const colRef = collection(db, collectionName);
    const constraints = [where('complexName', '==', complexName)];
    if (academicYear) {
      constraints.push(where('academicYear', '==', academicYear));
    }
    const q = query(colRef, ...constraints, limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as T;
      return {
        ...data,
        id: data.id || d.id,
        _cloudSynced: true
      };
    });
  } catch (error) {
    logFirestoreError(error, OperationType.LIST, collectionName);
    return [];
  }
};

/**
 * حفظ أو تحديث سجل واحد مستقل في Firestore (لا يؤثر على أي سجلات أخرى إطلاقاً)
 */
export const saveCloudRecord = async <T extends { id: string }>(
  collectionName: string,
  record: T
): Promise<boolean> => {
  const docId = makeSafeFirestoreId(record.id);
  const path = `${collectionName}/${docId}`;
  try {
    await setDoc(
      doc(db, collectionName, docId),
      sanitizeForFirestore({
        ...record,
        _cloudSynced: true,
        updatedAt: new Date().toISOString()
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
};

/**
 * حذف سجل واحد من Firestore فقط عند قيام المستخدم بالحذف الصريح
 */
export const deleteCloudRecord = async (
  collectionName: string,
  recordId: string
): Promise<boolean> => {
  const docId = makeSafeFirestoreId(recordId);
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
};

/**
 * دمج السجلات المحلية مع السجلات السحابية ورفع أي سجل محلي لم يُرفع سابقاً فقط
 * (مع عدم إعادة إحياء أي سجل سبق حذفه صراحةً من السحابة)
 */
export const mergeAndBackfillCloudRecords = async <
  T extends { id: string; createdAt?: string; _cloudSynced?: boolean }
>(
  collectionName: string,
  localRecords: T[],
  remoteRecords: T[]
): Promise<T[]> => {
  const remoteMap = new Map<string, T>();
  remoteRecords.forEach((r) => {
    if (r && r.id) remoteMap.set(r.id, { ...r, _cloudSynced: true });
  });

  const mergedMap = new Map<string, T>();
  remoteMap.forEach((r, id) => mergedMap.set(id, r));

  // نرفع فقط السجلات المحلية التي لم يسبق مزامنتها من قبل (سجلات قديمة محلية أو أُضيفت بدون اتصال)
  const missingInCloud: T[] = [];
  localRecords.forEach((r) => {
    if (r && r.id && !remoteMap.has(r.id) && !r._cloudSynced) {
      missingInCloud.push(r);
    }
  });

  if (missingInCloud.length > 0) {
    await Promise.all(
      missingInCloud.map(async (rec) => {
        const ok = await saveCloudRecord(collectionName, rec).catch(() => false);
        mergedMap.set(rec.id, ok ? { ...rec, _cloudSynced: true } : rec);
      })
    );
  }

  return Array.from(mergedMap.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
};

// ============================================================================
// حفظ واسترجاع مرفقات العهدة المالية (PDF أو صور) في Firestore بدعم التقسيم التلقائي
// بحيث يُحفظ أي ملف حتى 3 ميجابايت بشكل دائم دون تجاوز حد 1 ميجابايت للمستند
// ============================================================================
const ATTACHMENT_COLLECTION = 'custody_attachments';
const CHUNK_CHAR_SIZE = 550_000; // ~550KB لكل جزء (آمن جداً تحت حد 1MB في Firestore)

export interface CloudAttachmentPayload {
  attachmentId: string;
  name: string;
  type: string;
  size?: number;
  dataUrl: string;
  complexName: string;
}

export const saveCustodyAttachmentToCloud = async (
  payload: CloudAttachmentPayload
): Promise<boolean> => {
  const attId = makeSafeFirestoreId(payload.attachmentId);
  const dataUrl = payload.dataUrl || '';
  if (!dataUrl) return false;

  try {
    if (dataUrl.length <= CHUNK_CHAR_SIZE) {
      await setDoc(
        doc(db, ATTACHMENT_COLLECTION, attId),
        sanitizeForFirestore({
          attachmentId: attId,
          name: payload.name,
          type: payload.type,
          size: payload.size || dataUrl.length,
          complexName: payload.complexName,
          chunked: false,
          chunkCount: 1,
          dataUrl,
          updatedAt: new Date().toISOString()
        })
      );
      return true;
    }

    // تقسيم الملفات الكبيرة (مثل PDF حتى 3MB) إلى أجزاء آمنة
    const chunks: string[] = [];
    for (let i = 0; i < dataUrl.length; i += CHUNK_CHAR_SIZE) {
      chunks.push(dataUrl.slice(i, i + CHUNK_CHAR_SIZE));
    }

    await Promise.all(
      chunks.map((chunkData, idx) =>
        setDoc(
          doc(db, ATTACHMENT_COLLECTION, `${attId}__chunk_${idx}`),
          sanitizeForFirestore({
            parentId: attId,
            index: idx,
            data: chunkData
          })
        )
      )
    );

    await setDoc(
      doc(db, ATTACHMENT_COLLECTION, attId),
      sanitizeForFirestore({
        attachmentId: attId,
        name: payload.name,
        type: payload.type,
        size: payload.size || dataUrl.length,
        complexName: payload.complexName,
        chunked: true,
        chunkCount: chunks.length,
        updatedAt: new Date().toISOString()
      })
    );
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, `${ATTACHMENT_COLLECTION}/${attId}`);
    return false;
  }
};

export const loadCustodyAttachmentFromCloud = async (
  attachmentId: string
): Promise<{ name: string; type: string; dataUrl: string; size?: number } | null> => {
  const attId = makeSafeFirestoreId(attachmentId);
  try {
    const metaSnap = await getDoc(doc(db, ATTACHMENT_COLLECTION, attId));
    if (!metaSnap.exists()) return null;
    const meta = metaSnap.data();

    if (!meta.chunked && typeof meta.dataUrl === 'string') {
      return {
        name: meta.name || 'مستند مرفق',
        type: meta.type || 'application/pdf',
        dataUrl: meta.dataUrl,
        size: meta.size
      };
    }

    const chunkCount = Number(meta.chunkCount || 0);
    if (chunkCount <= 0) return null;

    const chunkSnaps = await Promise.all(
      Array.from({ length: chunkCount }, (_, idx) =>
        getDoc(doc(db, ATTACHMENT_COLLECTION, `${attId}__chunk_${idx}`))
      )
    );
    const combined = chunkSnaps
      .map((s) => (s.exists() ? String(s.data()?.data || '') : ''))
      .join('');

    if (!combined) return null;
    return {
      name: meta.name || 'مستند مرفق',
      type: meta.type || 'application/pdf',
      dataUrl: combined,
      size: meta.size
    };
  } catch (error) {
    logFirestoreError(error, OperationType.GET, `${ATTACHMENT_COLLECTION}/${attId}`);
    return null;
  }
};

export const deleteCustodyAttachmentFromCloud = async (attachmentId: string): Promise<void> => {
  const attId = makeSafeFirestoreId(attachmentId);
  try {
    const metaSnap = await getDoc(doc(db, ATTACHMENT_COLLECTION, attId));
    if (metaSnap.exists()) {
      const meta = metaSnap.data();
      const chunkCount = Number(meta.chunkCount || 0);
      if (meta.chunked && chunkCount > 0) {
        await Promise.all(
          Array.from({ length: chunkCount }, (_, idx) =>
            deleteDoc(doc(db, ATTACHMENT_COLLECTION, `${attId}__chunk_${idx}`)).catch(() => {})
          )
        );
      }
      await deleteDoc(doc(db, ATTACHMENT_COLLECTION, attId));
    }
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, `${ATTACHMENT_COLLECTION}/${attId}`);
  }
};

// ============================================================================
// حفظ واسترجاع بيانات الحالة المرتبطة بمفتاح (للإسنادات والجدول المدرسي)
// ============================================================================
const STATE_COLLECTION = 'assignments_cloud_state';

export const loadCloudKeyValue = async <T = any>(storageKey: string): Promise<T | null> => {
  const docId = makeSafeFirestoreId(storageKey);
  try {
    const snap = await getDoc(doc(db, STATE_COLLECTION, docId));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data && 'payload' in data) {
      return data.payload as T;
    }
    return null;
  } catch (error) {
    logFirestoreError(error, OperationType.GET, `${STATE_COLLECTION}/${docId}`);
    return null;
  }
};

export const saveCloudKeyValue = async <T = any>(
  storageKey: string,
  payload: T
): Promise<boolean> => {
  const docId = makeSafeFirestoreId(storageKey);
  try {
    await setDoc(
      doc(db, STATE_COLLECTION, docId),
      sanitizeForFirestore({
        storageKey,
        payload,
        updatedAt: new Date().toISOString()
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, `${STATE_COLLECTION}/${docId}`);
    return false;
  }
};
