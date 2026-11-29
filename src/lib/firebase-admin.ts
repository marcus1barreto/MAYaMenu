import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const projectId =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  "mayaranas-8ad9f";

const databaseId =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || "mayamenu-bd";

export const adminApp: App = getApps().length
  ? getApp()
  : process.env.FIREBASE_CONFIG || process.env.K_SERVICE
    ? initializeApp()
    : initializeApp({ projectId });

export const adminAuth: Auth = getAuth(adminApp);
export const adminDb: Firestore = getFirestore(adminApp, databaseId);
