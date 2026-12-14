import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { 
  getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp 
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// TODO: Replace with your Firebase Web App config
const firebaseConfig = {
  apiKey: "AIzaSyBngPAgYSxB8RQc_zSa0smF_VYRm3UsES4",
  authDomain: "games4group-8c4ae.firebaseapp.com",
  projectId: "games4group-8c4ae",
  storageBucket: "games4group-8c4ae.firebasestorage.app",
  messagingSenderId: "687834932204",
  appId: "1:687834932204:web:fe3607ba467163b21e16c9"
};

let app = null;
let auth = null;
let db = null;
let currentUid = null;

export async function initFirebase() {
  if (firebaseConfig.apiKey === "YOUR_API_KEY") {
    console.warn("Firebase config not set yet — running in local/offline mode.");
    return null;
  }
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    const cred = await signInAnonymously(auth);
    currentUid = cred.user.uid;
  }
  return { db, uid: currentUid };
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Excludes I and O to avoid visual confusion
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export async function createRoom(gameType, initialState = {}) {
  const fb = await initFirebase();
  if (!fb) throw new Error("Firebase not configured.");

  let code = generateRoomCode();
  const roomRef = doc(fb.db, 'rooms', code);

  await setDoc(roomRef, {
    code,
    gameType,
    hostUid: fb.uid,
    status: 'lobby',
    createdAt: serverTimestamp(),
    state: initialState
  });

  return { code, uid: fb.uid };
}

export async function lookupRoom(rawCode) {
  const fb = await initFirebase();
  if (!fb) throw new Error("Firebase not configured.");

  const code = rawCode.trim().toUpperCase();
  const snap = await getDoc(doc(fb.db, 'rooms', code));
  if (!snap.exists()) return null;
  return snap.data();
}

export function subscribeRoom(code, callback) {
  if (!db) return () => {};
  return onSnapshot(doc(db, 'rooms', code.toUpperCase()), (snap) => {
    if (snap.exists()) callback(snap.data());
  });
}

export async function updateRoomState(code, patch) {
  if (!db) return;
  await updateDoc(doc(db, 'rooms', code.toUpperCase()), patch);
}
