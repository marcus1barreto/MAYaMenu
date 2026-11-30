import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  DEFAULT_FIREBASE_PROJECT_ID,
  DEFAULT_FIRESTORE_DATABASE_ID,
} from "@/lib/firebase-constants";

const projectId =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  DEFAULT_FIREBASE_PROJECT_ID;

const databaseId =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || DEFAULT_FIRESTORE_DATABASE_ID;

export const adminApp: App = getApps().length
  ? getApp()
  : process.env.FIREBASE_CONFIG || process.env.K_SERVICE
    ? initializeApp()
    : initializeApp({ projectId });

export const adminAuth: Auth = getAuth(adminApp);
export const adminDb: Firestore = getFirestore(adminApp, databaseId);
