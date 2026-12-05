
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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
