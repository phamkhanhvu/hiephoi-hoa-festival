/* Cấu hình Firebase cho Sense Work trên work.sensegroup.vn.
   Lấy trong Firebase Console > Project settings > Your apps > Web app > SDK setup and configuration > Config.
   Các giá trị này không phải mật khẩu: bảo mật nằm ở luật Firestore (firestore.rules). */
window.SW_FIREBASE_CONFIG = {
  apiKey: "AIzaSyB5tfxukoxAm2Lycb9SyWLfygWeS5BeQH4",
  authDomain: "sense-work.firebaseapp.com",
  projectId: "sense-work",
  storageBucket: "sense-work.firebasestorage.app",
  messagingSenderId: "519854391540",
  appId: "1:519854391540:web:44c5b8b0aed7c453d41ea1"
};
/* Email Google của chủ sở hữu: toàn quyền và duyệt tài khoản. Phải khớp danh sách owners() trong firestore.rules. */
window.SW_OWNERS = ["phamkhanhvu@gmail.com"];
