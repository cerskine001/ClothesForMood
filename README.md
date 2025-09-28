# Clothes For Mood 👕🎭

A React Native app that suggests outfits based on mood, weather, and context.

---

## 📂 Project Structure

```plaintext
ClothesForMood/
│── App.js
│── app.json
│── babel.config.js
│── index.js
│── package.json
│── yarn.lock
│── .gitignore
│── README.md
│
├─ src/
│   ├─ assets/
│   ├─ components/
│   ├─ screens/
│   ├─ lib/
│   ├─ hooks/
│   ├─ services/
│   ├─ context/
│   └─ styles/
│
├─ tests/
├─ scripts/
├─ docs/
├─ android/
└─ ios/
```

---

## 🚀 Getting Started

### 1. Install dependencies
```bash
npm install
# or
yarn install
```

### 2. Start the development server
```bash
npx expo start
```

### 3. Run on device/emulator
- **Expo Go app** (scan QR code from Metro bundler).
- **Android Studio / iOS Simulator** for full native builds.

---

## 🛠 Development Notes

- Don’t commit `node_modules`, build outputs, or secrets → covered by `.gitignore`.
- Use **`src/`** for all code; keep assets and screens organized in their respective folders.
- For API keys or environment configs → use `.env` (excluded from Git).

---

## ✅ Next Steps

- [ ] Build mood → outfit recommendation logic
- [ ] Connect weather API
- [ ] Polish UI/UX (animations, themes)
- [ ] Add user profile + saved outfits

---

# Contribution Guidelines 🤝

We welcome improvements and new ideas for *Clothes For Mood*! Please follow these guidelines to keep the project clean and maintainable.

## 📌 Branching & Workflow
- **main** → always stable, production-ready.
- **dev** → active development branch.
- **feature/your-feature-name** → create a branch for each new feature or bug fix.
- Open a Pull Request (PR) into `dev`, not `main`.

## 🧹 Coding Style
- Use **ESLint + Prettier** for code formatting.
- Follow React Native best practices:
  - **Components** → PascalCase (e.g., MoodCard.js).
  - **Functions/variables** → camelCase.
  - **Constants** → UPPER_CASE.
- Keep components small and reusable.
- Use `src/hooks/` for reusable state logic.

## 📝 Commits
Follow the **Conventional Commits** style:
- `feat:` → new feature
- `fix:` → bug fix
- `docs:` → documentation changes
- `refactor:` → code restructuring (no new features)
- `style:` → formatting only (no code changes)
- `test:` → adding/updating tests

**Examples:**
- `feat: add weather API integration`
- `fix: correct outfit recommendation logic`

## 🧪 Testing
- Write unit tests for new utilities/components in `tests/`.
- Run tests before opening a PR:
```bash
npm test
```

## 🔐 Secrets & Environment Variables
- Never commit API keys or secrets.
- Store them in `.env` (excluded via `.gitignore`).
- Use dummy placeholders in shared code (e.g., API_KEY=your_api_key_here).

## 📖 Documentation
- Update the README.md or add docs in `/docs/` if you introduce new features.
- Include usage examples where helpful.
