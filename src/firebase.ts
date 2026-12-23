import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAW-zx7BZUtI9MX1ktx1_bRL7P_kxuTWh8',
  authDomain: 'kocum-benim-lgs.firebaseapp.com',
  projectId: 'kocum-benim-lgs',
  storageBucket: 'kocum-benim-lgs.firebasestorage.app',
  messagingSenderId: '849210162064',
  appId: '1:849210162064:web:5cbaeee29bb3ff26bc1115',
  measurementId: 'G-1ECH4WFXFJ',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = getFirestore(app);
