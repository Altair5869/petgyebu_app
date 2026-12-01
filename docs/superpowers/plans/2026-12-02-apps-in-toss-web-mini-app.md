# 앱인토스 웹 미니앱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지금 Expo 앱을 웹으로 빌드해 앱인토스 웹 미니앱(`.ait`)으로 내고, 사업자 없이 anonKey 인증 코드로 사용자를 식별한다. 네이티브 앱은 그대로 둔다.

**Architecture:** 웹과 네이티브가 다른 부분만 `*.web.ts(x)` 파일로 나눈다(Metro가 플랫폼별로 고름). 백엔드는 기존 공급자 구조에 `TOSS` 공급자를 더해, 인증 코드를 mTLS로 앱인토스 서버에 교환해 받은 anonKey로 사용자를 찾거나 만든다. 웹 빌드 결과(`dist`)를 `@apps-in-toss/web-framework`로 감싸 `.ait`를 만든다.

**Tech Stack:** Expo SDK 58(expo-router, react-native-web, React 19), `@apps-in-toss/web-framework` ≥ 3.6.0, Jest(jest-expo), Spring Boot 4.1(RestClient, SSL bundle), JUnit·AssertJ

**Spec:** `docs/superpowers/specs/2026-12-01-apps-in-toss-web-mini-app-design.md`

## Global Constraints

- 저장소: 앱 `/Users/taehun/Desktop/petgyebu_app`(브랜치 `feature/F-M01-apps-in-toss-web`, 설계 커밋 4dc763b), 백엔드 `/Users/taehun/Desktop/petgyebu_backend_renewal`(최신 `develop`에서 `feature/F-M01-apps-in-toss-web`). `main`·`develop`에 직접 커밋하지 않는다. 커밋은 Conventional Commits, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 공급자 이름: 앱 `Provider`에 `'toss'`, `Me.provider`에 `'TOSS'`, 백엔드 `Provider.TOSS`. 경로 `POST /api/v1/auth/login/toss`, 본문 `{ "credential": "<인증 코드>" }`.
- 교환 API: `POST https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/users/anon-key/exchange`, 본문 `{"code": "..."}`, mTLS. 성공은 HTTP 200 `{"resultType":"SUCCESS","success":{"anonKey":"..."}}`. 비즈니스 오류도 HTTP 200 `{"resultType":"FAIL","error":{"errorCode":"4011"|"4095",...}}`.
- 오류 대응: `4011` → 401 `SOCIAL_LOGIN_FAILED`. 그 밖의 모든 실패(`4095`, 다른 `resultType`, 4xx·5xx, 타임아웃, 네트워크, `anonKey` 없음·빈 값) → 503 `SOCIAL_LOGIN_UNAVAILABLE`(카카오 검증기와 같은 방식). 연결 2초, 응답 3초(`SocialLoginConfig` 기존 값).
- 서버는 클라이언트가 보낸 anonKey를 받지 않는다. 교환 API 응답의 anonKey만 쓴다.
- 비밀값: mTLS 인증서·개인 키(PEM)는 `PETGYEBU_TOSS_MTLS_CERTIFICATE`·`PETGYEBU_TOSS_MTLS_PRIVATE_KEY` 환경 변수(운영은 Secret Manager). 둘 중 하나라도 비면 `TOSS` 로그인은 503. 인증서·키·인증 코드·anonKey·토큰은 로그·예외 메시지·`toString`에 남기지 않는다. `deploy.yml` 반영과 Secret 생성은 이 계획 밖(사용자 확인 뒤).
- CORS Origin은 `PETGYEBU_CORS_ALLOWED_ORIGINS`(쉼표 구분). 비어 있으면 CORS를 열지 않는다.
- 웹 전용 패키지(`@apps-in-toss/web-framework`)는 `.web` 파일에서만 import한다. 네이티브 SDK(카카오·구글·Apple, `expo-secure-store`, `@expo/ui` 날짜 선택기)는 `.web` 파일에서 import하지 않는다.
- 문구(설계 고정): 소개 화면 버튼 "시작하기", "만 14세 미만은 가입할 수 없어요", 설정 표시 "토스로 시작함". 오류는 기존 "로그인에 실패했어요. 다시 시도해 주세요."(401)와 "지금은 로그인할 수 없어요…"(503·SDK 실패) 문구를 재사용한다.
- 웹에서 TDS를 쓰지 않는다. `app.json`의 `userInterfaceStyle: "light"`는 유지한다.
- 앱 검사: `npm run lint`, `npm run typecheck`, `npm test`. 백엔드 검사: `./gradlew test`. 실행하지 않은 검사·기기 확인을 완료라고 보고하지 않는다.
- `.env.local`을 바꾸면 끝나고 원래 값으로 되돌린다.

## Review Focus

1. 로그인 재시도 때 이전 인증 코드를 다시 보냄 → 300초·1회용이라 매번 실패. `signIn('toss')`는 호출할 때마다 새 코드를 받아야 한다(Task 5 테스트).
2. 토스 앱 밖(일반 브라우저 운영 빌드)이나 오래된 토스 앱에서 열어 SDK 호출이 throw → 화면이 깨지지 않고 "지금은 로그인할 수 없어요…"가 보여야 한다(Task 5·6 테스트).
3. 교환 응답이 `SUCCESS`인데 `success`가 null이거나 `anonKey`가 빈 값 → NPE·빈 ID 사용자 생성이 아니라 503(Task 2 테스트).
4. 웹 `Storage`에 토큰이 없을 때 `undefined`·빈 문자열이 오는 경우 → 로그인 안 된 상태로 소개 화면(Task 5 테스트).
5. 웹에서 회원 탈퇴 뒤 새 계정이 저절로 생기지 않고 소개 화면에 머문다(Task 6·7 테스트).

---

### Task 1: 웹 빌드와 `.ait` 패키징 (진행 여부를 가르는 첫 확인)

**Files:**
- Modify: `app.json`(`expo.web.output`: `"server"` → `"single"`)
- Modify: `package.json`(의존성 `@apps-in-toss/web-framework`, 스크립트)
- Create: `apps-in-toss.config.ts`(`npx ait init`이 만든 파일 수정)
- Modify: `.gitignore`(`.ait` 결과물·SDK 빌드 산출 폴더가 생기면 추가)

**Interfaces:**
- Produces: 스크립트 `npm run build:web`(= `expo export --platform web --output-dir dist`), `npm run build:ait`(= `build:web` 뒤 앱인토스 빌드로 `.ait` 생성). 설정 `appName: "petgyebu"`(콘솔 등록 뒤 실제 값으로 교체), `webBundleDir: "dist"`, `permissions: []`.

- [ ] **Step 1:** `npm install @apps-in-toss/web-framework@^3.6.0` 뒤 `npx ait init`. 설치된 정확한 버전을 기록한다. React 19와 peer 의존성 충돌이 나면 내용을 기록한다.
- [ ] **Step 2:** `app.json`의 `web.output`을 `"single"`로, `apps-in-toss.config.ts`를 위 값으로 맞추고 스크립트 두 개를 추가한다.
- [ ] **Step 3:** `npm run build:ait` 실행. Expected: `dist/index.html`과 `.ait` 파일 생성, 압축 해제 기준 100MB 이하. 실제 결과 경로와 크기를 기록한다.
- [ ] **Step 4:** 네이티브 번들 영향 확인. `npx expo export --platform ios --output-dir /tmp/ios-check` 뒤 `grep -rl "apps-in-toss" /tmp/ios-check`. Expected: 결과 없음.
- [ ] **Step 5:** `npm run lint && npm run typecheck && npm test` 통과.
- [ ] **Step 6: 판정.** Step 1이나 Step 3이 실패하면 **여기서 멈추고** 오류 내용과 함께 사용자에게 보고한다(설계 §9: 다시 설계). 통과하면 커밋.

```bash
git add app.json package.json package-lock.json apps-in-toss.config.ts .gitignore
git commit -m "chore: build the web bundle as an Apps in Toss mini app (F-M01)"
```

---

### Task 2: 백엔드 `TOSS` 공급자와 anonKey 교환 검증기

**Files:**
- Modify: `src/main/java/org/altair/petgyebu_backend_renewal/auth/Provider.java`(`TOSS` 추가)
- Create: `src/main/java/org/altair/petgyebu_backend_renewal/auth/TossAnonKeyVerifier.java`
- Modify: `auth/SocialLoginProperties.java`(`Toss` 레코드), `auth/SocialLoginConfig.java`, `auth/ProviderSocialIdentityVerifier.java`(`case TOSS`)
- Modify: `src/main/resources/application.yaml`(`petgyebu.social.toss.*`)
- Test: `src/test/java/.../auth/TossAnonKeyVerifierTests.java`(`FakeProviderServer` 사용), `ProviderSocialIdentityVerifierTests.java`, `SocialLoginPropertiesTests.java`, `SocialLoginApiTests.java`

**Interfaces:**
- Produces: `SocialLoginProperties.Toss(String certificate, String privateKey, @DefaultValue("https://apps-in-toss-api.toss.im") URI baseUrl)` — 값은 strip, null은 `""`, `toString`은 `"Toss[baseUrl=...]"`(인증서·키 제외). `boolean configured()` = 둘 다 비어 있지 않음.
- Produces: `TossAnonKeyVerifier(URI baseUrl, ClientHttpRequestFactory requestFactory)` 와 `String verify(String code)`. 요청 팩터리가 `null`이면(설정 없음) `verify`는 호출 없이 503.
- `SocialLoginConfig`: `toss.configured()`면 PEM 두 값으로 `SslBundle`(Spring Boot `PemSslStoreBundle`/`PemSslStoreDetails`, 인라인 PEM 내용)을 만들고 그 SSL과 2초·3초 시간 제한을 가진 요청 팩터리를 넘긴다. 아니면 `null`. PEM이 잘못되면 기동 실패(잘못된 비밀값으로 조용히 운영되는 것 방지).

- [ ] **Step 1: 실패하는 테스트** `TossAnonKeyVerifierTests`:
  - `returnsAnonKeyFromExchange`: 가짜 서버가 `/api-partner/v1/apps-in-toss/users/anon-key/exchange`에 `{"resultType":"SUCCESS","success":{"anonKey":"anon-123"}}` → `verify("code-1")` == `"anon-123"`, 서버가 받은 본문 == `{"code":"code-1"}`.
  - `invalidCodeIsFailed`: `{"resultType":"FAIL","error":{"errorCode":"4011","reason":"x"}}` → 401 `SOCIAL_LOGIN_FAILED`.
  - `rateLimitAndOtherFailuresAreUnavailable`: `errorCode` `4095`, `resultType` `INTERNAL_ERROR`, HTTP 400, HTTP 500 → 모두 503.
  - `successWithoutAnonKeyIsUnavailable`: `success: null`, `anonKey: ""`, `anonKey` 없음 → 503.
  - `slowServerTimesOutAsUnavailable`: 응답 지연 → 503.
  - `unconfiguredIsUnavailableWithoutCalling`: 팩터리 `null` → 503, 서버 호출 0회.
  - `codeWithControlCharactersIsFailedWithoutCalling`: `"a\nb"` → 401, 호출 0회.
  - `SocialLoginPropertiesTests`: `toss.toString()`에 인증서·키 문자열이 없음, 공백 값은 `configured() == false`.
- [ ] **Step 2:** `./gradlew test --tests '*TossAnonKeyVerifierTests' --tests '*SocialLoginPropertiesTests'` → 컴파일 실패/FAIL 확인.
- [ ] **Step 3:** 구현. 카카오 검증기처럼 실패 로그는 상태·오류 코드만 남긴다(코드·anonKey 금지).
- [ ] **Step 4:** `ProviderSocialIdentityVerifierTests`에 `TOSS` 위임 테스트, `SocialLoginApiTests`에 `bootTestRun` 가짜 검증기로 `POST /auth/login/toss` `ok:toss-1` → 200 → `/users/me`의 `provider` == `"TOSS"` → `DELETE /users/me` 204(본문 없음) 추가.
- [ ] **Step 5:** `./gradlew test` 전체 통과(카카오·구글·Apple·데모 회귀 포함). Maven Central 429로 실패하면 다시 실행한다.
- [ ] **Step 6:** 커밋 `feat: verify Apps in Toss anonymous key auth codes for TOSS login (F-M01)`.

---

### Task 3: 백엔드 CORS

**Files:**
- Modify: `auth/SecurityConfig.java`(`http.cors(...)`), `application.yaml`(`petgyebu.cors.allowed-origins: ${PETGYEBU_CORS_ALLOWED_ORIGINS:}`)
- Create: `src/main/java/.../common/CorsProperties.java`(또는 기존 설정 패턴에 맞는 위치)
- Test: `src/test/java/.../common/CorsApiTests.java`

**Interfaces:**
- Produces: `CorsProperties(List<String> allowedOrigins)`. `/api/v1/**`에 허용 메서드 `GET, POST, PUT, PATCH, DELETE, OPTIONS`, 허용 헤더 `Authorization, Content-Type, Idempotency-Key`, credentials 없음. 목록이 비면 CORS 구성을 등록하지 않는다.

- [ ] **Step 1: 실패하는 테스트** `CorsApiTests`(허용 Origin `https://petgyebu.apps.tossmini.com` 설정):
  - `preflightFromAllowedOriginSucceeds`: `OPTIONS /api/v1/home`, `Origin` 허용값, `Access-Control-Request-Method: GET`, `Access-Control-Request-Headers: authorization` → 200, `Access-Control-Allow-Origin` == 그 Origin. 인증 없이도 401이 아님.
  - `otherOriginGetsNoCorsHeaders`: `Origin: https://evil.example` → `Access-Control-Allow-Origin` 없음.
  - `noOriginsConfiguredMeansNoCors`: 설정이 빈 컨텍스트에서 허용값 Origin → 헤더 없음.
- [ ] **Step 2:** 실행해 FAIL 확인. **Step 3:** 구현. **Step 4:** `./gradlew test` 통과.
- [ ] **Step 5:** 커밋 `feat: allow the Apps in Toss mini app origins through CORS (F-M01)`.

---

### Task 4: 백엔드 문서와 PR

**Files:**
- Modify: `docs/00-renewal-development-guide.md`, `docs/11-deploy-runbook.md`, `docs/10-task-backlog.md`(백엔드 저장소)

- [ ] **Step 1:** 런북에 추가: 콘솔에서 mTLS 인증서 발급 → `petgyebu-toss-mtls-certificate`·`petgyebu-toss-mtls-private-key` Secret을 파일에서 파이프로 생성(`gcloud secrets create ... --data-file=<파일>`, 값 출력 금지) → `petgyebu-run`에 accessor → `deploy.yml` `secrets:`에 두 항목 추가는 사용자 확인 뒤 → 만료 전 교체 절차. 키가 PKCS#1이라 기동이 실패하면 `openssl pkcs8 -topk8 -nocrypt`로 바꾸는 방법. `PETGYEBU_CORS_ALLOWED_ORIGINS`에 `https://<appName>.apps.tossmini.com,https://<appName>.private-apps.tossmini.com` 넣기(`vars`, 비밀 아님). 끄는 법(`--remove-secrets`, Apple·데모와 같음).
- [ ] **Step 2:** `docs/00` 인증 절에 `TOSS`(인증 코드 → 교환 → anonKey, 탈퇴는 바로 삭제) 추가, 백로그 갱신.
- [ ] **Step 3:** 커밋 `docs: document TOSS login secrets and mini app CORS (F-M01)`, push, `develop`으로 PR(기능 ID, 사용한 API, 실행한 검사 결과). CI 통과 확인. 병합은 사용자에게 묻는다.

---

### Task 5: 앱 공급자 타입, 웹 자격 증명, 웹 토큰 저장소

**Files:**
- Modify: `src/api/types.ts`(`Provider`에 `'toss'`, `Me.provider`에 `'TOSS'`)
- Modify: `src/session/social-credential.ts`(네이티브: `toss`면 `SocialLoginUnavailableError('toss')`)
- Create: `src/session/social-credential.web.ts`
- Create: `src/session/token-store.web.ts`
- Modify: `src/session/session-provider.tsx`(`toProvider`의 `TOSS` → `'toss'`)
- Modify: `src/app/settings/index.tsx`(`PROVIDER_LABELS.TOSS = '토스로 시작함'`)
- Test: `__tests__/social-credential-web-test.ts`, `__tests__/token-store-web-test.ts`, `__tests__/session-provider-test.tsx`, `__tests__/social-credential-test.ts`

**Interfaces:**
- Produces(`social-credential.web.ts`, 네이티브 파일과 같은 export 이름): `getSocialCredential(provider: Exclude<Provider,'demo'>, isDev?: boolean, devId?: string | null): Promise<string>` — `isDev && devId`면 `` `ok:${devId}` ``, `provider === 'toss'`면 `(await User.createAnonymousKeyAuthCode()).code`, SDK가 throw하거나 다른 공급자면 `SocialLoginUnavailableError`. `signOutSocial`·`unlinkSocial`은 아무것도 하지 않는 `Promise<void>`. `getAppleReauthCode`는 `SocialLoginUnavailableError('apple')`로 reject. 세션 공급자가 import하는 이름은 모두 같아야 한다.
- Produces(`token-store.web.ts`): `secureTokenStore: TokenStore` — 앱인토스 `Storage`(`getItem`/`setItem`/`removeItem`), 키 `'petgyebu.refreshToken'`. `getItem`이 `undefined`·`''`이면 `null`.

- [ ] **Step 1: 실패하는 테스트** (`@apps-in-toss/web-framework`는 `jest.mock`. jest-expo 기본 플랫폼은 iOS라 `.web` 파일은 경로로 직접 import: `import * as web from '@/session/social-credential.web'`):
  - `returnsAFreshAuthCodeEachCall`: SDK 모의가 `{code:'c1',expiresIn:300}` 다음 `{code:'c2',...}` → 두 번 호출 결과 `'c1'`, `'c2'`, SDK 2회 호출.
  - `usesFakeIdInDevBuilds`: `getSocialCredential('toss', true, 'web1')` → `'ok:web1'`, SDK 0회.
  - `sdkFailureIsUnavailable`: SDK reject → `SocialLoginUnavailableError`.
  - `exportsTheSameNamesAsNative`: 두 모듈의 export 이름 집합이 세션 공급자가 쓰는 `getSocialCredential, getAppleReauthCode, signOutSocial, unlinkSocial`을 모두 포함.
  - 토큰 저장소: 저장한 값을 읽음, `clear` 뒤 `null`, `getItem`이 `undefined`/`''`면 `null`.
  - 세션 공급자: `toss` 로그인 → `api.login('toss', 'c1')`. 첫 로그인이 실패한 뒤 재시도하면 `api.login('toss', 'c2')`(코드 재사용 안 함).
  - 네이티브 `getSocialCredential('toss', false, null)` → `SocialLoginUnavailableError`.
- [ ] **Step 2:** `npx jest __tests__/social-credential-web-test.ts __tests__/token-store-web-test.ts` → FAIL 확인.
- [ ] **Step 3:** 구현. `Storage`·`User`의 정확한 import 경로는 설치된 SDK 타입에서 확인한다.
- [ ] **Step 4:** `npm run lint && npm run typecheck && npm test` 통과.
- [ ] **Step 5:** 커밋 `feat: identify mini app users with an Apps in Toss auth code on web (F-M01)`.

---

### Task 6: 웹 소개 화면

**Files:**
- Create: `src/app/sign-in.web.tsx`
- Test: `__tests__/sign-in-web-screen-test.tsx`

**Interfaces:**
- Consumes: `useSession().signIn('toss')`(Task 5), 기존 `PrivacyPolicyLink`, 기존 오류 문구 모듈(`sign-in.tsx`가 쓰는 것과 같은 매핑).
- 화면: 지금 로그인 화면의 펫 그림·소개 문구 + "시작하기" 버튼 + "만 14세 미만은 가입할 수 없어요" + 개인정보처리방침 링크. 카카오·구글·Apple·심사용 로그인 없음. 대기 중 버튼 잠금.

- [ ] **Step 1: 실패하는 테스트**(파일 경로로 직접 import):
  - `startCallsTossSignIn`: "시작하기" 누름 → `signIn`이 `'toss'`로 1회 호출.
  - `showsAgeNoticeAndPolicyLink`: 두 문구·링크가 보임, "카카오 로그인"·"심사용 로그인" 없음.
  - `locksWhileSigningIn`: 대기 중 다시 눌러도 `signIn` 1회.
  - `showsUnavailableMessageWhenSdkFails`: `signIn`이 `SocialLoginUnavailableError`로 reject → "지금은 로그인할 수 없어요…" 표시.
  - `showsFailedMessageOn401`: `ApiError` 401 → "로그인에 실패했어요. 다시 시도해 주세요."
  - `doesNotSignInOnMount`: 화면만 그렸을 때 `signIn` 0회.
- [ ] **Step 2:** FAIL 확인. **Step 3:** 구현. **Step 4:** 앱 검사 3종 통과.
- [ ] **Step 5:** 커밋 `feat: add the mini app intro screen with a start button (F-M01)`.

---

### Task 7: 웹 확인창과 웹 설정 화면

**Files:**
- Create: `src/lib/confirm.ts`(네이티브: `Alert.alert`), `src/lib/confirm.web.ts`(웹: 동작하는 확인창)
- Modify: `src/app/settings/index.tsx`(탈퇴 확인을 `confirm`으로, 웹에서 로그아웃 숨김), `src/app/expenses/[id].tsx`(삭제 확인을 `confirm`으로)
- Test: `__tests__/confirm-web-test.ts`, `__tests__/settings-screen-test.tsx`, `__tests__/edit-expense-screen-test.tsx`

**Interfaces:**
- Produces: `confirm(options: { title: string; message?: string; confirmLabel: string; destructive?: boolean }): Promise<boolean>`. 네이티브는 지금과 같은 `Alert.alert` 버튼(취소/확인)을 Promise로 감싼 것. 웹 구현 방식(브라우저 `window.confirm` 또는 화면 안 모달)은 빌더가 정하되, 앱인토스 웹뷰에서 실제로 뜨는지 Task 9에서 확인한다.
- 설정 화면: `Platform.OS === 'web'`이면 로그아웃 버튼을 그리지 않는다(`os` 주입 prop이 있으면 그 패턴을 따른다).

- [ ] **Step 1: 실패하는 테스트**:
  - 확인창(웹): 확인 → `true`, 취소 → `false`.
  - 설정: 확인창이 `false`면 `deleteAccount` 0회, `true`면 1회. 웹(`os='web'`)에서 "로그아웃" 없음·"회원 탈퇴" 있음·"토스로 시작함" 표시. iOS에서는 로그아웃 그대로.
  - 탈퇴 성공 뒤 세션 상태가 `signedOut`이고 `signIn` 호출 0회(자동 재가입 없음).
  - 지출 수정: 확인 `false`면 삭제 API 0회, `true`면 1회.
- [ ] **Step 2:** FAIL 확인. **Step 3:** 구현(기존 확인창 문구 그대로). **Step 4:** 앱 검사 3종 통과.
- [ ] **Step 5:** 커밋 `fix: make delete confirmations work on web and hide sign-out in the mini app (F-M01)`.

---

### Task 8: 웹 날짜 입력

**Files:**
- Create: `src/components/expense-date-field.web.tsx`
- Test: `__tests__/expense-date-field-web-test.tsx`

**Interfaces:**
- Consumes/Produces: 네이티브 `ExpenseDateField`와 같은 props(`day`, `minDay`, `maxDay`, `onChange`)와 같은 서울 날짜 변환(`dateToSeoulDay`, `seoulDayToDate`). 브라우저 날짜 입력(`<input type="date">`, `min`/`max`)으로 그린다.

- [ ] **Step 1: 실패하는 테스트**: 현재 `day`가 보임, 날짜를 바꾸면 `onChange`가 그 날로 호출, `min`/`max`가 `minDay`/`maxDay`, 범위 밖·빈 값은 `onChange` 호출 안 함.
- [ ] **Step 2:** FAIL 확인. **Step 3:** 구현. **Step 4:** 앱 검사 3종 통과.
- [ ] **Step 5:** 커밋 `feat: add a browser date input for expenses on web (F-M01)`.

---

### Task 9: 웹 동작 확인, 체크리스트 대응, 앱 문서와 PR

**Files:**
- Modify(필요할 때만): `src/components/privacy-policy-link.tsx` 또는 `.web` 짝, 루트 레이아웃·웹 HTML 설정(확대 금지 viewport), 스택 헤더 설정
- Modify: `docs/api-spec.md`, `docs/02-requirements-features.md`(F-M01), `docs/00-renewal-development-guide.md`, `README.md`

- [ ] **Step 1: 브라우저 확인**(로컬 `bootTestRun`, `EXPO_PUBLIC_DEV_LOGIN_ID`로 `ok:<새 ID>`): 웹 빌드를 띄우고 소개 → 시작하기 → 펫 → 예산 → 홈 → 지출 기록(카테고리 "식비"를 골라 목록에 "식비"로 나오는지 확인, 스파이크 의심 항목) → 수정 → 삭제(확인창) → 월별 통계·달력 → 이번 주 돌아보기 → 카테고리 목표 → 설정(로그아웃 없음, "토스로 시작함") → 탈퇴(확인창) → 소개 화면 → 새로고침해도 소개 화면. 새로고침 뒤 로그인 유지도 확인. CORS는 Task 3 설정으로 직접 호출해 확인(프록시 쓰지 않음). 결과를 기록한다.
- [ ] **Step 2: 체크리스트 대응 확인**: 라이트 모드, 핀치 확대 비활성(viewport `user-scalable=no` 등), 개인정보처리방침 링크가 열림. 토스 내비게이션 바와 스택 헤더의 뒤로가기 중복·첫 화면 뒤로가기 종료는 앱인토스 내비게이션 바 문서를 읽고 설정하고, 실제 확인은 Step 4로 넘긴다.
- [ ] **Step 3: 네이티브 회귀**: iOS 빌드는 사용자가 `!`로 실행한다(`ios/build`가 지워져 있음). 빌드가 준비되면 Maestro 주요 흐름(첫 로그인, 기록·목록, 로그아웃, 탈퇴, 수정·삭제)을 돌린다. 빌드가 없으면 "실행 안 함"으로 PR에 적는다.
- [ ] **Step 4: 토스 앱 QR 확인**은 사용자 콘솔 작업(미니앱 등록, mTLS 발급, Secret 등록·배포) 뒤 사용자와 함께 한다. 이 계획 안에서는 하지 않았으면 "실행 안 함"으로 적는다.
- [ ] **Step 5: 문서**: `api-spec.md`(`provider` `toss`, 인증 코드, 오류), F-M01 요구사항, `docs/00`, README(웹 빌드·`.ait` 만들기·브라우저 로컬 확인·CORS 설정).
- [ ] **Step 6:** 앱 검사 3종 통과. 커밋 `docs: describe the Apps in Toss web build and TOSS login (F-M01)`, push, `develop`으로 PR(기능 ID, 사용한 API, 확인한 기기·브라우저, 실행한 검사, 백엔드 PR 링크). 병합은 사용자에게 묻는다.

---

### Task 10: 개인정보처리방침

**Files:**
- Modify: `/Users/taehun/Desktop/petgyebu-policy/privacy.md`, `README.md` 체크리스트(policy 저장소, 최신 `main`에서 브랜치)

- [ ] **Step 1:** 앱인토스 미니앱 항목 추가: 수집 항목(토스 사용자 식별키, 이름·이메일·전화번호는 받지 않음), 수집 방법(미니앱 시작 시 앱인토스 서버와 인증 코드 교환), 보관·파기(앱 안 회원 탈퇴 시 즉시 삭제, 토스 탈퇴만으로는 삭제되지 않음), 처리 위탁·제공 대상. 시행일 변경. 법률 검토는 열린 항목으로 유지.
- [ ] **Step 2:** 커밋 `docs: cover the Apps in Toss mini app in the privacy policy`, PR. 공개 페이지 반영(병합)은 사용자에게 묻는다.
