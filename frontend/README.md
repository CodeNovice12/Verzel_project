# Verzel Ticketing — Frontend

React 19 + Vite + TypeScript + Tailwind. Organized by domain, mirroring the backend:

```
src/domains/
├── auth/          role selection, login, register, AuthContext, idle logout
├── events/        public event listing
├── reservations/  seat / quantity picker + simulated checkout
├── tickets/       "My tickets" with the signed QR code
├── gate/          ticket validation at the entrance
└── organizer/     create events and sessions
```

Each domain owns its pages and its own `api.ts`. There is no global store: auth state lives in a React Context, which is the smallest thing that solves "who is logged in".

## Run

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run build
```

The API URL comes from `VITE_API_URL` (default `http://127.0.0.1:8000`). See the [root README](../README.md) for the full stack.
