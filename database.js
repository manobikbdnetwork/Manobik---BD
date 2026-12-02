
import { db } from "./firebase.js";

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// নতুন সংগঠন তৈরি
export async function createOrganization(user, organizationName) {
  if (!user || !organizationName.trim()) {
    throw new Error("সংগঠনের নাম ও লগইন করা অ্যাকাউন্ট প্রয়োজন।");
  }

  const organizationRef = doc(collection(db, "organizations"));

  await setDoc(organizationRef, {
    organizationId: organizationRef.id,
    name: organizationName.trim(),
    ownerUid: user.uid,
    status: "pending",
    createdAt: serverTimestamp()
  });

  return organizationRef.id;
}

// সদস্যের তথ্য সংরক্ষণ
export async function createMember(user, organizationId, name) {
  if (!user || !organizationId || !name.trim()) {
    throw new Error("সদস্যের প্রয়োজনীয় তথ্য দিন।");
  }

  const memberRef = doc(
    db,
    "organizations",
    organizationId,
    "members",
    user.uid
  );

  await setDoc(memberRef, {
    uid: user.uid,
    organizationId,
    name: name.trim(),
    email: user.email || "",
    role: "member",
    status: "pending",
    createdAt: serverTimestamp()
  });

  return memberRef.id;
}

// একটি সংগঠনের তথ্য দেখা
export async function getOrganization(organizationId) {
  const snapshot = await getDoc(
    doc(db, "organizations", organizationId)
  );

  return snapshot.exists() ? snapshot.data() : null;
}

// একটি সংগঠনের সদস্য তালিকা
export async function getOrganizationMembers(organizationId) {
  const membersRef = collection(
    db,
    "organizations",
    organizationId,
    "members"
  );

  const snapshot = await getDocs(membersRef);

  return snapshot.docs.map(item => item.data());
}

