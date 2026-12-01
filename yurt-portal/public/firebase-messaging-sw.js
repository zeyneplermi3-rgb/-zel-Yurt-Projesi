/* eslint-disable no-undef */
importScripts("https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDssZfuDf9IT3C7W3CaCHG5UZNkGCn7Kyc",
  authDomain: "ozel-yurt-projesi.firebaseapp.com",
  projectId: "ozel-yurt-projesi",
  storageBucket: "ozel-yurt-projesi.firebasestorage.app",
  messagingSenderId: "27094495921",
  appId: "1:27094495921:web:312be8780942b849ad2890",
  measurementId: "G-015LEWBMC8",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || payload?.data?.title || "Yurtify";
  const options = {
    body: payload?.notification?.body || payload?.data?.body || "Yeni bir bildiriminiz var.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: {
      url: payload?.data?.url || "/",
    },
  };

  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client && targetUrl) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
