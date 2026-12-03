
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

let currentUser = null;
let currentProfile = null;
let registrationInProgress = false;

const $ = id => document.getElementById(id);

function showMessage(message, isError = true) {
  const element = $("authMessage");
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#b13b31" : "#087747";
}

function showAuthChoice() {
  $("authChoice").hidden = false;
  $("loginForm").hidden = true;
  $("registerForm").hidden = true;
  showMessage("");
}

function showLogin() {
  $("authChoice").hidden = true;
  $("loginForm").hidden = false;
  $("registerForm").hidden = true;
  showMessage("");
}

function showRegister() {
  $("authChoice").hidden = true;
  $("loginForm").hidden = true;
  $("registerForm").hidden = false;
  showMessage("");
}

function hideAllPages() {
  [
    "bloodRegister",
    "bloodSearch",
    "help",
    "organizations",
    "membership",
    "notices",
    "applications",
    "profile",
    "adminSection"
  ].forEach(id => {
    const element = $(id);
    if (element) element.hidden = true;
  });

  $("backToDashboard").hidden = true;
}

function showDashboard() {
  $("authSection").hidden = true;
  $("dashboardSection").hidden = false;

  hideAllPages();

  document.querySelector(".service-section").hidden = false;
  document.querySelector(".dashboard-header").hidden = false;

  $("welcomeUser").textContent =
    `স্বাগতম, ${currentProfile?.name || currentUser?.email || ""}`;

  loadProfile();
}

function showPage(pageId) {
  hideAllPages();

  document.querySelector(".service-section").hidden = true;
  document.querySelector(".dashboard-header").hidden = true;

  const page = $(pageId);

  if (page) {
    page.hidden = false;
    $("backToDashboard").hidden = false;
  }

  if (pageId === "applications") loadApplications();
  if (pageId === "notices") loadNotices();
  if (pageId === "profile") loadProfile();
  if (pageId === "bloodSearch") $("bloodDonorResults").innerHTML = "";
}

function returnDashboard() {
  hideAllPages();

  document.querySelector(".service-section").hidden = false;
  document.querySelector(".dashboard-header").hidden = false;
}

async function loadProfile() {
  if (!currentUser || !currentProfile) return;

  $("profileDetails").innerHTML = `
    <p><strong>নাম:</strong> ${escapeHTML(currentProfile.name || "")}</p>
    <p><strong>ইমেইল:</strong> ${escapeHTML(currentProfile.email || "")}</p>
    <p><strong>অ্যাকাউন্ট:</strong> ${escapeHTML(currentProfile.status || "")}</p>
    <p><strong>ভূমিকা:</strong> ${escapeHTML(currentProfile.role || "")}</p>
  `;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// LOGIN
$("showLoginBtn").addEventListener("click", showLogin);
$("backFromLogin").addEventListener("click", showAuthChoice);

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  try {
    showMessage("লগইন হচ্ছে...", false);

    await signInWithEmailAndPassword(auth, email, password);

  } catch (error) {
    showMessage("লগইন ব্যর্থ: " + error.message);
  }
});

// REGISTRATION
$("showRegisterBtn").addEventListener("click", showRegister);
$("backFromRegister").addEventListener("click", showAuthChoice);

$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();

  const name = $("registerName").value.trim();
  const email = $("registerEmail").value.trim();
  const password = $("registerPassword").value;

  if (!name || !email || password.length < 6) {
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

    currentUser = credential.user;

    const snapshot = await getDoc(
      doc(db, "users", credential.user.uid)
    );

    currentProfile = snapshot.data();

    registrationInProgress = false;

    $("authSection").hidden = true;
    $("dashboardSection").hidden = true;

    alert("রেজিস্ট্রেশন সফল হয়েছে। অ্যাডমিন অনুমোদনের পর আপনি সেবা ব্যবহার করতে পারবেন।");

    await signOut(auth);

  } catch (error) {
    registrationInProgress = false;
    showMessage("রেজিস্ট্রেশন ব্যর্থ: " + error.message);
  }
});

// AUTH STATE
onAuthStateChanged(auth, async user => {
  if (registrationInProgress) return;

  if (!user) {
    currentUser = null;
    currentProfile = null;

    $("authSection").hidden = false;
    $("dashboardSection").hidden = true;

    showAuthChoice();
    return;
  }

  try {
    const snapshot = await getDoc(doc(db, "users", user.uid));

    if (!snapshot.exists()) {
      await signOut(auth);
      showMessage("আপনার প্রোফাইল পাওয়া যায়নি।");
      return;
    }

    const profile = snapshot.data();

    if (profile.status !== "active") {
      await signOut(auth);
      showMessage("আপনার অ্যাকাউন্ট এখনো অনুমোদিত নয়। অ্যাডমিনের অনুমোদনের অপেক্ষা করুন।");
      return;
    }

    currentUser = user;
    currentProfile = profile;

    showDashboard();

  } catch (error) {
    console.error(error);
    showMessage("অ্যাকাউন্ট তথ্য লোড করা যায়নি: " + error.message);
  }
});

// LOGOUT
$("logoutBtn").addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    alert("লগআউট করা যায়নি: " + error.message);
  }
});

// PAGE NAVIGATION
document.querySelectorAll(".service-card").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

$("backToDashboard").addEventListener("click", returnDashboard);

// BLOOD DONOR REGISTRATION
$("bloodDonorForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) return;

  try {
    const donorRef = doc(db, "bloodDonors", currentUser.uid);

    const existing = await getDoc(donorRef);

    await setDoc(donorRef, {
      uid: currentUser.uid,
      name: currentProfile.name,
      email: currentUser.email || "",
      bloodGroup: $("donorBloodGroup").value,
      phone: $("donorPhone").value.trim(),
      district: $("donorDistrict").value.trim(),
      upazila: $("donorUpazila").value.trim(),
      lastDonation: $("donorLastDonation").value,
      status: existing.exists()
        ? existing.data().status
        : "pending",
      updatedAt: serverTimestamp()
    }, { merge: true });

    alert("রক্তদাতা নিবন্ধনের তথ্য জমা হয়েছে।");

    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// BLOOD DONOR SEARCH
$("bloodSearchForm").addEventListener("submit", async event => {
  event.preventDefault();

  const bloodGroup = $("searchBloodGroup").value;
  const district = $("searchDistrict").value.trim();

  const results = $("bloodDonorResults");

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
        (!district ||
          (donor.district || "").toLowerCase() === district.toLowerCase())
      );

    if (!donors.length) {
      results.textContent = "কোনো অনুমোদিত রক্তদাতা পাওয়া যায়নি।";
      return;
    }

    results.innerHTML = donors.map(donor => `
      <div class="content-panel">
        <strong>${escapeHTML(donor.name || "")}</strong>
        <p>রক্তের গ্রুপ: ${escapeHTML(donor.bloodGroup || "")}</p>
        <p>জেলা: ${escapeHTML(donor.district || "")}</p>
        <p>উপজেলা: ${escapeHTML(donor.upazila || "")}</p>
        <p>মোবাইল: ${escapeHTML(donor.phone || "")}</p>
      </div>
    `).join("");

  } catch (error) {
    results.textContent = "রক্তদাতার তথ্য লোড করা যায়নি: " + error.message;
  }
});

// HUMANITARIAN HELP REQUEST
$("helpRequestForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) return;

  try {
    await addDoc(collection(db, "helpRequests"), {
      uid: currentUser.uid,
      name: $("helpName").value.trim(),
      phone: $("helpPhone").value.trim(),
      type: $("helpType").value,
      address: $("helpAddress").value.trim(),
      details: $("helpDetails").value.trim(),
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("মানবিক সহায়তার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ORGANIZATION REQUEST
$("organizationForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) return;

  try {
    await addDoc(collection(db, "organizationRequests"), {
      uid: currentUser.uid,
      organizationName: $("organizationName").value.trim(),
      address: $("organizationAddress").value.trim(),
      description: $("organizationDescription").value.trim(),
      status: "pending",
      fee: 199,
      createdAt: serverTimestamp()
    });

    alert("সংগঠন তৈরির আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// MEMBERSHIP REQUEST
$("membershipForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) return;

  try {
    const organizationId =
      $("membershipOrganizationId").value.trim();

    await addDoc(collection(db, "membershipRequests"), {
      uid: currentUser.uid,
      organizationId,
      name: currentProfile.name,
      email: currentUser.email || "",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("সদস্য হওয়ার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// MY APPLICATIONS
async function loadApplications() {
  if (!currentUser) return;

  const container = $("myApplications");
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

    container.innerHTML = html ||
      "আপনার কোনো আবেদন পাওয়া যায়নি।";

  } catch (error) {
    container.textContent =
      "আবেদন লোড করা যায়নি: " + error.message;
  }
}

// NOTICES
async function loadNotices() {
  const container = $("noticeList");
  container.textContent = "লোড হচ্ছে...";

  try {
    const snapshot = await getDocs(collection(db, "notices"));

    if (snapshot.empty) {
      container.textContent = "এখনো কোনো নোটিশ প্রকাশ করা হয়নি।";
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
    container.textContent =
      "নোটিশ লোড করা যায়নি: " + error.message;
  }
    }
  
