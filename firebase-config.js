// ضع هنا إعدادات مشروع Firebase (من: Project settings ثم Your apps ثم Web app).
// هذه القيم عامة بطبيعتها ولا بأس برفعها مع التطبيق.
window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
// من: Project settings ثم Cloud Messaging ثم Web Push certificates ثم Generate key pair
window.VAPID_KEY = "YOUR_VAPID_PUBLIC_KEY";
