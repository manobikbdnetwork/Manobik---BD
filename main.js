
import { auth, db } from "./firebase.js";
import { APP_CONFIG } from "./config.js";
import { renderNavigation } from "./navigation.js";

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

const $ = id => document.getElementById(id);
const main = document.querySelector("main");

if (!main) {
  throw new Error("Main section পাওয়া যায়নি।");
}

// Navigation
const navigation = $("appNavigation");

if (navigation) {
  renderNavigation(navigation, page => {
    const messages = {
      home: "হোম বিভাগ",
      blood: "রক্তদাতা বিভাগ শিগগিরই চালু হবে।",
      help: "মানবিক সহায়তা বিভাগ শিগগিরই চালু হবে।",
      organizations: "সংগঠন বিভাগ শিগগিরই চালু হবে।",
      profile: "আপনার প্রোফাইল"
    };

    alert(messages[page] || "বিভাগটি প্রস্তুত হচ্ছে।");
  });
}

// Account section
const section = document.createElement("section");
section.className = "welcome";

section.innerHTML = `
  <h2>${APP_CONFIG.name} - সদস্য অ্যাকাউন্ট</h2>

  <div id="authArea">
    <label for="fullName">আপনার নাম</label>
    <input id="fullName" type="text" placeholder="সম্পূর্ণ নাম">

    <label for="email">ইমেইল</label>
    <input id="email" type="email" placeholder="আপনার ইমেইল">

    <label for="password">পাসওয়ার্ড</label>
    <input id="password" type="password" placeholder="কমপক্ষে ৬ অক্ষর">

    <button id="registerBtn">নতুন অ্যাকাউন্ট খুলুন</button>
    <button id="loginBtn">লগইন</button>
    <p id="authMessage" aria-live="polite"></p>
  </div>

  <div id="userArea" hidden>
    <h3 id="userName"></h3>
    <p id="userEmail"></p>
    <p id="accountStatus"></p>
    <button id="logoutBtn">লগআউট</button>
  </div>
`;

main.prepend(section);

const message = $("authMessage");

// Registration
$("registerBtn").addEventListener("click", async () => {
  const name = $("fullName").value.trim();
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!name || !email || password.length < 6) {
    message.textContent =
      "নাম, সঠিক ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।";
    return;
  }

  try {
    $("registerBtn").disabled = true;
    message.textContent = "অ্যাকাউন্ট তৈরি হচ্ছে...";

    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await updateProfile(result.user, {
      displayName: name
    });

    await setDoc(doc(db, "users", result.user.uid), {
      uid: result.user.uid,
      name,
      email,
      role: "member",
      status: "pending",
      createdAt: serverTimestamp()
    });

    message.textContent =
      "অ্যাকাউন্ট তৈরি হয়েছে। অনুমোদনের জন্য অপেক্ষা করুন।";

  } catch (error) {
    message.textContent = "সমস্যা হয়েছে: " + error.message;
  } finally {
    $("registerBtn").disabled = false;
  }
});

// Login
$("loginBtn").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    message.textContent = "ইমেইল ও পাসওয়ার্ড দিন।";
    return;
  }

  try {
    message.textContent = "লগইন হচ্ছে...";

    await signInWithEmailAndPassword(auth, email, password);

    message.textContent = "লগইন সফল হয়েছে।";

  } catch (error) {
    message.textContent = "লগইন হয়নি: " + error.message;
  }
});

// Logout
$("logoutBtn").addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    alert("লগআউট করা যায়নি: " + error.message);
  }
});

// Authentication state
onAuthStateChanged(auth, async user => {
  $("authArea").hidden = !!user;
  $("userArea").hidden = !user;

  if (!user) return;

  $("userName").textContent =
    "স্বাগতম, " + (user.displayName || "সদস্য");

  $("userEmail").textContent = user.email || "";
  $("accountStatus").textContent =
    "অ্যাকাউন্টের অবস্থা: অনুমোদনের অপেক্ষায়";
});
    
