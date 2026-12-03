
import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ========================================
// GLOBAL STATE
// ========================================

let currentUser = null;
let currentProfile = null;
let registrationInProgress = false;
let authReady = false;
let authNoticeAfterSignOut = "";

const SUPER_ADMIN_EMAIL = "manobikbd.network@gmail.com";
const SUPER_ADMIN_UID = "PbiLKB6nLrZ2i5Pa5KIent2T9y22";

const $ = id => document.getElementById(id);

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function showMessage(message, isError = true) {
  const element = $("authMessage");
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#b13b31" : "#087747";
}

function bind(id, eventName, callback) {
  const element = $(id);
  if (element) element.addEventListener(eventName, callback);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showAuthChoice() {
  if ($("authChoice")) $("authChoice").hidden = false;
  if ($("loginForm")) $("loginForm").hidden = true;
  if ($("registerForm")) $("registerForm").hidden = true;
  showMessage("");
}

function showLogin() {
  if ($("authChoice")) $("authChoice").hidden = true;
  if ($("loginForm")) $("loginForm").hidden = false;
  if ($("registerForm")) $("registerForm").hidden = true;
  showMessage("");
}

function showRegister() {
  if ($("authChoice")) $("authChoice").hidden = true;
  if ($("loginForm")) $("loginForm").hidden = true;
  if ($("registerForm")) $("registerForm").hidden = false;
  showMessage("");
}

// ========================================
// PAGE NAVIGATION
// ========================================

const pageIds = [
  "bloodRegister",
  "bloodSearch",
  "help",
  "organizations",
  "membership",
  "notices",
  "applications",
  "profile",
  "adminSection"
];

function hideAllPages() {
  pageIds.forEach(id => {
    const element = $(id);
    if (element) element.hidden = true;
  });

  if ($("backToDashboard")) {
    $("backToDashboard").hidden = true;
  }
}

function showDashboard() {
  if ($("authSection")) $("authSection").hidden = true;
  if ($("dashboardSection")) $("dashboardSection").hidden = false;

  hideAllPages();

  const serviceSection = document.querySelector(".service-section");
  const dashboardHeader = document.querySelector(".dashboard-header");

  if (serviceSection) serviceSection.hidden = false;
  if (dashboardHeader) dashboardHeader.hidden = false;

  setText(
    "welcomeUser",
    `স্বাগতম, ${currentProfile?.name || currentUser?.email || ""}`
  );

  loadProfile();
}

function showPage(pageId) {
  hideAllPages();

  const serviceSection = document.querySelector(".service-section");
  const dashboardHeader = document.querySelector(".dashboard-header");

  if (serviceSection) serviceSection.hidden = true;
  if (dashboardHeader) dashboardHeader.hidden = true;

  const actualPageId =
    pageId === "membership" && !$("membership")
      ? "organizations"
      : pageId;

  const page = $(actualPageId);

  if (page) {
    page.hidden = false;

    if ($("backToDashboard")) {
      $("backToDashboard").hidden = false;
    }
  }

  if (pageId === "applications") loadApplications();
  if (pageId === "notices") loadNotices();
  if (pageId === "profile") loadProfile();

  if (pageId === "bloodSearch" && $("bloodDonorResults")) {
    $("bloodDonorResults").innerHTML = "";
  }
}

function returnDashboard() {
  hideAllPages();

  const serviceSection = document.querySelector(".service-section");
  const dashboardHeader = document.querySelector(".dashboard-header");

  if (serviceSection) serviceSection.hidden = false;
  if (dashboardHeader) dashboardHeader.hidden = false;
}

// ========================================
// PROFILE
// ========================================

async function loadProfile() {
  if (!currentUser || !currentProfile) return;

  const container = $("profileDetails");
  if (!container) return;

  container.innerHTML = `
    <p><strong>নাম:</strong>
      ${escapeHTML(currentProfile.name || "")}
    </p>
    <p><strong>ইমেইল:</strong>
      ${escapeHTML(currentProfile.email || currentUser.email || "")}
    </p>
    <p><strong>অ্যাকাউন্ট:</strong>
      ${escapeHTML(currentProfile.status || "")}
    </p>
    <p><strong>ভূমিকা:</strong>
      ${escapeHTML(currentProfile.role || "")}
    </p>
  `;
}

// ========================================
// LOGIN
// ========================================

bind("showLoginBtn", "click", showLogin);
bind("backFromLogin", "click", showAuthChoice);

bind("loginForm", "submit", async event => {
  event.preventDefault();

  const email = $("loginEmail")?.value.trim();
  const password = $("loginPassword")?.value;

  if (!email || !password) {
    showMessage("ইমেইল ও পাসওয়ার্ড দিন।");
    return;
  }

  try {
    showMessage("লগইন হচ্ছে...", false);

    await signInWithEmailAndPassword(auth, email, password);

  } catch (error) {
    console.error("LOGIN ERROR:", error);
    showMessage("লগইন ব্যর্থ: " + error.message);
  }
});

// ========================================
// REGISTRATION
// ========================================

bind("showRegisterBtn", "click", showRegister);
bind("backFromRegister", "click", showAuthChoice);

bind("registerForm", "submit", async event => {
  event.preventDefault();

  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim();
  const password = $("registerPassword")?.value;

  if (!name || !email || !password || password.length < 6) {
    showMessage("সঠিক তথ্য দিন। পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    return;
  }

  try {
    registrationInProgress = true;
    showMessage("অ্যাকাউন্ট তৈরি হচ্ছে...", false);

    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await setDoc(doc(db, "users", credential.user.uid), {
      uid: credential.user.uid,
      name,
      email,
      role: "member",
      status: "pending",
      createdAt: serverTimestamp()
    });

    registrationInProgress = false;

    alert(
      "রেজিস্ট্রেশন সফল হয়েছে। অ্যাডমিন অনুমোদনের পর আপনি সেবা ব্যবহার করতে পারবেন।"
    );

    await signOut(auth);

  } catch (error) {
    registrationInProgress = false;
    console.error("REGISTRATION ERROR:", error);

    showMessage("রেজিস্ট্রেশন ব্যর্থ: " + error.message);

    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (signOutError) {
        console.error(signOutError);
      }
    }
  }
});

// ========================================
// PROFILE READER - SUPER ADMIN
// ========================================

async function readSuperAdminProfile(user) {
  if (
    user.uid !== SUPER_ADMIN_UID ||
    (user.email || "").toLowerCase() !== SUPER_ADMIN_EMAIL
  ) {
    throw new Error("Super Admin পরিচয় মেলেনি।");
  }

  let profile = null;
  let foundBy = "";

  // প্রথমে নির্দিষ্ট Document ID দিয়ে খোঁজা
  const profileRef = doc(db, "MANOBIK-BD", SUPER_ADMIN_UID);
  const snapshot = await getDoc(profileRef);

  console.log("PROJECT ID:", db.app.options.projectId);
  console.log("PROFILE PATH:", profileRef.path);
  console.log("DIRECT DOCUMENT EXISTS:", snapshot.exists());

  if (snapshot.exists()) {
    profile = snapshot.data();
    foundBy = "Document ID";
  } else {
    // Document ID দিয়ে না পেলে Email দিয়ে খোঁজা
    console.log("Trying email-based profile lookup...");

    const profileQuery = query(
      collection(db, "MANOBIK-BD"),
      where("email", "==", SUPER_ADMIN_EMAIL)
    );

    const querySnapshot = await getDocs(profileQuery);

    console.log("EMAIL QUERY RESULT:", querySnapshot.size);

    const matchingDoc = querySnapshot.docs.find(
      item => item.id === SUPER_ADMIN_UID
    );

    if (matchingDoc) {
      profile = matchingDoc.data();
      foundBy = "Email Query";
    }
  }

  if (!profile) {
    throw new Error(
      "Super Admin Profile পাওয়া যায়নি।" +
      " | UID: " + user.uid +
      " | Collection: MANOBIK-BD" +
      " | Project: " + db.app.options.projectId
    );
  }

  console.log("PROFILE FOUND BY:", foundBy);
  console.log("SUPER ADMIN PROFILE:", profile);

  if (
    profile.role !== "superAdmin" ||
    profile.status !== "active" ||
    (profile.email || "").toLowerCase() !== SUPER_ADMIN_EMAIL
  ) {
    throw new Error("Super Admin তথ্য সঠিক নয়।");
  }

  return profile;
}

// ========================================
// AUTH STATE AND ACCOUNT APPROVAL
// ========================================

onAuthStateChanged(auth, async user => {
  if (registrationInProgress) return;

  authReady = true;

  if (!user) {
    currentUser = null;
    currentProfile = null;

    if ($("authSection")) $("authSection").hidden = false;
    if ($("dashboardSection")) $("dashboardSection").hidden = true;

    showAuthChoice();

    if (authNoticeAfterSignOut) {
      const message = authNoticeAfterSignOut;
      authNoticeAfterSignOut = "";
      showMessage(message);
    }

    return;
  }

  try {
    console.log("STEP 1: Auth user found", user.uid);
    console.log("SUPER ADMIN EXPECTED UID:", SUPER_ADMIN_UID);

    const userEmail = (user.email || "").toLowerCase();

    const isSuperAdmin =
      userEmail === SUPER_ADMIN_EMAIL &&
      user.uid === SUPER_ADMIN_UID;

    let profile = null;

    if (isSuperAdmin) {
      console.log("STEP 2: Checking Super Admin profile");

      profile = await readSuperAdminProfile(user);

    } else {
      console.log("STEP 2: Checking member profile");

      const profileRef = doc(db, "users", user.uid);
      const snapshot = await getDoc(profileRef);

      console.log("MEMBER PROFILE EXISTS:", snapshot.exists());

      if (!snapshot.exists()) {
        authNoticeAfterSignOut =
          "আপনার প্রোফাইল পাওয়া যায়নি।";

        await signOut(auth);
        return;
      }

      profile = snapshot.data();

      if (profile.role !== "member") {
        authNoticeAfterSignOut =
          "আপনার অ্যাকাউন্টের ভূমিকা সঠিক নয়।";

        await signOut(auth);
        return;
      }
    }

    console.log("STEP 3: Profile data", profile);

    if (profile.status !== "active") {
      authNoticeAfterSignOut = isSuperAdmin
        ? "Super Admin অ্যাকাউন্ট Active নয়।"
        : "আপনার অ্যাকাউন্ট এখনো অনুমোদিত হয়নি।";

      await signOut(auth);
      return;
    }

    currentUser = user;
    currentProfile = profile;

    console.log("STEP 4: Opening dashboard");

    showDashboard();

  } catch (error) {
    console.error("AUTH PROFILE ERROR:", error);

    currentUser = null;
    currentProfile = null;

    authNoticeAfterSignOut =
      "অ্যাকাউন্ট তথ্য লোড করা যায়নি: " + error.message;

    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (signOutError) {
        console.error("SIGN OUT ERROR:", signOutError);
        showMessage(authNoticeAfterSignOut);
        authNoticeAfterSignOut = "";
      }
    } else {
      showMessage(authNoticeAfterSignOut);
      authNoticeAfterSignOut = "";
    }
  }
});

// ========================================
// LOGOUT
// ========================================

bind("logoutBtn", "click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error(error);
    alert("লগআউট করা যায়নি: " + error.message);
  }
});

// ========================================
// PAGE BUTTONS
// ========================================

document.querySelectorAll(".service-card").forEach(button => {
  button.addEventListener("click", () => {
    const pageId = button.dataset.page;
    if (pageId) showPage(pageId);
  });
});

bind("backToDashboard", "click", returnDashboard);

// ========================================
// BLOOD DONOR REGISTRATION
// ========================================

bind("bloodDonorForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentProfile) {
    alert("প্রথমে লগইন করুন।");
    return;
  }

  try {
    const donorRef = doc(db, "bloodDonors", currentUser.uid);
    const existing = await getDoc(donorRef);

    await setDoc(donorRef, {
      uid: currentUser.uid,
      name: currentProfile.name || "",
      email: currentUser.email || "",
      bloodGroup: $("donorBloodGroup")?.value || "",
      phone: $("donorPhone")?.value.trim() || "",
      district: $("donorDistrict")?.value.trim() || "",
      upazila: $("donorUpazila")?.value.trim() || "",
      lastDonation: $("donorLastDonation")?.value || "",
      status: existing.exists()
        ? existing.data().status
        : "pending",
      updatedAt: serverTimestamp()
    }, { merge: true });

    alert("রক্তদাতা নিবন্ধনের তথ্য জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    console.error(error);
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// BLOOD DONOR SEARCH
// ========================================

bind("bloodSearchForm", "submit", async event => {
  event.preventDefault();

  const bloodGroup = $("searchBloodGroup")?.value || "";
  const district = $("searchDistrict")?.value.trim() || "";
  const results = $("bloodDonorResults");

  if (!results) return;

  results.textContent = "খোঁজা হচ্ছে...";

  try {
    const donorQuery = query(
      collection(db, "bloodDonors"),
      where("status", "==", "approved")
    );

    const snapshot = await getDocs(donorQuery);

    const donors = snapshot.docs
      .map(item => item.data())
      .filter(donor =>
        (!bloodGroup || donor.bloodGroup === bloodGroup) &&
        (
          !district ||
          (donor.district || "").toLowerCase() === district.toLowerCase()
        )
      );

    if (!donors.length) {
      results.textContent = "কোনো অনুমোদিত রক্তদাতা পাওয়া যায়নি।";
      return;
    }

    results.innerHTML = donors.map(donor => `
      <div class="content-panel">
        <strong>${escapeHTML(donor.name)}</strong>
        <p>রক্তের গ্রুপ: ${escapeHTML(donor.bloodGroup)}</p>
        <p>জেলা: ${escapeHTML(donor.district)}</p>
        <p>উপজেলা: ${escapeHTML(donor.upazila)}</p>
        <p>মোবাইল: ${escapeHTML(donor.phone)}</p>
      </div>
    `).join("");

  } catch (error) {
    console.error(error);
    results.textContent =
      "রক্তদাতার তথ্য লোড করা যায়নি: " + error.message;
  }
});

// ========================================
// HUMANITARIAN HELP REQUEST
// ========================================

bind("helpRequestForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser) {
    alert("প্রথমে লগইন করুন।");
    return;
  }

  try {
    await addDoc(collection(db, "helpRequests"), {
      uid: currentUser.uid,
      name: $("helpName")?.value.trim() || "",
      phone: $("helpPhone")?.value.trim() || "",
      type: $("helpType")?.value || "",
      address: $("helpAddress")?.value.trim() || "",
      details: $("helpDetails")?.value.trim() || "",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("মানবিক সহায়তার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    console.error(error);
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// ORGANIZATION REQUEST
// ========================================

bind("organizationForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser) {
    alert("প্রথমে লগইন করুন।");
    return;
  }

  try {
    await addDoc(collection(db, "organizationRequests"), {
      uid: currentUser.uid,
      organizationName: $("organizationName")?.value.trim() || "",
      address: $("organizationAddress")?.value.trim() || "",
      description: $("organizationDescription")?.value.trim() || "",
      status: "pending",
      fee: 199,
      createdAt: serverTimestamp()
    });

    alert("সংগঠন তৈরির আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    console.error(error);
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// MEMBERSHIP REQUEST
// ========================================

bind("membershipForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentProfile) {
    alert("প্রথমে লগইন করুন।");
    return;
  }

  try {
    const organizationId =
      $("membershipOrganizationId")?.value.trim() || "";

    if (!organizationId) {
      alert("সংগঠনের আইডি দিন।");
      return;
    }

    await addDoc(collection(db, "membershipRequests"), {
      uid: currentUser.uid,
      organizationId,
      name: currentProfile.name || "",
      email: currentUser.email || "",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("সদস্য হওয়ার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    console.error(error);
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// MY APPLICATIONS
// ========================================

async function loadApplications() {
  if (!currentUser) return;

  const container = $("myApplications");
  if (!container) return;

  container.textContent = "লোড হচ্ছে...";

  try {
    const collections = [
      ["bloodDonors", "রক্তদাতা নিবন্ধন"],
      ["helpRequests", "মানবিক সহায়তা"],
      ["organizationRequests", "সংগঠন তৈরি"],
      ["membershipRequests", "সদস্য আবেদন"]
    ];

    let html = "";

    for (const [collectionName, title] of collections) {
      const q = query(
        collection(db, collectionName),
        where("uid", "==", currentUser.uid)
      );

      const snapshot = await getDocs(q);

      snapshot.forEach(item => {
        const data = item.data();

        html += `
          <div class="content-panel">
            <strong>${title}</strong>
            <p>অবস্থা: ${escapeHTML(data.status || "pending")}</p>
          </div>
        `;
      });
    }

    container.innerHTML =
      html || "আপনার কোনো আবেদন পাওয়া যায়নি।";

  } catch (error) {
    console.error(error);
    container.textContent =
      "আবেদন লোড করা যায়নি: " + error.message;
  }
}

// ========================================
// NOTICES
// ========================================

async function loadNotices() {
  const container = $("noticeList");
  if (!container) return;

  container.textContent = "লোড হচ্ছে...";

  try {
    const snapshot = await getDocs(collection(db, "notices"));

    if (snapshot.empty) {
      container.textContent =
        "এখনো কোনো নোটিশ প্রকাশ করা হয়নি।";
      return;
    }

    container.innerHTML = snapshot.docs.map(item => {
      const data = item.data();

      return `
        <div class="content-panel">
          <h3>${escapeHTML(data.title || "নোটিশ")}</h3>
          <p>${escapeHTML(data.message || "")}</p>
        </div>
      `;
    }).join("");

  } catch (error) {
    console.error(error);
    container.textContent =
      "নোটিশ লোড করা যায়নি: " + error.message;
  }
}
