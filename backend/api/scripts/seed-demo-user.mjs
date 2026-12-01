// Creates the demo account used to show the platform (idempotent: an existing account is kept).
// Credentials come from DEMO_EMAIL / DEMO_PASSWORD / DEMO_NAME (see .env.example) or the defaults below.
// Usage (API running): npm run seed:demo
const API = process.env.API_URL || 'http://localhost:3001';
const user = {
  fullName: process.env.DEMO_NAME || 'Démo MilkScan',
  email: process.env.DEMO_EMAIL || 'demo@milkscan.local',
  password: process.env.DEMO_PASSWORD || 'MilkScan-Demo-2026',
  role: process.env.DEMO_ROLE || 'controle_qualite', // or 'technicien'
};

const res = await fetch(`${API}/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(user),
}).catch((e) => {
  console.error(`API injoignable (${API}) : ${e.message}`);
  process.exit(1);
});

if (res.status === 201) console.log(`Compte de démo créé : ${user.email}`);
else if (res.status === 409)
  console.log(`Compte de démo déjà présent : ${user.email}`);
else {
  console.error(`Échec (${res.status}) :`, await res.text());
  process.exit(1);
}
