
import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc, setDoc, getDoc, getDocs, updateDoc,
  collection, query, where, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ========================================
// CONFIGURATION
// ========================================

const SUPER_ADMIN_EMAIL = "manobikbd.network@gmail.com";
const SUPER_ADMIN_UID = "T5rALU563fepdwQyOlXjvk8NmNj1";
const SUPER_ADMIN_PROFILE_DOC_ID = "PbiLKB6nLrZ2i5Pa5KIent2T9y22";

let currentUser = null;
let currentProfile = null;
let isSuperAdmin = false;
let registrationInProgress = false;

const $ = id => document.getElementById(id);

function setText(id, value) {
  const el = $(id);
  if (el) el.textContent = value ?? "";
}

function message(text, error = true) {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = text;
  el.style.color = error ? "#b42318" : "#087747";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#039;"
  })[c]);
}

function bind(id, event, callback) {
  $(id)?.addEventListener(event, callback);
}

function bnNumber(value) {
  return Number(value || 0).toLocaleString("bn-BD");
}

function statusText(status) {
  const values = {
    pending: "অপেক্ষমাণ",
    approved: "অনুমোদিত",
    rejected: "বাতিল",
    active: "সক্রিয়",
    inactive: "নিষ্ক্রিয়"
  };
  return values[status] || status || "অজানা";
}

function statusClass(status) {
  if (status === "approved" || status === "active") return "status-approved";
  if (status === "rejected" || status === "inactive") return "status-rejected";
  return "status-pending";
}

// ========================================
// IMAGE COMPRESSION
// ========================================

async function imageToDataURL(file) {
  if (!file) return "";

  if (!file.type.startsWith("image/")) {
    throw new Error("শুধু ছবি নির্বাচন করুন।");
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

    const maxSide = 700;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");

    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    let quality = 0.72;
    let result = canvas.toDataURL("image/jpeg", quality);

    while (result.length > 280000 && quality > 0.35) {
      quality -= 0.08;
      result = canvas.toDataURL("image/jpeg", quality);
    }

    if (result.length > 300000) {
      throw new Error("ছবিটি আরও ছোট করে আপলোড করুন।");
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
  if ($("authChoice")) $("authChoice").hidden = false;
  if ($("loginForm")) $("loginForm").hidden = true;
  if ($("registerForm")) $("registerForm").hidden = true;
  message("");
}

function showLogin() {
  if ($("authChoice")) $("authChoice").hidden = true;
  if ($("loginForm")) $("loginForm").hidden = false;
  if ($("registerForm")) $("registerForm").hidden = true;
  message("");
}

function showRegister() {
  if ($("authChoice")) $("authChoice").hidden = true;
  if ($("loginForm")) $("loginForm").hidden = true;
  if ($("registerForm")) $("registerForm").hidden = false;
  message("");
}

bind("showLoginBtn", "click", showLogin);
bind("showRegisterBtn", "click", showRegister);
bind("backFromLogin", "click", showAuthChoice);
bind("backFromRegister", "click", showAuthChoice);

// ========================================
// PAGE NAVIGATION
// ========================================

const pageIds = [
  "bloodRegister", "bloodSearch", "help",
  "organizations", "membership", "notices",
  "applications", "profile"
];

function hideAllPages() {
  pageIds.forEach(id => {
    if ($(id)) $(id).hidden = true;
  });
  if ($("adminSection")) $("adminSection").hidden = true;
  if ($("backToDashboard")) $("backToDashboard").hidden = true;
}

function showDashboard() {
  if ($("authSection")) $("authSection").hidden = true;
  if ($("dashboardSection")) $("dashboardSection").hidden = false;

  hideAllPages();

  const admin = isSuperAdmin;

  if ($("memberServiceSection")) {
    $("memberServiceSection").hidden = admin;
  }

  document.querySelector(".dashboard-header")?.classList.toggle("admin-user", admin);

  if ($("adminSection")) $("adminSection").hidden = !admin;

  setText(
    "welcomeUser",
    admin
      ? "স্বাগতম, Super Admin"
      : `স্বাগতম, ${currentProfile?.name || currentUser?.email || ""}`
  );

  loadProfile();

  if (admin) {
    loadAdminDashboard();
    if ($("adminSection")) $("adminSection").hidden = false;
  }
}

function showPage(pageId) {
  if (isSuperAdmin) return;

  hideAllPages();

  const page = $(pageId);
  if (page) {
    page.hidden = false;
    if ($("backToDashboard")) $("backToDashboard").hidden = false;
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
  if (isSuperAdmin) {
    if ($("adminSection")) $("adminSection").hidden = false;
  } else {
    if ($("memberServiceSection")) $("memberServiceSection").hidden = false;
  }
}

document.querySelectorAll(".service-card").forEach(button => {
  button.addEventListener("click", () => {
    const page = button.dataset.page;
    if (page) showPage(page);
  });
});

bind("backToDashboard", "click", returnDashboard);

// ========================================
// SUPER ADMIN PROFILE
// ========================================

async function readSuperAdminProfile(user) {
  if (!user || user.uid !== SUPER_ADMIN_UID) {
    throw new Error("অনুমোদিত Super Admin অ্যাকাউন্ট নয়");
  }

  if ((user.email || "").toLowerCase() !== SUPER_ADMIN_EMAIL) {
    throw new Error("Super Admin ইমেইল মিলছে না");
  }

  // Authentication UID এবং ইমেইল যাচাই করা হয়েছে।
  // Admin-এর পরিচয় Firestore-এর সাধারণ সদস্য রেকর্ড থেকে নেওয়া হচ্ছে না।
  return {
    uid: user.uid,
    email: user.email,
    name: "Super Admin",
    role: "superAdmin",
    status: "active",
    profileDocumentId: SUPER_ADMIN_PROFILE_DOC_ID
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
    message("সব প্রয়োজনীয় তথ্য দিন। পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    return;
  }

  try {
    registrationInProgress = true;
    message("নিবন্ধন হচ্ছে...", false);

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

    registrationInProgress = false;
    alert("নিবন্ধন সফল হয়েছে। অ্যাডমিন অনুমোদনের পর অ্যাকাউন্ট ব্যবহার করতে পারবেন।");
    await signOut(auth);

  } catch (error) {
    registrationInProgress = false;
    console.error("REGISTRATION ERROR:", error);
    message("নিবন্ধন ব্যর্থ: " + error.message);

    if (auth.currentUser) {
      try { await signOut(auth); } catch (e) {
        console.error(e);
      }
    }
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
    message("ইমেইল ও পাসওয়ার্ড দিন।");
    return;
  }

  try {
    message("লগইন হচ্ছে...", false);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    console.error("LOGIN ERROR:", error);
    message("লগইন ব্যর্থ: " + error.message);
  }
});

// ========================================
// AUTH STATE
// ========================================

onAuthStateChanged(auth, async user => {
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
    const email = (user.email || "").toLowerCase();

    isSuperAdmin =
      email === SUPER_ADMIN_EMAIL &&
      user.uid === SUPER_ADMIN_UID;

    let profile;

    if (isSuperAdmin) {
      profile = await readSuperAdminProfile(user);
    } else {
      const snapshot = await getDoc(doc(db, "users", user.uid));

      if (!snapshot.exists()) {
        throw new Error("আপনার সদস্য প্রোফাইল পাওয়া যায়নি।");
      }

      profile = snapshot.data();

      if (profile.role !== "member") {
        throw new Error("আপনার অ্যাকাউন্টের ভূমিকা সঠিক নয়।");
      }

      if (profile.status !== "active") {
        throw new Error("আপনার অ্যাকাউন্ট এখনো অ্যাডমিন অনুমোদন করেননি।");
      }
    }

    currentUser = user;
    currentProfile = profile;
    showDashboard();

  } catch (error) {
    console.error("AUTH PROFILE ERROR:", error);

    currentUser = null;
    currentProfile = null;
    isSuperAdmin = false;

    if ($("dashboardSection")) $("dashboardSection").hidden = true;
    if ($("authSection")) $("authSection").hidden = false;

    await signOut(auth);
    message("অ্যাকাউন্ট তথ্য লোড করা যায়নি: " + error.message);
  }
});

// ========================================
// LOGOUT
// ========================================

bind("logoutBtn", "click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    alert("লগআউট করা যায়নি: " + error.message);
  }
});

// ========================================
// MEMBER PROFILE
// ========================================

function loadProfile() {
  if (!currentUser || !currentProfile) return;

  const box = $("profileDetails");
  if (!box) return;

  const p = currentProfile;

  box.innerHTML = `
    ${p.photoData ? `<img class="profile-photo" src="${p.photoData}" alt="প্রোফাইল ছবি">` : ""}
    <p><b>নাম:</b> ${escapeHTML(p.name || "Super Admin")}</p>
    <p><b>মোবাইল:</b> ${escapeHTML(p.phone || "—")}</p>
    <p><b>ইমেইল:</b> ${escapeHTML(p.email || currentUser.email)}</p>
    <p><b>জেলা:</b> ${escapeHTML(p.district || "—")}</p>
    <p><b>উপজেলা:</b> ${escapeHTML(p.upazila || "—")}</p>
    <p><b>ঠিকানা:</b> ${escapeHTML(p.address || "—")}</p>
    <p><b>অ্যাকাউন্ট:</b> ${escapeHTML(statusText(p.status))}</p>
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

    alert("রক্তদাতা নিবন্ধনের আবেদন জমা হয়েছে। অনুমোদনের পর আপনার তথ্য অনুসন্ধানে দেখা যাবে।");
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
    const q = query(
      collection(db, "bloodDonors"),
      where("status", "==", "approved")
    );

    const snapshot = await getDocs(q);

    const group = $("searchBloodGroup")?.value || "";
    const district = ($("searchDistrict")?.value || "").trim().toLowerCase();
    const upazila = ($("searchUpazila")?.value || "").trim().toLowerCase();

    const donors = snapshot.docs.map(d => d.data()).filter(d =>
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
// HUMANITARIAN HELP REQUEST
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
    console.error(error);
    alert("আবেদন জমা হয়নি: " + error.message);
  }
});

// ========================================
// ORGANIZATION REQUEST
// ========================================

bind("organizationForm", "submit", async event => {
  event.preventDefault();

  if (!currentUser || isSuperAdmin) return alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");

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
    return alert("সদস্য অ্যাকাউন্ট থেকে আবেদন করুন।");
  }

  try {
    const organizationId = $("membershipOrganizationId")?.value.trim() || "";
    if (!organizationId) return alert("সংগঠনের আইডি দিন।");

    await addDoc(collection(db, "membershipRequests"), {
      uid: currentUser.uid,
      organizationId,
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
      const q = query(
        collection(db, name),
        where("uid", "==", currentUser.uid)
      );

      const snap = await getDocs(q);

      snap.forEach(item => {
        const data = item.data();
        html += `
          <article class="content-panel application-card">
            <h3>${title}</h3>
            <p>আবেদনের অবস্থা:
              <strong class="${statusClass(data.status)}">
                ${escapeHTML(statusText(data.status))}
              </strong>
            </p>
            ${data.bloodGroup ? `<p>রক্তের গ্রুপ: ${escapeHTML(data.bloodGroup)}</p>` : ""}
          </article>
        `;
      });
    }

    box.innerHTML = html || "আপনার কোনো আবেদন পাওয়া যায়নি।";

  } catch (error) {
    console.error(error);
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

// ==============================
