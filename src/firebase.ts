import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDHXh5COnV0JzHtigkimcKc0AfzfaduFt8",
  authDomain: "memo-board-d5503.firebaseapp.com",
  projectId: "memo-board-d5503",
  storageBucket: "memo-board-d5503.firebasestorage.app",
  messagingSenderId: "757852862451",
  appId: "1:757852862451:web:e262617df8b4f145150486",
  measurementId: "G-ZCG6SKHEFX",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
