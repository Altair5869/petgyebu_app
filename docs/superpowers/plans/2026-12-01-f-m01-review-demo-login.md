# 심사용 데모 로그인 구현 계획 (F-M01)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 스토어 심사자가 외부 계정 없이 "심사용 로그인" 링크와 서버 비밀번호로 로그인해 앱 전체를 쓸 수 있게 한다.

**Architecture:** 백엔드는 공급자 `DEMO`를 추가해 기존 `POST /auth/login/{provider}`로 받고, Secret의 비밀번호와 상수 시간 비교 후 고정 사용자 `reviewer`로 로그인시킨다. 앱은 로그인 화면 하단에 보이는 "심사용 로그인" 링크로 비밀번호 칸을 열고, 입력값을 credential로 그대로 보낸다.

**Tech Stack:** Spring Boot(Java), Expo SDK 58 / React Native, Jest, Maestro.

**Spec:** `docs/superpowers/specs/2026-12-01-f-m01-review-demo-login-design.md` (앱 저장소)

**저장소와 브랜치**
- 백엔드 `~/Desktop/petgyebu_backend_renewal`, 앱 `~/Desktop/petgyebu_app`. 둘 다 최신 `develop`에서 `feature/F-M01-review-demo-login`. 스펙·계획 문서는 앱 브랜치 첫 커밋으로 넣는다.
- 순서: 백엔드 Task 1–2 → 백엔드 PR 병합 → 앱 Task 3–5 → 앱 PR. 운영 Secret 생성·배포는 이 계획 밖(사용자 확인 후).

## Global Constraints

- 공급자 이름: 서버 `DEMO`, 경로 `/auth/login/demo`(대소문자 무관), 앱 `Provider` 값 `'demo'`, `Me.provider` 값 `'DEMO'`.
- 설정 키 `petgyebu.social.demo.password` ← `PETGYEBU_DEMO_PASSWORD`(비밀값). 비어 있으면 503 `SOCIAL_LOGIN_UNAVAILABLE`, 1~23자면 시작 실패, 24자 이상이어야 사용.
- 비교: UTF-8 바이트 `MessageDigest.isEqual`. 틀리면 401 `SOCIAL_LOGIN_FAILED` + 경고 로그(입력값·비밀번호 미기록). 맞으면 사용자 ID `reviewer`.
- 비밀번호는 앱 코드·번들·`EXPO_PUBLIC_*`·문서·로그에 넣지 않는다.
- 앱 문구: 링크 "심사용 로그인", 안내 "앱 심사용 계정이에요. 비밀번호가 있을 때만 쓸 수 있어요.", 버튼 "로그인", 설정 표시 "심사용 계정으로 로그인됨". 오류는 기존 `errorMessage`(401 "로그인에 실패했어요. 다시 시도해 주세요.", 503 "지금은 로그인할 수 없어요…").
- 데모 로그인은 개발 빌드에서도 입력값을 그대로 보낸다(`ok:<id>` 자동 치환 없음).
- 카카오·구글·Apple 로그인·로그아웃·탈퇴 동작은 바뀌면 안 된다.
- 앱 필수 검사 `npm run lint`, `npm run typecheck`, `npm test`. 백엔드 `./gradlew test`.

## Review Focus

1. **비밀번호 앞뒤 공백·줄바꿈(붙여넣기):** 심사자가 메모에서 복사하면 공백이 붙을 수 있다. 앱이 입력값을 `trim()`해서 보낸다. → Task 4 `demoLoginTrimsPassword`.
2. **운영에 비밀번호 미설정:** 링크로 칸을 열고 로그인하면 503 문구가 보이고 화면은 그대로다. → Task 1 `unconfiguredDemoIs503`, Task 4 `demoUnavailableShowsMessage`.
3. **데모 로그인 대기 중 다른 버튼:** 소셜 버튼과 데모 "로그인"이 서로 비활성화된다. → Task 4 `otherButtonsDisabledWhileDemoPending`.
4. **큰 글씨에서 링크 두 개:** 가로로 넘치지 않고 줄바꿈된다(`flexWrap`). → Task 4 구현 조건, Maestro는 기본 글씨만.
5. **데모 계정 탈퇴 후 재로그인:** 새 `(DEMO, reviewer)` 사용자가 생기고 펫 선택부터 시작. → Task 1 `demoWithdrawThenLoginCreatesFreshUser`.

---

## 백엔드

### Task 1: `DEMO` 공급자와 비밀번호 검증

**Files:**
- Create: `src/main/java/.../auth/DemoCredentialVerifier.java`
- Modify: `auth/Provider.java`, `auth/SocialLoginProperties.java`(`Demo(String password)` 추가, strip, null→`""`, `toString`에서 password 제외), `auth/SocialLoginConfig.java`, `auth/ProviderSocialIdentityVerifier.java`(`case DEMO`), `src/main/resources/application.yaml`(`demo.password: ${PETGYEBU_DEMO_PASSWORD:}`), `auth/AuthController.java`(지원 공급자 안내 문구에 apple·demo 반영)
- Test: `DemoCredentialVerifierTests.java`(신규), `SocialLoginPropertiesTests.java`, `ProviderSocialIdentityVerifierTests.java`, `SocialLoginApiTests.java`, `user/UserApiTests.java`

**Interfaces:**
- Produces: `enum Provider { KAKAO, GOOGLE, APPLE, DEMO }`; `final class DemoCredentialVerifier { static final String DEMO_USER_ID = "reviewer"; static final int MIN_PASSWORD_LENGTH = 24; DemoCredentialVerifier(String password); String verify(String credential); }` — 생성자는 1~23자면 `IllegalArgumentException`(메시지에 값 없음); `verify`는 미설정 503, 불일치 401, 일치 `"reviewer"`. `ProviderSocialIdentityVerifier` 생성자 마지막 인자로 `DemoCredentialVerifier demo` 추가.

- [ ] **Step 1: 실패 테스트**
  - `DemoCredentialVerifierTests`: `matchingPasswordReturnsReviewer`, `wrongPasswordIsSocialLoginFailed`, `emptyPasswordIsUnavailable`, `shortPasswordFailsAtConstruction`(23자), `twentyFourCharsIsAccepted`, `wrongPasswordWarningDoesNotLogInput`(OutputCaptureExtension로 로그에 입력·비밀번호가 없음 확인)
  - `SocialLoginPropertiesTests`: demo 기본값 `""`, strip, `toString`에 비밀번호 없음
  - `ProviderSocialIdentityVerifierTests`: `delegatesDemoToDemoVerifier`
  - `SocialLoginApiTests`: `unconfiguredDemoIs503`(실제 검증기, 설정 없음)
  - `UserApiTests`(가짜 검증기 `ok:`): `demoLoginShowsDemoProvider`(`/auth/login/DEMO` → `/users/me` provider `"DEMO"`), `demoWithdrawThenLoginCreatesFreshUser`(탈퇴 204, 재로그인 후 `petType` null이고 id가 다름)
- [ ] **Step 2:** `./gradlew test --tests '*Demo*' --tests '*SocialLogin*' --tests '*ProviderSocialIdentityVerifierTests' --tests '*UserApiTests'` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 같은 명령 PASS, `./gradlew test` 전체 PASS
- [ ] **Step 5:** 커밋 `feat: add a password-gated demo login for store reviewers (F-M01)`

### Task 2: 백엔드 문서·런북, PR

**Files:** `docs/00-renewal-development-guide.md`(로그인 공급자·오류·설정), `docs/02`, `docs/08`, `docs/09`(provider 값), `docs/05-infra-stack.md`(비밀값 목록), `docs/11-deploy-runbook.md`(새 절: 비밀번호 생성 `openssl rand -base64 24`, Secret 생성 `--data-file` 서울 단일 복제, `deploy.yml` 반영은 Secret 생성 뒤 별도 PR, 교체·끄기 절차, 심사 메모 문구 예시 — 실제 값 금지), `docs/10-task-backlog.md`

- [ ] **Step 1:** 문서 갱신(스펙 3·5절 문구 기준)
- [ ] **Step 2:** `bootRun`이 아니라 테스트로 충분(코드 변경 없음). `./gradlew test` 통과 확인은 Task 1 결과로 갈음하되 문서만 바뀌었는지 `git diff --stat`으로 확인
- [ ] **Step 3:** 커밋 `docs: document the reviewer demo login and its secret (F-M01)`, push, `develop` 대상 PR(본문: 기능 ID, 바뀐 API, 검사, "운영 Secret·deploy.yml 미반영"). CI 통과 후 squash merge.

## 앱

### Task 3: `demo` 공급자와 비밀번호 credential

**Files:** `src/api/types.ts`, `src/session/session-provider.tsx`(`signIn(provider, credential?)`, `toProvider('DEMO')`), `src/session/social-credential.ts`(`signOutSocial`/`unlinkSocial`에서 `demo` no-op), `src/app/settings/index.tsx`(`PROVIDER_LABELS.DEMO`)
- Test: `__tests__/session-provider-test.tsx`, `__tests__/social-credential-test.ts`, `__tests__/settings-screen-test.tsx`

**Interfaces:**
- Produces: `type Provider = 'kakao' | 'google' | 'apple' | 'demo'`; `Me.provider` 에 `'DEMO'`; `signIn: (provider: Provider, credential?: string) => Promise<void>` — `provider === 'demo'`면 `credential`을 그대로 `api.login('demo', credential)`에 쓰고 `getSocialCredential`을 부르지 않는다(개발 빌드 포함). `credential`이 없거나 빈 문자열이면 `SocialLoginFailed`가 아니라 호출하지 않고 `Error('demo password required')`를 던진다(화면이 막으므로 방어용). 다른 공급자는 기존 그대로.

- [ ] **Step 1: 실패 테스트** — `demoSignInSendsPasswordAsIs`(isDev true·devId 있어도 `ok:` 아님), `demoSignOutAndUnlinkAreNoOps`, `toProviderMapsDemo`(설정 화면 로그아웃이 SDK 미호출), `showsDemoProviderLabel`("심사용 계정으로 로그인됨"), `kakaoSignInUnchanged`
- [ ] **Step 2:** `npm test -- session-provider social-credential settings-screen` FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** PASS, `npm run typecheck` PASS
- [ ] **Step 5:** 커밋 `feat: sign in to the demo account with a password credential (F-M01)`

### Task 4: 로그인 화면의 "심사용 로그인"

**Files:** Create `src/components/review-login-link.tsx`(링크), `src/components/review-login-form.tsx`(안내·비밀번호·버튼); Modify `src/app/sign-in.tsx`(개인정보처리방침 링크와 한 줄 `flexDirection: 'row'`, `flexWrap: 'wrap'`, 가운데 정렬); Test `__tests__/sign-in-screen-test.tsx`

**Interfaces:**
- Consumes: Task 3의 `signIn('demo', credential)`
- Produces: `ReviewLoginLink({ expanded, onPress })` — `PrivacyPolicyLink`와 같은 스타일, `accessibilityRole="button"`, `accessibilityState={{ expanded }}`. `ReviewLoginForm({ onSubmit, loading, disabled }: { onSubmit: (password: string) => void; loading: boolean; disabled: boolean })` — `TextInput`(`secureTextEntry`, `autoComplete="off"`, `autoCorrect={false}`, `autoCapitalize="none"`, `textContentType="none"`, `accessibilityLabel="심사용 비밀번호"`), 버튼 "로그인"은 trim 후 빈 값이면 비활성, 제출 시 `onSubmit(password.trim())`.
- 로그인 화면: `pending` 상태를 `Provider | null` 그대로 써서 `'demo'` 대기 중 다른 버튼 비활성, 소셜 대기 중 데모 버튼 비활성. 취소·오류 처리는 기존 `handlePress`와 같은 경로(`handlePress('demo', password)`로 일반화).

- [ ] **Step 1: 실패 테스트** — `reviewLinkOpensAndClosesForm`, `submitDisabledForBlankPassword`, `demoLoginTrimsPassword`(`'  pw  '` → `signIn('demo','pw')`), `demoUnavailableShowsMessage`(503 ApiError → "지금은 로그인할 수 없어요" 문구, 폼 유지), `otherButtonsDisabledWhileDemoPending`, `privacyLinkStillPresent`
- [ ] **Step 2:** `npm test -- sign-in-screen` FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** PASS, `npm run lint` PASS
- [ ] **Step 5:** 커밋 `feat: add a visible reviewer login link under the sign-in buttons (F-M01)`

### Task 5: Maestro, 문서, PR

**Files:** Create `.maestro/onboarding/review-demo-login.yaml`; Modify `docs/api-spec.md`, `docs/00-renewal-development-guide.md`(백엔드와 같은 문구), `docs/02-requirements-features.md` F-M01, `README.md`

- [ ] **Step 1:** JS만 바뀌므로 개발 빌드는 그대로 쓴다(시뮬레이터 `50D6091C`에 설치된 빌드). 백엔드 develop(Task 1 병합분)으로 `bootTestRun`, Metro 시작.
- [ ] **Step 2:** 흐름 작성·실행: "심사용 로그인" → 비밀번호 칸에 `ok:review-<MMDDHHMM>` 입력 → "로그인" → 펫 → 예산 → 홈 → 설정 "심사용 계정으로 로그인됨" → 회원 탈퇴 → 로그인 화면. `.env.local`은 바꾸지 않는다(데모는 입력값을 보냄). SQL로 `(DEMO, review-…)` 행 생성·삭제 확인. 회귀: `settings/logout`(카카오 경로, 새 dev ID 필요 시 `.env.local` 임시 변경 후 `qa-cat-1` 복원).
- [ ] **Step 3:** 문서 갱신, `npm run lint && npm run typecheck && npm test` PASS, 커밋 `docs: document the reviewer demo login (F-M01)`
- [ ] **Step 4:** 백엔드 PR 병합 뒤 push, `develop` 대상 PR(본문: 기능 ID, API, 확인 기기, 검사, Maestro 결과, 백엔드 PR 링크, "운영 Secret 미설정 — 설정 전까지 운영에서 503"). CI 통과 후 squash merge.

## 계획 밖 (사용자 확인 후)

1. 비밀번호 생성 → Secret Manager 등록 → `deploy.yml` `secrets` 추가 백엔드 PR → 운영 배포(#66·#67 포함)
2. 운영에서 데모 로그인·탈퇴 확인
3. App Store Connect "App Review Information"과 Play Console "앱 액세스"에 안내·비밀번호 입력
