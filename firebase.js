
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyBitOi8mtUNcM7GuqMA6zZxrueTlOkMbX4",
  authDomain: "manobik-bd.firebaseapp.com",
  projectId: "manobik-bd",
  storageBucket: "manobik-bd.firebasestorage.app",
  messagingSenderId: "672304236936",
  appId: "1:672304236936:web:1e3f554cd2ca9ab585923d",
  measurementId: "G-3S5TVJ59SB"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
