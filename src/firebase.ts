import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  getDoc,
  serverTimestamp,
  collection,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory boot connection check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithFirebaseGooglePopup() {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function syncUserToFirestore(params: {
  bantuprId: string;
  displayName: string;
  educationStage?: 'SD' | 'SMP' | 'SMA' | 'SMK' | '';
  educationGrade?: string;
  coins: number;
  isVip: boolean;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;

  const userPath = `users/${currentUser.uid}`;
  const ref = doc(db, 'users', currentUser.uid);

  try {
    const snap = await getDoc(ref);
    const safeName = (params.displayName || 'Pelajar').slice(0, 100);
    const safeBantuprId = /^BPR-[0-9]{6}$/.test(params.bantuprId)
      ? params.bantuprId
      : 'BPR-100001';

    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        uid: currentUser.uid,
        bantuprId: safeBantuprId,
        displayName: safeName,
        coins: Math.max(0, Math.min(1000000, Math.floor(params.coins))),
        isVip: Boolean(params.isVip),
        createdAt: serverTimestamp(),
      };
      if (
        params.educationStage &&
        ['SD', 'SMP', 'SMA', 'SMK'].includes(params.educationStage)
      ) {
        createPayload.educationStage = params.educationStage;
      }
      if (params.educationGrade && params.educationGrade.trim()) {
        createPayload.educationGrade = params.educationGrade.trim().slice(0, 80);
      }
      await setDoc(ref, createPayload);
    } else {
      const existingData = snap.data();
      const updatePayload: Record<string, unknown> = {
        uid: existingData.uid,
        bantuprId: existingData.bantuprId,
        displayName: safeName,
        coins: Math.max(0, Math.min(1000000, Math.floor(params.coins))),
        isVip: Boolean(params.isVip),
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp(),
      };
      if (
        params.educationStage &&
        ['SD', 'SMP', 'SMA', 'SMK'].includes(params.educationStage)
      ) {
        updatePayload.educationStage = params.educationStage;
      }
      if (params.educationGrade && params.educationGrade.trim()) {
        updatePayload.educationGrade = params.educationGrade.trim().slice(0, 80);
      }
      await setDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function logTransferToFirestore(params: {
  recipientBantuprId: string;
  amount: number;
  note?: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;

  const transferId = `tx_${Date.now()}`;
  const path = `transfers/${transferId}`;
  try {
    const payload: Record<string, unknown> = {
      senderUid: currentUser.uid,
      recipientBantuprId: /^BPR-[0-9]{6}$/.test(params.recipientBantuprId)
        ? params.recipientBantuprId
        : 'BPR-100002',
      amount: Math.max(1, Math.min(10000, Math.floor(params.amount))),
      status: 'completed',
      createdAt: serverTimestamp(),
    };
    if (params.note && params.note.trim()) {
      payload.note = params.note.trim().slice(0, 200);
    }
    await setDoc(doc(collection(db, 'transfers'), transferId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
