import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  computeClaimHash,
  db,
  handleFirestoreError,
  isBootstrappedAdminEmail,
  OperationType,
  toSafeFirestoreId,
  User,
} from '../firebase';
import {
  Branch,
  Book,
  BookSale,
  CentreCredentialRecord,
  DailyAttendanceRecord,
  Deposit,
  Expense,
  FeePayment,
  MaktabDataStore,
  OtherIncome,
  Student,
  TeacherAccountRecord,
  TeacherWithdrawal,
  TimeSlot,
} from '../types';
import {
  DEFAULT_DEENIYAT_BOOKS,
  normalizeIdentifierClient,
  sortStudentsByRoll,
} from '../utils/storage';

const clip = (val: any, max: number): string => String(val ?? '').trim().slice(0, max);

async function getDocSafe(ref: any) {
  try {
    return await getDoc(ref);
  } catch {
    return null;
  }
}

export async function waitForFirestorePendingWrites(timeoutMs = 5000): Promise<void> {
  try {
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {}
}

const validTimeSlot = (slot: any): TimeSlot => {
  if (slot === 'দুপুর' || slot === 'বিকাল' || slot === 'রাত') return slot;
  return 'সকাল';
};

const validGender = (g: any): 'boy' | 'girl' => (g === 'girl' ? 'girl' : 'boy');

const tsToIso = (val: any, fallback?: string): string => {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {}
  }
  if (typeof val === 'string' && val) return val;
  return fallback || new Date().toISOString();
};

export function teacherDocIdFromIdentifier(identifier: string): string {
  const norm = normalizeIdentifierClient(identifier);
  return toSafeFirestoreId(`t_${norm}`, 'teacher');
}

export async function ensureFirebaseUserProfile(user: User): Promise<'admin' | 'teacher'> {
  const role: 'admin' | 'teacher' = isBootstrappedAdminEmail(user.email) ? 'admin' : 'teacher';
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    const displayName = clip(user.displayName || user.email || 'Maktab User', 120) || 'Maktab User';
    const email = clip(user.email || 'user@example.com', 200);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, any> = {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (role === 'admin' && snap.data()?.role !== 'admin') {
        updatePayload.role = 'admin';
      }
      await updateDoc(userRef, updatePayload);
    }

    if (role === 'admin') {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          email,
          name: displayName,
          createdAt: serverTimestamp(),
        });
      }
    }
    return role;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

// ========================================================
// Centre CRUD
// ========================================================
export async function upsertCentreToFirestore(
  uid: string,
  branch: Branch,
  teacherEmail?: string
): Promise<void> {
  const branchId = toSafeFirestoreId(branch.id, 'branch');
  const docPath = `centres/${branchId}`;
  const docRef = doc(db, 'centres', branchId);
  try {
    const snap = await getDocSafe(docRef);
    const mutableFields: Record<string, any> = {
      name: clip(branch.name, 150) || 'মক্তব কেন্দ্র',
      location: clip(branch.location, 250) || 'ঠিকানা',
      timeSlot: validTimeSlot(branch.timeSlot),
      jimmadarName: clip(branch.jimmadarName || '', 120),
      jimmadarPhone: clip(branch.jimmadarPhone || '', 40),
      teacherName: clip(branch.teacherName, 120) || 'শিক্ষক',
      teacherPhone: clip(branch.teacherPhone, 40) || '00000',
      teacherQualification: clip(branch.teacherQualification || '', 80),
      teacherEmail: clip(teacherEmail ?? '', 200).toLowerCase(),
      monthlyFee: Number(branch.monthlyFee) || 0,
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };

    if (!snap?.exists()) {
      await setDoc(docRef, {
        id: branchId,
        ...mutableFields,
        ownerUid: uid,
        createdAtIso: clip(branch.createdAt || new Date().toISOString(), 64),
        createdAt: serverTimestamp(),
      });
      // Seed default curriculum books for the new centre
      const batch = writeBatch(db);
      for (const b of DEFAULT_DEENIYAT_BOOKS) {
        const bId = toSafeFirestoreId(b.id, 'book');
        batch.set(doc(db, 'centres', branchId, 'books', bId), {
          id: bId,
          branchId,
          name: clip(b.name, 180),
          stock: Math.max(0, Number(b.stock) || 0),
          buyPrice: Math.max(0, Number(b.buyPrice) || 0),
          sellPrice: Math.max(0, Number(b.sellPrice) || 0),
          classLevel: clip(b.classLevel || '', 80),
          ownerUid: uid,
          allowedUids: [uid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const existingData = snap.data() as Record<string, any>;
      const mergedAllowed = Array.isArray(existingData?.allowedUids)
        ? Array.from(new Set([...existingData.allowedUids, uid])).slice(0, 5)
        : [uid];
      await updateDoc(docRef, {
        ...mutableFields,
        allowedUids: mergedAllowed,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

async function deleteCollectionDocs(colPathParts: string[]) {
  const colRef = collection(db, colPathParts[0], ...colPathParts.slice(1));
  const snap = await getDocs(colRef);
  if (snap.empty) return;
  const chunks: any[] = [];
  let currentBatch = writeBatch(db);
  let count = 0;
  for (const d of snap.docs) {
    currentBatch.delete(d.ref);
    count++;
    if (count === 400) {
      chunks.push(currentBatch.commit());
      currentBatch = writeBatch(db);
      count = 0;
    }
  }
  if (count > 0) chunks.push(currentBatch.commit());
  await Promise.all(chunks);
}

export async function deleteCentreCascadeFromFirestore(branchIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const docPath = `centres/${branchId}`;
  try {
    // Cleanly deactivate ONLY this centre's claimHash & delete isolated credentials
    try {
      const centreCredRef = doc(db, 'centres', branchId, 'private', 'credentials');
      const centreCredSnap = await getDoc(centreCredRef);
      if (centreCredSnap.exists()) {
        const cHash = String(centreCredSnap.data()?.claimHash || '').trim();
        if (cHash) {
          const claimRef = doc(db, 'centreClaims', cHash);
          const claimSnap = await getDoc(claimRef);
          if (claimSnap.exists() && claimSnap.data()?.branchId === branchId) {
            await updateDoc(claimRef, { active: false, updatedAt: serverTimestamp() });
          }
        }
        await deleteDoc(centreCredRef);
      }
    } catch {}

    const subcols = [
      'students',
      'feePayments',
      'expenses',
      'deposits',
      'otherIncomes',
      'bookSales',
      'teacherWithdrawals',
      'attendanceRecords',
      'books',
      'members',
    ];
    for (const sub of subcols) {
      await deleteCollectionDocs(['centres', branchId, sub]);
    }
    await deleteDoc(doc(db, 'centres', branchId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

// ========================================================
// Centre Subcollection CRUD
// ========================================================
export async function upsertStudentToFirestore(uid: string, student: Student): Promise<void> {
  const branchId = toSafeFirestoreId(student.branchId, 'branch');
  const studentId = toSafeFirestoreId(student.id, 'student');
  const path = `centres/${branchId}/students/${studentId}`;
  const ref = doc(db, 'centres', branchId, 'students', studentId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      name: clip(student.name, 150) || 'শিক্ষার্থী',
      roll: clip(student.roll, 30) || '1',
      gender: validGender(student.gender),
      classLevel: clip(student.classLevel, 80) || 'মক্তব ১ম বর্ষ',
      branchLocation: clip(student.branchLocation || '', 250),
      guardianPhone: clip(student.guardianPhone || '', 40),
      admissionDate: clip(student.admissionDate || new Date().toISOString().split('T')[0], 40),
      status: student.status === 'inactive' ? 'inactive' : 'active',
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: studentId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStudentFromFirestore(branchIdRaw: string, studentIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const studentId = toSafeFirestoreId(studentIdRaw, 'student');
  const path = `centres/${branchId}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertFeePaymentToFirestore(uid: string, payment: FeePayment): Promise<void> {
  const branchId = toSafeFirestoreId(payment.branchId, 'branch');
  const paymentId = toSafeFirestoreId(payment.id, 'fee');
  const path = `centres/${branchId}/feePayments/${paymentId}`;
  const ref = doc(db, 'centres', branchId, 'feePayments', paymentId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      date: clip(payment.date || new Date().toISOString().split('T')[0], 40),
      month: clip(payment.month || 'জানুয়ারি', 40),
      year: Math.min(2150, Math.max(2000, Number(payment.year) || new Date().getFullYear())),
      monthYear: clip(payment.monthYear || '01-2026', 20),
      studentId: clip(payment.studentId || 'general', 128),
      studentName: clip(payment.studentName || 'শিক্ষার্থী', 150),
      studentRoll: clip(payment.studentRoll || 'N/A', 30),
      studentGender: validGender(payment.studentGender),
      amount: Math.max(0, Number(payment.amount) || 0),
      collectorName: clip(payment.collectorName || '', 120),
      receiptNo: clip(payment.receiptNo || '', 60),
      note: clip(payment.note || '', 300),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: paymentId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFeePaymentFromFirestore(branchIdRaw: string, paymentIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const paymentId = toSafeFirestoreId(paymentIdRaw, 'fee');
  const path = `centres/${branchId}/feePayments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'feePayments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertExpenseToFirestore(uid: string, expense: Expense): Promise<void> {
  const branchId = toSafeFirestoreId(expense.branchId, 'branch');
  const expenseId = toSafeFirestoreId(expense.id, 'exp');
  const path = `centres/${branchId}/expenses/${expenseId}`;
  const ref = doc(db, 'centres', branchId, 'expenses', expenseId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      date: clip(expense.date || new Date().toISOString().split('T')[0], 40),
      category: clip(expense.category || 'মক্তব খরচ', 120),
      amount: Math.max(0, Number(expense.amount) || 0),
      description: clip(expense.description || '', 400),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: expenseId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteExpenseFromFirestore(branchIdRaw: string, expenseIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const expenseId = toSafeFirestoreId(expenseIdRaw, 'exp');
  const path = `centres/${branchId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertDepositToFirestore(uid: string, deposit: Deposit): Promise<void> {
  const branchId = toSafeFirestoreId(deposit.branchId, 'branch');
  const depositId = toSafeFirestoreId(deposit.id, 'dep');
  const path = `centres/${branchId}/deposits/${depositId}`;
  const ref = doc(db, 'centres', branchId, 'deposits', depositId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      date: clip(deposit.date || new Date().toISOString().split('T')[0], 40),
      recipient: clip(deposit.recipient || 'পরিচালক', 150),
      amount: Math.max(0, Number(deposit.amount) || 0),
      depositedBy: clip(deposit.depositedBy || 'শিক্ষক', 150),
      note: clip(deposit.note || '', 300),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: depositId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteDepositFromFirestore(branchIdRaw: string, depositIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const depositId = toSafeFirestoreId(depositIdRaw, 'dep');
  const path = `centres/${branchId}/deposits/${depositId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'deposits', depositId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertOtherIncomeToFirestore(uid: string, inc: OtherIncome): Promise<void> {
  const branchId = toSafeFirestoreId(inc.branchId || '', 'branch');
  const incomeId = toSafeFirestoreId(inc.id, 'inc');
  const path = `centres/${branchId}/otherIncomes/${incomeId}`;
  const ref = doc(db, 'centres', branchId, 'otherIncomes', incomeId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      date: clip(inc.date || new Date().toISOString().split('T')[0], 40),
      category: clip(inc.category || 'হাদিয়া', 120),
      title: clip(inc.title || inc.category || 'আয়', 180),
      amount: Math.max(0, Number(inc.amount) || 0),
      donorName: clip(inc.donorName || '', 150),
      source: clip(inc.source || '', 150),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: incomeId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteOtherIncomeFromFirestore(branchIdRaw: string, incomeIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const incomeId = toSafeFirestoreId(incomeIdRaw, 'inc');
  const path = `centres/${branchId}/otherIncomes/${incomeId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'otherIncomes', incomeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertBookSaleToFirestore(
  uid: string,
  sale: BookSale,
  updatedBook?: Book
): Promise<void> {
  const branchId = toSafeFirestoreId(sale.branchId, 'branch');
  const saleId = toSafeFirestoreId(sale.id, 'sale');
  const path = `centres/${branchId}/bookSales/${saleId}`;
  const ref = doc(db, 'centres', branchId, 'bookSales', saleId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      date: clip(sale.date || new Date().toISOString().split('T')[0], 40),
      studentId: clip(sale.studentId || 'general', 128),
      studentName: clip(sale.studentName || 'শিক্ষার্থী', 150),
      studentRoll: clip(sale.studentRoll || 'N/A', 30),
      studentGender: validGender(sale.studentGender),
      bookId: clip(sale.bookId || 'book-1', 128),
      bookName: clip(sale.bookName || 'বই', 180),
      quantity: Math.max(1, Number(sale.quantity) || 1),
      unitPrice: Math.max(0, Number(sale.unitPrice) || 0),
      discount: Math.max(0, Number(sale.discount) || 0),
      totalAmount: Math.max(0, Number(sale.totalAmount) || 0),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: saleId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }

    if (updatedBook) {
      await upsertCentreBookToFirestore(uid, branchId, updatedBook);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBookSaleFromFirestore(branchIdRaw: string, saleIdRaw: string): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const saleId = toSafeFirestoreId(saleIdRaw, 'sale');
  const path = `centres/${branchId}/bookSales/${saleId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'bookSales', saleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCentreBookToFirestore(
  uid: string,
  branchIdRaw: string,
  book: Book
): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const bookId = toSafeFirestoreId(book.id, 'book');
  const path = `centres/${branchId}/books/${bookId}`;
  const ref = doc(db, 'centres', branchId, 'books', bookId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      name: clip(book.name, 180) || 'বই',
      stock: Math.max(0, Number(book.stock) || 0),
      buyPrice: Math.max(0, Number(book.buyPrice) || 0),
      sellPrice: Math.max(0, Number(book.sellPrice) || 0),
      classLevel: clip(book.classLevel || '', 80),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: bookId,
        branchId,
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertAdminBookToFirestore(uid: string, book: Book): Promise<void> {
  const bookId = toSafeFirestoreId(book.id, 'book');
  const path = `adminBooks/${bookId}`;
  const ref = doc(db, 'adminBooks', bookId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      name: clip(book.name, 180) || 'বই',
      stock: Math.max(0, Number(book.stock) || 0),
      buyPrice: Math.max(0, Number(book.buyPrice) || 0),
      sellPrice: Math.max(0, Number(book.sellPrice) || 0),
      classLevel: clip(book.classLevel || '', 80),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: bookId,
        branchId: 'all',
        ...mutable,
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBookFromFirestore(
  isAdminUser: boolean,
  branchIds: string[],
  bookIdRaw: string
): Promise<void> {
  const bookId = toSafeFirestoreId(bookIdRaw, 'book');
  try {
    if (isAdminUser) {
      await deleteDoc(doc(db, 'adminBooks', bookId));
    }
    for (const bId of branchIds) {
      const safeBId = toSafeFirestoreId(bId, 'branch');
      await deleteDoc(doc(db, 'centres', safeBId, 'books', bookId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `books/${bookId}`);
  }
}

export async function upsertWithdrawalToFirestore(
  uid: string,
  withdrawal: TeacherWithdrawal
): Promise<void> {
  const branchId = toSafeFirestoreId(withdrawal.branchId, 'branch');
  const wId = toSafeFirestoreId(withdrawal.id, 'wth');
  const path = `centres/${branchId}/teacherWithdrawals/${wId}`;
  const ref = doc(db, 'centres', branchId, 'teacherWithdrawals', wId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      teacherName: clip(withdrawal.teacherName || 'শিক্ষক', 150),
      date: clip(withdrawal.date || new Date().toISOString().split('T')[0], 40),
      amount: Math.max(0, Number(withdrawal.amount) || 0),
      note: clip(withdrawal.note || '', 300),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: wId,
        branchId,
        ...mutable,
        createdAtIso: clip(withdrawal.createdAt || new Date().toISOString(), 64),
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteWithdrawalFromFirestore(
  branchIdRaw: string,
  withdrawalIdRaw: string
): Promise<void> {
  const branchId = toSafeFirestoreId(branchIdRaw, 'branch');
  const wId = toSafeFirestoreId(withdrawalIdRaw, 'wth');
  const path = `centres/${branchId}/teacherWithdrawals/${wId}`;
  try {
    await deleteDoc(doc(db, 'centres', branchId, 'teacherWithdrawals', wId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertAttendanceToFirestore(
  uid: string,
  record: DailyAttendanceRecord
): Promise<void> {
  const branchId = toSafeFirestoreId(record.branchId, 'branch');
  const recId = toSafeFirestoreId(record.id, 'att');
  const path = `centres/${branchId}/attendanceRecords/${recId}`;
  const ref = doc(db, 'centres', branchId, 'attendanceRecords', recId);
  try {
    const snap = await getDocSafe(ref);
    const mutable = {
      branchName: clip(record.branchName || 'মক্তব কেন্দ্র', 150),
      branchLocation: clip(record.branchLocation || '', 250),
      date: clip(record.date || new Date().toISOString().split('T')[0], 40),
      dayName: clip(record.dayName || 'শনিবার', 40),
      timeSlot: validTimeSlot(record.timeSlot),
      boysCount: Math.max(0, Number(record.boysCount) || 0),
      girlsCount: Math.max(0, Number(record.girlsCount) || 0),
      totalCount: Math.max(0, Number(record.totalCount) || 0),
      newAdmission: clip(record.newAdmission || 'নেই', 40),
      teacherName: clip(record.teacherName || 'শিক্ষক', 150),
      allowedUids: [uid],
      updatedAt: serverTimestamp(),
    };
    if (!snap?.exists()) {
      await setDoc(ref, {
        id: recId,
        branchId,
        ...mutable,
        createdAtIso: clip(record.createdAt || new Date().toISOString(), 64),
        ownerUid: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ========================================================
// Isolated Per-Centre Credentials + Teacher Directory
// ========================================================
export async function fetchCentreCredentialsMapFromFirestore(
  branchIds: string[]
): Promise<Record<string, CentreCredentialRecord>> {
  const out: Record<string, CentreCredentialRecord> = {};
  const uniqueIds = Array.from(
    new Set(branchIds.map((b) => toSafeFirestoreId(b, 'branch')).filter(Boolean))
  );
  await Promise.all(
    uniqueIds.map(async (bId) => {
      try {
        const snap = await getDoc(doc(db, 'centres', bId, 'private', 'credentials'));
        if (snap.exists()) {
          const d = snap.data();
          out[bId] = {
            branchId: bId,
            teacherId: String(d.teacherId || ''),
            identifier: String(d.identifier || ''),
            password: String(d.password || ''),
            claimHash: d.claimHash ? String(d.claimHash) : undefined,
          };
        }
      } catch {}
    })
  );
  return out;
}

export async function saveCentreCredentialsToFirestore(
  adminUid: string,
  opts: {
    branchId: string;
    branchName: string;
    teacherId?: string;
    teacherName: string;
    identifier: string;
    password: string;
    isActive?: boolean;
  }
): Promise<void> {
  const branchId = toSafeFirestoreId(opts.branchId, 'branch');
  const normId = normalizeIdentifierClient(opts.identifier);
  const teacherId = opts.teacherId ? toSafeFirestoreId(opts.teacherId, 'teacher') : teacherDocIdFromIdentifier(normId);
  const cleanPass = String(opts.password || '').trim();
  const safeBranchName = clip(opts.branchName || 'মক্তব কেন্দ্র', 150) || 'মক্তব কেন্দ্র';
  const safeTeacherName = clip(opts.teacherName || normId, 120) || normId;
  const isActive = opts.isActive !== false;

  if (!normId || !cleanPass) {
    throw new Error('কেন্দ্রের ইউজার আইডি ও পাসওয়ার্ড খালি রাখা যাবে না।');
  }

  const newClaimHash = await computeClaimHash(normId, cleanPass);
  const credRef = doc(db, 'centres', branchId, 'private', 'credentials');
  const claimRef = doc(db, 'centreClaims', newClaimHash);

  // Check collision across DIFFERENT centres BEFORE mutating anything
  try {
    const existingClaimSnap = await getDoc(claimRef);
    if (existingClaimSnap.exists()) {
      const claimData = existingClaimSnap.data();
      if (claimData?.active !== false && String(claimData?.branchId || '') !== branchId) {
        throw new Error(
          'COLLISION: এই ইউজার আইডি ও পাসওয়ার্ড ইতিমধ্যেই অন্য একটি কেন্দ্রে ব্যবহৃত হচ্ছে! আইডি-পাসওয়ার্ড এলোমেলো হওয়া এড়াতে এই কেন্দ্রের জন্য আলাদা পাসওয়ার্ড দিন।'
        );
      }
    }
  } catch (err: any) {
    if (String(err?.message || '').startsWith('COLLISION:')) {
      throw new Error(err.message.replace('COLLISION: ', ''));
    }
  }

  try {
    const credSnap = await getDoc(credRef);
    const oldClaimHash = credSnap.exists() ? String(credSnap.data()?.claimHash || '').trim() : '';

    if (!credSnap.exists()) {
      await setDoc(credRef, {
        branchId,
        teacherId,
        identifier: clip(normId, 80),
        password: clip(cleanPass, 128),
        claimHash: newClaimHash,
        ownerUid: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(credRef, {
        teacherId,
        identifier: clip(normId, 80),
        password: clip(cleanPass, 128),
        claimHash: newClaimHash,
        updatedAt: serverTimestamp(),
      });
    }

    // Create / update zero-PII claim token ONLY for THIS centre
    const claimSnap = await getDoc(claimRef);
    if (!claimSnap.exists()) {
      await setDoc(claimRef, {
        claimHash: newClaimHash,
        branchId,
        branchName: safeBranchName,
        teacherId,
        teacherName: safeTeacherName,
        active: isActive,
        claimedByUid: '',
        ownerUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(claimRef, {
        branchId,
        branchName: safeBranchName,
        teacherId,
        teacherName: safeTeacherName,
        active: isActive,
        updatedAt: serverTimestamp(),
      });
    }

    // Deactivate old claim hash ONLY if it belongs to THIS branchId and changed
    if (oldClaimHash && oldClaimHash !== newClaimHash) {
      try {
        const oldClaimRef = doc(db, 'centreClaims', oldClaimHash);
        const oldClaimSnap = await getDoc(oldClaimRef);
        if (oldClaimSnap.exists() && String(oldClaimSnap.data()?.branchId || '') === branchId) {
          await updateDoc(oldClaimRef, {
            active: false,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {}
    }
  } catch (err: any) {
    if (String(err?.message || '').startsWith('COLLISION:') || String(err?.message || '').includes('ইতিমধ্যেই অন্য একটি কেন্দ্রে')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `centres/${branchId}/private/credentials`);
  }
}

export async function fetchTeachersFromFirestore(): Promise<TeacherAccountRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'teachers'));
    const list: TeacherAccountRecord[] = [];
    for (const d of snap.docs) {
      const td = d.data();
      let password = '';
      try {
        const credSnap = await getDoc(doc(db, 'teachers', d.id, 'private', 'credentials'));
        if (credSnap.exists()) {
          password = String(credSnap.data()?.password || '');
        }
      } catch {}
      list.push({
        identifier: String(td.identifier || ''),
        password,
        name: String(td.name || ''),
        address: String(td.address || ''),
        phone: String(td.phone || td.identifier || ''),
        qualification: String(td.qualification || ''),
        teacherEmail: td.teacherEmail ? String(td.teacherEmail) : undefined,
        role: 'teacher',
        assignedBranchId: String(td.assignedBranchId || 'all'),
        isActive: td.isActive !== false,
        createdAt: tsToIso(td.createdAt),
        lastUpdated: tsToIso(td.updatedAt),
      });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teachers');
  }
}

export async function saveTeacherToFirestore(
  adminUid: string,
  teacher: {
    originalIdentifier?: string;
    identifier: string;
    phone: string;
    name: string;
    address: string;
    qualification: string;
    password?: string;
    assignedBranchId?: string;
    branchName?: string;
    teacherEmail?: string;
    isActive?: boolean;
    profileOnly?: boolean;
  }
): Promise<void> {
  const normId = normalizeIdentifierClient(teacher.identifier || teacher.phone);
  const teacherId = teacherDocIdFromIdentifier(normId);
  const tRef = doc(db, 'teachers', teacherId);
  const credRef = doc(db, 'teachers', teacherId, 'private', 'credentials');
  const assignedBranchId = clip(teacher.assignedBranchId || 'all', 128) || 'all';
  const cleanPass = String(teacher.password || '').trim();
  const isActive = teacher.isActive !== false;

  try {
    const tSnap = await getDoc(tRef);
    const credSnap = await getDoc(credRef);
    const existingCredPass = credSnap.exists() ? String(credSnap.data()?.password || '') : '';
    const effectivePass = cleanPass || existingCredPass;

    // Validate centre credential collision BEFORE mutating teacher profile
    if (!teacher.profileOnly && cleanPass && assignedBranchId !== 'all') {
      await saveCentreCredentialsToFirestore(adminUid, {
        branchId: assignedBranchId,
        branchName: teacher.branchName || 'মক্তব কেন্দ্র',
        teacherId,
        teacherName: clip(teacher.name, 120) || normId,
        identifier: normId,
        password: cleanPass,
        isActive,
      });
    }

    const mutableProfile = {
      identifier: clip(normId, 80),
      name: clip(teacher.name, 120) || normId,
      address: clip(teacher.address, 250),
      phone: clip(teacher.phone || normId, 40),
      qualification: clip(teacher.qualification, 80),
      assignedBranchId,
      teacherEmail: clip(teacher.teacherEmail || '', 200).toLowerCase(),
      isActive,
      updatedAt: serverTimestamp(),
    };

    if (!tSnap.exists()) {
      await setDoc(tRef, {
        id: teacherId,
        ...mutableProfile,
        ownerUid: adminUid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(tRef, mutableProfile);
    }

    // Store teacher profile credentials without clobbering other centres' claims
    const existingClaim = credSnap.exists() ? String(credSnap.data()?.claimHash || '') : '';
    const profileClaimHash =
      !teacher.profileOnly && cleanPass && assignedBranchId !== 'all'
        ? await computeClaimHash(normId, cleanPass)
        : existingClaim;

    if (!credSnap.exists()) {
      await setDoc(credRef, {
        teacherId,
        password: clip(effectivePass, 128),
        claimHash: profileClaimHash,
        ownerUid: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else if (!teacher.profileOnly && cleanPass) {
      await updateDoc(credRef, {
        password: clip(effectivePass, 128),
        claimHash: profileClaimHash,
        updatedAt: serverTimestamp(),
      });
    }

    // Remove stale teacher doc if identifier changed during edit
    if (teacher.originalIdentifier) {
      const origNorm = normalizeIdentifierClient(teacher.originalIdentifier);
      if (origNorm && origNorm !== normId) {
        await deleteTeacherFromFirestore(origNorm);
      }
    }
  } catch (err: any) {
    if (String(err?.message || '').includes('ইতিমধ্যেই অন্য একটি কেন্দ্রে')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `teachers/${teacherId}`);
  }
}

export async function deleteTeacherFromFirestore(identifier: string): Promise<void> {
  const teacherId = teacherDocIdFromIdentifier(identifier);
  try {
    const credRef = doc(db, 'teachers', teacherId, 'private', 'credentials');
    const credSnap = await getDoc(credRef);
    if (credSnap.exists()) {
      await deleteDoc(credRef);
    }
    await deleteDoc(doc(db, 'teachers', teacherId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `teachers/${teacherId}`);
  }
}

export async function claimCentreViaFirestore(
  user: User,
  identifier: string,
  password: string
): Promise<{ branchId: string; branchName: string; teacherName: string }> {
  const claimHash = await computeClaimHash(identifier, password);
  const claimPath = `centreClaims/${claimHash}`;
  let claimSnap;
  try {
    claimSnap = await getDoc(doc(db, 'centreClaims', claimHash));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, claimPath);
  }

  if (!claimSnap.exists()) {
    throw new Error('এই ইউজার আইডি বা পাসওয়ার্ড সঠিক নয় অথবা এখনো এই কেন্দ্রটি ক্লাউডে সেভ করা হয়নি।');
  }

  const claimData = claimSnap.data();
  if (claimData.active === false) {
    throw new Error('এই শিক্ষক অ্যাকাউন্টটি অ্যাডমিন কর্তৃক বন্ধ রয়েছে বা পাসওয়ার্ড পরিবর্তন করা হয়েছে।');
  }

  const branchId = String(claimData.branchId || '').trim();
  const branchName = String(claimData.branchName || 'মক্তব কেন্দ্র');
  const teacherName = String(claimData.teacherName || user.displayName || 'শিক্ষক');

  if (!branchId) {
    throw new Error('এই অ্যাকাউন্টের জন্য এখনো কোনো কেন্দ্র নির্ধারিত হয়নি।');
  }

  const userMembershipRef = doc(db, 'users', user.uid, 'memberships', branchId);
  const centreMemberRef = doc(db, 'centres', branchId, 'members', user.uid);
  const claimRef = doc(db, 'centreClaims', claimHash);

  let membershipExists = false;
  let memberExists = false;
  try {
    const [mSnap, cmSnap] = await Promise.all([
      getDoc(userMembershipRef),
      getDoc(centreMemberRef),
    ]);
    membershipExists = mSnap.exists();
    memberExists = cmSnap.exists();
  } catch {}

  if (membershipExists && memberExists) {
    return { branchId, branchName, teacherName };
  }

  // Atomic dual-write batch satisfying existsAfter() Master Gate rules
  const batch = writeBatch(db);
  if (!membershipExists) {
    batch.set(userMembershipRef, {
      uid: user.uid,
      branchId,
      branchName: clip(branchName, 150),
      claimHash,
      role: 'teacher',
      createdAt: serverTimestamp(),
    });
  }
  if (!memberExists) {
    batch.set(centreMemberRef, {
      uid: user.uid,
      branchId,
      claimHash,
      email: clip(user.email || 'teacher@example.com', 200),
      name: clip(teacherName, 120),
      role: 'teacher',
      createdAt: serverTimestamp(),
    });
  }
  if (!claimData.claimedByUid) {
    batch.update(claimRef, {
      claimedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `centres/${branchId}/members/${user.uid}`);
  }

  return { branchId, branchName, teacherName };
}

/**
 * Remove the current user's active session memberships from Firestore on explicit logout
 * or before starting a fresh single-centre session. Never deletes actual centre/student data.
 */
export async function clearUserSessionMembershipsFromFirestore(user: User): Promise<void> {
  if (!user || isBootstrappedAdminEmail(user.email)) return;
  try {
    const mSnap = await getDocsFromServer(
      query(collection(db, 'users', user.uid, 'memberships'), where('uid', '==', user.uid))
    );
    for (const mDoc of mSnap.docs) {
      const branchId = String(mDoc.data()?.branchId || mDoc.id).trim();
      if (!branchId) continue;
      await Promise.allSettled([
        deleteDoc(doc(db, 'users', user.uid, 'memberships', branchId)),
        deleteDoc(doc(db, 'centres', branchId, 'members', user.uid)),
      ]);
    }
  } catch (err) {
    console.warn('Clear session memberships notice:', err);
  }
}

/**
 * On fresh Step 1 -> Step 2 login, ensure stale memberships from any prior un-logged-out session
 * are cleared so Centre 2 is NEVER attached alongside Centre 1 until explicitly connected.
 */
export async function pruneOtherSessionMembershipsFromFirestore(
  user: User,
  keepBranchId: string
): Promise<void> {
  if (!user || isBootstrappedAdminEmail(user.email) || !keepBranchId) return;
  try {
    const mSnap = await getDocsFromServer(
      query(collection(db, 'users', user.uid, 'memberships'), where('uid', '==', user.uid))
    );
    for (const mDoc of mSnap.docs) {
      const branchId = String(mDoc.data()?.branchId || mDoc.id).trim();
      if (!branchId || branchId === keepBranchId) continue;
      await Promise.allSettled([
        deleteDoc(doc(db, 'users', user.uid, 'memberships', branchId)),
        deleteDoc(doc(db, 'centres', branchId, 'members', user.uid)),
      ]);
    }
  } catch (err) {
    console.warn('Prune stale memberships notice:', err);
  }
}

// ========================================================
// Real-Time Multi-Centre Subscription (Authoritative State)
// ========================================================
interface BranchBucket {
  branch?: Branch;
  students: Student[];
  feePayments: FeePayment[];
  expenses: Expense[];
  deposits: Deposit[];
  otherIncomes: OtherIncome[];
  bookSales: BookSale[];
  teacherWithdrawals: TeacherWithdrawal[];
  attendanceRecords: DailyAttendanceRecord[];
  books: Book[];
  hydratedSubs: Set<string>;
}

const TOTAL_SUBCOLLECTION_WATCHERS = 9;

export function subscribeMaktabCloud(
  user: User,
  onStoreUpdate: (store: Omit<MaktabDataStore, 'account'>, activeBranchIds: string[]) => void,
  onCloudError?: (err: Error) => void
): Unsubscribe {
  const isAdmin = isBootstrappedAdminEmail(user.email);
  const buckets = new Map<string, BranchBucket>();
  let adminBooks: Book[] = [];
  const subUnsubs = new Map<string, Unsubscribe[]>();
  const topUnsubs: Unsubscribe[] = [];
  let centresLoaded = false;
  let adminBooksLoaded = !isAdmin;
  let membershipsLoaded = isAdmin;
  const emailCentresLoaded = true;

  const isBucketCollectionReady = () => {
    const topReady = isAdmin ? (centresLoaded && adminBooksLoaded) : (membershipsLoaded && emailCentresLoaded);
    if (!topReady) return false;
    for (const [, bucket] of buckets) {
      if (bucket.branch && bucket.hydratedSubs.size < TOTAL_SUBCOLLECTION_WATCHERS) {
        return false;
      }
    }
    return true;
  };

  const emitCombined = () => {
    if (!isBucketCollectionReady()) return;
    const branches: Branch[] = [];
    const students: Student[] = [];
    const feePayments: FeePayment[] = [];
    const expenses: Expense[] = [];
    const deposits: Deposit[] = [];
    const otherIncomes: OtherIncome[] = [];
    const bookSales: BookSale[] = [];
    const teacherWithdrawals: TeacherWithdrawal[] = [];
    const attendanceRecords: DailyAttendanceRecord[] = [];
    const bookMap = new Map<string, Book>();

    for (const b of adminBooks) {
      bookMap.set(b.id, b);
    }

    for (const [, bucket] of buckets) {
      if (bucket.branch) branches.push(bucket.branch);
      students.push(...bucket.students);
      feePayments.push(...bucket.feePayments);
      expenses.push(...bucket.expenses);
      deposits.push(...bucket.deposits);
      otherIncomes.push(...bucket.otherIncomes);
      bookSales.push(...bucket.bookSales);
      teacherWithdrawals.push(...bucket.teacherWithdrawals);
      attendanceRecords.push(...bucket.attendanceRecords);
      for (const bk of bucket.books) {
        if (!bookMap.has(bk.id) || !isAdmin) {
          bookMap.set(bk.id, bk);
        }
      }
    }

    const booksList = bookMap.size > 0 ? Array.from(bookMap.values()) : DEFAULT_DEENIYAT_BOOKS;
    onStoreUpdate(
      {
        branches,
        students: sortStudentsByRoll(students),
        books: booksList,
        bookSales,
        feePayments,
        expenses,
        deposits,
        otherIncomes,
        teacherWithdrawals,
        attendanceRecords,
      },
      branches.map((b) => b.id)
    );
  };

  const attachBranchSubcollections = (branchId: string) => {
    if (subUnsubs.has(branchId)) return;
    if (!buckets.has(branchId)) {
      buckets.set(branchId, {
        students: [],
        feePayments: [],
        expenses: [],
        deposits: [],
        otherIncomes: [],
        bookSales: [],
        teacherWithdrawals: [],
        attendanceRecords: [],
        books: [],
        hydratedSubs: new Set<string>(),
      });
    }
    const unsubs: Unsubscribe[] = [];

    const watchSub = <T>(subName: string, mapper: (d: any) => T, assign: (bucket: BranchBucket, arr: T[]) => void) => {
      const path = `centres/${branchId}/${subName}`;
      const u = onSnapshot(
        collection(db, 'centres', branchId, subName),
        (snap) => {
          const b = buckets.get(branchId);
          if (!b) return;
          assign(b, snap.docs.map((docSnap) => mapper(docSnap.data())));
          b.hydratedSubs.add(subName);
          emitCombined();
        },
        (err) => {
          const b = buckets.get(branchId);
          if (b) {
            b.hydratedSubs.add(subName);
            emitCombined();
          }
          if (onCloudError) onCloudError(err);
          try {
            handleFirestoreError(err, OperationType.LIST, path);
          } catch {}
        }
      );
      unsubs.push(u);
    };

    watchSub<Student>(
      'students',
      (d) => ({
        id: d.id,
        name: d.name,
        roll: d.roll,
        gender: validGender(d.gender),
        classLevel: d.classLevel,
        branchId: d.branchId,
        branchLocation: d.branchLocation || '',
        guardianPhone: d.guardianPhone || '',
        admissionDate: d.admissionDate,
        status: d.status === 'inactive' ? 'inactive' : 'active',
      }),
      (b, arr) => {
        b.students = arr;
      }
    );

    watchSub<FeePayment>(
      'feePayments',
      (d) => ({
        id: d.id,
        date: d.date,
        month: d.month,
        year: Number(d.year) || new Date().getFullYear(),
        monthYear: d.monthYear,
        studentId: d.studentId,
        studentName: d.studentName,
        studentRoll: d.studentRoll,
        studentGender: d.studentGender ? validGender(d.studentGender) : undefined,
        branchId: d.branchId,
        amount: Number(d.amount) || 0,
        collectorName: d.collectorName || '',
        receiptNo: d.receiptNo || undefined,
        note: d.note || undefined,
      }),
      (b, arr) => {
        b.feePayments = arr;
      }
    );

    watchSub<Expense>(
      'expenses',
      (d) => ({
        id: d.id,
        date: d.date,
        branchId: d.branchId,
        category: d.category,
        amount: Number(d.amount) || 0,
        description: d.description || '',
      }),
      (b, arr) => {
        b.expenses = arr;
      }
    );

    watchSub<Deposit>(
      'deposits',
      (d) => ({
        id: d.id,
        date: d.date,
        branchId: d.branchId,
        recipient: d.recipient,
        amount: Number(d.amount) || 0,
        depositedBy: d.depositedBy,
        note: d.note || undefined,
      }),
      (b, arr) => {
        b.deposits = arr;
      }
    );

    watchSub<OtherIncome>(
      'otherIncomes',
      (d) => ({
        id: d.id,
        date: d.date,
        branchId: d.branchId,
        category: d.category,
        title: d.title,
        amount: Number(d.amount) || 0,
        donorName: d.donorName || undefined,
        source: d.source || undefined,
      }),
      (b, arr) => {
        b.otherIncomes = arr;
      }
    );

    watchSub<BookSale>(
      'bookSales',
      (d) => ({
        id: d.id,
        date: d.date,
        studentId: d.studentId,
        studentName: d.studentName,
        studentRoll: d.studentRoll,
        studentGender: d.studentGender ? validGender(d.studentGender) : undefined,
        bookId: d.bookId,
        bookName: d.bookName,
        quantity: Number(d.quantity) || 1,
        unitPrice: Number(d.unitPrice) || 0,
        discount: Number(d.discount) || 0,
        totalAmount: Number(d.totalAmount) || 0,
        branchId: d.branchId,
      }),
      (b, arr) => {
        b.bookSales = arr;
      }
    );

    watchSub<TeacherWithdrawal>(
      'teacherWithdrawals',
      (d) => ({
        id: d.id,
        teacherName: d.teacherName,
        branchId: d.branchId,
        date: d.date,
        amount: Number(d.amount) || 0,
        note: d.note || undefined,
        createdAt: tsToIso(d.createdAt, d.createdAtIso),
      }),
      (b, arr) => {
        b.teacherWithdrawals = arr;
      }
    );

    watchSub<DailyAttendanceRecord>(
      'attendanceRecords',
      (d) => ({
        id: d.id,
        branchId: d.branchId,
        branchName: d.branchName,
        branchLocation: d.branchLocation || '',
        date: d.date,
        dayName: d.dayName,
        timeSlot: validTimeSlot(d.timeSlot),
        boysCount: Number(d.boysCount) || 0,
        girlsCount: Number(d.girlsCount) || 0,
        totalCount: Number(d.totalCount) || 0,
        newAdmission: d.newAdmission || 'নেই',
        teacherName: d.teacherName,
        createdAt: tsToIso(d.createdAt, d.createdAtIso),
      }),
      (b, arr) => {
        b.attendanceRecords = arr;
      }
    );

    watchSub<Book>(
      'books',
      (d) => ({
        id: d.id,
        name: d.name,
        stock: Number(d.stock) || 0,
        buyPrice: Number(d.buyPrice) || 0,
        sellPrice: Number(d.sellPrice) || 0,
        classLevel: d.classLevel || undefined,
      }),
      (b, arr) => {
        b.books = arr;
      }
    );

    subUnsubs.set(branchId, unsubs);
  };

  const detachBranch = (branchId: string) => {
    const list = subUnsubs.get(branchId);
    if (list) {
      list.forEach((u) => u());
      subUnsubs.delete(branchId);
    }
    buckets.delete(branchId);
  };

  const mapCentreDoc = (d: any): Branch => ({
    id: d.id,
    name: d.name,
    location: d.location,
    timeSlot: validTimeSlot(d.timeSlot),
    jimmadarName: d.jimmadarName || undefined,
    jimmadarPhone: d.jimmadarPhone || undefined,
    teacherName: d.teacherName,
    teacherPhone: d.teacherPhone,
    teacherQualification: d.teacherQualification || undefined,
    monthlyFee: d.monthlyFee !== undefined ? Number(d.monthlyFee) : undefined,
    createdAt: tsToIso(d.createdAt, d.createdAtIso),
  });

  if (isAdmin) {
    const unsubAdminBooks = onSnapshot(
      collection(db, 'adminBooks'),
      (snap) => {
        adminBooks = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: d.id,
            name: d.name,
            stock: Number(d.stock) || 0,
            buyPrice: Number(d.buyPrice) || 0,
            sellPrice: Number(d.sellPrice) || 0,
            classLevel: d.classLevel || undefined,
          };
        });
        adminBooksLoaded = true;
        emitCombined();
      },
      (err) => {
        adminBooksLoaded = true;
        emitCombined();
        if (onCloudError) onCloudError(err);
      }
    );
    topUnsubs.push(unsubAdminBooks);

    const unsubCentres = onSnapshot(
      collection(db, 'centres'),
      (snap) => {
        const nextIds = new Set<string>();
        for (const docSnap of snap.docs) {
          const branchObj = mapCentreDoc(docSnap.data());
          nextIds.add(branchObj.id);
          if (!buckets.has(branchObj.id)) {
            attachBranchSubcollections(branchObj.id);
          }
          const b = buckets.get(branchObj.id)!;
          b.branch = branchObj;
        }
        for (const existingId of Array.from(buckets.keys())) {
          if (!nextIds.has(existingId)) {
            detachBranch(existingId);
          }
        }
        centresLoaded = true;
        emitCombined();
      },
      (err) => {
        centresLoaded = true;
        emitCombined();
        if (onCloudError) onCloudError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, 'centres');
        } catch {}
      }
    );
    topUnsubs.push(unsubCentres);
  } else {
    const watchedBranchDocUnsubs = new Map<string, Unsubscribe>();
    const syncMemberBranch = (branchId: string) => {
      if (watchedBranchDocUnsubs.has(branchId)) return;
      const uDoc = onSnapshot(
        doc(db, 'centres', branchId),
        (cSnap) => {
          if (!cSnap.exists()) {
            detachBranch(branchId);
            emitCombined();
            return;
          }
          attachBranchSubcollections(branchId);
          const b = buckets.get(branchId)!;
          b.branch = mapCentreDoc(cSnap.data());
          emitCombined();
        },
        (err) => {
          if (onCloudError) onCloudError(err);
        }
      );
      watchedBranchDocUnsubs.set(branchId, uDoc);
    };

    const unsubMemberships = onSnapshot(
      query(collection(db, 'users', user.uid, 'memberships'), where('uid', '==', user.uid)),
      (snap) => {
        const activeIds = new Set<string>();
        for (const mDoc of snap.docs) {
          const bId = String(mDoc.data()?.branchId || mDoc.id);
          if (bId) {
            activeIds.add(bId);
            syncMemberBranch(bId);
          }
        }
        for (const oldId of Array.from(watchedBranchDocUnsubs.keys())) {
          if (!activeIds.has(oldId)) {
            watchedBranchDocUnsubs.get(oldId)?.();
            watchedBranchDocUnsubs.delete(oldId);
            detachBranch(oldId);
          }
        }
        membershipsLoaded = true;
        emitCombined();
      },
      (err) => {
        membershipsLoaded = true;
        emitCombined();
        if (onCloudError) onCloudError(err);
      }
    );
    topUnsubs.push(unsubMemberships);

    topUnsubs.push(() => {
      for (const u of watchedBranchDocUnsubs.values()) u();
      watchedBranchDocUnsubs.clear();
    });
  }

  return () => {
    topUnsubs.forEach((u) => u());
    for (const list of subUnsubs.values()) {
      list.forEach((u) => u());
    }
    subUnsubs.clear();
    buckets.clear();
  };
}

// ========================================================
// Full Store Migration & Force Pull (Admin Backup / Initial Sync)
// ========================================================
export async function hasAnyCentresInFirestore(): Promise<boolean> {
  try {
    const snap = await getDocsFromServer(collection(db, 'centres'));
    return !snap.empty;
  } catch {
    return false;
  }
}

export async function migrateStoreToFirestore(
  uid: string,
  store: MaktabDataStore,
  teacherAccounts?: TeacherAccountRecord[]
): Promise<void> {
  const deleted = store.deletedIds || {};
  const validBranches = (Array.isArray(store.branches) ? store.branches : []).filter((b) => !deleted[b.id]);
  for (const b of validBranches) {
    await upsertCentreToFirestore(uid, b);
  }
  const validBranchSet = new Set(validBranches.map((b) => toSafeFirestoreId(b.id, 'branch')));

  for (const bk of store.books || []) {
    if (deleted[bk.id]) continue;
    await upsertAdminBookToFirestore(uid, bk);
    for (const bId of validBranchSet) {
      await upsertCentreBookToFirestore(uid, bId, bk);
    }
  }
  for (const st of store.students || []) {
    if (!deleted[st.id] && validBranchSet.has(toSafeFirestoreId(st.branchId, 'branch'))) {
      await upsertStudentToFirestore(uid, st);
    }
  }
  for (const fp of store.feePayments || []) {
    if (!deleted[fp.id] && validBranchSet.has(toSafeFirestoreId(fp.branchId, 'branch'))) {
      await upsertFeePaymentToFirestore(uid, fp);
    }
  }
  for (const ex of store.expenses || []) {
    if (!deleted[ex.id] && validBranchSet.has(toSafeFirestoreId(ex.branchId, 'branch'))) {
      await upsertExpenseToFirestore(uid, ex);
    }
  }
  for (const dp of store.deposits || []) {
    if (!deleted[dp.id] && validBranchSet.has(toSafeFirestoreId(dp.branchId, 'branch'))) {
      await upsertDepositToFirestore(uid, dp);
    }
  }
  for (const inc of store.otherIncomes || []) {
    if (!deleted[inc.id] && inc.branchId && validBranchSet.has(toSafeFirestoreId(inc.branchId, 'branch'))) {
      await upsertOtherIncomeToFirestore(uid, inc);
    }
  }
  for (const bs of store.bookSales || []) {
    if (!deleted[bs.id] && validBranchSet.has(toSafeFirestoreId(bs.branchId, 'branch'))) {
      await upsertBookSaleToFirestore(uid, bs);
    }
  }
  for (const w of store.teacherWithdrawals || []) {
    if (!deleted[w.id] && validBranchSet.has(toSafeFirestoreId(w.branchId, 'branch'))) {
      await upsertWithdrawalToFirestore(uid, w);
    }
  }
  for (const att of store.attendanceRecords || []) {
    if (!deleted[att.id] && validBranchSet.has(toSafeFirestoreId(att.branchId, 'branch'))) {
      await upsertAttendanceToFirestore(uid, att);
    }
  }

  if (Array.isArray(teacherAccounts)) {
    for (const tc of teacherAccounts) {
      if (tc.role === 'teacher' && (tc.identifier || tc.phone)) {
        const bObj = validBranches.find((b) => b.id === tc.assignedBranchId);
        await saveTeacherToFirestore(uid, {
          identifier: tc.identifier || tc.phone || '',
          phone: tc.phone || tc.identifier || '',
          name: tc.name,
          address: tc.address || '',
          qualification: tc.qualification || '',
          password: tc.password || '',
          assignedBranchId: tc.assignedBranchId || 'all',
          branchName: bObj?.name,
          isActive: tc.isActive !== false,
        });
      }
    }
  }
}

export async function migrateMissingStoreItemsToFirestore(
  uid: string,
  localStore: MaktabDataStore,
  remoteStore: Partial<MaktabDataStore> | null,
  options?: { isAdmin?: boolean; allowedBranchIds?: string[] }
): Promise<number> {
  const isAdminUser = Boolean(options?.isAdmin);
  const deleted = { ...(localStore.deletedIds || {}), ...(remoteStore?.deletedIds || {}) };

  const remoteBranchSet = new Set((remoteStore?.branches || []).map((b) => b.id));
  const remoteStudentSet = new Set((remoteStore?.students || []).map((s) => s.id));
  const remoteFeeSet = new Set((remoteStore?.feePayments || []).map((f) => f.id));
  const remoteExpSet = new Set((remoteStore?.expenses || []).map((e) => e.id));
  const remoteDepSet = new Set((remoteStore?.deposits || []).map((d) => d.id));
  const remoteIncSet = new Set((remoteStore?.otherIncomes || []).map((o) => o.id));
  const remoteSaleSet = new Set((remoteStore?.bookSales || []).map((b) => b.id));
  const remoteWthSet = new Set((remoteStore?.teacherWithdrawals || []).map((w) => w.id));
  const remoteAttSet = new Set((remoteStore?.attendanceRecords || []).map((a) => a.id));

  let uploadedCount = 0;

  // Admin can recover missing local centres too; teachers only sync items in existing allowed centres
  const validBranchIds = new Set<string>(remoteBranchSet);
  if (isAdminUser) {
    for (const b of localStore.branches || []) {
      if (!b?.id || deleted[b.id]) continue;
      validBranchIds.add(b.id);
      if (!remoteBranchSet.has(b.id)) {
        await upsertCentreToFirestore(uid, b);
        uploadedCount++;
      }
    }
  } else if (Array.isArray(options?.allowedBranchIds)) {
    const allowed = new Set(options.allowedBranchIds);
    for (const id of Array.from(validBranchIds)) {
      if (!allowed.has(id)) validBranchIds.delete(id);
    }
  }

  for (const st of localStore.students || []) {
    if (!deleted[st.id] && validBranchIds.has(st.branchId) && !remoteStudentSet.has(st.id)) {
      await upsertStudentToFirestore(uid, st);
      uploadedCount++;
    }
  }
  for (const fp of localStore.feePayments || []) {
    if (!deleted[fp.id] && validBranchIds.has(fp.branchId) && !remoteFeeSet.has(fp.id)) {
      await upsertFeePaymentToFirestore(uid, fp);
      uploadedCount++;
    }
  }
  for (const ex of localStore.expenses || []) {
    if (!deleted[ex.id] && validBranchIds.has(ex.branchId) && !remoteExpSet.has(ex.id)) {
      await upsertExpenseToFirestore(uid, ex);
      uploadedCount++;
    }
  }
  for (const dp of localStore.deposits || []) {
    if (!deleted[dp.id] && validBranchIds.has(dp.branchId) && !remoteDepSet.has(dp.id)) {
      await upsertDepositToFirestore(uid, dp);
      uploadedCount++;
    }
  }
  for (const inc of localStore.otherIncomes || []) {
    if (!deleted[inc.id] && inc.branchId && validBranchIds.has(inc.branchId) && !remoteIncSet.has(inc.id)) {
      await upsertOtherIncomeToFirestore(uid, inc);
      uploadedCount++;
    }
  }
  for (const bs of localStore.bookSales || []) {
    if (!deleted[bs.id] && validBranchIds.has(bs.branchId) && !remoteSaleSet.has(bs.id)) {
      await upsertBookSaleToFirestore(uid, bs);
      uploadedCount++;
    }
  }
  for (const w of localStore.teacherWithdrawals || []) {
    if (!deleted[w.id] && validBranchIds.has(w.branchId) && !remoteWthSet.has(w.id)) {
      await upsertWithdrawalToFirestore(uid, w);
      uploadedCount++;
    }
  }
  for (const att of localStore.attendanceRecords || []) {
    if (!deleted[att.id] && validBranchIds.has(att.branchId) && !remoteAttSet.has(att.id)) {
      await upsertAttendanceToFirestore(uid, att);
      uploadedCount++;
    }
  }

  return uploadedCount;
}

export async function resetAllCentresInFirestore(): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const snap = await getDocs(collection(db, 'centres'));
    for (const d of snap.docs) {
      await deleteCentreCascadeFromFirestore(d.id);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'centres');
  }
}

export async function forceRefreshStoreFromFirestore(user: User): Promise<Partial<MaktabDataStore> | null> {
  const isAdmin = isBootstrappedAdminEmail(user.email);
  try {
    let centreDocs: any[] = [];
    if (isAdmin) {
      const cSnap = await getDocsFromServer(collection(db, 'centres'));
      centreDocs = cSnap.docs.map((d) => d.data());
    } else {
      const mSnap = await getDocsFromServer(
        query(collection(db, 'users', user.uid, 'memberships'), where('uid', '==', user.uid))
      );
      for (const m of mSnap.docs) {
        const bId = String(m.data()?.branchId || m.id);
        const cDoc = await getDoc(doc(db, 'centres', bId));
        if (cDoc.exists()) centreDocs.push(cDoc.data());
      }
    }

    const branches: Branch[] = centreDocs.map((d) => ({
      id: d.id,
      name: d.name,
      location: d.location,
      timeSlot: validTimeSlot(d.timeSlot),
      jimmadarName: d.jimmadarName || undefined,
      jimmadarPhone: d.jimmadarPhone || undefined,
      teacherName: d.teacherName,
      teacherPhone: d.teacherPhone,
      teacherQualification: d.teacherQualification || undefined,
      monthlyFee: d.monthlyFee !== undefined ? Number(d.monthlyFee) : undefined,
      createdAt: tsToIso(d.createdAt, d.createdAtIso),
    }));

    const students: Student[] = [];
    const feePayments: FeePayment[] = [];
    const expenses: Expense[] = [];
    const deposits: Deposit[] = [];
    const otherIncomes: OtherIncome[] = [];
    const bookSales: BookSale[] = [];
    const teacherWithdrawals: TeacherWithdrawal[] = [];
    const attendanceRecords: DailyAttendanceRecord[] = [];
    const bookMap = new Map<string, Book>();

    for (const b of branches) {
      const [st, fp, ex, dp, oi, bs, tw, at, bk] = await Promise.all([
        getDocsFromServer(collection(db, 'centres', b.id, 'students')),
        getDocsFromServer(collection(db, 'centres', b.id, 'feePayments')),
        getDocsFromServer(collection(db, 'centres', b.id, 'expenses')),
        getDocsFromServer(collection(db, 'centres', b.id, 'deposits')),
        getDocsFromServer(collection(db, 'centres', b.id, 'otherIncomes')),
        getDocsFromServer(collection(db, 'centres', b.id, 'bookSales')),
        getDocsFromServer(collection(db, 'centres', b.id, 'teacherWithdrawals')),
        getDocsFromServer(collection(db, 'centres', b.id, 'attendanceRecords')),
        getDocsFromServer(collection(db, 'centres', b.id, 'books')),
      ]);
      st.docs.forEach((docSnap) => {
        const d = docSnap.data();
        students.push({
          id: d.id,
          name: d.name,
          roll: d.roll,
          gender: validGender(d.gender),
          classLevel: d.classLevel,
          branchId: d.branchId,
          branchLocation: d.branchLocation || '',
          guardianPhone: d.guardianPhone || '',
          admissionDate: d.admissionDate,
          status: d.status === 'inactive' ? 'inactive' : 'active',
        });
      });
      fp.docs.forEach((docSnap) => {
        const d = docSnap.data();
        feePayments.push({
          id: d.id,
          date: d.date,
          month: d.month,
          year: Number(d.year) || new Date().getFullYear(),
          monthYear: d.monthYear,
          studentId: d.studentId,
          studentName: d.studentName,
          studentRoll: d.studentRoll,
          studentGender: d.studentGender ? validGender(d.studentGender) : undefined,
          branchId: d.branchId,
          amount: Number(d.amount) || 0,
          collectorName: d.collectorName || '',
          receiptNo: d.receiptNo || undefined,
          note: d.note || undefined,
        });
      });
      ex.docs.forEach((docSnap) => {
        const d = docSnap.data();
        expenses.push({
          id: d.id,
          date: d.date,
          branchId: d.branchId,
          category: d.category,
          amount: Number(d.amount) || 0,
          description: d.description || '',
        });
      });
      dp.docs.forEach((docSnap) => {
        const d = docSnap.data();
        deposits.push({
          id: d.id,
          date: d.date,
          branchId: d.branchId,
          recipient: d.recipient,
          amount: Number(d.amount) || 0,
          depositedBy: d.depositedBy,
          note: d.note || undefined,
        });
      });
      oi.docs.forEach((docSnap) => {
        const d = docSnap.data();
        otherIncomes.push({
          id: d.id,
          date: d.date,
          branchId: d.branchId,
          category: d.category,
          title: d.title,
          amount: Number(d.amount) || 0,
          donorName: d.donorName || undefined,
          source: d.source || undefined,
        });
      });
      bs.docs.forEach((docSnap) => {
        const d = docSnap.data();
        bookSales.push({
          id: d.id,
          date: d.date,
          studentId: d.studentId,
          studentName: d.studentName,
          studentRoll: d.studentRoll,
          studentGender: d.studentGender ? validGender(d.studentGender) : undefined,
          bookId: d.bookId,
          bookName: d.bookName,
          quantity: Number(d.quantity) || 1,
          unitPrice: Number(d.unitPrice) || 0,
          discount: Number(d.discount) || 0,
          totalAmount: Number(d.totalAmount) || 0,
          branchId: d.branchId,
        });
      });
      tw.docs.forEach((docSnap) => {
        const d = docSnap.data();
        teacherWithdrawals.push({
          id: d.id,
          teacherName: d.teacherName,
          branchId: d.branchId,
          date: d.date,
          amount: Number(d.amount) || 0,
          note: d.note || undefined,
          createdAt: tsToIso(d.createdAt, d.createdAtIso),
        });
      });
      at.docs.forEach((docSnap) => {
        const d = docSnap.data();
        attendanceRecords.push({
          id: d.id,
          branchId: d.branchId,
          branchName: d.branchName,
          branchLocation: d.branchLocation || '',
          date: d.date,
          dayName: d.dayName,
          timeSlot: validTimeSlot(d.timeSlot),
          boysCount: Number(d.boysCount) || 0,
          girlsCount: Number(d.girlsCount) || 0,
          totalCount: Number(d.totalCount) || 0,
          newAdmission: d.newAdmission || 'নেই',
          teacherName: d.teacherName,
          createdAt: tsToIso(d.createdAt, d.createdAtIso),
        });
      });
      bk.docs.forEach((docSnap) => {
        const d = docSnap.data();
        bookMap.set(d.id, {
          id: d.id,
          name: d.name,
          stock: Number(d.stock) || 0,
          buyPrice: Number(d.buyPrice) || 0,
          sellPrice: Number(d.sellPrice) || 0,
          classLevel: d.classLevel || undefined,
        });
      });
    }

    return {
      branches,
      students: sortStudentsByRoll(students),
      books: bookMap.size > 0 ? Array.from(bookMap.values()) : DEFAULT_DEENIYAT_BOOKS,
      bookSales,
      feePayments,
      expenses,
      deposits,
      otherIncomes,
      teacherWithdrawals,
      attendanceRecords,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'centres');
  }
}
