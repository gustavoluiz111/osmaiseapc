// ============================================================
// CONFIGURAÇÃO DO FIREBASE REALTIME DATABASE (RTDB)
// ============================================================
// Confira no Firebase Console -> Realtime Database se a URL no topo
// bate exatamente com `databaseURL` abaixo (ex: caso tenha criado em outra região).

export const firebaseConfig = {
  apiKey: "AIzaSyBIY_lOSrL032yCcoUW79_ORTqFF7CCKCk",
  authDomain: "os-mais-eapc.firebaseapp.com",
  databaseURL: "https://os-mais-eapc-default-rtdb.firebaseio.com",
  projectId: "os-mais-eapc",
  storageBucket: "os-mais-eapc.firebasestorage.app",
  messagingSenderId: "1027297937666",
  appId: "1:1027297937666:web:5256f68cec48a044e81a1b"
};

export const APP_SETTINGS = {
  // Título exibido no topo do site
  eventTitle: "Os Mais EAPC • 2026",
  eventSubtitle: "Votação Oficial da Turma • 56 Categorias",

  // Apuração restrita apenas ao administrador (false = exige senha)
  publicResults: false,

  // Hash SHA-256 da senha de admin (para a senha não ficar visível no código-fonte)
  adminPasswordHash: "f25ad90715f74930e74f0d65f3381abadca48c52decad495733065b43dbd6df0",

  // Se true, exige votar em todas as 56 categorias antes de enviar.
  // Se false, permite enviar votando em pelo menos 1 (mostrando aviso se faltar alguma).
  requireAllCategories: false
};
