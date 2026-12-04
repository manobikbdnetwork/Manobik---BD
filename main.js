
import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc,
  collection, query, where, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ========================================
// CONFIG
// ========================================

const SUPER_ADMIN_EMAIL = "manobikbd.network@gmail.com";
const SUPER_ADMIN_UID = "T5rALU563fepdwQyOlXjvk8NmNj1";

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

  if ($(id)) {
    $(id).hidden = false;
    if ($("backToDashboard")) $("backToDashboard").hidden = false;
  }

  if (id === "applications") loadApplications();
  if (id === "notices") loadNotices();
  if (id === "profile") loadProfile();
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
    if (button.dataset.page) showPage(button.dataset.page);
  });
});

bind("backToDashboard", "click", returnDashboard);

// ========================================
// SUPER ADMIN IDENTITY
// ========================================

async function readSuperAdminProfile(user) {
  if (
    !user ||
    user.uid !== SUPER_ADMIN_UID ||
    (user.email || "").toLowerCase() !== SUPER_ADMIN_EMAIL
  ) {
    throw new Error("অনুমোদিত Super Admin অ্যাকাউন্ট নয়।");
  }

  return {
    uid: user.uid,
    email: user.email,
    name: "Super Admin",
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
      user.uid === SUPER_ADMIN_UID &&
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
// APP INITIAL STATE
// ========================================

if ($("authSection")) $("authSection").hidden = false;
if ($("dashboardSection")) $("dashboardSection").hidden = true;

showAuthChoice();

console.log("মানবিক BD অ্যাপ প্রস্তুত।");


