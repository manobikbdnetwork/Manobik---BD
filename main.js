
import { auth, db } from "./firebase.js";
import { APP_CONFIG } from "./config.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

const main = document.querySelector("main");

const section = document.createElement("section");
section.className = "welcome";
section.innerHTML = `
  <h2>সদস্য অ্যাকাউন্ট</h2>

  <div id="authArea">
    <label>আপনার নাম</label>
    <input id="fullName" type="text" placeholder="সম্পূর্ণ নাম">

    <label>ইমেইল</label>
    <input id="email" type="email" placeholder="আপনার ইমেইল">

    <label>পাসওয়ার্ড</label>
    <input id="password" type="password" placeholder="কমপক্ষে ৬ অক্ষর">

    <button id="registerBtn">নতুন অ্যাকাউন্ট খুলুন</button>
    <button id="loginBtn">লগইন</button>
    <p id="authMessage" aria-live="polite"></p>
  </div>

  <div id="userArea" hidden>
    <h3 id="userName"></h3>
    <p id="userEmail"></p>
    <button id="logoutBtn">লগআউট</button>
  </div>
`;

main.prepend(section);

const $ = id => document.getElementById(id);
const message = $("authMessage");

$("registerBtn").addEventListener("click", async () => {
  const name = $("fullName").value.trim();
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!name || !email || password.length < 6) {
    message.textContent = "নাম, সঠিক ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।";
    return;
  }

  try {
    message.textContent = "অ্যাকাউন্ট তৈরি হচ্ছে...";

    const result = await createUserWithEmailAndPassword(
      auth, email, password
    );

    await updateProfile(result.user, {
      displayName: name
    });

    await setDoc(doc(db, "users", result.user.uid), {
      uid: result.user.uid,
      name,
      email,
      role: "member",
      status: "active",
      createdAt: serverTimestamp()
    });

    message.textContent = "অ্যাকাউন্ট তৈরি হয়েছে। স্বাগতম!";
  } catch (error) {
    message.textContent = "সমস্যা হয়েছে: " + error.message;
  }
});

$("loginBtn").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  try {
    message.textContent = "লগইন হচ্ছে...";
    await signInWithEmailAndPassword(auth, email, password);
    message.textContent = "লগইন সফল হয়েছে।";
  } catch (error) {
    message.textContent = "লগইন হয়নি: " + error.message;
  }
});

$("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, user => {
  $("authArea").hidden = !!user;
  $("userArea").hidden = !user;

  if (user) {
    $("userName").textContent = "স্বাগতম, " + (user.displayName || "সদস্য");
    $("userEmail").textContent = user.email || "";
  }
});

