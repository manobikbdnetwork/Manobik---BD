

import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  addDoc,
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";


// ========================================
// CONFIG
// ========================================

const SUPER_ADMIN_EMAIL = "manobikbd.network@gmail.com";

let currentUser = null;
let currentProfile = null;
let isSuperAdmin = false;
let registrationInProgress = false;

const $ = id => document.getElementById(id);

function bind(id, event, callback) {
  $(id)?.addEventListener(event, callback);
}

function setText(id, value) {
  if ($(id)) $(id).textContent = value ?? "";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#039;"
  })[c]);
}

function bn(value) {
  return Number(value || 0).toLocaleString("bn-BD");
}

function statusText(status) {
  return ({
    pending: "অপেক্ষমাণ",
    approved: "অনুমোদিত",
    rejected: "বাতিল",
    active: "সক্রিয়",
    inactive: "নিষ্ক্রিয়"
  })[status] || status || "অজানা";
}

function statusClass(status) {
  if (["approved", "active"].includes(status)) return "status-approved";
  if (["rejected", "inactive"].includes(status)) return "status-rejected";
  return "status-pending";
}

function authMessage(text, error = true) {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = text;
  el.style.color = error ? "#b42318" : "#087747";
}

// ========================================
// IMAGE COMPRESSION
// ========================================

async function imageToDataURL(file) {
  if (!file) return "";

  if (!file.type.startsWith("image/")) {
    throw new Error("শুধু ছবির ফাইল নির্বাচন করুন।");
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error("ছবির সাইজ ১০ MB-এর কম হতে হবে।");
  }

  const image = new Image();
  const source = URL.createObjectURL(file);

  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = source;
    });

    const scale = Math.min(
      1,
      600 / Math.max(image.width, image.height)
    );

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    canvas.getContext("2d").drawImage(
      image, 0, 0, canvas.width, canvas.height
    );

    let quality = 0.65;
    let result = canvas.toDataURL("image/jpeg", quality);

    while (result.length > 240000 && quality > 0.30) {
      quality -= 0.07;
      result = canvas.toDataURL("image/jpeg", quality);
    }

    if (result.length > 280000) {
      throw new Error("ছবিটি আরও ছোট করে নির্বাচন করুন।");
    }

    return result;
  } finally {
    URL.revokeObjectURL(source);
  }
}

// ========================================
// AUTH SCREEN
// ========================================

function showAuthChoice() {
  $("authChoice") && ($("authChoice").hidden = false);
  $("loginForm") && ($("loginForm").hidden = true);
  $("registerForm") && ($("registerForm").hidden = true);
  authMessage("");
}

function showLogin() {
  $("authChoice") && ($("authChoice").hidden = true);
  $("loginForm") && ($("loginForm").hidden = false);
  $("registerForm") && ($("registerForm").hidden = true);
  authMessage("");
}

function showRegister() {
  $("authChoice") && ($("authChoice").hidden = true);
  $("loginForm") && ($("loginForm").hidden = true);
  $("registerForm") && ($("registerForm").hidden = false);
  authMessage("");
}

bind("showLoginBtn", "click", showLogin);
bind("showRegisterBtn", "click", showRegister);
bind("backFromLogin", "click", showAuthChoice);
bind("backFromRegister", "click", showAuthChoice);

// ========================================
// NAVIGATION
// ========================================

const pageIds = [
  "bloodRegister", "bloodSearch", "help",
  "organizations", "membership", "notices",
  "applications", "profile", "posts", "donorIdCard"
];

function hideAllPages() {
  pageIds.forEach(id => {
    if ($(id)) $(id).hidden = true;
  });

  if ($("adminSection")) $("adminSection").hidden = true;
  if ($("backToDashboard")) $("backToDashboard").hidden = true;
}

function showDashboard() {
  ensureSocialFeaturesUI();

  if ($("authSection")) $("authSection").hidden = true;
  if ($("dashboardSection")) $("dashboardSection").hidden = false;

  hideAllPages();

  if ($("memberServiceSection")) {
    $("memberServiceSection").hidden = isSuperAdmin;
  }

  if ($("adminSection")) {
    $("adminSection").hidden = !isSuperAdmin;
  }

  setText(
    "welcomeUser",
    isSuperAdmin
      ? "স্বাগতম, Super Admin"
      : `স্বাগতম, ${currentProfile?.name || currentUser?.email || ""}`
  );

  loadProfile();

  if (isSuperAdmin) loadAdminDashboard();
}


function showPage(id) {
  if (isSuperAdmin) return;

  hideAllPages();

  const page = $(id);

  if (page) {
    page.hidden = false;

    if ($("backToDashboard")) {
      $("backToDashboard").hidden = false;
    }

    // ফাংশনটি খুললে সরাসরি তার শুরুতে নিয়ে যাবে
    requestAnimationFrame(() => {
      page.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }

  if (id === "applications") loadApplications();
  if (id === "notices") loadNotices();
  if (id === "profile") loadProfile();
  if (id === "posts") loadPosts();
  if (id === "donorIdCard") loadMyDonorIdCard();
}

function returnDashboard() {
  hideAllPages();

  if (isSuperAdmin) {
    if ($("adminSection")) $("adminSection").hidden = false;
  } else {
    if ($("memberServiceSection")) $("memberServiceSection").hidden = false;
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

document.querySelectorAll(".service-card").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.page) showPage(button.dataset.page);
  });
});

bind("backToDashboard", "click", returnDashboard);


// ========================================
// SUPER ADMIN IDENTITY
// ========================================

 
async function readSuperAdminProfile(user) {
  const authEmail = (user?.email || "").trim().toLowerCase();

  if (!user || authEmail !== SUPER_ADMIN_EMAIL) {
    throw new Error("এই অ্যাকাউন্টটি Super Admin হিসেবে অনুমোদিত নয়।");
  }

  // Super Admin-এর নিজস্ব UID দিয়ে নির্দিষ্ট Document পড়বে
  const profileRef = doc(db, "MANOBIK-BD", user.uid);

  // Server থেকে সরাসরি Document যাচাই
  const snap = await getDocFromServer(profileRef);

  if (!snap.exists()) {
    throw new Error(
      "Super Admin তথ্য পাওয়া যায়নি। " +
      "Firestore Document ID এবং Authentication UID মিলিয়ে দেখুন।"
    );
  }

  const profile = snap.data() || {};

  const profileEmail = String(profile.email || "")
    .trim()
    .toLowerCase();

  const role = String(profile.role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

  const status = String(profile.status || "")
    .trim()
    .toLowerCase();

  const validRoles = ["superadmin", "admin"];
  const validStatuses = ["active", "approved"];

  if (profileEmail !== SUPER_ADMIN_EMAIL) {
    throw new Error(
      "MANOBIK-BD Document-এর ইমেইল Super Admin ইমেইলের সঙ্গে মিলছে না।"
    );
  }

  if (!validRoles.includes(role)) {
    throw new Error(
      "Super Admin-এর role সঠিক নয়। role হবে superAdmin অথবা admin।"
    );
  }

  if (!validStatuses.includes(status)) {
    throw new Error(
      "Super Admin-এর status সক্রিয় নয়। status হবে active অথবা approved।"
    );
  }

  return {
    ...profile,
    uid: user.uid,
    email: user.email,
    role: "superAdmin",
    status: "active"
  };
}


// ========================================
// MEMBER REGISTRATION
// ========================================

bind("registerForm", "submit", async event => {
  event.preventDefault();

  const name = $("registerName")?.value.trim() || "";
  const phone = $("registerPhone")?.value.trim() || "";
  const email = $("registerEmail")?.value.trim().toLowerCase() || "";
  const password = $("registerPassword")?.value || "";

  if (!name || !phone || !email || password.length < 6) {
    authMessage("প্রয়োজনীয় সব তথ্য দিন। পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে।");
    return;
  }

  try {
    registrationInProgress = true;
    authMessage("নিবন্ধন হচ্ছে...", false);

    const photo = await imageToDataURL($("registerPhoto")?.files?.[0]);

    const credential = await createUserWithEmailAndPassword(
      auth, email, password
    );

    const uid = credential.user.uid;

    await setDoc(doc(db, "users", uid), {
      uid,
      name,
      phone,
      email,
      gender: $("registerGender")?.value || "",
      birthDate: $("registerBirthDate")?.value || "",
      district: $("registerDistrict")?.value.trim() || "",
      upazila: $("registerUpazila")?.value.trim() || "",
      address: $("registerAddress")?.value.trim() || "",
      photoData: photo,
      role: "member",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("নিবন্ধন সফল হয়েছে। অ্যাডমিন অনুমোদনের পর লগইন করতে পারবেন।");
    await signOut(auth);

  } catch (error) {
    console.error("Registration:", error);
    authMessage("নিবন্ধন ব্যর্থ: " + error.message);

    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (e) {
        console.error(e);
      }
    }
  } finally {
    registrationInProgress = false;
  }
});

// ========================================
// LOGIN
// ========================================

bind("loginForm", "submit", async event => {
  event.preventDefault();

  const email = $("loginEmail")?.value.trim() || "";
  const password = $("loginPassword")?.value || "";

  if (!email || !password) {
    authMessage("ইমেইল ও পাসওয়ার্ড দিন।");
    return;
  }

  try {
    authMessage("লগইন হচ্ছে...", false);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    console.error(error);
    authMessage("লগইন ব্যর্থ: " + error.message);
  }
});

// ========================================
// AUTH STATE
// ========================================

onAuthStateChanged(auth, async user => {
  if (new URLSearchParams(location.search).has("donorVerify")) {
    await loadPublicDonorVerification();
    return;
  }
  if (registrationInProgress) return;

  if (!user) {
    currentUser = null;
    currentProfile = null;
    isSuperAdmin = false;

    if ($("authSection")) $("authSection").hidden = false;
    if ($("dashboardSection")) $("dashboardSection").hidden = true;

    showAuthChoice();
    return;
  }

  try {
    isSuperAdmin =
      (user.email || "").toLowerCase() === SUPER_ADMIN_EMAIL;

    let profile;

    if (isSuperAdmin) {
      profile = await readSuperAdminProfile(user);
    } else {
      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists()) {
        throw new Error("আপনার সদস্য প্রোফাইল পাওয়া যায়নি।");
      }

      profile = snap.data();

      if (profile.role !== "member") {
        throw new Error("অ্যাকাউন্টের ভূমিকা সঠিক নয়।");
      }

      if (profile.status !== "active") {
        throw new Error("অ্যাডমিন এখনো আপনার অ্যাকাউন্ট অনুমোদন করেননি।");
      }
    }

    currentUser = user;
    currentProfile = profile;
    showDashboard();

  } catch (error) {
    console.error("AUTH ERROR:", error);

    currentUser = null;
    currentProfile = null;
    isSuperAdmin = false;

    if ($("dashboardSection")) $("dashboardSection").hidden = true;
    if ($("authSection")) $("authSection").hidden = false;

    await signOut(auth);
    showAuthChoice();
    authMessage("অ্যাকাউন্ট তথ্য লোড করা যায়নি: " + error.message);
  }
});

bind("logoutBtn", "click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    alert("লগআউট করা যায়নি: " + error.message);
  }
});

// ========================================
// PROFILE
// ========================================

function loadProfile() {
  if (!currentUser || !currentProfile) return;

  const p = currentProfile;
  const box = $("profileDetails");
  if (!box) return;

  box.innerHTML = `
    ${p.photoData ? `<img class="profile-photo" src="${p.photoData}" alt="প্রোফাইল ছবি">` : ""}
    <p><b>নাম:</b> ${escapeHTML(p.name || "Super Admin")}</p>
    <p><b>মোবাইল:</b> ${escapeHTML(p.phone || "—")}</p>
    <p><b>ইমেইল:</b> ${escapeHTML(p.email || currentUser.email)}</p>
    <p><b>জেলা:</b> ${escapeHTML(p.district || "—")}</p>
    <p><b>উপজেলা:</b> ${escapeHTML(p.upazila || "—")}</p>

    <p><b>ঠিকানা:</b> ${escapeHTML(p.address || "—")}</p>
    <p><b>অবস্থা:</b> ${escapeHTML(statusText(p.status))}</p>
  `;
}

// ========================================
// BLOOD DONOR REGISTRATION
// ========================================

bind("bloodDonorForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || isSuperAdmin) {
    alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");
    return;
  }

  try {
    const photo = await imageToDataURL($("donorPhoto")?.files?.[0]);

    if (!photo) {
      alert("আপনার ছবি নির্বাচন করুন।");
      return;
    }

    await setDoc(doc(db, "bloodDonors", currentUser.uid), {
      uid: currentUser.uid,
      name: $("donorName")?.value.trim() || currentProfile.name || "",
      email: currentUser.email || "",
      phone: $("donorPhone")?.value.trim() || "",
      bloodGroup: $("donorBloodGroup")?.value || "",
      district: $("donorDistrict")?.value.trim() || "",
      upazila: $("donorUpazila")?.value.trim() || "",
      address: $("donorAddress")?.value.trim() || "",
      lastDonation: $("donorLastDonation")?.value || "",
      photoData: photo,
      consent: $("donorConsent")?.checked === true,
      status: "pending",
      updatedAt: serverTimestamp()
    });

    alert("রক্তদাতা নিবন্ধনের আবেদন জমা হয়েছে।");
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

  const box = $("bloodDonorResults");
  if (!box) return;

  box.textContent = "রক্তদাতা খোঁজা হচ্ছে...";

  try {
    const snap = await getDocs(query(
      collection(db, "bloodDonors"),
      where("status", "==", "approved")
    ));

    const group = $("searchBloodGroup")?.value || "";
    const district = ($("searchDistrict")?.value || "").trim().toLowerCase();
    const upazila = ($("searchUpazila")?.value || "").trim().toLowerCase();

    const donors = snap.docs.map(d => d.data()).filter(d =>
      (!group || d.bloodGroup === group) &&
      (!district || (d.district || "").toLowerCase().includes(district)) &&
      (!upazila || (d.upazila || "").toLowerCase().includes(upazila))
    );

    if (!donors.length) {
      box.textContent = "কোনো অনুমোদিত রক্তদাতা পাওয়া যায়নি।";
      return;
    }

    box.innerHTML = donors.map(d => `
      <article class="content-panel donor-card">
        ${d.photoData ? `<img class="donor-photo" src="${d.photoData}" alt="রক্তদাতার ছবি">` : ""}
        <h3>${escapeHTML(d.name)}</h3>
        <p><b>রক্তের গ্রুপ:</b> ${escapeHTML(d.bloodGroup)}</p>
        <p><b>জেলা:</b> ${escapeHTML(d.district)}</p>
        <p><b>উপজেলা:</b> ${escapeHTML(d.upazila)}</p>
        <p><b>মোবাইল:</b> ${escapeHTML(d.phone)}</p>
      </article>
    `).join("");

  } catch (error) {
    console.error(error);
    box.textContent = "রক্তদাতার তথ্য লোড করা যায়নি: " + error.message;
  }
});

// ========================================
// HELP REQUEST
// ========================================

bind("helpRequestForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || isSuperAdmin) {
    alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");
    return;
  }

  try {
    const photo = await imageToDataURL($("helpPhoto")?.files?.[0]);

    await addDoc(collection(db, "helpRequests"), {
      uid: currentUser.uid,
      name: $("helpName")?.value.trim() || "",
      phone: $("helpPhone")?.value.trim() || "",
      email: $("helpEmail")?.value.trim() || currentUser.email || "",
      type: $("helpType")?.value || "",
      district: $("helpDistrict")?.value.trim() || "",
      upazila: $("helpUpazila")?.value.trim() || "",
      address: $("helpAddress")?.value.trim() || "",
      photoData: photo,
      details: $("helpDetails")?.value.trim() || "",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("মানবিক সহায়তার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// ORGANIZATION REQUEST
// ========================================

bind("organizationForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || isSuperAdmin) {
    alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");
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
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// MEMBERSHIP REQUEST
// ========================================

bind("membershipForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentProfile || isSuperAdmin) {
    alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");
    return;
  }

  try {
    await addDoc(collection(db, "membershipRequests"), {
      uid: currentUser.uid,
      organizationId: $("membershipOrganizationId")?.value.trim() || "",
      name: currentProfile.name || "",
      email: currentUser.email || "",
      phone: currentProfile.phone || "",
      address: currentProfile.address || "",
      status: "pending",
      createdAt: serverTimestamp()
    });

    alert("সদস্য হওয়ার আবেদন জমা হয়েছে।");
    event.target.reset();

  } catch (error) {
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// MY APPLICATIONS
// ========================================

async function loadApplications() {
  if (!currentUser || isSuperAdmin) return;

  const box = $("myApplications");
  if (!box) return;

  box.textContent = "আবেদন লোড হচ্ছে...";

  try {
    const sources = [
      ["bloodDonors", "রক্তদাতা নিবন্ধন"],
      ["helpRequests", "মানবিক সহায়তা"],
      ["organizationRequests", "সংগঠন তৈরি"],
      ["membershipRequests", "সংগঠনের সদস্য আবেদন"]
    ];

    let html = "";

    for (const [name, title] of sources) {
      const snap = await getDocs(query(
        collection(db, name),
        where("uid", "==", currentUser.uid)
      ));

      snap.forEach(item => {
        const d = item.data();

        html += `
          <article class="content-panel application-card">
            <h3>${title}</h3>
            <p>অবস্থা:
              <strong class="${statusClass(d.status)}">
                ${escapeHTML(statusText(d.status))}
              </strong>
            </p>
            ${d.bloodGroup ? `<p>রক্তের গ্রুপ: ${escapeHTML(d.bloodGroup)}</p>` : ""}
          </article>
        `;
      });
    }

    box.innerHTML = html || "আপনার কোনো আবেদন পাওয়া যায়নি।";

  } catch (error) {
    box.textContent = "আবেদন লোড করা যায়নি: " + error.message;
  }
}

// ========================================
// NOTICES
// ========================================

async function loadNotices() {
  const box = $("noticeList");
  if (!box) return;

  box.textContent = "নোটিশ লোড হচ্ছে...";

  try {
    const snap = await getDocs(collection(db, "notices"));

    if (snap.empty) {
      box.textContent = "এখনো কোনো নোটিশ প্রকাশ করা হয়নি।";
      return;
    }

    box.innerHTML = snap.docs.map(item => {
      const d = item.data();

      return `
        <article class="content-panel notice-card">
          <h3>${escapeHTML(d.title || "নোটিশ")}</h3>
          <p>${escapeHTML(d.message || "")}</p>
        </article>
      `;
    }).join("");

  } catch (error) {
    box.textContent = "নোটিশ লোড করা যায়নি: " + error.message;
  }
}


// ========================================
// ADMIN DASHBOARD
// ========================================

async function adminGet(collectionName) {
  if (!isSuperAdmin) throw new Error("অনুমতি নেই।");
  return await getDocs(collection(db, collectionName));
}

async function loadAdminDashboard() {
  if (!isSuperAdmin) return;

  const overview = $("adminOverviewDetails");
  if (overview) overview.textContent = "তথ্য লোড হচ্ছে...";

  const results = await Promise.all([
    "users",
    "bloodDonors",
    "helpRequests",
    "organizationRequests",
    "membershipRequests"
  ].map(async name => {
    try {
      return { name, snapshot: await adminGet(name), error: null };
    } catch (error) {
      console.error(`ADMIN READ ERROR [${name}]:`, error);
      return { name, snapshot: null, error };
    }
  }));

  const byName = Object.fromEntries(
    results.map(result => [result.name, result])
  );

  const members = byName.users.snapshot;
  const donors = byName.bloodDonors.snapshot;
  const helps = byName.helpRequests.snapshot;
  const orgs = byName.organizationRequests.snapshot;
  const memberships = byName.membershipRequests.snapshot;

  const memberDocs = members?.docs || [];
  const donorDocs = donors?.docs || [];
  const helpDocs = helps?.docs || [];
  const orgDocs = orgs?.docs || [];
  const membershipDocs = memberships?.docs || [];

  const memberData = memberDocs.map(d => d.data());
  const donorData = donorDocs.map(d => d.data());
  const helpData = helpDocs.map(d => d.data());

  const activeMembers = memberData.filter(d =>
    d.role === "member" && d.status === "active"
  );

  const pendingMembers = memberData.filter(d =>
    d.role === "member" && d.status === "pending"
  );

  const pendingDonors = donorData.filter(d => d.status === "pending");
  const approvedDonors = donorData.filter(d => d.status === "approved");
  const pendingHelps = helpData.filter(d => d.status === "pending");

  const pendingOrgs = orgDocs.filter(
    d => d.data().status === "pending"
  );

  const pendingMemberships = membershipDocs.filter(
    d => d.data().status === "pending"
  );

  const totalPending =
    pendingMembers.length +
    pendingDonors.length +
    pendingHelps.length +
    pendingOrgs.length +
    pendingMemberships.length;

  setText("adminTotalMembers", bn(activeMembers.length));
  setText("adminTotalDonors", bn(donorData.length));
  setText("adminPendingApplications", bn(totalPending));
  setText("adminTotalHelp", bn(helpData.length));
  setText("adminTotalOrganizations", bn(orgDocs.length));
  setText("adminApprovedDonors", bn(approvedDonors.length));

  if (overview) {
    const failedReads = results.filter(result => result.error);

    const errorDetails = failedReads.length
      ? `<div class="content-panel" style="border:1px solid #d97706;margin-top:12px">
          <h3>কিছু তথ্য লোড করা যায়নি</h3>
          ${failedReads.map(result => `
            <p><b>${escapeHTML(result.name)}:</b> ${escapeHTML(result.error?.message || "অজানা সমস্যা")}</p>
          `).join("")}
          <p>Firestore Rules-এ Super Admin-এর read অনুমতি পরীক্ষা করতে হবে।</p>
        </div>`
      : "";

    overview.innerHTML = `
      <div class="content-panel">
        <h3>অ্যাডমিন ড্যাশবোর্ড</h3>
        <p>সক্রিয় সদস্য: <b>${bn(activeMembers.length)}</b></p>
        <p>অপেক্ষমাণ সদস্য: <b>${members ? bn(pendingMembers.length) : "লোড হয়নি"}</b></p>
        <p>মোট রক্তদাতা: <b>${donors ? bn(donorData.length) : "লোড হয়নি"}</b></p>
        <p>অনুমোদিত রক্তদাতা: <b>${donors ? bn(approvedDonors.length) : "লোড হয়নি"}</b></p>
        <p>অপেক্ষমাণ আবেদন: <b>${bn(totalPending)}</b></p>
        <p>মানবিক সহায়তার আবেদন: <b>${helps ? bn(helpData.length) : "লোড হয়নি"}</b></p>
        <p>সংগঠন তৈরির আবেদন: <b>${orgs ? bn(orgDocs.length) : "লোড হয়নি"}</p>
        <p>সংগঠনের সদস্য আবেদন: <b>${memberships ? bn(membershipDocs.length) : "লোড হয়নি"}</p>
      </div>
      ${errorDetails}
    `;
  }

  if (members) {
    renderAdminList("adminMemberList", memberDocs, "users", d => `
      <h3>${escapeHTML(d.name || "নাম নেই")}</h3>
      <p>মোবাইল: ${escapeHTML(d.phone || "—")}</p>
      <p>ইমেইল: ${escapeHTML(d.email || "—")}</p>
      <p>জেলা: ${escapeHTML(d.district || "—")}</p>
      <p>উপজেলা: ${escapeHTML(d.upazila || "—")}</p>
      <p>ঠিকানা: ${escapeHTML(d.address || "—")}</p>
      <p>অবস্থা: <b class="${statusClass(d.status)}">${escapeHTML(statusText(d.status))}</b></p>
    `, d => d.role === "member");
  } else {
    setText("adminMemberList", "সদস্যের তথ্য পড়া যায়নি। Firestore Rules পরীক্ষা করুন।");
  }

  if (donors) {
    renderAdminList("adminDonorList", donorDocs, "bloodDonors", d => `

      ${d.photoData ? `<img class="donor-photo" src="${escapeHTML(d.photoData)}" alt="রক্তদাতার ছবি">` : ""}
      <h3>${escapeHTML(d.name || "নাম নেই")}</h3>
      <p>রক্তের গ্রুপ: <b>${escapeHTML(d.bloodGroup || "—")}</b></p>
      ${d.donorNumber ? `<p>রক্তদাতা আইডি: <b>${escapeHTML(d.donorNumber)}</b></p>` : ""}
      <p>মোবাইল: ${escapeHTML(d.phone || "—")}</p>
      <p>জেলা: ${escapeHTML(d.district || "—")}</p>
      <p>উপজেলা: ${escapeHTML(d.upazila || "—")}</p>
      <p>ঠিকানা: ${escapeHTML(d.address || "—")}</p>
      <p>অবস্থা: <b class="${statusClass(d.status)}">${escapeHTML(statusText(d.status))}</b></p>
    `);
  } else {
    setText("adminDonorList", "রক্তদাতার তথ্য পড়া যায়নি।");
  }

  if (helps) {
    renderAdminList("adminHelpList", helpDocs, "helpRequests", d => `
      <h3>${escapeHTML(d.name || "নাম নেই")}</h3>
      <p>সহায়তার ধরন: ${escapeHTML(d.type || "—")}</p>
      <p>মোবাইল: ${escapeHTML(d.phone || "—")}</p>
      <p>ইমেইল: ${escapeHTML(d.email || "—")}</p>
      <p>জেলা: ${escapeHTML(d.district || "—")}</p>
      <p>উপজেলা: ${escapeHTML(d.upazila || "—")}</p>
      <p>ঠিকানা: ${escapeHTML(d.address || "—")}</p>
      <p>বিস্তারিত: ${escapeHTML(d.details || "—")}</p>
      ${d.photoData ? `<img class="donor-photo" src="${escapeHTML(d.photoData)}" alt="আবেদনের ছবি">` : ""}
      <p>অবস্থা: <b class="${statusClass(d.status)}">${escapeHTML(statusText(d.status))}</b></p>
    `);
  } else {
    setText("adminHelpList", "সহায়তার আবেদন পড়া যায়নি।");
  }

  if (orgs) {
    renderAdminList("adminOrganizationList", orgDocs, "organizationRequests", d => `
      <h3>${escapeHTML(d.organizationName || "সংগঠনের নাম নেই")}</h3>
      <p>ঠিকানা: ${escapeHTML(d.address || "—")}</p>
      <p>বিবরণ: ${escapeHTML(d.description || "—")}</p>
      <p>ফি: ${bn(d.fee || 199)} টাকা</p>
      <p>আবেদনকারীর UID: ${escapeHTML(d.uid || "—")}</p>
      <p>অবস্থা: <b class="${statusClass(d.status)}">${escapeHTML(statusText(d.status))}</b></p>
    `);
  } else {
    setText("adminOrganizationList", "সংগঠনের আবেদন পড়া যায়নি।");
  }

  if (memberships) {
    renderAdminList("adminMembershipList", membershipDocs, "membershipRequests", d => `
      <h3>${escapeHTML(d.name || "নাম নেই")}</h3>
      <p>সংগঠন ID: ${escapeHTML(d.organizationId || "—")}</p>
      <p>মোবাইল: ${escapeHTML(d.phone || "—")}</p>
      <p>ইমেইল: ${escapeHTML(d.email || "—")}</p>
      <p>ঠিকানা: ${escapeHTML(d.address || "—")}</p>
      <p>আবেদনকারীর UID: ${escapeHTML(d.uid || "—")}</p>
      <p>অবস্থা: <b class="${statusClass(d.status)}">${escapeHTML(statusText(d.status))}</b></p>
    `);
  } else {
    setText("adminMembershipList", "সংগঠনের সদস্য আবেদন পড়া যায়নি।");
  }

  await loadAdminNotices();
}

// ========================================
// ADMIN LIST RENDER
// ========================================

function renderAdminList(boxId, documents, collectionName, content, filterFn = () => true) {
  const box = $(boxId);
  if (!box) return;

  const items = documents.filter(item => filterFn(item.data()));

  if (!items.length) {
    box.textContent = "কোনো তথ্য পাওয়া যায়নি।";
    return;
  }

  box.innerHTML = items.map(item => {
    const d = item.data();
    const canManage = ["pending", "active", "approved"].includes(d.status);

    return `
      <article class="content-panel admin-record">
        ${content(d)}
        <div class="admin-actions">
          ${
            canManage
              ? `
                <button type="button"
                  data-admin-action="approve"
                  data-collection="${escapeHTML(collectionName)}"
                  data-id="${escapeHTML(item.id)}">
                  অনুমোদন
                </button>
                <button type="button"
                  data-admin-action="reject"
                  data-collection="${escapeHTML(collectionName)}"
                  data-id="${escapeHTML(item.id)}">
                  বাতিল
                </button>
              `
              : ""
          }
        </div>
      </article>
    `;
  }).join("");
}

// ========================================
// ADMIN APPROVE / REJECT
// ========================================

bind("adminSection", "click", async event => {
  const button = event.target.closest("[data-admin-action]");
  if (!button || !isSuperAdmin) return;

  const action = button.dataset.adminAction;
  const collectionName = button.dataset.collection;
  const id = button.dataset.id;

  if (!["approve", "reject"].includes(action)) return;

  const newStatus = action === "approve" ? "approved" : "rejected";

  if (!confirm(
    action === "approve"
      ? "আপনি কি আবেদনটি অনুমোদন করতে চান?"
      : "আপনি কি আবেদনটি বাতিল করতে চান?"
  )) return;

  button.disabled = true;

  try {
    const ref = doc(db, collectionName, id);

    if (collectionName === "users") {
      await updateDoc(ref, {
        status: action === "approve" ? "active" : "rejected",
        updatedAt: serverTimestamp()
      });
    } else if (collectionName === "bloodDonors" && action === "approve") {
      await approveBloodDonorAndAssignNumber(ref, id);
    } else {
      await updateDoc(ref, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });
    }

    alert(action === "approve" ? "অনুমোদন সফল হয়েছে।" : "আবেদন বাতিল হয়েছে।");
    await loadAdminDashboard();

  } catch (error) {
    console.error("ADMIN ACTION ERROR:", error);
    alert("কাজটি সম্পন্ন হয়নি: " + error.message);
    button.disabled = false;
  }
});

// ========================================
// ADMIN TABS
// ========================================

document.querySelectorAll("[data-admin-page]").forEach(button => {
  button.addEventListener("click", () => {
    if (!isSuperAdmin) return;

    const target = button.dataset.adminPage;

    document.querySelectorAll(".admin-content").forEach(section => {
      section.hidden = true;
    });

    const page = $(target);
    if (page) page.hidden = false;
  });
});

// ========================================
// ADMIN NOTICE MANAGEMENT
// ========================================

async function loadAdminNotices() {
  const box = $("adminNoticeList");
  if (!box || !isSuperAdmin) return;

  try {
    const snap = await adminGet("notices");

    if (snap.empty) {
      box.textContent = "এখনো কোনো নোটিশ নেই।";
      return;
    }

    box.innerHTML = snap.docs.map(item => {
      const d = item.data();

      return `
        <article class="content-panel">
          <h3>${escapeHTML(d.title || "নোটিশ")}</h3>
          <p>${escapeHTML(d.message || "")}</p>
          <button type="button"
            data-notice-delete="${escapeHTML(item.id)}">
            নোটিশ মুছুন
          </button>
        </article>
      `;
    }).join("");

  } catch (error) {
    box.textContent = "নোটিশ লোড হয়নি: " + error.message;
  }
}

bind("noticeForm", "submit", async event => {
  event.preventDefault();

  if (!isSuperAdmin) {
    alert("শুধু Super Admin নোটিশ প্রকাশ করতে পারবেন।");
    return;
  }

  const title = $("noticeTitle")?.value.trim() || "";
  const messageText = $("noticeMessage")?.value.trim() || "";

  if (!title || !messageText) {
    alert("নোটিশের শিরোনাম ও বিবরণ লিখুন।");
    return;
  }

  try {
    await addDoc(collection(db, "notices"), {
      title,
      message: messageText,
      status: "active",
      createdAt: serverTimestamp()
    });

    alert("নোটিশ প্রকাশ হয়েছে।");
    event.target.reset();

    await loadAdminNotices();

  } catch (error) {
    alert("নোটিশ প্রকাশ হয়নি: " + error.message);
  }
});

bind("adminNoticeList", "click", async event => {
  const button = event.target.closest("[data-notice-delete]");
  if (!button || !isSuperAdmin) return;

  const id = button.dataset.noticeDelete;

  if (!confirm("আপনি কি এই নোটিশটি মুছে ফেলতে চান?")) return;

  try {
    await deleteDoc(doc(db, "notices", id));
    alert("নোটিশ মুছে ফেলা হয়েছে।");
    await loadAdminNotices();
  } catch (error) {
    alert("নোটিশ মুছতে সমস্যা হয়েছে: " + error.message);
  }
});

// ========================================
// SOCIAL POSTS + BLOOD DONOR DIGITAL ID
// ========================================

const DONOR_ID_PREFIX = "MBD";
const DONOR_COUNTER_PATH = ["systemCounters", "bloodDonorSequence"];
let socialFeaturesReady = false;

function ensureSocialFeaturesUI() {
  if (socialFeaturesReady) return;
  const dashboard = $("dashboardSection");
  if (!dashboard) return;

  const style = document.createElement("style");
  style.id = "humanitarianFeatureStyles";
  style.textContent = `
    #humanitarianFeatureShortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}
    #humanitarianFeatureShortcuts .service-card{min-height:110px;padding:14px;border:1px solid #dcebe1;border-radius:16px;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:#087653}
    #humanitarianFeatureShortcuts .service-card span{font-size:25px}
    #humanitarianFeatureShortcuts .service-card strong{font-size:15px}
    #humanitarianFeatureShortcuts .service-card small{font-size:12px;color:#667b70}
    #posts,#donorIdCard{width:100%;margin:14px auto;padding:16px;background:#fff;border:1px solid #dcebe1;border-radius:18px}
    #createPostForm textarea{min-height:110px}
    @media(max-width:420px){#donorCardPrintable{padding:10px!important}#donorCardPrintable>div:nth-child(2){grid-template-columns:82px minmax(0,1fr)!important;gap:8px!important}#donorCardPrintable>div:nth-child(2)>img{width:82px!important;height:110px!important}#donorCardPrintable>div:nth-child(2)>div:last-child{grid-column:1/-1;display:flex;align-items:center;gap:10px;justify-content:center}#donorCardPrintable>div:nth-child(2)>div:last-child img{width:75px!important;height:75px!important}}
    @media print{body{background:#fff!important}#donorCardPrintable{box-shadow:none!important}}
  `;
  document.head.appendChild(style);

  let serviceGrid = dashboard.querySelector(".service-grid, .service-grid-wrap, #memberServiceSection, #memberHome");
  if (serviceGrid && !serviceGrid.classList.contains("service-grid")) {
    serviceGrid = serviceGrid.querySelector(".service-grid") || serviceGrid;
  }

  const shortcuts = document.createElement("div");
  shortcuts.className = "service-grid";
  shortcuts.id = "humanitarianFeatureShortcuts";
  shortcuts.innerHTML = `
    <button class="service-card" type="button" data-page="posts">
      <span>📝</span><strong>সবার পোস্ট</strong><small>পোস্ট লিখুন ও দেখুন</small>
    </button>
    <button class="service-card" type="button" data-page="donorIdCard">
      <span>🪪</span><strong>রক্তদাতা আইডি কার্ড</strong><small>অনুমোদিত হলে নিজের কার্ড দেখুন</small>
    </button>
  `;
  if (serviceGrid) serviceGrid.appendChild(shortcuts);
  else dashboard.appendChild(shortcuts);

  const postsPage = document.createElement("section");
  postsPage.id = "posts";
  postsPage.hidden = true;
  postsPage.className = "content-panel page-panel";
  postsPage.innerHTML = `
    <h2>মানবিক BD — সবার পোস্ট</h2>
    <form id="createPostForm" class="content-panel" style="margin:12px 0;padding:14px">
      <label for="postText">আপনার পোস্ট লিখুন</label>
      <textarea id="postText" maxlength="3000" placeholder="আপনার কথা, মানবিক উদ্যোগ বা রক্তদানের অভিজ্ঞতা লিখুন..." required></textarea>
      <label for="postImage">ছবি (ঐচ্ছিক)</label>
      <input id="postImage" type="file" accept="image/*">
      <div id="postImagePreview"></div>
      <button class="primary-btn" type="submit">পোস্ট প্রকাশ করুন</button>
    </form>
    <div id="postFeed">পোস্ট লোড হচ্ছে...</div>
  `;
  dashboard.appendChild(postsPage);

  const donorPage = document.createElement("section");
  donorPage.id = "donorIdCard";
  donorPage.hidden = true;
  donorPage.className = "content-panel page-panel";
  donorPage.innerHTML = `
    <h2>আমার রক্তদাতা পরিচয়পত্র</h2>
    <div id="myDonorIdCard">আপনার রক্তদাতার তথ্য যাচাই করা হচ্ছে...</div>
  `;
  dashboard.appendChild(donorPage);

  shortcuts.querySelectorAll(".service-card").forEach(button => {
    button.addEventListener("click", () => showPage(button.dataset.page));
  });

  socialFeaturesReady = true;
}

function donorIdNumber(sequence) {
  return `MBD ${String(sequence).padStart(3, "0")}`;
}

async function approveBloodDonorAndAssignNumber(donorRef, donorUid) {
  // If the sequence counter is new, start after the highest existing donor ID.
  const allDonors = await getDocs(collection(db, "bloodDonors"));
  let highestExisting = 0;
  allDonors.forEach(item => {
    const donor = item.data() || {};
    const parsed = String(donor.donorNumber || "").match(/^(?:HBD-\d{4}|MBD )(\d+)$/);
    const value = Number(donor.donorNumberSerial || (parsed ? parsed[1] : 0));
    if (Number.isFinite(value)) highestExisting = Math.max(highestExisting, value);
  });

  const counterRef = doc(db, ...DONOR_COUNTER_PATH);
  await runTransaction(db, async transaction => {
    const donorSnap = await transaction.get(donorRef);
    const counterSnap = await transaction.get(counterRef);

    if (!donorSnap.exists()) throw new Error("রক্তদাতার আবেদনটি পাওয়া যায়নি।");
    const donor = donorSnap.data() || {};

    if (donor.donorNumber) {
      transaction.update(donorRef, {
        status: "approved",
        updatedAt: serverTimestamp()
      });
      return;
    }

    const storedSequence = Number(counterSnap.exists() ? counterSnap.data().value : 0) || 0;
    const nextSequence = Math.max(storedSequence, highestExisting) + 1;
    const year = new Date().getFullYear();

    transaction.set(counterRef, {
      value: nextSequence,
      updatedAt: serverTimestamp()
    }, { merge: true });

    transaction.update(donorRef, {
      status: "approved",
      donorNumber: donorIdNumber(nextSequence, year),
      donorNumberSerial: nextSequence,
      donorNumberYear: year,
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });
}


function renderDonorIdCard(donor, uid, container) {
  if (!donor || donor.status !== "approved" || !donor.donorNumber) {
    container.innerHTML = `
      <div class="content-panel" style="text-align:center;padding:24px">
        <div style="font-size:48px">🩸</div>
        <h3>আপনার রক্তদাতা আইডি এখনো তৈরি হয়নি</h3>
        <p>আবেদন অনুমোদিত হলে এখানে ডিজিটাল আইডি কার্ড দেখতে পাবেন।</p>
      </div>`;
    return;
  }

  const safe = escapeHTML;
  const verificationUrl =
    `${location.origin}${location.pathname}?donorVerify=${encodeURIComponent(uid)}`;

  const qrUrl =
    `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(verificationUrl)}`;

  const photo = donor.photoData || "/logo.png";
  const address = [
    donor.address,
    donor.upazila,
    donor.district
  ].filter(Boolean).join(", ");

  const donorNumber = donor.donorNumber;

  container.innerHTML = `
    <style>
      #mbdDonorCard {
        width:100%;
        max-width:760px;
        margin:18px auto;
        overflow:hidden;
        border:2px solid #08764c;
        border-radius:22px;
        background:#fff;
        color:#173b2d;
        box-shadow:0 8px 28px rgba(0,0,0,.12);
        font-family:Arial,sans-serif;
      }
      #mbdDonorCard .mbd-header {
        display:flex;
        align-items:center;
        gap:12px;
        padding:16px;
        background:linear-gradient(110deg,#e9f8ee,#fff);
        border-bottom:4px solid #d9b34f;
      }
      #mbdDonorCard .mbd-logo {
        width:65px;height:65px;object-fit:contain;
      }
      #mbdDonorCard .mbd-brand {
        flex:1;
        color:#08764c;
        font-size:25px;
        font-weight:900;
      }
      #mbdDonorCard .mbd-subtitle {
        font-size:12px;
        color:#567263;
        margin-top:4px;
      }
      #mbdDonorCard .mbd-title {
        text-align:center;
        margin:15px auto;
        width:max-content;
        max-width:90%;
        padding:9px 26px;
        border-radius:30px;
        background:linear-gradient(90deg,#b71924,#e52d35);
        color:white;
        font-size:20px;
        font-weight:800;
      }
      #mbdDonorCard .mbd-content {
        display:grid;
        grid-template-columns:145px minmax(0,1fr) 115px;
        gap:15px;
        align-items:center;
        padding:12px 17px 20px;
      }
      #mbdDonorCard .mbd-photo {
        width:145px;
        height:175px;
        object-fit:cover;
        border:4px solid #d9b34f;
        border-radius:15px;
        background:#eff8f1;
      }
      #mbdDonorCard .mbd-info {
        font-size:14px;
        line-height:2;
        overflow-wrap:anywhere;
      }
      #mbdDonorCard .mbd-blood {
        display:inline-block;
        padding:1px 13px;
        border-radius:9px;
        background:#c51e2b;
        color:white;
        font-size:20px;
        font-weight:900;
      }
      #mbdDonorCard .mbd-number {
        margin-top:9px;
        padding:7px 10px;
        border-radius:10px;
        background:#fff1bd;
        color:#08643f;
        font-size:19px;
        font-weight:900;
        text-align:center;
      }
      #mbdDonorCard .mbd-qr {
        text-align:center;
        padding:7px;
        border:2px solid #08764c;
        border-radius:14px;
      }
      #mbdDonorCard .mbd-qr img {
        width:100%;
        max-width:105px;
      }
      #mbdDonorCard .mbd-qr small {
        display:block;
        color:#08764c;
        font-weight:bold;
      }
      #mbdDonorCard .mbd-footer {
        padding:13px;
        text-align:center;
        color:white;
        background:linear-gradient(90deg,#075c39,#07804c);
        font-weight:800;
        font-size:17px;
      }
      #mbdDonorCard .mbd-bottom {
        padding:9px;
        text-align:center;
        background:#f0faf2;
        color:#537263;
        font-size:11px;
      }
      @media(max-width:520px) {
        #mbdDonorCard .mbd-content {
          grid-template-columns:95px minmax(0,1fr);
          gap:10px;
          padding:10px;
        }
        #mbdDonorCard .mbd-photo {
          width:95px;height:125px;
        }
        #mbdDonorCard .mbd-qr {
          grid-column:1/-1;
          width:125px;
          margin:auto;
        }
        #mbdDonorCard .mbd-brand {font-size:20px}
        #mbdDonorCard .mbd-info {font-size:13px}
        #mbdDonorCard .mbd-number {font-size:17px}
      }
      @media print {
        body {background:white!important}
        #mbdDonorCard {box-shadow:none!important}
      }
    </style>

    <div id="mbdDonorCard">
      <div class="mbd-header">
        <img class="mbd-logo" src="/logo.png" alt="মানবিক BD লোগো">
        <div>
          <div class="mbd-brand">মানবিক BD</div>
          <div class="mbd-subtitle">মানবতায় ঐক্য, সেবায় অঙ্গীকার</div>
        </div>
      </div>

      <div class="mbd-title">🩸 রক্তদাতা পরিচয়পত্র</div>

      <div class="mbd-content">
        <img class="mbd-photo"
          src="${safe(photo)}"
          alt="রক্তদাতার ছবি">

        <div class="mbd-info">
          <div><b>নাম:</b> ${safe(donor.name || "—")}</div>
          <div><b>রক্তের গ্রুপ:</b>
            <span class="mbd-blood">${safe(donor.bloodGroup || "—")}</span>
          </div>
          <div><b>মোবাইল:</b> ${safe(donor.phone || "—")}</div>
          <div><b>ঠিকানা:</b> ${safe(address || "—")}</div>
          <div class="mbd-number">
            রক্তদাতা আইডি: ${safe(donorNumber)}
          </div>
          <div>
            <b>সর্বশেষ রক্তদান:</b>
            ${safe(donor.lastDonation || "তারিখ দেওয়া হয়নি")}
          </div>
        </div>

        <div class="mbd-qr">
          <img src="${qrUrl}" alt="QR Verification">
          <small>পরিচয় যাচাই করুন</small>
        </div>
      </div>

      <div class="mbd-footer">
        মানবতার সেবায় — রক্তদানে অঙ্গীকার
      </div>
      <div class="mbd-bottom">
        এই পরিচয়পত্র শুধুমাত্র অনুমোদিত রক্তদাতার জন্য
      </div>
    </div>

    <section class="content-panel" style="padding:16px;margin:14px 0">
      <h3>🩸 সর্বশেষ রক্তদানের তারিখ</h3>
      <form id="mbdDonationDateForm">
        <label for="mbdDonationDate">
          আপনি সর্বশেষ কবে রক্ত দিয়েছেন?
        </label>
        <input
          id="mbdDonationDate"
          type="date"
          value="${safe(donor.lastDonation || "")}"
          max="${new Date().toISOString().slice(0,10)}"
          required
        >
        <button class="primary-btn" type="submit">
          তারিখ আপডেট করুন
        </button>
        <p id="mbdDonationMessage" aria-live="polite"></p>
      </form>
    </section>

    <div style="text-align:center;margin:14px">
      <button type="button" class="primary-btn" id="mbdPrintCard">
        🪪 আইডি কার্ড প্রিন্ট / PDF
      </button>
    </div>
  `;

  $("mbdDonationDateForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const date = $("mbdDonationDate")?.value || "";
    const message = $("mbdDonationMessage");
    const button = event.submitter;

    if (!date || date > new Date().toISOString().slice(0,10)) {
      if (message) message.textContent = "সঠিক তারিখ নির্বাচন করুন।";
      return;
    }

    if (button) button.disabled = true;
    if (message) message.textContent = "তারিখ আপডেট হচ্ছে...";

    try {
      await setDoc(doc(db, "bloodDonors", uid), {
        lastDonation: date,
        updatedAt: serverTimestamp()
      }, { merge: true });

      donor.lastDonation = date;
      renderDonorIdCard(donor, uid, container);

      alert("সর্বশেষ রক্তদানের তারিখ আপডেট হয়েছে।");
    } catch (error) {
      console.error("Donation date update:", error);
      if (message) {
        message.textContent = "তারিখ আপডেট হয়নি: " + error.message;
      }
      if (button) button.disabled = false;
    }
  });

  $("mbdPrintCard")?.addEventListener("click", () => {
    const card = $("mbdDonorCard");
    if (!card) return;

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) {
      alert("প্রিন্ট উইন্ডো খোলার অনুমতি দিন।");
      return;
    }

    win.document.write(`
      <!doctype html>
      <html lang="bn">
      <head>
        <meta charset="utf-8">
        <title>মানবিক BD রক্তদাতা পরিচয়পত্র</title>
        <style>
          body{font-family:Arial,sans-serif;padding:15px}
          @page{size:A5 landscape;margin:8mm}
          img{-webkit-print-color-adjust:exact;print-color-adjust:exact}
        </style>
      </head>
      <body>
        ${card.outerHTML}
        <script>
          window.onload=()=>window.print();
        <\/script>
      </body>
      </html>
    `);
    win.document.close();
  });
}


async function loadMyDonorIdCard() {
  const box = $("myDonorIdCard");
  if (!box || !currentUser || isSuperAdmin) return;
  box.textContent = "রক্তদাতার তথ্য লোড হচ্ছে...";
  try {
    const snap = await getDoc(doc(db, "bloodDonors", currentUser.uid));
    renderDonorIdCard(snap.exists() ? snap.data() : null, currentUser.uid, box);
  } catch (error) {
    console.error("DONOR ID LOAD ERROR:", error);
    box.textContent = "আইডি কার্ড লোড করা যায়নি: " + error.message;
  }
}

// Public QR verification page. Only approved donor records are displayed.
async function loadPublicDonorVerification() {
  const uid = new URLSearchParams(location.search).get("donorVerify");
  if (!uid) return false;

  const authSection = $("authSection");
  const dashboard = $("dashboardSection");
  if (authSection) authSection.hidden = true;
  if (dashboard) dashboard.hidden = true;

  let box = $("publicDonorVerification");
  if (!box) {
    box = document.createElement("main");
    box.id = "publicDonorVerification";
    box.style.cssText = "max-width:640px;margin:30px auto;padding:18px";
    document.body.appendChild(box);
  }
  box.textContent = "রক্তদাতার পরিচয় যাচাই হচ্ছে...";

  try {
    const snap = await getDoc(doc(db, "bloodDonors", uid));
    if (!snap.exists() || snap.data().status !== "approved" || !snap.data().donorNumber) {
      box.innerHTML = "<div class='content-panel'><h2>পরিচয় যাচাই করা যায়নি</h2><p>এই নম্বরের কোনো অনুমোদিত রক্তদাতা পাওয়া যায়নি।</p></div>";
      return true;
    }
    const d = snap.data();
    box.innerHTML = `
      <div class="content-panel" style="text-align:center;border:2px solid #087653">
        <img src="/logo.png" alt="মানবিক BD" style="width:70px;height:70px;object-fit:contain">
        <h2 style="color:#087653">মানবিক BD — পরিচয় যাচাই</h2>
        ${d.photoData ? `<img src="${escapeHTML(d.photoData)}" alt="রক্তদাতার ছবি" style="width:110px;height:125px;object-fit:cover;border-radius:12px">` : ""}
        <h3>${escapeHTML(d.name || "—")}</h3>
        <p><b>রক্তদাতা আইডি:</b> ${escapeHTML(d.donorNumber)}</p>
        <p><b>রক্তের গ্রুপ:</b> ${escapeHTML(d.bloodGroup || "—")}</p>
        <p><b>মোবাইল:</b> ${escapeHTML(d.phone || "—")}</p>
        <p><b>জেলা:</b> ${escapeHTML(d.district || "—")}</p>
        <p style="color:#087653;font-weight:800">অনুমোদিত রক্তদাতা</p>
      </div>`;
    return true;
  } catch (error) {
    box.textContent = "যাচাই করা যায়নি: " + error.message;
    return true;
  }
}

// Post form and feed use event delegation because their UI is created dynamically.
document.addEventListener("submit", async event => {
  if (event.target.id !== "createPostForm") return;
  event.preventDefault();
  if (!currentUser || isSuperAdmin || currentProfile?.status !== "active") {
    alert("সক্রিয় সদস্য অ্যাকাউন্ট থেকে পোস্ট করতে পারবেন।");
    return;
  }

  const content = $("postText")?.value.trim() || "";
  if (!content) {
    alert("পোস্টের লেখা লিখুন।");
    return;
  }

  const button = event.target.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    const imageData = await imageToDataURL($("postImage")?.files?.[0]);
    await addDoc(collection(db, "posts"), {
      uid: currentUser.uid,
      name: currentProfile.name || currentUser.email || "সদস্য",
      authorPhoto: currentProfile.photoData || "",
      content,
      imageData,
      status: "active",
      createdAt: serverTimestamp()
    });
    event.target.reset();
    setText("postImagePreview", "");
    alert("আপনার পোস্ট প্রকাশ হয়েছে।");
    await loadPosts();
  } catch (error) {
    console.error("POST CREATE ERROR:", error);
    alert("পোস্ট প্রকাশ হয়নি: " + error.message);
  } finally {
    if (button) button.disabled = false;
  }
});

document.addEventListener("change", async event => {
  if (event.target.id !== "postImage") return;
  const preview = $("postImagePreview");
  if (!preview) return;
  preview.innerHTML = "";
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = await imageToDataURL(file);
    preview.innerHTML = `<img src="${escapeHTML(data)}" alt="পোস্টের ছবির পূর্বরূপ" style="max-width:100%;max-height:220px;border-radius:12px;margin-top:10px">`;
  } catch (error) {
    alert(error.message);
    event.target.value = "";
  }
});

async function loadPosts() {
  const box = $("postFeed");
  if (!box) return;
  box.textContent = "পোস্ট লোড হচ্ছে...";
  try {
    const snap = await getDocs(query(collection(db, "posts"), where("status", "==", "active")));
    const posts = snap.docs
      .map(item => ({ id: item.id, ...item.data() }))
      .filter(post => post.status === "active")
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    if (!posts.length) {
      box.innerHTML = "<p class='content-panel'>এখনো কোনো পোস্ট প্রকাশ হয়নি। প্রথম পোস্টটি আপনিই করুন।</p>";
      return;
    }

    box.innerHTML = posts.map(post => `
      <article class="content-panel" style="margin:14px 0;padding:15px">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
          ${post.authorPhoto ? `<img src="${escapeHTML(post.authorPhoto)}" alt="প্রোফাইল" style="width:42px;height:42px;object-fit:cover;border-radius:50%">` : `<div style="width:42px;height:42px;border-radius:50%;background:#e7f5ed;display:grid;place-items:center">👤</div>`}
          <div><b>${escapeHTML(post.name || "মানবিক BD সদস্য")}</b><div style="font-size:12px;color:#71877c">${post.createdAt?.toDate ? escapeHTML(post.createdAt.toDate().toLocaleString("bn-BD")) : "সদ্য প্রকাশিত"}</div></div>
        </div>
        <p style="white-space:pre-wrap;line-height:1.9">${escapeHTML(post.content || "")}</p>
        ${post.imageData ? `<img src="${escapeHTML(post.imageData)}" alt="পোস্টের ছবি" style="display:block;max-width:100%;max-height:420px;object-fit:contain;border-radius:12px;margin-top:10px">` : ""}
        ${(currentUser?.uid === post.uid || isSuperAdmin) ? `<div style="text-align:right;margin-top:10px"><button type="button" class="danger-btn" data-delete-post="${escapeHTML(post.id)}">পোস্ট মুছুন</button></div>` : ""}
      </article>
    `).join("");
  } catch (error) {
    console.error("POST LOAD ERROR:", error);
    box.textContent = "পোস্ট লোড করা যায়নি: " + error.message;
  }
}

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-delete-post]");
  if (!button) return;
  if (!currentUser || (currentUser.uid !== button.dataset.deletePost && !isSuperAdmin)) return;
  if (!confirm("আপনি কি পোস্টটি মুছে ফেলতে চান?")) return;
  try {
    await deleteDoc(doc(db, "posts", button.dataset.deletePost));
    await loadPosts();
  } catch (error) {
    alert("পোস্ট মুছতে সমস্যা হয়েছে: " + error.message);
  }
});

// ========================================
// APP INITIAL STATE
// ========================================

if ($("authSection")) $("authSection").hidden = false;
if ($("dashboardSection")) $("dashboardSection").hidden = true;

showAuthChoice();

console.log("মানবিক BD অ্যাপ প্রস্তুত।");



    
